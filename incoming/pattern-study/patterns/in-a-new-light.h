// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: In a New Light
// Author:  patternflow-lab
// Lineage: Lambert's cosine law on the bulging sides of a square beam, two long lamps of one colour each, painted front to back. Pattern round 729
// Twin:    incoming/pattern-study/patterns/in-a-new-light.js (the JavaScript is the source of truth)
//
// The device's copy of In a New Light, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Thirty times a second every beam is laid out along its length. Once an
// LED, 150 places at most, it takes two sines and two divides to find the edges
// of the beam and the ridge between its two sides. Every sixteen LEDs the light
// is worked out at both rims and the middle of each side that shows, and there
// each lamp takes one square root from a table and one divide. A frame then goes
// row by row from the front beam to the back one, and only over the LEDs that
// the beam can reach. Four LEDs that lie on one side get the light of the first
// and of the one after the last, and a straight line in between. An LED on an
// edge or in a shadow is worked out by itself, with up to six multiplies for the
// light and four for the mix. No divide for an LED, nothing is a float but the
// knobs, and nothing is allocated after setup(). PFMem gives 15 KB for the five
// beams, and the sines, the colours and the rest are 19 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace InANewLight {
const char* NAME = "In a New Light";
const char* const KNOB_LABELS[4] = {"Tilt", "Beams", "Width", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 33333;  // a tick is in microseconds, 30 a second
constexpr int32_t MANY = 5, LONG = 152;  // how many beams at most, and how many places along one, an LED each
constexpr int32_t PART = 16, PARTS = LONG / PART + 2;  // the light is worked out at every sixteenth of those places
constexpr int32_t NEAR_ = 1024, SHADE = 32;  // levels of light either way, and how far the shadow beside a beam reaches, in eighths of an LED
struct Beam { int32_t lies[3][3], ha, hb, sign, side, most; };
constexpr Beam BEAMS[MANY] = {  // from the front to the back, for each beam its middle, across and down in 16ths of an LED, and its slant in 4096ths of a turn, when they all stand, at the opening, and when they all lie; then half its two thicknesses in 256ths of an LED, which way it twists, which side it comes in from, and how much of the light it gets, 256ths
  {{{510, 1010, 1000}, {500, 1040, 416}, {510, 1010, 150}}, 3600, 3600, 1, 0, 205},
  {{{80, 1020, 972}, {30, 1670, 428}, {380, 1570, 118}}, 1100, 1250, 1, 1, 250},
  {{{940, 1000, 1024}, {970, 410, 406}, {640, 450, 178}}, 1250, 1100, -1, -1, 250},
  {{{-90, 1030, 960}, {-200, 1990, 436}, {330, 1930, 100}}, 1150, 1250, -1, 1, 270},
  {{{1110, 990, 1036}, {1200, 90, 399}, {700, 90, 196}}, 1250, 1150, 1, -1, 270},
};
constexpr int32_t ROLL[MANY] = {4320000, -5152000, 3822000, -5810000, 4900000};  // how fast each beam rolls, 4294967296ths of a turn in a tick
constexpr uint32_t FLOW[14] = {2073000, 2710000, 1754000, 2392000, 2233000, 1435000, 1897000, 1631000, 2107000, 1834000, 3188000, 2710000, 2552000, 2392000};  // and the rest: the sway of each beam, its drift up and down, the two lamps along the big beam and across it
constexpr uint32_t HOT[5][5] = {  // what the lower lamp does to a face, from the dark to full light, for five hues
  {0x000000, 0x692410, 0xcf6d28, 0xf3b950, 0xfae79c}, // gold
  {0x000000, 0x611919, 0xc5483b, 0xee8268, 0xf7c6a6}, // coral
  {0x000000, 0x551332, 0xac3a63, 0xe6759f, 0xf6bccd}, // rose
  {0x000000, 0x3f1156, 0x8338a4, 0xc270e0, 0xe6b5f6}, // orchid
  {0x000000, 0x1f0f55, 0x4a2ba9, 0x8156dd, 0xbda0f1}, // violet
};
constexpr uint32_t COLD[5][5] = {  // and the upper one
  {0x000000, 0x2a0e62, 0x6126b7, 0x8f49e5, 0xc595f0}, // violet
  {0x000000, 0x131061, 0x332cb9, 0x585be4, 0x9fa5f0}, // indigo
  {0x000000, 0x0e1b5b, 0x1c40b3, 0x3c77e6, 0x89baf1}, // blue
  {0x000000, 0x062b4f, 0x0d5c94, 0x2396d1, 0x77d3f3}, // azure
  {0x000000, 0x083b43, 0x107979, 0x2ebeae, 0x92efda}, // aqua
};
constexpr int32_t LIFT = 380, POOL = 23000, ROUND = 322122547;  // how far the lamps stand off the beams, 16ths of an LED, how far their light carries, and how far a face bulges to either side, 4294967296ths of a turn
constexpr uint32_t QUARTER = 1073741824u;  // a quarter of a turn

float tiltK = 0.0f, beamsK = 2.0f, widthK = 0.0f, hueK = 0.06f;  // where the Lab opens them

struct Place { int16_t edge, ridge, per[2], glow[2][3]; };  // one place along a beam: its edges and its ridge, one over the width of each face, and the light across them
struct Row { int32_t ca, sa, along, across, reach; };

static int16_t SIN[4096];
static uint16_t DIM[SHADE];  // how much light is left behind a beam, by how far off its edge is, 256ths
static uint16_t ROOT[257];  // 256 times the square root of a number under 257
static uint32_t colour[NEAR_ * 2];
static int32_t glow[PARTS][4][3];
static uint8_t done[PARTS];
static Place* at = nullptr;
static Row row[MANY];
static uint32_t roll[MANY], way[14];
static int32_t k_[4], want[4], push[MANY], spin[MANY], lamps[7], acc = 0, wring = 0, pull = 0, tap = 1000, here_ = 0, hue = -1000;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static int32_t wave(uint32_t w) {  // the sine of so many 4294967296ths of a turn, between the places of the table
  const uint32_t i = w >> 20;
  const int32_t a = SIN[i];
  return a + (((SIN[(i + 1) & 4095] - a) * (int32_t)((w >> 12) & 255)) >> 8);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t far(int32_t v) {  // the square root of 16384 and up
  const int32_t s = ((31 - __builtin_clz((uint32_t)v)) >> 1) * 2 - 6, i = v >> s, a = ROOT[i];
  return ((a + (((ROOT[i + 1] - a) * ((v >> (s - 8)) & 255)) >> 8)) << (s >> 1)) >> 8;
}
static inline uint32_t part(uint32_t c, uint32_t m) { return ((((c & 0xff00ffu) * m) >> 8) & 0xff00ffu) + ((((c & 0xff00u) * m) >> 8) & 0xff00u); }  // m 256ths of a colour

// The colours of the light, t 256ths of the way from hue c to the next: the left lamp's upwards from the middle, the right one's downwards.
static void ramp(int32_t c, int32_t t) {
  for (int32_t i = 0; i < NEAR_; i++) {
    const int32_t u = (i * i * 4) / (i * 2 + 80), v = u < 720 ? u : 720 + (303 * (u - 720)) / (u - 417), n = v >> 8, f = v & 255;  // a soft knee, so that the middle of a pool of light has no rim
    for (int32_t e = 0; e < 2; e++) {
      const uint32_t *A = (e ? COLD : HOT)[c], *B = (e ? COLD : HOT)[c + 1];
      uint32_t o = 0;
      for (int32_t b = 16; b >= 0; b -= 8) o = (o << 8) | (uint32_t)mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      colour[e ? NEAR_ - i : NEAR_ + i] = o;
    }
  }
}

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 2; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  if (tap < 1000) tap++;
  pull -= (pull + 31) >> 5, wring += (pull - wring) >> 3;  // a tap wrings them
  for (int32_t i = 0; i < MANY; i++) {
    if (tap == 1 + i * 5) push[i] = 300;  // a tap gets to one beam after another
    push[i] -= (push[i] + 15) >> 4, spin[i] += (push[i] - spin[i]) >> 2;
    roll[i] += (uint32_t)(ROLL[i] + spin[i] * (i & 1 ? -262144 : 262144));
  }
  for (int32_t i = 0; i < 14; i++) way[i] += FLOW[i];
}

// The light on a place that faces (nx, ny, nz): the left lamp's less the right one's. Places are in 16ths of an LED, and 1024 is a full light.
// The lamps are long ones that lie along the big beam, so what is far off along it (away) counts for half.
static int32_t light(int32_t from, int32_t x, int32_t y, int32_t z, int32_t nx, int32_t ny, int32_t nz) {
  int32_t v = 0;
  for (int32_t e = from; e < 2; e++) {
    const int32_t X = lamps[e * 2] - x, Y = lamps[e * 2 + 1] - y, Z = lamps[4] - z, on = X * nx + Y * ny + Z * nz;
    if (on <= 0) continue;
    const int32_t away = (X * lamps[5] + Y * lamps[6]) >> 12, d2 = imax(16384, X * X + Y * Y + Z * Z - ((away * away) >> 1)), l = on / ((far(d2) * (POOL + (d2 >> 6))) >> 13);
    v += e ? -l : l;
  }
  return v;
}

// The light across one face, which is turned to z and lies deep off the middle of the beam at (cx, cy): at one side, in the middle and at the other, and from those the curve through the three.
static void shine(int32_t from, int32_t* G, uint32_t z, int32_t deep, int32_t half, int32_t cx, int32_t cy, int32_t ca, int32_t sa, int32_t most) {
  const int32_t N = wave(z), M = wave(z + QUARTER);
  int32_t three[3];
  for (int32_t h = -1; h < 2; h++) {
    const uint32_t v = z + (uint32_t)(h * ROUND);
    const int32_t n = wave(v), u = (deep * N + h * half * M) >> 16;
    three[h + 1] = light(from, cx - ((sa * u) >> 12), cy + ((ca * u) >> 12), (deep * M - h * half * N) >> 16, (-sa * n) >> 12, (ca * n) >> 12, wave(v + QUARTER));
  }
  G[0] = (three[0] * most) >> 8, G[1] = ((4 * three[1] - 3 * three[0] - three[2]) * most) >> 8, G[2] = ((three[0] + three[2] - 2 * three[1]) * most) >> 7;
}

// Each beam, laid out along its length: where its two edges and the ridge between its two faces are, and the light across each face.
static void place() {
  const int32_t lie = k_[0], count = k_[1] * 2 - 256, wide = k_[2] < 0 ? mix(256, 90, -k_[2]) : mix(256, 362, k_[2]);
  const int32_t twist = 1800 + wring * 2;  // 1048576ths of a turn for each place
  here_ = imin(MANY, (count + 255) >> 8);
  for (int32_t i = 0; i < here_; i++) {
    const Beam& B = BEAMS[i];
    const int32_t *open = B.lies[1], *to = B.lies[lie < 0 ? 0 : 2], t = lie < 0 ? -lie : lie, m = lie < 0 ? mix(B.most, 220, t) : B.most;
    const int32_t bx = mix(open[0], to[0], t), by = mix(open[1], to[1], t);
    const int32_t sway = i ? wave(way[0]) * 5 + wave(way[i > 2 ? i - 2 : i]) * 3 : wave(way[0]) * 8;
    const uint32_t g = (uint32_t)mix(open[2], to[2], t) * 1048576u + (uint32_t)(sway * mix(180, 90, t) * 32);
    const int32_t ca = wave(g + QUARTER), sa = wave(g);
    const int32_t here = i ? clip(count - i * 256, 0, 256) : 256, off = B.side * ((256 - here) * 5 - ((imax(0, count - 768) * (i > 2 ? 11 : 5)) >> 4));  // a beam that is only partly there is on its way in from the side, and past three they close up
    const int32_t px = bx - ((sa * off) >> 12), py = by + ((wave(way[5 + i]) * 190) >> 12) + ((ca * off) >> 12);
    const int32_t girth = i ? wide : (wide * (k_[1] < 512 ? mix(310, 256, k_[1] - 256) : mix(256, 150, k_[1] - 512))) >> 8, slim = lie < 0 ? mix(256, 200, t) : 256, a = (B.ha * girth * slim) >> 16, b = (B.hb * girth * slim) >> 16;
    if (!i) {  // the lamps go up and down beside the big beam, one on either side, and a stouter beam pushes them away
      const int32_t room = imax(256, girth);
      for (int32_t e = 0; e < 2; e++) {
        const int32_t l = (((e ? 1 : -1) * 440 + ((wave(way[10 + e]) * 320) >> 12)) * (2048 + (abs(sa) >> 1))) >> 12, u = (((e ? -1 : 1) * 380 + ((wave(way[12 + e]) * 130) >> 12)) * room) >> 8;
        lamps[e * 2] = px + ((ca * l - sa * u) >> 12), lamps[e * 2 + 1] = py + ((sa * l + ca * u) >> 12);
      }
      lamps[4] = (LIFT * room) >> 8, lamps[5] = ca, lamps[6] = sa;
    }
    // The places along the beam nearest its beginning and its end that are still on the panel, 16ths of an LED.
    const int32_t mid = ca * px + sa * py, s0 = ((imin(0, ca * 1024) + imin(0, sa * 2032) - mid) >> 12) - 8, s1 = ((imax(0, ca * 1024) + imax(0, sa * 2032) - mid) >> 12) + 8, n = ((s1 - s0) >> 4) + 1;
    const uint32_t start = roll[i] + (uint32_t)(s0 * B.sign) * (uint32_t)twist * 256u, turn = (uint32_t)(B.sign * twist * 4096);
    int32_t reach = 0;
    memset(done, 0, sizeof(done));
    for (int32_t j = 0; j < n; j++) {
      const uint32_t w = start + (uint32_t)j * turn, r = w & (QUARTER - 1u);
      const int32_t q = (int32_t)(w >> 30), m0 = ((q & 1 ? b : a) * wave(r)) >> 12, m1 = ((q & 1 ? a : b) * wave(r + QUARTER)) >> 12, c = j >> 4, z0 = (j & 15) * 16;
      Place& o = at[i * LONG + j];
      o.edge = (int16_t)(m0 + m1), o.ridge = (int16_t)(m0 - m1), reach = imax(reach, m0 + m1);
      for (int32_t e = 0; e < 2; e++) {
        const int32_t f = (4 - q - e) & 3, broad = (e ? m0 : m1) * 2, thin = imin(256, broad >> 1);  // the same face has the same number all along the beam, and one that is nearly edge on is dimmer, or it is a dotted line
        for (int32_t p = c; p < c + 2; p++) if (!(done[p] & (1 << f))) {
          done[p] |= (uint8_t)(1 << f);
          shine(i ? 1 : 0, glow[p][f], start + (uint32_t)(p * PART) * turn + (uint32_t)f * QUARTER, f & 1 ? b : a, f & 1 ? a : b, px + ((ca * (s0 + p * PART * 16)) >> 12), py + ((sa * (s0 + p * PART * 16)) >> 12), ca, sa, m);
        }
        o.per[e] = (int16_t)imin(32767, 2097152 / imax(1, broad));
        for (int32_t h = 0; h < 3; h++) o.glow[e][h] = (int16_t)((mix(glow[c][f][h], glow[c + 1][f][h], z0) * thin) >> 8);
      }
    }
    row[i] = {ca, sa, -mid - s0 * 4096, sa * px - ca * py, reach + 128};
  }
}

void setup() {
  if (!at) at = (Place*)PFMem::alloc(MANY * LONG * sizeof(Place));
  if (!at) return;
  for (int32_t i = 0; i < 2048; i++) {  // Q12, Bhaskara's rational sine
    const int32_t v = i * (2048 - i), q = (int32_t)(((int64_t)v * 65536) / (20971520 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 2048] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 257; i++) for (int32_t b = 4096; b; b >>= 1) if ((ROOT[i] + b) * (ROOT[i] + b) <= i << 16) ROOT[i] = (uint16_t)(ROOT[i] + b);
  for (int32_t i = 0; i < SHADE; i++) { const int32_t u = i * 8; DIM[i] = (uint16_t)(56 + ((200 * ((u * u * (768 - 2 * u)) >> 16)) >> 8)); }
  for (int32_t i = 0; i < MANY; i++) push[i] = 0, spin[i] = 0;
  first = true, acc = 0, wring = 0, pull = 0, tap = 1000, here_ = 0, hue = -1000;
}

void update(float dt, const InputFrame& input) {
  if (!at) return;
  static float* const knob[4] = {&tiltK, &beamsK, &widthK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), i == 1 ? 768 : 256);
  }
  bool moved = first;
  if (first) {
    const uint32_t seed = esp_random();
    first = false;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (uint32_t i = 0; i < 14; i++) way[i] = hash(seed + i);
    for (uint32_t i = 0; i < (uint32_t)MANY; i++) roll[i] = hash(seed + 14 + i);
  }
  if (input.btnPressed[0]) tap = 0, pull = 4000;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step(), moved = true;
  if (moved) place();
}

// The light at u across a place, on the one face or the other, and the colour of that light with so much of the lamps left.
static inline int32_t level(const Place& o, int32_t u, int32_t e) {
  const int16_t* G = o.glow[e];
  const int32_t t = clip(((e ? u + o.edge : u - o.ridge) * o.per[e]) >> 11, 0, 1024);
  return G[0] + ((t * (G[1] + ((t * G[2]) >> 10))) >> 10);
}
static inline uint32_t paint(int32_t v, int32_t lamp) { return colour[NEAR_ + clip((v * lamp) >> 9, 1 - NEAR_, NEAR_ - 1)]; }
// Which face an LED is on, 1 or 2, and its light, if it is on one face alone.
static inline int32_t inside(const Place& o, int32_t u, int32_t& v) {
  const int32_t d = u - o.ridge, e = d < 0;
  if (abs(u) - o.edge > -128 || (d > -128 && d < 128)) return 0;
  v = level(o, u, e);
  return e + 1;
}

void draw() {
  if (!at) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t t = imin(1023, k_[3] * 4);
    ramp(t >> 8, t & 255);
  }
  static uint32_t line[FRAME_W];  // the colours of the row, how much of each LED is still free, and how much light gets there
  static int32_t left[FRAME_W], lamp[FRAME_W];
  for (int32_t y = 0; y < H_; y++) {
    int32_t from[MANY], to[MANY];  // the LEDs of the row that each beam can reach, some of them past the ends of it
    for (int32_t i = 0; i < here_; i++) {
      const Row& q = row[i];
      const int32_t du = q.sa * 16, u0 = y * q.ca * 16 + q.across, r = (q.reach + 1) * 256;
      from[i] = 0, to[i] = W_;
      if (abs(du) > 1024) {
        const int32_t a = (u0 - r) / du, b = (u0 + r) / du;
        from[i] = imin(a, b) - 1, to[i] = imax(a, b) + 2;
      }
    }
    for (int32_t x = 0; x < W_; x++) line[x] = 0, left[x] = 256, lamp[x] = 256;
    for (int32_t i = 0; i < here_; i++) {  // from the front beam to the back one
      const Row& q = row[i];
      int32_t lo = from[i], hi = to[i];
      if (i < here_ - 1) {  // and a little further where its shadow falls on a beam behind it
        const int32_t r = abs(q.sa) > 256 ? (SHADE * 512) / abs(q.sa) + 1 : W_, l0 = lo - r, h0 = hi + r;
        for (int32_t k = i + 1; k < here_; k++) {
          if (from[k] < lo && to[k] > l0) lo = imax(l0, from[k]);
          if (to[k] > hi && from[k] < h0) hi = imin(h0, to[k]);
        }
      }
      lo = imax(0, lo) & ~3, hi = imin(W_, hi);
      if (lo >= hi) continue;
      const int32_t dj = q.ca * 16, du = q.sa * 16;
      const Place* const P = at + i * LONG;
      int32_t jj = y * du + q.along + lo * dj, uu = y * dj + q.across - lo * du, v0 = 0, v1 = 0, f0 = inside(P[jj >> 16], uu >> 8, v0), f1;
      for (int32_t x0 = lo; x0 < hi; x0 += 4, jj += dj * 4, uu -= du * 4, f0 = f1, v0 = v1) {
        f1 = inside(P[(jj + dj * 4) >> 16], (uu - du * 4) >> 8, v1);
        if (f0 && f0 == f1 && left[x0] + left[x0 + 1] + left[x0 + 2] + left[x0 + 3] == 1024) {  // four LEDs on one face, with the light in a straight line between the two ends
          for (int32_t h = 0; h < 4; h++) line[x0 + h] = paint(v0 + (((v1 - v0) * h) >> 2), lamp[x0 + h]), left[x0 + h] = 0;
          continue;
        }
        for (int32_t x = x0, j = jj, w = uu; x < x0 + 4; x++, j += dj, w -= du) {
          if (!left[x]) continue;
          const Place& o = P[j >> 16];
          const int32_t u = w >> 8, past = abs(u) - o.edge;  // how far across it, 256ths of an LED, and how far past its edge
          if (past < 128) {
            const int32_t near = clip(u - o.ridge + 128, 0, 256), cover = imin(256, 128 - past);
            uint32_t c = 0;
            if (near) c = part(paint(level(o, u, 0), lamp[x]), (uint32_t)near);
            if (near < 256) c += part(paint(level(o, u, 1), lamp[x]), (uint32_t)(256 - near));
            line[x] += part(c, (uint32_t)((cover * left[x]) >> 8)), left[x] = (left[x] * (256 - cover)) >> 8;
          }
          if (past < SHADE * 32) lamp[x] = (lamp[x] * DIM[imax(0, past) >> 5]) >> 8;
        }
      }
    }
    for (int32_t x = 0; x < W_; x++) if (line[x] & 0xf0f0f0u) PFCanvas::setPixel(x, y, (uint8_t)(line[x] >> 16), (uint8_t)(line[x] >> 8), (uint8_t)line[x]);  // under 16 the panel shows nothing
  }
  PFCanvas::present();
}
}  // namespace InANewLight
