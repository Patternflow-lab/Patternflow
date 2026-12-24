// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Syzygy
// Author:  patternflow-lab
// Lineage: original, pattern round 692; the light under each disc is the irradiance a glowing disc lays on a surface facing it, worked out once into a table, and the discs between take their soft shadows out of it
// Twin:    incoming/pattern-study/patterns/syzygy.js (the JavaScript is the source of truth)
//
// The device's copy of Syzygy, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The light is worked out at every other LED, in
// the corner between four: 2,145 places on the wall, less those under a disc,
// and a few hundred on the face of each disc that has another before it. A
// place is six multiplies for each disc, to know how far it lies from it, then
// for each lamp near enough four looks into a table and six multiplies, and
// eight more for each disc that stands between. The panel goes two LEDs by two:
// five multiplies for each disc on the row tell what the four are on, and then
// each is shifts and adds off the four places round it. Where an edge crosses
// them, each LED has a division. Nothing under the nearest disc is worked out
// at all. The light is 63 KB from PFMem, taken once in setup(), and the tables
// are 24 KB of statics.

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Syzygy {
const char* NAME = "Syzygy";
const char* const KNOB_LABELS[4] = {"Apart", "Discs", "Lift", "Tilt"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t GW = 33, GH = 65;           // the light is worked out at every other LED, in the corner between four
constexpr int32_t DISCS = 5, CLOCKS = 6;      // discs, and clocks to each
constexpr int32_t TICK = 16667;               // microseconds, 60 ticks a second
constexpr int32_t CLOSE = 160, NEAR_ = 256;   // 2.5 and 4 LEDs
// each disc from the wall out, in 64ths of an LED: its radius, how far off the wall it hangs, and how far it swings across and up.
// The first three swing round the middle, the fourth round the second and the fifth round the third.
static const int32_t RAD[DISCS] = {1600, 1152, 736, 512, 352}, OFF[DISCS] = {640, 1216, 1664, 1984, 2240};
static const int32_t SX[DISCS] = {-448, 576, 960, 640, 448}, SY[DISCS] = {-1216, 1664, 2304, 768, 448};
// seconds to a turn: going round, swaying as it goes, how wide, how tall, which way it leans, how much. The first two go round on
// one clock, on opposite sides, so the first keeps its own two for where the middle of it all drifts.
static const int32_t TURN[DISCS * CLOCKS] = {127, 97, 118, 67, 71, 83, -173, 61, -101, 79, -59, 73, 113, -53, 91, -67, 53, 61, -89, 47, 79, 59, -47, 53, 71, -43, -71, 51, 43, 47};
// the light of each lamp, from where it is lost to the lamp itself, and where each of the six stands, 1024ths of it
constexpr int32_t LAMPS = 3;
static const uint32_t LAMP[LAMPS][6] = {{0x000000, 0x120814, 0x482840, 0xa87470, 0xf4c4a0, 0xfff2e0}, {0x000000, 0x240a02, 0x7c2c08, 0xdc6010, 0xffa848, 0xffe6b8}, {0x000000, 0x000c20, 0x063866, 0x1478c0, 0x58b8f0, 0xd8f4ff}};
static const int32_t STOP[6] = {44, 84, 146, 234, 350, 512};

float apartK = 0.0f, discsK = 2.0f, liftK = 0.0f, tiltK = 0.06f;  // where the Lab opens them

constexpr int32_t QN = 193, HN = 33, LOST = 180;  // less light than this is drawn black
static int16_t SIN[1025];                     // Q14, Bhaskara's rational sine
// What a glowing disc lays on a surface that faces it, Q12 of the light at the disc itself. Across by the square of how far out,
// 16ths of the square of its radius, and down by how far off, 8ths of its radius.
static int16_t LAY[QN * HN];
static uint32_t RB[LAMPS][513];               // each lamp's light by how much of it there is, in halves of 255: red and blue
static uint16_t GR[LAMPS][513];               // and green
static uint32_t* rb = nullptr;                // the light on the wall and then on each face, the same way
static uint16_t* gr = nullptr;
static uint32_t ph[DISCS * CLOCKS];
static int32_t k_[4], want[4];
static int32_t acc = 0, line = 0, pull = 0, hold = 0;
static bool fresh = true;
static uint8_t REACH[HN];                     // past which column of the table a lamp hung no farther off than this is lost

struct Disc {
  int32_t x, y, r, z, gx, gy;                 // where it is, 64ths of an LED, and how much farther off it is for every LED across and up, Q12
  int32_t most, under, iq, ih;                // how far its rim rises and dips; inside this nothing behind it is seen; and to the steps of the table
  int32_t whole, clear;                       // two LEDs by two nearer its middle than this are under it, and farther than this clear of it
};
static Disc D[DISCS];
static int32_t n = 0;
struct Between { int32_t u, x, y, r2, k, lim; };  // where the line from a place to a lamp goes through a disc between, and how soft that makes its edge

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t wave(int32_t i, int32_t by) { return (sin16((int32_t)(ph[i] >> 16)) * by) >> 14; }

// Which way round a disc stands. They hurry past where they stand side by side and linger where one is over the other. The third
// keeps about a quarter of a turn from the first two, so when they are side by side it is above them or below.
static int32_t round_(int32_t o) {
  const int32_t a = (int32_t)(ph[o] >> 16) + wave(o + 1, 7000);
  return a + ((sin16(2 * a) * 3000) >> 14);
}

static bool ready() { return rb && gr; }
void setup() {
  if (!rb) rb = (uint32_t*)PFMem::alloc(DISCS * GW * GH * sizeof(uint32_t));
  if (!gr) gr = (uint16_t*)PFMem::alloc(DISCS * GW * GH * sizeof(uint16_t));
  if (!ready()) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), s = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = s, SIN[i + 512] = -s;
  }
  for (int32_t b = 0; b < HN; b++)
    for (int32_t a = 0; a < QN; a++) {
      const int32_t q = a * 64, g = b * b * 16, s = q + g + 1024, d = root((uint32_t)s * (uint32_t)s - 4096u * (uint32_t)q);
      LAY[b * QN + a] = d ? 2048 - ((q + g - 1024) * 2048) / d : 2048;
    }
  for (int32_t b = 0, far = 0; b < HN; b++) {
    for (int32_t a = far; a < QN; a++)
      if (LAY[b * QN + a] >= LOST) far = a + 1;
    REACH[b] = imin(far, QN - 1);
  }
  for (int32_t k = 0; k < LAMPS; k++)
    for (int32_t i = 0; i <= 512; i++) {
      int32_t j = 0;
      while (j < 4 && i > STOP[j + 1]) j++;
      const int32_t f = clip(((i - STOP[j]) * 256) / (STOP[j + 1] - STOP[j]), 0, 256);
      const uint32_t a = LAMP[k][j], b = LAMP[k][j + 1];
      const auto c = [&](int32_t s) { return (((a >> s) & 255) * (uint32_t)(256 - f) + ((b >> s) & 255) * (uint32_t)f) >> 7; };
      RB[k][i] = c(16) << 16 | c(0), GR[k][i] = c(8);
    }
  for (int32_t i = 0; i < DISCS * CLOCKS; i++) ph[i] = esp_random();
  acc = line = pull = hold = 0;
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < DISCS * CLOCKS; i++) ph[i] += (uint32_t)(71582788 / TURN[i]);
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  // the pull into line, a spring that comes to rest without swinging past
  if (hold) hold--;
  pull += ((((hold ? 65536 : 0) - line) * 24) >> 14) - ((pull * 1254) >> 14);
  line += pull;
}
void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &apartK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &discsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &liftK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  want[0] = clip(PFMath::ifloor(apartK * 256.0f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(discsK * 256.0f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(liftK * 256.0f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(tiltK * 256.0f), -256, 256) * 256;
  if (fresh)
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  fresh = false;
  if (input.btnPressed[0]) hold = 330;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static void pose() {
  int32_t k[4];
  for (int32_t i = 0; i < 4; i++) k[i] = (k_[i] + 128) >> 8;
  const int32_t apart = k[0] < 0 ? 256 + ((k[0] * 192) >> 8) : 256 + ((k[0] * 90) >> 8), lift = 256 + ((k[2] * (k[2] < 0 ? 150 : 230)) >> 8), gap = 256 + ((k[2] * (k[2] < 0 ? 150 : 90)) >> 8);
  const int32_t tilt = 1900 + ((k[3] * (k[3] < 0 ? 1200 : 3200)) >> 8), loose = 256 - ((line * 13) >> 12), out = (apart * loose) >> 8;
  const int32_t pair = round_(CLOCKS);
  const int32_t mx = wave(0, 192), my = wave(1, 384);
  int32_t ax[DISCS], ay[DISCS];
  for (n = 0; n < DISCS; n++) {
    const int32_t i = n, r = (RAD[i] * clip(k[1] - (i - 1) * 256, 0, 256)) >> 8;
    if (r < 96) break;
    const int32_t o = (i ? i : 1) * CLOCKS, at = i == 2 ? pair + 16384 + wave(o, 6000) + wave(o + 1, 6000) : round_(o), p = i * CLOCKS, way = (int32_t)(ph[p + 4] >> 16) + wave(o + 1, 9000);
    const int32_t x = (i > 2 ? ax[i - 2] : mx) + ((cos16(at) * (SX[i] + wave(o + 2, SX[i] >> 2))) >> 14), y = (i > 2 ? ay[i - 2] : my) + ((sin16(at) * (SY[i] + wave(o + 3, SY[i] >> 2))) >> 14);
    ax[i] = x, ay[i] = y;
    const int32_t lean = (((tilt * (9000 + wave(p + 5, 7000))) >> 14) * loose) >> 8, gx = (cos16(way) * lean) >> 14, gy = (sin16(way) * lean) >> 14;
    const int32_t g2 = gx * gx + gy * gy, r2 = (r * r) >> 8;
    Disc& d = D[i];
    d.x = 2048 + ((x * out) >> 8), d.y = 4096 + ((y * out) >> 8), d.r = r, d.z = (OFF[0] * lift + (OFF[i] - OFF[0]) * gap) >> 8, d.gx = gx, d.gy = gy;
    const int32_t leg = root(16777216 + g2), half = ((47 * leg) >> 12) + 2, in = root(r * r - 64 * r) - half, past = r + 32 + half;
    d.most = (r * root(g2)) / leg;
    d.under = r > NEAR_ ? ((r - NEAR_) * (r - NEAR_)) >> 8 : 0;
    d.whole = in > 0 ? in * in : 0, d.clear = past * past;
    d.iq = 1048576 / r2, d.ih = 524288 / r;
  }
}

// The light on the wall (on is -1) or on the face of a disc: each lamp in front of it, less what the discs between keep off
static void lay(int32_t on) {
  static const Disc WALL = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
  const Disc& f = on < 0 ? WALL : D[on];
  uint32_t* RBO = rb + (on + 1) * GW * GH;
  uint16_t* GRO = gr + (on + 1) * GW * GH;
  const int32_t x0 = on < 0 ? 0 : clip((f.x - f.r - 32) >> 7, 0, GW - 1), x1 = on < 0 ? GW - 1 : clip(((f.x + f.r + 32) >> 7) + 1, 0, GW - 1);
  const int32_t y0 = on < 0 ? 0 : clip((f.y - f.r - 32) >> 7, 0, GH - 1), y1 = on < 0 ? GH - 1 : clip(((f.y + f.r + 32) >> 7) + 1, 0, GH - 1);
  Between B[DISCS][DISCS];
  for (int32_t i = on + 1; i < n; i++)
    for (int32_t j = on + 1; j < i; j++) {
      const Disc &d = D[i], &e = D[j];
      const int32_t u = clip(((e.z - f.z) * 256) / (d.z - f.z), 0, 256), k = 4194304 / ((e.r * (((d.r * u) >> 8) + 64)) >> 6);
      B[i][j] = {256 - u, ((d.x * u) >> 8) - e.x, ((d.y * u) >> 8) - e.y, (e.r * e.r) >> 6, k, 540672 / k + 1};
    }
  // how far each lamp reaches at the most it can hang off this surface, and those that reach a row, the nearest disc first
  struct Row { int32_t i, x, gx, dy2, dzy, under, far, q, z; };
  Row R[DISCS];
  int32_t far[DISCS];
  for (int32_t i = on + 1; i < n; i++) {
    const int32_t h = imin(8191, (clip(D[i].z + D[i].most - f.z + f.most, CLOSE, 16384) * D[i].ih) >> 8);
    far[i] = (REACH[(h >> 8) + 1] * ((D[i].r * D[i].r) >> 8) >> 4) + 1;
  }
  for (int32_t gy = y0; gy <= y1; gy++) {
    const int32_t Y = gy * 128, by = (Y - f.y) * f.gy;
    // from the first place on the row that a lamp reaches to the last, and on a face no farther than its rim
    int32_t from = GW, to = -1;
    Row* end = R;
    for (int32_t i = n - 1; i > on; i--) {
      const Disc& d = D[i];
      const int32_t dy = Y - d.y, t = far[i] * 256 - dy * dy;
      if (t <= 0) continue;
      const int32_t w = root(t) + 1;
      from = imin(from, (d.x - w) >> 7), to = imax(to, ((d.x + w) >> 7) + 1);
      *end++ = {i, -d.x, d.gx, dy * dy, dy * d.gy, d.under, far[i], 0, 0};
    }
    from = clip(from, x0, GW), to = clip(to, -1, x1);
    memset(RBO + gy * GW + x0, 0, (x1 - x0 + 1) * sizeof(uint32_t)), memset(GRO + gy * GW + x0, 0, (x1 - x0 + 1) * sizeof(uint16_t));
    if (on >= 0) {
      const int32_t t = (f.r + 168) * (f.r + 168) - (Y - f.y) * (Y - f.y);
      if (t <= 0) continue;
      const int32_t w = root(t) + 1;
      from = imax(from, (f.x - w) >> 7), to = imin(to, ((f.x + w) >> 7) + 1);
    }
    uint32_t* oc = RBO + gy * GW + from;
    uint16_t* og = GRO + gy * GW + from;
    for (int32_t gx = from; gx <= to; gx++) {
      uint32_t c = 0, g = 0;
      const int32_t X = gx * 128;
      bool hid = false, lit = false;
      for (Row* w = R; w != end; w++) {
        const int32_t dx = X + w->x, near = dx * dx + w->dy2;
        w->q = near >> 8;
        if (w->q >= w->far) continue;
        const int32_t dz = (dx * w->gx + w->dzy) >> 12, q = (near + dz * dz) >> 8;
        if (q < w->under) { hid = true; break; }
        w->q = q, w->z = dz, lit |= q < w->far;
      }
      if (lit && !hid) {
        const int32_t base = f.z + clip(((X - f.x) * f.gx + by) >> 12, -f.most, f.most);
        for (const Row* a = R; a != end; a++) {
          if (a->q >= a->far) continue;
          const int32_t i = a->i;
          const Disc& d = D[i];
          const int32_t q = (a->q * d.iq) >> 8, h = imin(8191, (clip(d.z + clip(a->z, -d.most, d.most) - base, CLOSE, 16384) * d.ih) >> 8);
          const int32_t u = q & 255, w = h & 255;
          const int16_t* l = LAY + (h >> 8) * QN + (q >> 8);
          int32_t v = (((l[0] * 256 + (l[1] - l[0]) * u) >> 8) * (256 - w) + ((l[QN] * 256 + (l[QN + 1] - l[QN]) * u) >> 8) * w) >> 8;
          for (int32_t j = on + 1; j < i && v >= LOST; j++) {
            const Between& e = B[i][j];
            const int32_t ex = ((X * e.u) >> 8) + e.x, ey = ((Y * e.u) >> 8) + e.y, m = (e.r2 - ((ex * ex + ey * ey) >> 6)) >> 4;
            if (m <= -e.lim) continue;  // well clear of it
            v = m >= e.lim ? 0 : (v * (256 - clip(128 + ((m * e.k) >> 12), 0, 256))) >> 8;
          }
          if (v < LOST) continue;
          const int32_t t = imin(512, v >> 2), k = i < LAMPS ? i : i - LAMPS;
          c += RB[k][t], g += GR[k][t];
        }
      }
      *oc++ = c, *og++ = g;
    }
  }
}

// one LED: its light in 32nds, and black if there is next to none
static inline __attribute__((always_inline)) void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t u) {
  const int32_t m = imax(r, imax(g, u));
  if (m < 10) return;
  if (m > 255) {  // where two lamps add up to more than an LED has, it keeps their colour and the rest goes to white
    const int32_t c = 16711680 / m, o = (imin(255, m - 255) * 220) >> 8;
    r = (r * c) >> 16, g = (g * c) >> 16, u = (u * c) >> 16;
    r += ((255 - r) * o) >> 8, g += ((250 - g) * o) >> 8, u += ((228 - u) * o) >> 8;
  }
  PFCanvas::setPixel(x, y, r, g, u);
}
// two LEDs by two that the edge of a disc crosses: each from the front back, until something covers it, and an edge covers it in part
static void edge(int32_t cx, int32_t cy, const int32_t* on, int32_t many) {
  const int32_t at = cy * GW + cx;
  for (int32_t l = 0; l < 4; l++) {
    const int32_t x = 2 * cx + (l & 1), y = 2 * cy + (l >> 1), X = x * 64 + 32, Y = y * 64 + 32;
    const int32_t a = at + (l & 1) + (l >> 1) * GW, b = at + (~l & 1) + (l >> 1) * GW, c = at + (l & 1) + (1 - (l >> 1)) * GW, e = at + (~l & 1) + (1 - (l >> 1)) * GW;
    int32_t see = 256;
    uint32_t R = 0, G = 0, U = 0;
    for (int32_t j = 0; j <= many && see; j++) {
      const int32_t i = j < many ? on[j] : -1;
      int32_t part = see;
      if (i >= 0) {
        const Disc& d = D[i];
        const int32_t dx = X - d.x, dy = Y - d.y, dz = (dx * d.gx + dy * d.gy) >> 12, in = d.r * d.r - (dx * dx + dy * dy + dz * dz) + 64 * d.r;
        if (in <= 0) continue;
        if (in < 128 * d.r) part = (see * ((in * 2) / d.r)) >> 8;
      }
      see -= part;
      if (i == n - 1) continue;  // the face of the nearest is black
      const uint32_t* p = rb + (i + 1) * GW * GH;
      const uint16_t* q = gr + (i + 1) * GW * GH;
      const uint32_t v = 9 * p[a] + 3 * (p[b] + p[c]) + p[e];
      R += (v >> 16) * part, U += (v & 65535) * part, G += (9 * q[a] + 3 * (q[b] + q[c]) + q[e]) * part;
    }
    put(x, y, R >> 13, G >> 13, U >> 13);
  }
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (ready()) {
    pose();
    for (int32_t on = -1; on < n - 1; on++) lay(on);
    int32_t on[DISCS], L[DISCS], dy2[DISCS], dzy[DISCS];  // the discs on a row and those whose edge is near, the nearest first
    for (int32_t cy = 0; cy < GH - 1; cy++) {
      const int32_t Y = cy * 128 + 64, y = 2 * cy;
      int32_t rows = 0;
      for (int32_t i = n - 1; i >= 0; i--) {
        const int32_t dy = Y - D[i].y;
        if (dy * dy < D[i].clear) L[rows] = i, dy2[rows] = dy * dy, dzy[rows++] = dy * D[i].gy;
      }
      for (int32_t cx = 0; cx < GW - 1; cx++) {
        const int32_t X = cx * 128 + 64;
        int32_t edges = 0, under = -1;
        for (int32_t j = 0; j < rows; j++) {
          const Disc& d = D[L[j]];
          const int32_t dx = X - d.x, far = dx * dx + dy2[j];
          if (far >= d.clear) continue;
          const int32_t dz = (dx * d.gx + dzy[j]) >> 12, q = far + dz * dz;
          if (q >= d.clear) continue;
          if (q < d.whole) { under = L[j]; break; }
          on[edges++] = L[j];
        }
        if (edges) {
          if (under >= 0) on[edges++] = under;
          edge(cx, cy, on, edges);
          continue;
        }
        if (under == n - 1) continue;
        // all four on one surface: nine, three, three and one sixteenths of the four places round each
        const int32_t o = (under + 1) * GW * GH + cy * GW + cx, x = 2 * cx;
        const uint32_t *p = rb + o, a = p[0], b = p[1], c = p[GW], d = p[GW + 1];
        const uint16_t* q = gr + o;
        const uint32_t e = q[0], f = q[1], g = q[GW], h = q[GW + 1];
        if (!(a | b | c | d | e | f | g | h)) continue;
        const uint32_t bc = 3 * (b + c), ad = 3 * (a + d), fg = 3 * (f + g), eh = 3 * (e + h);
        const auto four = [&](int32_t X, int32_t Y, uint32_t v, uint32_t w) { put(X, Y, v >> 21, w >> 5, (v & 65535) >> 5); };
        four(x, y, 9 * a + bc + d, 9 * e + fg + h), four(x + 1, y, 9 * b + ad + c, 9 * f + eh + g);
        four(x, y + 1, 9 * c + ad + b, 9 * g + eh + f), four(x + 1, y + 1, 9 * d + bc + a, 9 * h + fg + e);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Syzygy
