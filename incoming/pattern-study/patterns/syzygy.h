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
// eight more for each disc that stands between. An LED is six multiplies for
// each disc on its row and then shifts and adds off the four places round it;
// one that an edge crosses has a division. Nothing under the nearest disc is
// worked out at all. The light is 64 KB from PFMem, taken once in setup(), and
// the tables are 24 KB of statics.

#pragma once
#include <Arduino.h>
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
// each disc from the wall out, in 64ths of an LED: its radius, how far off the wall it hangs, and how far it swings across and up
static const int32_t RAD[DISCS] = {1600, 1152, 736, 512, 352}, OFF[DISCS] = {640, 1152, 1536, 1856, 2112};
static const int32_t SX[DISCS] = {-576, 704, 1280, 1088, 1344}, SY[DISCS] = {-1216, 1664, 2304, 1920, 2816};
// seconds to a turn: going round, swaying as it goes, how wide, how tall, which way it leans, how much. The first two go round on
// one clock, on opposite sides, so the first keeps its own two for where the middle of it all drifts.
static const int32_t TURN[DISCS * CLOCKS] = {127, 97, 118, 67, 71, 83, -173, 61, -101, 79, -59, 73, 113, -53, 91, -67, 53, 61, -89, 47, 79, 59, -47, 53, 71, -43, -71, 51, 43, 47};
// the light of each lamp, from where it is lost to the lamp itself, and where each of the six stands, 1024ths of it
constexpr int32_t LAMPS = 3;
static const uint32_t LAMP[LAMPS][6] = {{0x000000, 0x120814, 0x482840, 0xa87470, 0xf4c4a0, 0xfff2e0}, {0x000000, 0x240a02, 0x7c2c08, 0xdc6010, 0xffa848, 0xffe6b8}, {0x000000, 0x000c20, 0x063866, 0x1478c0, 0x58b8f0, 0xd8f4ff}};
static const int32_t STOP[6] = {20, 60, 130, 230, 350, 512};

float apartK = 0.0f, discsK = 2.0f, liftK = 0.0f, tiltK = 0.06f;  // where the Lab opens them

constexpr int32_t QN = 193, HN = 33;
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

struct Disc {
  int32_t x, y, r, z, gx, gy;                 // where it is, 64ths of an LED, and how much farther off it is for every LED across and up, Q12
  int32_t most, far, under, iq, ih;           // how far its rim rises and dips; past this its light is lost, inside this nothing behind it is seen; and to the steps of the table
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
  const int32_t apart = k[0] < 0 ? 256 + ((k[0] * 192) >> 8) : 256 + ((k[0] * 90) >> 8), lift = 256 + ((k[2] * (k[2] < 0 ? 150 : 330)) >> 8);
  const int32_t tilt = 1900 + ((k[3] * (k[3] < 0 ? 1900 : 3200)) >> 8), loose = 256 - ((line * 13) >> 12), out = (apart * loose) >> 8;
  const int32_t mx = wave(0, 320), my = wave(1, 704);
  for (n = 0; n < DISCS; n++) {
    const int32_t i = n, r = (RAD[i] * clip(k[1] - (i - 1) * 256, 0, 256)) >> 8;
    if (r < 96) break;
    const int32_t o = (i ? i : 1) * CLOCKS, at = (int32_t)(ph[o] >> 16) + wave(o + 1, 7000), p = i * CLOCKS, way = (int32_t)(ph[p + 4] >> 16) + wave(o + 1, 9000);
    const int32_t x = mx + ((cos16(at) * (SX[i] + wave(o + 2, SX[i] >> 2))) >> 14), y = my + ((sin16(at) * (SY[i] + wave(o + 3, SY[i] >> 2))) >> 14);
    const int32_t lean = (((tilt * (9000 + wave(p + 5, 7000))) >> 14) * loose) >> 8, gx = (cos16(way) * lean) >> 14, gy = (sin16(way) * lean) >> 14;
    const int32_t g2 = gx * gx + gy * gy, r2 = (r * r) >> 8;
    Disc& d = D[i];
    d.x = 2048 + ((x * out) >> 8), d.y = 4096 + ((y * out) >> 8), d.r = r, d.z = (OFF[i] * lift) >> 8, d.gx = gx, d.gy = gy;
    d.most = (r * root(g2)) / root(16777216 + g2);
    d.far = 12 * r2, d.under = r > NEAR_ ? ((r - NEAR_) * (r - NEAR_)) >> 8 : 0;
    d.iq = 1048576 / r2, d.ih = 524288 / r;
  }
}

// The light on the wall (on is -1) or on the face of a disc: each lamp in front of it, less what the discs between keep off
static void lay(int32_t on) {
  static const Disc WALL = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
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
  int32_t Q[DISCS], Z[DISCS];
  for (int32_t gy = y0; gy <= y1; gy++) {
    const int32_t Y = gy * 128;
    for (int32_t gx = x0; gx <= x1; gx++) {
      const int32_t X = gx * 128, at = gy * GW + gx;
      uint32_t c = 0, g = 0;
      bool hid = false;
      for (int32_t i = on + 1; i < n && !hid; i++) {
        const Disc& d = D[i];
        const int32_t dx = X - d.x, dy = Y - d.y, dz = (dx * d.gx + dy * d.gy) >> 12;
        Q[i] = (dx * dx + dy * dy + dz * dz) >> 8, Z[i] = dz;
        hid = Q[i] < d.under;
      }
      if (!hid) {
        const int32_t base = f.z + clip(((X - f.x) * f.gx + (Y - f.y) * f.gy) >> 12, -f.most, f.most);
        for (int32_t i = on + 1; i < n; i++) {
          const Disc& d = D[i];
          if (Q[i] >= d.far) continue;
          const int32_t q = (Q[i] * d.iq) >> 8, h = imin(8191, (clip(d.z + clip(Z[i], -d.most, d.most) - base, CLOSE, 16384) * d.ih) >> 8);
          const int32_t u = q & 255, w = h & 255;
          const int16_t* l = LAY + (h >> 8) * QN + (q >> 8);
          int32_t v = (((l[0] * (256 - u) + l[1] * u) >> 8) * (256 - w) + ((l[QN] * (256 - u) + l[QN + 1] * u) >> 8) * w) >> 8;
          for (int32_t j = on + 1; j < i; j++) {
            const Between& e = B[i][j];
            const int32_t ex = ((X * e.u) >> 8) + e.x, ey = ((Y * e.u) >> 8) + e.y, m = (e.r2 - ((ex * ex + ey * ey) >> 6)) >> 4;
            v = (v * (256 - clip(128 + ((clip(m, -e.lim, e.lim) * e.k) >> 12), 0, 256))) >> 8;
          }
          const int32_t t = imin(512, v >> 2), k = i < LAMPS ? i : i - LAMPS;
          c += RB[k][t], g += GR[k][t];
        }
      }
      RBO[at] = c, GRO[at] = g;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (ready()) {
    pose();
    for (int32_t on = -1; on < n - 1; on++) lay(on);
    uint32_t VC[DISCS][GW], VG[DISCS][GW];  // the light on the wall and each face along this row
    int32_t A[DISCS], Z[DISCS], L[DISCS];   // and what each disc on it is worth there, the one nearest first
    for (int32_t y = 0; y < FRAME_H; y++) {
      const int32_t Y = y * 64 + 32, near = ((y >> 1) + (y & 1)) * GW, over = ((y >> 1) + 1 - (y & 1)) * GW;
      int32_t rows = 0;
      for (int32_t i = n - 1; i >= 0; i--) {
        const Disc& d = D[i];
        const int32_t dy = Y - d.y, e = d.r * d.r + 64 * d.r - dy * dy;
        if (e > 0) L[rows] = i, A[rows] = e, Z[rows++] = dy * d.gy;
      }
      for (int32_t j = -1; j < rows; j++) {
        const int32_t i = j < 0 ? 0 : L[j] + 1;
        if (i == n) continue;
        const uint32_t* c = rb + i * GW * GH;
        const uint16_t* g = gr + i * GW * GH;
        for (int32_t x = 0; x < GW; x++) VC[i][x] = 3 * c[near + x] + c[over + x], VG[i][x] = 3 * g[near + x] + g[over + x];
      }
      for (int32_t x = 0; x < FRAME_W; x++) {
        const int32_t X = x * 64 + 32, a = (x >> 1) + (x & 1), b = (x >> 1) + 1 - (x & 1);
        int32_t see = 256;
        uint32_t R = 0, G = 0, U = 0;
        const auto add = [&](int32_t i, uint32_t part) {
          const uint32_t c = 3 * VC[i][a] + VC[i][b];
          R += (c >> 16) * part, U += (c & 65535) * part, G += (3 * VG[i][a] + VG[i][b]) * part;
        };
        // from the front back, until something covers this LED; an edge covers it in part
        for (int32_t j = 0; j < rows && see; j++) {
          const int32_t i = L[j];
          const Disc& d = D[i];
          const int32_t dx = X - d.x, dz = (dx * d.gx + Z[j]) >> 12, e = A[j] - (dx * dx + dz * dz);
          if (e <= 0) continue;
          const int32_t part = e < 128 * d.r ? (see * ((e * 2) / d.r)) >> 8 : see;
          see -= part;
          if (i < n - 1) add(i + 1, part);  // the face of the nearest is black
        }
        if (see) add(0, see);
        int32_t r = R >> 13, g = G >> 13, u = U >> 13;
        const int32_t m = imax(r, imax(g, u));
        if (m < 10) continue;
        if (m > 255) {  // where two lamps add up to more than an LED has, it keeps their colour and the rest goes to white
          const int32_t c = 16711680 / m, o = (imin(255, m - 255) * 220) >> 8;
          r = (r * c) >> 16, g = (g * c) >> 16, u = (u * c) >> 16;
          r += ((255 - r) * o) >> 8, g += ((250 - g) * o) >> 8, u += ((228 - u) * o) >> 8;
        }
        PFCanvas::setPixel(x, y, r, g, u);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Syzygy
