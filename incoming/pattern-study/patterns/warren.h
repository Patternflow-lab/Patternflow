// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Warren
// Author:  patternflow-lab
// Lineage: original, pattern round 697; sphere tracing (John C. Hart, 1996) of the gyroid (Alan Schoen, 1970) and the P surface (Hermann Schwarz, 1865), with the stripes laid on as a phase of where the ray lands
// Twin:    incoming/pattern-study/patterns/warren.js (the JavaScript is the source of truth)
//
// The device's copy of Warren, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. One thick ray to eight LEDs each way, 128
// of them, finds how far the air is clear. From there a thin ray goes to
// every other corner of the squares of four LEDs, 281 of them, and the
// corners between are read between those where the wall is smooth. Where a
// wall ends inside a square it is cut in four, and up to five more rays go
// out. About 630 rays leave in a frame at the opening. They go in lists of
// 128, all of them a step at a time, and a step is six reads of the sine
// table and seven multiplies, or eight on the way from one maze to another.
// Where one lands a division carries it on to the wall, and a reciprocal
// from a table says how squarely the wall faces the eye. The LEDs read
// their distance, light and paint between the nodes round them, and along
// the rim of a hole they look at three depths to see which side of it they
// are on. The light is a table of 9 by 128 colours, and dark LEDs are not
// drawn. The lens is worked out anew only while K4 turns. A tick moves
// eight clocks and four knobs. PFMem gives 70 KB for the nodes and the
// lists. No libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Warren {
const char* NAME = "Warren";
const char* const KNOB_LABELS[4] = {"Maze", "Open", "Paint", "Lens"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t CX = 17, CY = 33, CORNERS = CX * CY;  // the corners of squares of four LEDs each way
constexpr int32_t NX = 33, NY = 65, NODES = NX * NY;    // and, where a wall ends or bends away in one of those, a node to every second LED
constexpr int32_t BX = 8, BY = 16;                      // and first of all one thick ray to eight LEDs each way, to find where the thin ones may start
constexpr int32_t TICK = 16667;                       // microseconds, 60 ticks a second
constexpr int32_t CLOCKS = 8;
constexpr int32_t LIGHTS = 128, PAINTS = 9;
constexpr int32_t FAR = 74000;  // the rays go no further than this, 65536 to a turn of the maze
// how fast each clock runs, 2^32 to a turn
static const uint32_t RATE[CLOCKS] = {2100000, 3700000, 6030000, 4230000, 1130000, 2570000, 1630000, 890000};
// from far to near: the painted stripe, and the wall between
static const uint32_t PAINT[2][5] = {
    {0x100604, 0x7a2c08, 0xc87c14, 0xf4bc64, 0xfae4cc},
    {0x000000, 0x000000, 0x000000, 0x021c32, 0x084a78},
};

float mazeK = 0.0f, openK = 2.0f, paintK = 0.0f, lensK = 0.06f;  // where the Lab opens them

struct Turn {
  int16_t s, c;
};
static Turn TURN[1024];      // the sine and the cosine of one place side by side, for the rays
static int16_t SIN[1280];    // Q14, Bhaskara's rational sine, a turn and a quarter
static uint16_t OVER[1024];  // one over 1024 + i
// One over how fast the paint turns, 32 to a step, and no sharper than a landing is sure. Where the stripes come too close for the LEDs they run into one.
static uint8_t PER[1024];
static uint16_t FOG[128];    // Q8, how much of the light comes back from there, 1024 to a step where it is thickest
static uint16_t FACE[257];   // how light a wall is by the square of how squarely it faces the lamp
static uint32_t COL[PAINTS * LIGHTS];

struct Look {
  int16_t x, y, z;
};
struct Node {
  int32_t s, a, b, l;  // how far it sees, two phases of the paint, and how light it is there
};
struct Ray {
  uint32_t dx, dy, dz;  // the way it goes, Q16
  int32_t s, g, at;
};
constexpr int32_t BATCH = 128;
static Ray R[BATCH + 2];  // the rays that are on their way
static uint8_t GO[BATCH];
static int32_t many = 0, big = 0, cut = 0;
struct Lists {
  uint32_t flat[512], striped[512];
  uint16_t big[512], cut[512], plain[2048], edge[2048];
};
static Lists* L = nullptr;
static Look* AT = nullptr;       // where each corner looks before the head turns, Q12
static Look* D = nullptr;        // and after, and the nodes between them
static Node* N = nullptr;
static uint8_t* SENT = nullptr;   // which of the nodes between have their ray
static int32_t* PART = nullptr;   // one over how far a corner is from the middle of the panel
static int16_t* REACH = nullptr;  // and how far, 16ths of an LED
static uint32_t ph[CLOCKS];
static int32_t k_[4], want[4], lens_ = -1, z_ = 0, slide_ = 0, blow = 0, acc = 0;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t cos16(int32_t a) { return SIN[((a >> 6) & 1023) + 256]; }
// the sine read between two steps of the table, for the lens and the head
static inline int32_t fine(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static int32_t swing(int32_t i, int32_t by) { return (fine((int32_t)(ph[i] >> 16)) * by) >> 14; }
// the root of n, bit by bit
static int32_t root(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}

void setup() {
  if (!AT) AT = (Look*)PFMem::alloc(CORNERS * sizeof(Look));
  if (!D) D = (Look*)PFMem::alloc(NODES * sizeof(Look));
  if (!N) N = (Node*)PFMem::alloc(NODES * sizeof(Node));
  if (!SENT) SENT = (uint8_t*)PFMem::alloc(NODES);
  if (!L) L = (Lists*)PFMem::alloc(sizeof(Lists));
  if (!PART) PART = (int32_t*)PFMem::alloc(CORNERS * sizeof(int32_t));
  if (!REACH) REACH = (int16_t*)PFMem::alloc(CORNERS * sizeof(int16_t));
  for (int32_t i = 0; i < 1280; i++) {
    const int32_t h = i & 511, v = h * (512 - h), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = i & 512 ? -q : q;
  }
  for (int32_t i = 0; i < 1024; i++) TURN[i] = {SIN[i], SIN[i + 256]};
  for (int32_t i = 0; i < 1024; i++) OVER[i] = 33554432 / (1024 + i), PER[i] = (imin(180, 130000 / (32 * i + 16)) * clip(1008 - i, 0, 256)) >> 8;
  for (int32_t i = 0, v = 128 * 65536; i < 128; i++) FOG[i] = imin(256, v >> 14), v -= v / 51;
  for (int32_t i = 0; i <= 256; i++) FACE[i] = 6 + (((root(i * 256) * 3 + i) * 250) >> 10);
  for (int32_t j = 0, n = 0; j < CY; j++)
    for (int32_t i = 0; i < CX; i++, n++) {
      const int32_t x = i * 64 - 504, y = j * 64 - 1016;
      REACH[n] = root(x * x + y * y);
      PART[n] = 1048576 / REACH[n];
    }
  // what a panel would not show is left out
  for (int32_t l = 0; l < LIGHTS; l++) {
    const int32_t k = imin(3, l >> 5), f = l - 32 * k;
    for (int32_t p = 0; p < PAINTS; p++) {
      uint32_t c = 0;
      int32_t most = 0;
      for (int32_t s = 16; s >= 0; s -= 8) {
        int32_t of[2];
        for (int32_t w = 0; w < 2; w++) {
          const int32_t a = (PAINT[w][k] >> s) & 255, b = (PAINT[w][k + 1] >> s) & 255;
          of[w] = a * 32 + (b - a) * f;
        }
        const int32_t v = (of[0] * p + of[1] * (PAINTS - 1 - p)) >> 8;
        c |= (uint32_t)v << s;
        most = imax(most, v);
      }
      COL[p * LIGHTS + l] = most < 16 ? 0 : c;
    }
  }
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] = esp_random();
  z_ = (int32_t)(esp_random() >> 8);
  lens_ = -1, slide_ = blow = acc = 0;
  fresh = true;
}

// How often the paint turns in a turn of the maze, Q8, across the way ahead and along it. Planets take more stripes, and in the canyon
// the stripes run nearly along the way. A narrow burrow takes four times as many, or two through a wide lens, and diamonds are half as big.
static int32_t extra() { return (imax(0, (k_[1] >> 7) - 1024) * (384 - (imax(0, k_[3]) >> 8))) >> 8; }
// And it swings about that by itself, so the stripes swell and lean over the minutes.
static int32_t tight() { return 580 + (imax(0, k_[0]) >> 8) + extra() + (imax(0, k_[2]) >> 7) + swing(5, 250); }
static int32_t lane() { return 580 + (k_[0] > 0 ? k_[0] >> 8 : (k_[0] * 360) >> 16) + extra() + (imax(0, k_[2]) >> 7) + swing(6, 250); }

static void step() {
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] += RATE[i];
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  blow -= (blow + 63) >> 6;
  const int32_t go = 4300 + (blow >> 2);  // 16ths
  z_ = (z_ + go) & 0xfffff;
  slide_ = (slide_ + 300 + (((go >> 4) * lane()) >> 8)) & 0xffff;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &openK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &paintK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lensK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(mazeK * 256.0f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(openK * 256.0f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(paintK * 256.0f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(lensK * 256.0f), -256, 256) * 256;
  if (fresh)
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  fresh = false;
  if (input.btnPressed[0]) blow = 60000;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// the maze: a mix of the gyroid and one other surface, solid where the sum is over a height
static int32_t GY = 256, PL = 0, CA = 0, high = 0, zed = 0, slide = 0, lines = 512, along = 512, clear_ = 256, bare = 0, dim = 28, pace = 11;
enum { BURROW, PLANETS, CANYON, PARTING, FOLDING };  // the last two are on the way from the burrow to the planets and to the canyon
template <int M>
static inline int32_t deep(const Ray& r, uint32_t s, uint32_t z) {
  const Turn a = TURN[(r.dx * s) >> 22], b = TURN[(r.dy * s) >> 22], c = TURN[(r.dz * s + z) >> 22];
  if (M == BURROW) return ((b.s * c.c + c.s * a.s - a.c * b.c) >> 14) - high;
  if (M == PLANETS) return c.c - a.c - b.c - high;
  if (M == CANYON) return ((b.c * c.c) >> 17) - ((a.c * 3) >> 1) - high;
  const int32_t g = (b.s * c.c + c.s * a.s - a.c * b.c) >> 14;
  if (M == PARTING) return g + (((c.c - a.c - b.c - g) * PL) >> 8) - high;
  return g + (((((b.c * c.c) >> 17) - ((a.c * 3) >> 1) - g) * CA) >> 8) - high;
}
// All the rays go on together, a step at a time, until each is at a wall or past its end. A step is eleven sixteenths of
// what the sum lacks, and seven in the web, whose struts are thin. One that went too far into a wall comes back.
template <int M>
static void march() {
  const uint32_t z = (uint32_t)zed << 16;
  const int32_t by = pace;
  int32_t left = many;
  for (int32_t i = 0; i < left; i++) GO[i] = i;
  for (int32_t t = 0; left && t < 24; t++) {
    int32_t m = 0;
    for (int32_t i = 0; i < left; i++) {
      const int32_t k = GO[i];
      Ray& r = R[k];
      const int32_t s = r.s, g = deep<M>(r, s, z), on = (((g + 600) | (1500 - g)) & (s - FAR)) >> 31;
      GO[m] = k;
      m -= on;
      r.s = s + ((((-g * by) >> 4) + 60) & on);
      r.g = g;
    }
    left = m;
  }
}
// where it landed: how light it is there and what is painted there
template <int M>
static inline Node land(const Ray& r) {
  const int32_t dx = (int32_t)r.dx >> 4, dy = (int32_t)r.dy >> 4, dz = (int32_t)r.dz >> 4;
  int32_t s = r.s, X = (dx * s) >> 12, Y = (dy * s) >> 12, Z = (dz * s) >> 12, l = 0;
  if (s < FAR) {
    const int32_t zz = zed + Z;
    const int16_t *A = SIN + ((X >> 6) & 1023), *B = SIN + ((Y >> 6) & 1023), *C = SIN + ((zz >> 6) & 1023);
    const int32_t sx = A[0], sy = B[0], sz = C[0], cx = A[256], cy = B[256], cz = C[256];
    int32_t nx, ny, nz;  // the way the wall faces, Q12
    if (M == PLANETS) nx = sx >> 2, ny = sy >> 2, nz = -(sz >> 2);
    else if (M == CANYON) nx = (sx * 3) >> 3, ny = -((cz * sy) >> 19), nz = -((sz * cy) >> 19);
    else nx = (sx * cy + sz * cx) >> 16, ny = (cx * sy + cy * cz) >> 16, nz = (cz * sx - sy * sz) >> 16;
    if (M == PARTING) nx += (((sx >> 2) - nx) * PL) >> 8, ny += (((sy >> 2) - ny) * PL) >> 8, nz += ((-(sz >> 2) - nz) * PL) >> 8;
    if (M == FOLDING) nx += ((((sx * 3) >> 3) - nx) * CA) >> 8, ny += ((-((cz * sy) >> 19) - ny) * CA) >> 8, nz += ((-((sz * cy) >> 19) - nz) * CA) >> 8;
    // the table left something out, and the wall is a little further on than the ray was carried
    const int32_t to = (nx * dx + ny * dy + nz * dz) >> 12, g = r.g + (((nx * (X & 63) + ny * (Y & 63) + nz * (zz & 63)) * 25) >> 16);
    const int32_t more = to > 200 ? imax(-(s >> 1), (clip(g, -32768, 32768) * -2607) / to) : 0;
    const bool rim = g < -600 && (to <= 200 || more > s >> 2);  // or it slid along it till it was out of steps, and this is its rim
    if (!rim) s += more, X = (dx * s) >> 12, Y = (dy * s) >> 12, Z = (dz * s) >> 12;
    // the square of the cosine between it and the ray, for the lamp is at the eye
    const uint32_t t = to * to, nn = nx * nx + ny * ny + nz * nz + 1;
    const int32_t h = __builtin_clz(nn), face = rim ? 28 : FACE[imin(256, (int32_t)(((t << (h - 1)) >> 20) * OVER[((nn << h) >> 21) & 1023]) >> 17)];
    // and the last of the light fades out where the rays end
    l = (((face * FOG[imin(127, ((s >> 10) * clear_) >> 8)]) >> 8) * clip((FAR - s) >> 6, 0, 255)) >> 8;
  }
  return {s, (((X + Y) * lines + Z * along) >> 8) + slide, ((X - Y) * 5) >> 1, l};
}

static int32_t line(int32_t v, int32_t a, int32_t b, int32_t c) { return v < 512 ? a + (((b - a) * v) >> 9) : b + (((c - b) * (v - 512)) >> 9); }
// where every corner looks: the further from the middle, the further round
static void grind(int32_t lens) {
  if (lens_ == lens) return;
  lens_ = lens;
  for (int32_t j = 0, n = 0; j < CY; j++)
    for (int32_t i = 0; i < CX; i++, n++) {
      const int32_t th = (REACH[n] * lens) >> 8, r = (fine(th) * PART[n]) >> 14;
      AT[n] = {(int16_t)(((i * 64 - 504) * r) >> 8), (int16_t)(((j * 64 - 1016) * r) >> 8), (int16_t)(fine(th + 16384) >> 2)};
    }
}
// the head turns
static void turnHead() {
  const int32_t still = 256 - ((CA * 5) >> 3), roll = (int32_t)(ph[0] >> 16) + swing(1, 6000), yaw = swing(2, (6400 * still) >> 8), nod = swing(3, (7000 * still) >> 8);
  const int32_t cr = fine(roll + 16384), sr = fine(roll), cy = fine(yaw + 16384), sy = fine(yaw), cp = fine(nod + 16384), sp = fine(nod);
  const int32_t crsy = (cr * sy) >> 14, srsy = (sr * sy) >> 14;
  // the maze is stretched a little one way and squeezed the other, and slowly back, so its openings are never twice the same
  const int32_t wide = 256 + swing(4, 50), tall = 512 - wide;
  const int32_t m0 = (((cr * cy) >> 14) * wide) >> 8, m1 = (-((sr * cy) >> 14) * wide) >> 8, m2 = (sy * wide) >> 8;
  const int32_t m3 = (((sr * cp - crsy * sp) >> 14) * tall) >> 8, m4 = (((cr * cp + srsy * sp) >> 14) * tall) >> 8, m5 = (((cy * sp) >> 14) * tall) >> 8;
  const int32_t m6 = (-crsy * cp - sr * sp) >> 14, m7 = (srsy * cp - cr * sp) >> 14, m8 = (cy * cp) >> 14;
  for (int32_t j = 0, k = 0; j < CY; j++)
    for (int32_t i = 0; i < CX; i++, k++) {
      const int32_t a = AT[k].x, b = AT[k].y, c = AT[k].z;
      D[(j * NX + i) * 2] = {(int16_t)((a * m0 + b * m1 + c * m2) >> 14), (int16_t)((a * m3 + b * m4 + c * m5) >> 14), (int16_t)((a * m6 + b * m7 + c * m8) >> 14)};
    }
}
// the thick rays: each goes on while there is room in the air for its whole width, and the thin ones start from there
template <int M>
static void cones(int32_t lens) {
  const int32_t half = (lens * 600) >> 12, by = 140 - (bare >> 3);  // Q12 of a radian
  const uint32_t zz = (uint32_t)zed << 16;
  int32_t left = BX * BY;
  for (int32_t v = 0, k = 0; v < BY; v++)
    for (int32_t u = 0; u < BX; u++, k++) {
      const Look m = D[(v * 4 + 2) * NX + u * 4 + 2];
      R[k] = {(uint32_t)m.x * 16, (uint32_t)m.y * 16, (uint32_t)m.z * 16, 1000, 0, 0}, GO[k] = k;
    }
  for (int32_t t = 0; left && t < 8; t++) {
    int32_t m = 0;
    for (int32_t i = 0; i < left; i++) {
      const int32_t k = GO[i];
      Ray& r = R[k];
      const int32_t z = r.s, room = ((-deep<M>(r, z, zz) * by) >> 8) - ((z * half) >> 12), on = ((699 - room) & (z - FAR)) >> 31;
      GO[m] = k;
      m -= on;
      r.s = z + (room & on);
    }
    left = m;
  }
}
static inline void send(Look d, int32_t s, int32_t at) { R[many] = {(uint32_t)d.x * 16, (uint32_t)d.y * 16, (uint32_t)d.z * 16, s, 0, at}; }
static inline Look halfway(Look a, Look b) { return {(int16_t)((a.x + b.x) >> 1), (int16_t)((a.y + b.y) >> 1), (int16_t)((a.z + b.z) >> 1)}; }
static inline Node mean(const Node& a, const Node& b) { return {(a.s + b.s) >> 1, (a.a + b.a) >> 1, (a.b + b.b) >> 1, (a.l + b.l) >> 1}; }
template <int M>
static void flush() {
  march<M>();
  for (int32_t i = 0; i < many; i++) N[R[i].at] = land<M>(R[i]);
  many = 0;
}
static inline int32_t least(int32_t a, int32_t b, int32_t c, int32_t d) { return imin(imin(a, b), imin(c, d)); }
static inline int32_t most(int32_t a, int32_t b, int32_t c, int32_t d) { return imax(imax(a, b), imax(c, d)); }
// The corners send their rays from there. Every other one does without where the four round it lie on one smooth wall, but not in the web, whose struts are thin.
template <int M>
static void corners(const int32_t* start) {
  for (int32_t j = 0; j < CY; j++)
    for (int32_t i = bare ? 0 : j & 1; i < CX; i += bare ? 1 : 2) {
      const int32_t n = (j * NX + i) * 2;
      send(D[n], start[imin(j >> 1, BY - 1) * BX + imin(i >> 1, BX - 1)], n);
      if (++many == BATCH) flush<M>();
    }
  flush<M>();
  if (bare) return;
  for (int32_t j = 0; j < CY; j++)
    for (int32_t i = 1 - (j & 1); i < CX; i += 2) {
      const int32_t n = (j * NX + i) * 2;
      if (i && j && i < CX - 1 && j < CY - 1) {
        const Node &a = N[n - 2], &b = N[n + 2], &c = N[n - 2 * NX], &d = N[n + 2 * NX];
        const int32_t lo = least(a.s, b.s, c.s, d.s), hi = most(a.s, b.s, c.s, d.s);
        if ((hi - lo < (lo >> 3) + 2500) | ((hi < FAR) & (most(a.l, b.l, c.l, d.l) < dim >> 1))) {
          N[n] = {(a.s + b.s + c.s + d.s) >> 2, (a.a + b.a + c.a + d.a) >> 2, (a.b + b.b + c.b + d.b) >> 2, (a.l + b.l + c.l + d.l) >> 2};
          continue;
        }
      }
      send(D[n], start[imin(j >> 1, BY - 1) * BX + imin(i >> 1, BX - 1)], n);
      if (++many == BATCH) flush<M>();
    }
  flush<M>();
}
template <int M>
static void trace(int32_t lens) {
  int32_t start[BX * BY];
  cones<M>(lens);
  for (int32_t k = 0; k < BX * BY; k++) start[k] = R[k].s;
  corners<M>(start);
  // which squares of four LEDs each way lie on one smooth wall, or in the dark, and which have to be cut in four
  big = cut = 0;
  for (int32_t j = 0; j < CY - 1; j++)
    for (int32_t i = 0; i < CX - 1; i++) {
      const Node *p = N + (j * NX + i) * 2, *q = p + 2 * NX;
      const int32_t lo = least(p[0].s, p[2].s, q[0].s, q[2].s), hi = most(p[0].s, p[2].s, q[0].s, q[2].s), light = most(p[0].l, p[2].l, q[0].l, q[2].l);
      const bool air = lo >= FAR, smooth = (hi - lo < (lo >> 3) + 2500) | (light < dim);
      L->big[big] = L->cut[cut] = j * 16 + i;
      big += smooth & !air, cut += !(smooth | air);
    }
  // four nodes on the sides of those and one in the middle: between two corners at one depth a node is read, and else it sends a ray
  static const uint8_t EA[4] = {0, 0, 2, 2 * NX}, EB[4] = {2, 2 * NX, 2 * NX + 2, 2 * NX + 2}, EM[4] = {1, NX, NX + 2, 2 * NX + 1};
  for (int32_t k = 0; k < cut; k++) {
    const int32_t n = ((L->cut[k] >> 4) * NX + (L->cut[k] & 15)) * 2;
    for (int32_t e = 0; e < 4; e++) {
      const int32_t a = n + EA[e], b = n + EB[e], m = n + EM[e];
      N[m] = mean(N[a], N[b]), D[m] = halfway(D[a], D[b]), SENT[m] = 0;
    }
  }
  for (int32_t k = 0; k < cut; k++) {
    const int32_t n = ((L->cut[k] >> 4) * NX + (L->cut[k] & 15)) * 2, c = n + NX + 1;
    int32_t lowest = 1 << 30;
    for (int32_t e = 0; e < 4; e++) {
      const int32_t a = N[n + EA[e]].s, b = N[n + EB[e]].s, lo = imin(a, b), hi = imax(a, b), m = n + EM[e];
      lowest = imin(lowest, lo);
      send(D[m], lo - (lo >> 3), m);
      many += (hi - lo >= (lo >> 3) + 2500) & (lo < FAR) & !SENT[m];
      SENT[m] = 1;
    }
    D[c] = halfway(D[n], D[n + 2 * NX + 2]);
    send(D[c], lowest - (lowest >> 3), c), many++;
    if (many > BATCH - 5) flush<M>();
  }
  flush<M>();
}

// the paint: how much of each phase, and how much more than half of the wall it takes
static int32_t pa = 256, pb = 0, more_ = 0;
template <bool DOTS>
static inline int32_t level(int32_t a, int32_t b, int32_t per) {
  const int32_t v = (DOTS ? (cos16(a) * pa + cos16(b) * pb) >> 8 : cos16(a)) + more_;
  return clip(((v * per) >> 14) + 4, 0, 8);
}
static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); }
static inline int32_t sharp(int32_t a1, int32_t a2) { return PER[imin(1023, (imax(iabs(a1), iabs(a2)) + (imin(iabs(a1), iabs(a2)) >> 1)) >> 5)]; }
// A square of four LEDs each way with one paint all over: only the light goes from corner to corner.
static inline void flat(int32_t at, const uint32_t* row) {
  const int32_t i = at & 15, j = at >> 4, x = i * 4, y = j * 4;
  const Node *p = N + (j * NX + i) * 2, *q = p + 2 * NX;
  int32_t l0 = p[0].l * 16, l1 = p[2].l * 16;
  const int32_t e0 = (q[0].l - p[0].l) * 4, e1 = (q[2].l - p[2].l) * 4;
  for (int32_t v = y; v < y + 4; v++, l0 += e0, l1 += e1) {
    const int32_t d = (l1 - l0) >> 2;
    put(x, v, row[l0 >> 5]), put(x + 1, v, row[(l0 + d) >> 5]), put(x + 2, v, row[(l0 + 2 * d) >> 5]), put(x + 3, v, row[(l0 + 3 * d) >> 5]);
  }
}
// and one with an edge of the paint across it
template <bool DOTS>
static inline void stripe(int32_t at, int32_t per) {
  const int32_t i = at & 15, j = at >> 4, x = i * 4, y = j * 4;
  const Node &p = N[(j * NX + i) * 2], &q = (&p)[2], &r = (&p)[2 * NX], &w = (&p)[2 * NX + 2];
  int32_t l0 = p.l * 16, l1 = q.l * 16, a0 = p.a * 4, a1 = q.a * 4, b0 = p.b * 4, b1 = q.b * 4;
  const int32_t e0 = (r.l - p.l) * 4, e1 = (w.l - q.l) * 4, f0 = r.a - p.a, f1 = w.a - q.a, g0 = r.b - p.b, g1 = w.b - q.b;
  for (int32_t v = y; v < y + 4; v++, l0 += e0, l1 += e1, a0 += f0, a1 += f1, b0 += g0, b1 += g1) {
    const int32_t d = (l1 - l0) >> 2, da = (a1 - a0) >> 2, db = (b1 - b0) >> 2;
    for (int32_t u = 0; u < 4; u++) put(x + u, v, COL[level<DOTS>((a0 + u * da) >> 2, (b0 + u * db) >> 2, per) * LIGHTS + ((l0 + u * d) >> 5)]);
  }
}
template <bool DOTS>
static inline uint32_t seen(const Node& h, int32_t turn) { return COL[level<DOTS>(h.a, h.b, PER[imin(1023, ((h.s >> 8) * turn) >> 13)]) * LIGHTS + (h.l >> 1)]; }
template <int M, bool DOTS>
static void paint(int32_t lens) {
  const int32_t turn = (lens * 200) >> 6;  // how fast the paint turns from node to node, by how far off the wall is
  int32_t flats = 0, striped = 0, plain = 0, edge = 0;
  for (int32_t k = 0; k < big; k++) {
    const int32_t at = L->big[k];
    const Node *p = N + ((at >> 4) * NX + (at & 15)) * 2, *q = p + 2 * NX;
    const int32_t per = sharp((p[2].a - p[0].a) >> 1, (q[0].a - p[0].a) >> 1);
    bool one = false;
    if (!DOTS) {
      const int32_t v = level<DOTS>(p[0].a, 0, per) + level<DOTS>(p[2].a, 0, per) + level<DOTS>(q[0].a, 0, per) + level<DOTS>(q[2].a, 0, per);
      const int32_t wide = most(p[0].a, p[2].a, q[0].a, q[2].a) - least(p[0].a, p[2].a, q[0].a, q[2].a), row = (v >> 2) * LIGHTS;
      one = (wide < 16384) & ((v == 0) | (v == 32));
      L->flat[flats] = at << 16 | row;
      flats += one & (COL[row + (most(p[0].l, p[2].l, q[0].l, q[2].l) >> 1)] != 0);
    }
    L->striped[striped] = at << 16 | per;
    striped += !one;
  }
  for (int32_t k = 0; k < flats; k++) flat(L->flat[k] >> 16, COL + (L->flat[k] & 0xffff));
  for (int32_t k = 0; k < striped; k++) stripe<DOTS>(L->striped[k] >> 16, L->striped[k] & 0xffff);

  // the squares of two LEDs each way
  for (int32_t k = 0; k < cut; k++)
    for (int32_t e = 0; e < 4; e++) {
      const int32_t i = (L->cut[k] & 15) * 2 + (e & 1), j = (L->cut[k] >> 4) * 2 + (e >> 1);
      const Node *p = N + j * NX + i, *q = p + NX;
      const int32_t lo = least(p[0].s, p[1].s, q[0].s, q[1].s), hi = most(p[0].s, p[1].s, q[0].s, q[1].s);
      const bool air = lo >= FAR, smooth = hi - lo < (lo >> 2) + 1500;
      L->plain[plain] = L->edge[edge] = j * 256 + i;
      plain += smooth & !air, edge += !(smooth | air);
    }
  for (int32_t k = 0; k < plain; k++) {
    const int32_t i = L->plain[k] & 255, j = L->plain[k] >> 8, x = i * 2, y = j * 2;
    const Node &p = N[j * NX + i], &q = (&p)[1], &r = (&p)[NX], &w = (&p)[NX + 1];
    const int32_t per = sharp(q.a - p.a, r.a - p.a);
    put(x, y, COL[level<DOTS>(p.a, p.b, per) * LIGHTS + (p.l >> 1)]);
    put(x + 1, y, COL[level<DOTS>((p.a + q.a) >> 1, (p.b + q.b) >> 1, per) * LIGHTS + ((p.l + q.l) >> 2)]);
    put(x, y + 1, COL[level<DOTS>((p.a + r.a) >> 1, (p.b + r.b) >> 1, per) * LIGHTS + ((p.l + r.l) >> 2)]);
    put(x + 1, y + 1, COL[level<DOTS>((p.a + q.a + r.a + w.a) >> 2, (p.b + q.b + r.b + w.b) >> 2, per) * LIGHTS + ((p.l + q.l + r.l + w.l) >> 3)]);
  }
  // The edge of something with more behind it: these LEDs look for themselves which of the two they see. The near one bends away behind its edge, so
  // they look at three places from its depth on, and at the top of the arc through the three. It is darker there, for it turns its side to the lamp.
  // One that the edge runs through takes half of each.
  const uint32_t z = (uint32_t)zed << 16;
  for (int32_t k = 0; k < edge; k++) {
    const int32_t i = L->edge[k] & 255, j = L->edge[k] >> 8, n = j * NX + i, x = i * 2, y = j * 2;
    const Node& p = N[n];
    put(x, y, seen<DOTS>(p, turn));
    for (int32_t e = 1; e < 4; e++) {
      const int32_t o = n + (e & 1) + (e >> 1) * NX, lo = imin(p.s, N[o].s), hi = imax(p.s, N[o].s);
      if (hi - lo < (lo >> 2) + 1500 || lo >= FAR) {
        put(x + (e & 1), y + (e >> 1), seen<DOTS>(mean(p, N[o]), turn));
        continue;
      }
      const Look d = halfway(D[n], D[o]);
      const Ray h = {(uint32_t)d.x * 16, (uint32_t)d.y * 16, (uint32_t)d.z * 16, 0, 0, 0};
      const int32_t by = lo >> 4, g0 = deep<M>(h, lo, z) >> 4, g1 = deep<M>(h, lo + by, z) >> 4, g2 = deep<M>(h, lo + 2 * by, z) >> 4;
      const int32_t bend = 2 * g1 - g0 - g2, lean = g2 - g0;
      const bool arc = bend > 0 && iabs(lean) < 4 * bend, first = p.s < N[o].s;
      const int32_t top = arc ? (g1 + 12) * 8 * bend + lean * lean : imax(imax(g0, g1), g2) + 12, half = (lo >> 10) * (arc ? 8 * bend : 1);
      Node f = first ? p : N[o];
      f.l = (f.l * 5) >> 3;
      const uint32_t c1 = top < -half ? 0 : seen<DOTS>(f, turn), c2 = top > half ? 0 : seen<DOTS>(first ? N[o] : p, turn);
      put(x + (e & 1), y + (e >> 1), top > half ? c1 : top < -half ? c2 : ((c1 & 0xfefefe) + (c2 & 0xfefefe)) >> 1);
    }
  }
}
template <int M>
static void show(int32_t lens, bool dots) {
  trace<M>(lens);
  dots ? paint<M, true>(lens) : paint<M, false>(lens);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = (k_[0] + 128) >> 8, k3 = (k_[2] + 128) >> 8, k4 = (k_[3] + 128) >> 8;
  // the burrow breathes, but not at the ends of its knob
  const int32_t at = (k_[1] + 128) >> 8, open = at + (((swing(4, 150) + swing(7, 150)) * imin(at, 1024 - at)) >> 9);
  const int32_t k2 = (open * (256 - imin(256, blow >> 7))) >> 8;
  PL = imax(0, k1), CA = imax(0, -k1), GY = 256 - PL - CA;
  high = (GY * line(k2, 22400, 5200, -9500) + PL * line(k2, 20000, 9000, 0) + CA * line(k2, 16000, -10500, -14600)) >> 8;
  zed = (z_ >> 4) & 0xffff, slide = slide_, lines = tight(), along = lane();
  const int32_t dots = imax(0, k3) >> 1;
  bare = imax(0, 512 - k2), pace = 11 - (bare >> 7);
  // the light carries further where the way is long: in the canyon or among the planets. A long lens carries it too.
  clear_ = imax(44, 256 - (((k1 < 0 ? -k1 * 212 : k1 * 140) + imax(0, -k4) * 160) >> 8));
  // the lens: how far round it sees at the end of the panel, 65536ths of a turn to 16 LEDs
  const int32_t lens = 2200 + ((k4 - 15) * (k4 < 15 ? 1300 : 3600)) / (k4 < 15 ? 271 : 241);
  dim = 28 + imax(0, (k4 - 15) >> 3);
  grind(lens);
  turnHead();
  pa = 256 - dots, pb = dots, more_ = (k3 < 0 ? -k3 * 100 : -k3 * 6) + bare * 50 + CA * 24 - 3000 + swing(7, 4000);
  if (GY == 256) show<BURROW>(lens, dots);
  else if (PL == 256) show<PLANETS>(lens, dots);
  else if (CA == 256) show<CANYON>(lens, dots);
  else if (PL) show<PARTING>(lens, dots);
  else show<FOLDING>(lens, dots);
  PFCanvas::present();
}
}  // namespace Warren
