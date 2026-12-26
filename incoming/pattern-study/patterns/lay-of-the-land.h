// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lay of the Land
// Author:  patternflow-lab
// Lineage: original, pattern round 726. Each ridge is a level across the panel bent by three slow plane waves. The ridges stand in front of one another, and how far an LED is below a crest is its height under it over the slope there
// Twin:    incoming/pattern-study/patterns/lay-of-the-land.js (the JavaScript is the source of truth)
//
// The device's copy of Lay of the Land, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing is kept from one frame to the next but a few dozen numbers. A
// frame works out the land at 17 by 33 places, one every four LEDs: six sines
// out of a table for the three waves, then for each ridge its height, its slope
// and one over the slope out of a second table. Only the two rows of places
// around the row being drawn are kept. Four LEDs at a time, the first ridge from
// the front that covers them is the only one looked at, and those whose light
// has run out are skipped. An LED that is lit takes four adds, three multiplies
// and two look-ups, one of them for the colour, in a table made again when the
// last knob turns. Only where a crest crosses four LEDs is more than one ridge
// mixed. No divide in the loop, nothing is a float but the knobs, and nothing is
// allocated. The tables are 28 KB of statics.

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
struct Wave { uint32_t q, a; int32_t v, high, steep, hill[3]; };
constexpr Wave WAVE[3] = {  // the three waves that bend the land: length as 2^32 over LEDs, direction from the way up, how fast it moves on in a tick, how high in 256ths of an LED, how steep in 256ths, and how much of it there is with the first knob at the left, in the middle and at the right
  {22605091u, 95443718u, 774690, 4736, 157, {40, 210, 352}},
  {39045157u, 3817748708u, -1162120, 2176, 124, {30, 200, 246}},
  {61356676u, 835132529u, 1355750, 896, 80, {20, 200, 180}},
};
struct Ridge { int32_t over[3], glow[3], run[3], cool, lean, bend[3]; };
constexpr int32_t NX = 17, NY = 33, N = 5, LEAD = 2;
constexpr Ridge RIDGE[N] = {  // front to back, the lead in the middle: how far over it in LEDs, how bright and how far its light runs down in 16ths of an LED, each with the second knob at the left, in the middle and at the right; then how cool its light is, how it slants against the lead and how much of each wave it takes
  {{-110, -54, -42}, {0, 120, 140}, {400, 400, 300}, 400, -20, {230, 180, 60}},
  {{-88, -28, -21}, {0, 235, 235}, {500, 500, 340}, 240, 31, {256, 180, 64}},
  {{0, 0, 0}, {256, 256, 256}, {1200, 760, 500}, 0, 0, {256, 256, 256}},
  {{92, 23, 17}, {0, 190, 190}, {460, 460, 310}, 280, -64, {256, 205, 128}},
  {{120, 44, 33}, {0, 110, 120}, {380, 380, 270}, 440, 26, {230, 180, 60}},
};
constexpr uint32_t PEARL[5] = {0x000000, 0x441828, 0xb4505c, 0xf8a488, 0xffe2c0};
constexpr uint32_t ORCHID[5] = {0x000000, 0x2e0f4c, 0x722e98, 0xaa5ac2, 0xd49ae0};
constexpr uint32_t INDIGO[5] = {0x000000, 0x1c1452, 0x462d98, 0x7054c2, 0xa48ad8};
constexpr uint32_t GOLD[5] = {0x000000, 0x40200c, 0xa85c1c, 0xeca444, 0xffe09c};
constexpr uint32_t CORAL[5] = {0x000000, 0x4c1820, 0xb03840, 0xec7064, 0xffc0a0};
constexpr uint32_t PLUM[5] = {0x000000, 0x361236, 0x7c2f72, 0xb45fa0, 0xdc9ac4};
constexpr uint32_t HONEY[5] = {0x000000, 0x58340c, 0xd48c28, 0xfcc458, 0xffeec0};
constexpr uint32_t SAGE[5] = {0x000000, 0x0c4838, 0x14a080, 0x4cccac, 0xbcf4e0};
constexpr uint32_t TARN[5] = {0x000000, 0x082858, 0x105cb0, 0x3498e8, 0x9cd8f8};
constexpr uint32_t JADE[5] = {0x000000, 0x0c3428, 0x2c8468, 0x78ccac, 0xd8f4e0};
constexpr uint32_t ICE[5] = {0x000000, 0x10303c, 0x3088a0, 0x74ccdc, 0xd4f8f4};
constexpr uint32_t LAKE[5] = {0x000000, 0x121c51, 0x22509e, 0x3c86d2, 0x90ccec};
constexpr const uint32_t* COOL[5][3] = {  // the light's own colours from dark to bright, those it cools through and the last of them, at five places of the last knob
  {PEARL, ORCHID, INDIGO}, {GOLD, CORAL, PLUM}, {HONEY, SAGE, TARN}, {JADE, LAKE, INDIGO}, {ICE, LAKE, INDIGO},
};

float hillsK = 0.0f, ridgesK = 2.0f, turnK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[1281], FALL[257], SWELL[256];
static int32_t INV[768], SHORT[257];
static uint32_t TINT[33][129];
static int32_t DIST[2][N * NX], DOWN[2][N * NX], LIT[2][N * NX];  // two rows of the land, every four LEDs: how far below each crest in 256ths of an LED, how far down its light in 256ths of the way, and how bright it is there
static uint32_t at_[3], sway[3], own[N], part_[N * 3], turn = 0, roam = 0, along = 0, drift = 0;
static int32_t k_[4], want[4], acc = 0, run = 0, rush = 0, hue = -1000;
static bool first = true;
static struct {  // what is the same all over a frame
  int32_t cx, cy;
  uint32_t bx, by, dx[3], dy[3], at[3];
  int32_t hill[3], wx[3], wy[3], on[N], level[N], glow[N], run[N], lean[N], gx[N], gy[N], p[N * 3], q[N * 3], px[N * 3], qx[N * 3], py[N * 3], qy[N * 3];
} F;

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

// One of 129 amounts of light in the colours of a ramp, t 256ths of the way from A to B.
static uint32_t shade(const uint32_t* A, const uint32_t* B, int32_t t, int32_t i) {
  const int32_t n = imin(3, i >> 5), f = (i - n * 32) * 8;
  uint32_t c = 0;
  for (int32_t b = 16; b >= 0; b -= 8) c = (c << 8) | (uint32_t)mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
  return c;
}
static void tint(int32_t k) {  // every colour a ridge can have, from the light's own to the last, dark to bright
  const int32_t t = clip(k * 2 + 482, 0, 1023), c = t >> 8;  // the third set where the knob opens, at 0.06
  for (int32_t i = 0; i <= 128; i++) {
    uint32_t C[3];
    for (int32_t j = 0; j < 3; j++) C[j] = shade(COOL[c][j], COOL[c + 1][j], t & 255, i);
    for (int32_t l = 0; l <= 32; l++) {
      const int32_t n = l > 15 ? 1 : 0, f = (l - n * 16) * 16;
      uint32_t v = 0;
      for (int32_t b = 16; b >= 0; b -= 8) v = (v << 8) | (uint32_t)mix((C[n] >> b) & 255, (C[n + 1] >> b) & 255, f);
      TINT[l][i] = v & 0xf0f0f0u ? v : 0;  // under 16 the panel shows nothing
    }
  }
}
static inline uint32_t look(int32_t w, int32_t l, int32_t cool) {  // the colour w 256ths of the way down a light as bright as l
  return w > 255 ? 0 : TINT[(imin(512, cool + ((w * 435) >> 8)) + 8) >> 4][(l * FALL[w]) >> 9];
}

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  run -= (run + 63) >> 6, rush += (run - rush) >> 4;  // a tap
  for (int32_t i = 0; i < 3; i++) at_[i] += (uint32_t)(WAVE[i].v + rush * (i == 1 ? -36000 : 36000)), sway[i] += 329290u;
  for (int32_t i = 0; i < N; i++) own[i] += 832830u;
  turn += 600440u, roam += 716550u, along += 3700000u, drift += 213010u;
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
    if (i <= 256) SIN[i + 1024] = (int16_t)q;
  }
  for (int32_t i = 0; i < 768; i++) INV[i] = 268435456 / root((i + 256) * 65536);  // 2^20 over the root of 256 to 1023
  for (int32_t i = 0; i <= 256; i++) FALL[256 - i] = (int16_t)(root(i * i * i) >> 4);  // how the light runs out down a slope
  for (int32_t i = 0; i < 256; i++) SWELL[i] = (int16_t)(124 + ((smooth(-4096, 4096, SIN[i * 4]) * 132) >> 8));  // how it comes and goes along a crest
  for (int32_t i = 0; i <= 256; i++) SHORT[i] = 26843546 / (3604 + 15 * i);  // where it is dimmer it runs less far down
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
    for (uint32_t i = 0; i < 3; i++) at_[i] = hash(seed + i), sway[i] = hash(seed + 3 + i);
    for (uint32_t i = 0; i < (uint32_t)N; i++) own[i] = hash(seed + 6 + i);
    turn = hash(seed + 11), roam = hash(seed + 12), along = hash(seed + 13), drift = hash(seed + 14);
    for (uint32_t i = 0; i < (uint32_t)N * 3; i++) part_[i] = hash(seed + 15 + i);
  }
  if (input.btnPressed[0]) run = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline int32_t slope(const int32_t* G, const int32_t* P, const int32_t* Q, int32_t r, const int32_t* sn, const int32_t* cs) {
  P += r * 3, Q += r * 3;
  return G[r] - ((P[0] * cs[0] - Q[0] * sn[0] + P[1] * cs[1] - Q[1] * sn[1] + P[2] * cs[2] - Q[2] * sn[2]) >> 14);
}
static inline int32_t height(int32_t r, int32_t side, const int32_t* sn, const int32_t* cs) {
  const int32_t *p = F.p + r * 3, *q = F.q + r * 3;
  return F.level[r] + ((side * F.lean[r]) >> 8) + ((p[0] * sn[0] + q[0] * cs[0] + p[1] * sn[1] + q[1] * cs[1] + p[2] * sn[2] + q[2] * cs[2]) >> 14);
}
static void land(int32_t j, int32_t* D, int32_t* O, int32_t* L) {  // one row of the land, every four LEDs
  int32_t sn[3], cs[3];
  for (int32_t i = 0; i < NX; i++) {
    const int32_t X = i * 8 - 63, Y = j * 8 - 127, up = (X * F.cx + Y * F.cy) >> 7, side = (Y * F.cx - X * F.cy) >> 7;  // X and Y in half LEDs
    const uint32_t swell = along + (uint32_t)X * F.bx + (uint32_t)Y * F.by;
    for (int32_t w = 0; w < 3; w++) { const uint32_t a = F.at[w] + (uint32_t)X * F.dx[w] + (uint32_t)Y * F.dy[w]; sn[w] = sine(a), cs[w] = cosine(a); }
    const int32_t lead = height(LEAD, side, sn, cs);
    int32_t lx = 0, ly = 0;
    bool got = false;
    for (int32_t r = 0, near = -32768; r < N; r++) if (F.on[r]) {
      const int32_t o = r * NX + i, shadow = clip(-24 - ((near * 32) >> 8), 0, 256);  // of the ridge in front of it
      if (near > 2560) { D[o] = O[o] = L[o] = 0; continue; }  // well behind another here
      int32_t h = r == LEAD ? lead : height(r, side, sn, cs), own = 0;
      if (r != LEAD) {  // no ridge covers the lead or hides behind it, and one that would runs along with it
        const int32_t gap = r < LEAD ? 2560 : 1024, g = (r < LEAD ? lead - h : h - lead) - gap, c = gap + (g > 2048 ? g : g < -2048 ? 0 : ((g + 2048) * (g + 2048)) >> 13);
        h = r < LEAD ? lead - c : lead + c, own = clip((g + 2048) >> 4, 0, 256);
      }
      h -= up;
      if (h < -5120) { D[o] = near = h, O[o] = 0, L[o] = 0; continue; }  // no crest of this ridge comes near
      if (!got) got = true, lx = slope(F.gx, F.px, F.qx, LEAD, sn, cs), ly = slope(F.gy, F.py, F.qy, LEAD, sn, cs);
      int32_t gx = lx, gy = ly;
      if (own) gx = mix(lx, slope(F.gx, F.px, F.qx, r, sn, cs), own), gy = mix(ly, slope(F.gy, F.py, F.qy, r, sn, cs), own);
      const int32_t g = clip(gx * gx + gy * gy, 13272, 4194303), e = (23 - __builtin_clz((uint32_t)g)) >> 1, sw = SWELL[(swell + (uint32_t)r * 1435000000u) >> 24];
      const int32_t d = clip(((h >> 2) * (INV[(g >> (e * 2)) - 256] >> e)) >> 10, -32768, 32767);  // the height over the slope
      D[o] = near = d, L[o] = (((F.glow[r] * sw) >> 8) * shadow) >> 8, O[o] = d < 0 ? 0 : imin(4096, (d * ((SHORT[sw] * F.run[r]) >> 16)) >> 16);
    }
  }
}

static void block(int32_t i, int32_t y0, const int32_t* D0, const int32_t* D1, const int32_t* O0, const int32_t* O1, const int32_t* L0, const int32_t* L1) {  // four by four LEDs
  int32_t r = 0, last = 0;
  bool solid = false;
  for (; r < N; r++) { const int32_t o = r * NX + i; if (F.on[r] && (D0[o] > -160 || D0[o + 1] > -160 || D1[o] > -160 || D1[o + 1] > -160)) break; }  // the first ridge from the front that is over any of them
  if (r == N) return;
  for (last = r; last < N; last++) { const int32_t o = last * NX + i; if (F.on[last] && D0[o] >= 160 && D0[o + 1] >= 160 && D1[o] >= 160 && D1[o + 1] >= 160) { solid = last == r; break; } }  // and the first that is over all of them
  if (solid) {
    const int32_t o = r * NX + i, cool = RIDGE[r].cool;
    if (O0[o] > 255 && O0[o + 1] > 255 && O1[o] > 255 && O1[o + 1] > 255) return;  // its light has run out
    for (int32_t f = 0; f < 4; f++) {
      const int32_t w0 = O0[o] * (4 - f) + O1[o] * f, l0 = L0[o] * (4 - f) + L1[o] * f, dw = O0[o + 1] * (4 - f) + O1[o + 1] * f - w0, dl = L0[o + 1] * (4 - f) + L1[o + 1] * f - l0;
      for (int32_t m = 0, w = w0 * 4, l = l0 * 4; m < 4; m++, w += dw, l += dl) {
        const uint32_t c = look(w >> 4, l >> 4, cool);
        if (c) PFCanvas::setPixel(i * 4 + m, y0 + f, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
      }
    }
    return;
  }
  last = imin(last, N - 1);
  for (int32_t f = 0; f < 4; f++) for (int32_t m = 0; m < 4; m++) {  // a crest crosses them
    const int32_t a = (4 - f) * (4 - m), b = (4 - f) * m, c = f * (4 - m), d = f * m;
    int32_t left = 256, R = 0, G = 0, B = 0;
    for (int32_t n = r; n <= last && left; n++) if (F.on[n]) {
      const int32_t o = n * NX + i, cover = clip(((D0[o] * a + D0[o + 1] * b + D1[o] * c + D1[o + 1] * d + 2560) * 205) >> 12, 0, 256);
      if (!cover) continue;
      const uint32_t v = look((O0[o] * a + O0[o + 1] * b + O1[o] * c + O1[o + 1] * d) >> 4, (L0[o] * a + L0[o + 1] * b + L1[o] * c + L1[o + 1] * d) >> 4, RIDGE[n].cool);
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
  const uint32_t up = 2922963854u - (uint32_t)(k_[2] * 3728270) - (uint32_t)(sine(turn) * 11650);  // the way that is up
  const int32_t cx = cosine(up), cy = sine(up);
  F.cx = cx, F.cy = cy, F.bx = (uint32_t)(-cy * 800), F.by = (uint32_t)(cx * 800);
  for (int32_t i = 0; i < 3; i++) {
    const Wave& w = WAVE[i];
    const uint32_t a = up - w.a - (uint32_t)(sine(sway[i]) * 13107);
    const int32_t c = cosine(a), d = sine(a);
    F.wx[i] = c, F.wy[i] = d, F.dx[i] = (uint32_t)(((int64_t)w.q * c) >> 15), F.dy[i] = (uint32_t)(((int64_t)w.q * d) >> 15), F.at[i] = at_[i];
    F.hill[i] = k_[0] < 0 ? mix(w.hill[1], w.hill[0], -k_[0]) : mix(w.hill[1], w.hill[2], k_[0]);
  }
  const int32_t base = 1536 + ((sine(roam) * 4096) >> 14);
  for (int32_t r = 0; r < N; r++) {
    const Ridge& R = RIDGE[r];
    const int32_t glow = of3(R.glow, k_[1]);
    F.on[r] = glow > 5 ? 1 : 0, F.glow[r] = glow, F.run[r] = 16777216 / of3(R.run, k_[1]);
    F.level[r] = base + of3(R.over, k_[1]) * 256 + ((sine(own[r]) * 1280) >> 14);
    F.lean[r] = r == LEAD ? 0 : R.lean + ((sine(own[r] + turn) * 64) >> 14);
    for (int32_t w = 0; w < 3; w++) {
      const uint32_t a = part_[r * 3 + w] + (uint32_t)(r - LEAD) * drift;
      const int32_t m = (R.bend[w] * F.hill[w]) >> 8;
      const int32_t p = (cosine(a) * m) >> 8, q = (sine(a) * m) >> 8, o = r * 3 + w, st = WAVE[w].steep;
      F.p[o] = (p * WAVE[w].high) >> 14, F.q[o] = (q * WAVE[w].high) >> 14;
      F.px[o] = (((p * st) >> 12) * F.wx[w]) >> 16, F.qx[o] = (((q * st) >> 12) * F.wx[w]) >> 16, F.py[o] = (((p * st) >> 12) * F.wy[w]) >> 16, F.qy[o] = (((q * st) >> 12) * F.wy[w]) >> 16;
    }
    F.gx[r] = (cx + ((cy * F.lean[r]) >> 8)) >> 6, F.gy[r] = (cy - ((cx * F.lean[r]) >> 8)) >> 6;
  }
  land(0, DIST[0], DOWN[0], LIT[0]);
  for (int32_t j = 0; j < NY - 1; j++) {
    const int32_t a = j & 1, b = a ^ 1;
    land(j + 1, DIST[b], DOWN[b], LIT[b]);
    for (int32_t i = 0; i < NX - 1; i++) block(i, j * 4, DIST[a], DIST[b], DOWN[a], DOWN[b], LIT[a], LIT[b]);
  }
  PFCanvas::present();
}
}  // namespace LayOfTheLand
