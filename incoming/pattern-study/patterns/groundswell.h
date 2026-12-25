// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Groundswell
// Author:  patternflow-lab
// Lineage: original, pattern round 698; a lattice drawn through the slope of a height field, the bulging grids of op art, hung with moons in phases, over a small collision simulation
// Twin:    incoming/pattern-study/patterns/groundswell.js (the JavaScript is the source of truth)
//
// The device's copy of Groundswell, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves the weights, five at
// the opening and twelve at most: some thirty multiplies and a root each, and
// for each pair one compare, with a root and two divisions only where two touch.
// draw() works the net out at 33 x 65 nodes, one every second LED. A weight
// touches only the nodes under it, and each costs nine multiplies and one table
// lookup; then every node is turned with the net, four multiplies, with one
// division where weights overlap. When Roll bends the net round a middle, every
// fourth node takes a division and two tables for its angle and its logarithm,
// and the rest lie half way between. Each node then adds its height to the moon
// it lies on, so a moon has one height, one phase and one size. Four LEDs share
// one light, the middle of four nodes. The last of the four is looked at first,
// and when it is nearly two LEDs from its moon all four are left dark, which is
// most of the panel. A lit LED takes eleven multiplies and no division. When a
// knob moves, Weave writes a table of 4096 and the moons' own tables of 257. The
// first update() draws the seed and runs two and a half seconds. PFMem gives
// 50 KB, for the nodes, a quarter of a cell and the heights of 1024 moons. No
// libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Groundswell {
const char* NAME = "Groundswell";
const char* const KNOB_LABELS[4] = {"Weave", "Heave", "Herd", "Roll"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t NX = 33, NY = 65, NODES = NX * NY;  // the net is worked out at every second LED and read between
constexpr int32_t TICK = 16667;                       // microseconds, 60 ticks a second
constexpr int32_t MOST = 12;                          // weights
constexpr int32_t PACE = 2100;                        // how fast a weight likes to go, 4096ths of an LED a tick
constexpr int32_t LAMP = 37410;                       // where the light comes from, 65536ths of a turn: the left and a little above
static const int16_t SIGN[MOST] = {256, -256, 256, -256, 256, 256, -256, 256, 256, -256, 256, -256};
static const int16_t GIRTH[MOST] = {250, 226, 236, 256, 212, 240, 220, 256, 230, 214, 246, 224};  // how big each is among its fellows, Q8
static const uint32_t RATE[8] = {5200000, 6900000, 1500000, 2300000, 900000, 3100000, 1300000, 2100000};  // how fast each clock runs, 2^32 to a turn
// a moon's lit side from dark to light, where the net stands high, half way and low
static const uint32_t UP[5] = {0x801c3c, 0xd44858, 0xfc8078, 0xffb8a4, 0xffecdc}, MID[5] = {0x5c3088, 0x9458c0, 0xc898e4, 0xe4c8f4, 0xf8ecff};
static const uint32_t DOWN[5] = {0x205868, 0x3898a0, 0x70d0cc, 0xa8ecdc, 0xe4fff4};

float weaveK = 0.0f, heaveK = 2.0f, herdK = 0.0f, rollK = 0.06f;  // where the Lab opens them

// At a node: where on the net it is, how lit, how high, and how many weights reach it.
struct Node {
  int32_t u, v, li;
  int16_t hi, all;
};
// A weight: place and speed in 4096ths of an LED, radius Q8, which way it pushes Q8, and the jump it is in after a knock.
struct Weight {
  int32_t x, y, vx, vy, r, side, way, z, zv, du, dv, ex, ey;
};
static Node* N = nullptr;
static int16_t* FAR_ = nullptr;                  // by the place in a quarter of a cell, how far from its middle
static int32_t *SUM = nullptr, *PART = nullptr;  // each moon's own height, from the nodes on it: the sum of them and of their weights
static Weight P[MOST];
static int16_t SIN[1025];      // Q14, Bhaskara's rational sine
static int16_t SWELL[1025];    // a ball's own shape, by the square of the way out: how high the net stands over it, and how far it is drawn
static int32_t LOG[257];       // the logarithm to the base 2 of 1 to 2, Q16
static int16_t TAN[257];       // the angle by its tangent, 65536ths of a turn
static uint32_t COL[33 * 64];  // the lit side by the height of the net and by its light
static int16_t RAD[257], REACH[257], INNER[257], DUSK[257], ZOOM[257], INV[257];  // what hangs on the net, by its height
static int32_t EDGE[257];                                                         // and how sharp its rim is, this frame
static bool FULL[257];                                                            // and whether it has no dark side
static int16_t CHORD[65];  // half as long as a chord of a round moon is, by how far from the middle it is cut, Q8
static uint32_t ph[8];
static int32_t k_[4], want[4], was[3];
static int32_t ca, sa, su, sv, glow, mid, turn, fine, pitch, rest, over, kick, kv, acc;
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

// the logarithm of n to the base 2, Q16, and the way from straight up to a place, 65536ths of a turn clockwise
static inline int32_t log2q(uint32_t n) {
  const int32_t e = 31 - __builtin_clz(n);
  const uint32_t m = n << (31 - e), i = (m >> 23) & 255;
  return (e << 16) + LOG[i] + (((LOG[i + 1] - LOG[i]) * (int32_t)((m >> 15) & 255)) >> 8);
}
static int32_t bearing(int32_t x, int32_t y) {
  const int32_t ax = iabs(x), ay = iabs(y), lo = imin(ax, ay), hi = imax(imax(ax, ay), 1), t = (int32_t)((uint32_t)lo * 65536u / (uint32_t)hi), i = t >> 8;
  int32_t a = i > 255 ? TAN[256] : TAN[i] + (((TAN[i + 1] - TAN[i]) * (t & 255)) >> 8);
  if (ax > ay) a = 16384 - a;
  if (y < 0) a = 32768 - a;
  return x < 0 ? -a : a;
}

// a colour by the height of the net, 33 of them from the deepest hollow to the top of a swell
static uint32_t dye(int32_t k, uint32_t down, uint32_t mid, uint32_t up) {
  const int32_t t = clip(128 + (k - 16) * 12, 0, 256);
  uint32_t c = 0;
  for (int32_t s = 16; s >= 0; s -= 8) {
    const int32_t lo = (down >> s) & 255, half = (mid >> s) & 255, hi = (up >> s) & 255;
    c |= (uint32_t)(t < 128 ? mix(lo, half, t * 2) : mix(half, hi, t * 2 - 256)) << s;
  }
  return c;
}
static uint32_t lerp(const uint32_t* p, int32_t i) {
  const int32_t g = i >> 4, f = i & 15;
  uint32_t c = 0;
  for (int32_t s = 16; s >= 0; s -= 8) {
    const int32_t a = (p[g] >> s) & 255, b = (p[imin(g + 1, 4)] >> s) & 255;
    c |= (uint32_t)(a + (((b - a) * f) >> 4)) << s;
  }
  return c;
}

void setup() {
  if (!N) N = (Node*)PFMem::alloc(NODES * sizeof(Node));
  if (!FAR_) FAR_ = (int16_t*)PFMem::alloc(4096 * sizeof(int16_t));
  if (!SUM) SUM = (int32_t*)PFMem::alloc(1024 * sizeof(int32_t));
  if (!PART) PART = (int32_t*)PFMem::alloc(1024 * sizeof(int32_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i <= 1024; i++) SWELL[i] = ((1024 - i) * (1024 - i)) >> 8;
  for (int32_t i = 0; i <= 256; i++) {
    LOG[i] = i >> 8 << 16, TAN[i] = 0;
    uint32_t x = 65536 + i * 256;
    for (int32_t b = 32768; b && i < 256; b >>= 1) {
      x = (uint32_t)(((uint64_t)x * x) >> 16);
      if (x >= 131072) x >>= 1, LOG[i] += b;
    }
    for (int32_t b = 8192; b; b >>= 1)
      if (TAN[i] + b <= 8192 && sin16(TAN[i] + b) * 256 <= cos16(TAN[i] + b) * i) TAN[i] += b;
  }
  for (int32_t i = 0; i <= 64; i++) CHORD[i] = root((4096 - i * i) * 16);
  for (int32_t k = 0; k < 33; k++)
    for (int32_t i = 0; i < 64; i++) COL[k * 64 + i] = dye(k, lerp(DOWN, i), lerp(MID, i), lerp(UP, i));
  for (int32_t i = 0; i < 3; i++) was[i] = 9999;
  fresh = true;
}

static inline int32_t herd(int32_t k3) { return k3 < -170 ? 1 : k3 < -64 ? 2 : k3 <= 0 ? 5 : 5 + ((k3 * 7) >> 8); }
static inline int32_t reach(int32_t n) { return n == 1 ? 17400 : n == 2 ? 12000 : 9000 - imax(0, n - 5) * 540; }

// How the net lies: it turns a little one way and the other, and slides along. To the left Roll pulls it square; to the right it bends the net
// round a middle that comes up from far below the panel, twelve moons to a turn once it is in sight, and swings the light round to that middle.
static void pose(int32_t k2, int32_t k3, int32_t k4) {
  const int32_t thin = k4 < 0 ? 256 + k4 : 256, bend = imax(0, k4 * 2), slack = k2 < 512 ? 150 + ((k2 * 106) >> 9) : 256 + (((k2 - 512) * 150) >> 9);
  const int32_t wide = ((k3 < 0 ? 7100 - k3 * 11 : 7100 - ((k3 * 3300) >> 8)) * slack) >> 8;
  pitch = mix(imax(2400, wide - ((wide * imin(0, k4) * 40) >> 16)), 8579, imin(256, bend));  // a cell of the net, 256ths of an LED
  const int32_t a = (((sin16(at16(2)) * 6500 + sin16(at16(3)) * 3000) >> 14) * (bend ? imax(0, 256 - bend) : thin)) >> 8, scale = 67108864 / pitch;
  ca = (cos16(a) * scale) >> 18, sa = (sin16(a) * scale) >> 18;  // 1024ths of a cell to 256 LEDs / 4096
  glow = LAMP + a + (((16384 - LAMP) * imax(0, k4)) >> 8);
  su = (((sin16(at16(4)) * 3000) >> 14) * thin) >> 8;
  sv = (sv + 16) & 0xffffff;
  turn = 0;
  if (k4 < 4) return;
  mid = k4 <= 128 ? 2097152 / k4 : (256 - k4) * 128;            // how far below the panel's middle that middle is, 256ths of an LED
  turn = k4 <= 128 ? ((mid >> 4) * 6434) / pitch * 16 : 12288;  // the net to a whole turn round it
  for (fine = 0; (mid + 36000) >> fine > 46000;) fine++;
}

static void step() {
  const int32_t k2 = k_[1] >> 8, k3 = k_[2] >> 8, k4 = k_[3] >> 8, n = herd(k3), thin = k4 < 0 ? 256 + k4 : 256;
  const int32_t size = reach(n) - ((reach(n) * imax(0, k2 - 512)) >> 11), hold = k2 > 512 && k4 < 128 ? ((k2 - 512) * (k4 > 0 ? 256 - k4 * 2 : 256)) >> 8 : 0;
  for (int32_t i = 0; i < 8; i++) ph[i] += RATE[i];
  kv -= ((kick + over) >> 6) + ((kv * 3) >> 5);
  kick += kv;
  if (rest > 0) rest--;
  // the floor leans one way and then another
  const int32_t gx = (sin16(at16(0)) * 58) >> 14, gy = (sin16(at16(1)) * 104) >> 14;
  for (int32_t i = 0; i < MOST; i++) {
    Weight& a = P[i];
    a.r += ((i < n ? (size * (GIRTH[i] + ((sin16(at16(5) + i * 23000) * 34) >> 14))) >> 8 : 0) - a.r) >> 4;
    if (i >= n) continue;
    const int32_t turn = 90 + ((i * 5) % 12) * 30, to = k2 < turn ? -256 : k2 > 512 + turn ? 256 : a.side;  // Heave turns them over one by one
    a.way += (to - a.way) >> 6;
    if (iabs(to - a.way) < 8) a.way = to;
    a.zv -= (a.z >> 5) + (a.zv >> 4);
    a.z += a.zv;
    a.vx += gx, a.vy += gy;
    const int32_t go = root(a.vx * a.vx + a.vy * a.vy);
    if (go < PACE) a.vx += a.vx >> 6, a.vy += a.vy >> 6;
    else if (go > (PACE * 3) >> 1) a.vx -= a.vx >> 4, a.vy -= a.vy >> 4;
    a.x += a.vx, a.y += a.vy;
    const int32_t e = a.r * 5;  // two thirds of the way from its middle to its rim may leave the panel
    int32_t hit = 0;
    if (a.x < e && a.vx < 0) hit = -a.vx, a.vx = hit;
    if (a.x > 262143 - e && a.vx > 0) hit = a.vx, a.vx = -hit;
    if (a.y < e && a.vy < 0) hit = imax(hit, -a.vy), a.vy = -a.vy;
    if (a.y > 524287 - e && a.vy > 0) hit = imax(hit, a.vy), a.vy = -a.vy;
    a.zv += hit >> 8;
  }
  for (int32_t i = 0; i < n; i++)
    for (int32_t j = i + 1; j < n; j++) {
      Weight &a = P[i], &b = P[j];
      const int32_t dx = (((b.x - a.x) >> 8) * thin) >> 8, dy = (b.y - a.y) >> 8, near_ = ((a.r + b.r) * 176) >> 12;  // 16ths of an LED
      if (iabs(dx) >= near_ || iabs(dy) >= near_) continue;
      const int32_t d = root(dx * dx + dy * dy) + 1;
      if (d >= near_) continue;
      const int32_t nx = dx * 256 / d, ny = dy * 256 / d, push = (near_ - d) * 40, meet = ((b.vx - a.vx) * nx + (b.vy - a.vy) * ny) >> 8;
      const int32_t px = (nx * push) >> 8, py = (ny * push) >> 8;
      a.x -= px, a.y -= py, b.x += px, b.y += py;
      if (meet >= 0) continue;
      const int32_t mx = (meet * nx) >> 8, my = (meet * ny) >> 8;
      a.vx += mx, a.vy += my, b.vx -= mx, b.vy -= my;
      a.zv -= meet >> 7, b.zv -= meet >> 7;
      if (rest > 0 || a.side == b.side) continue;
      a.side = -a.side, b.side = -b.side, rest = 300;  // one that pushed up and one that hangs change places, not more than once in five seconds
    }
  // The net catches on a weight by the cell nearest its top, and hops to the next one when that is nearer.
  pose(k2, k3, k4);
  for (int32_t i = 0; i < n; i++) {
    Weight& w = P[i];
    const int32_t px = (w.x >> 4) - 8064, py = (w.y >> 4) - 16256;
    const int32_t U = su + ((px * ca - py * sa) >> 12), V = sv + ((px * sa + py * ca) >> 12);
    w.du += (512 - (U & 1023) - w.du) >> 2, w.dv += (512 - (V & 1023) - w.dv) >> 2;
    const int32_t a = (w.du * ca + w.dv * sa) >> 12, b = (w.dv * ca - w.du * sa) >> 12;  // and back to 256ths of an LED
    w.ex = (((((a * pitch) >> 10) * pitch) >> 10) * hold) >> 9, w.ey = (((((b * pitch) >> 10) * pitch) >> 10) * hold) >> 9;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &weaveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &heaveK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &herdK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rollK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(weaveK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(heaveK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(herdK * 256.0f + 0.5f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor((rollK - 0.06f) * 256.0f + 0.5f), -256, 256) * 256;
  int32_t ahead = 0;
  if (fresh) {
    fresh = false;
    for (int32_t i = 0; i < 8; i++) ph[i] = esp_random();
    for (int32_t i = 0; i < MOST; i++) {
      const uint32_t a = esp_random(), b = esp_random();
      Weight& w = P[i];
      w = Weight();
      w.x = 40000 + (int32_t)(((a >> 16) * 11) >> 2);
      w.y = ((i * 2 + 1) * 87381 + (int32_t)((a & 65535) >> 1)) % 524288;
      w.vx = ((int32_t)(b >> 16) - 32768) >> 4;
      w.vy = ((int32_t)(b & 65535) - 32768) >> 4;
      w.side = w.way = SIGN[i];
    }
    sv = rest = over = kick = kv = acc = 0;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    ahead = 150;
  }
  if (!ahead && input.btnPressed[0]) over = 131072 - over;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (ahead > 0 || acc >= TICK) {
    if (ahead > 0) ahead--;
    else acc -= TICK;
    for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 2;
    step();
  }
}

static inline int32_t top(int32_t k2) { return k2 < 512 ? 120 : 120 + (((k2 - 512) * 60) >> 9); }  // how hard a swell magnifies, Q8
static inline int32_t deep(int32_t k2) { return k2 < 512 ? 150 - ((k2 * 20) >> 9) : 130; }           // and how hard a hole crowds

// What hangs on the net. At each place in a quarter of a cell, how far it is from the middle, 1024ths of a cell; and by the height of the net, how
// wide a moon is there and how full. ZOOM is how much a cell is magnified. To the left Weave draws the moons out sideways until they run together.
static void weave(int32_t k1, int32_t k2, int32_t k4) {
  const int32_t full = k4 > 0 ? k4 >> 1 : 0;  // moons round a sun show more of their face
  if (was[0] == k1 && was[1] == k2 && was[2] == full) return;
  const int32_t wide = k1 < 0 ? 256 + k1 : 256;
  if (was[0] != k1)
    for (int32_t j = 0, i = 0; j < 64; j++)
      for (int32_t e = 0; e < 64; e++, i++) {
        const int32_t a = ((508 - e * 8) * wide) >> 8, b = 508 - j * 8;
        FAR_[i] = root(a * a + b * b);
      }
  was[0] = k1, was[1] = k2, was[2] = full;
  const int32_t high = top(k2), low = deep(k2), thin = (k1 < 0 ? imin(70, -130 - ((k1 * 400) >> 8)) : -130) + full, hole = mix(-100, 170, k1);
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t h = i * 2 - 256, a = iabs(h);
    RAD[i] = mix(325, h > 0 ? 405 - ((imax(0, k2 - 512) * 50) >> 9) : 300, a);
    INV[i] = 16384 / RAD[i];
    const int32_t phase = imin(256, mix(thin, 280, i) + (k1 > 0 ? k1 * 2 : 0));  // from a thin crescent to a full moon; a ring is always whole
    FULL[i] = phase > 255, REACH[i] = (RAD[i] * phase) >> 8, INNER[i] = (RAD[i] * hole) >> 8;
    DUSK[i] = 65536 / imin(200, (RAD[i] * (256 + phase)) >> 9);  // how fast its light fades toward the dark side, as on a ball
    ZOOM[i] = 65536 / (h > 0 ? 256 - ((high * a * 230) >> 16) : 256 + ((low * a * 230) >> 16));  // how much wider a cell is there, Q8
  }
}

// a node counts toward the height of the moon it lies on, the more the nearer its middle
static inline void tally(const Node& n, int32_t column) {
  const int32_t c = ((n.v >> 5) & 992) + column, w = imax(8, 700 - iabs((n.u & 1023) - 512) - iabs((n.v & 1023) - 512));
  SUM[c] += n.hi * w, PART[c] += w;
}

// Where on the net each node looks: a weight draws the net to its middle or pushes it away, and where two reach one node they share it.
static void lay(int32_t k2, int32_t k4) {
  memset(N, 0, NODES * sizeof(Node));
  const int32_t high = top(k2), low = deep(k2), thin = k4 < 0 ? 256 + k4 : 256;
  for (int32_t w = 0; w < MOST; w++) {
    const Weight& a = P[w];
    const int32_t R = a.r >> 4;
    if (R < 32) continue;
    const int32_t mx = a.x >> 8, my = a.y >> 8, R2 = R * R, inv = 1073741824 / R2, force = clip((a.way * (256 + (a.z >> 4) + (kick >> 8))) >> 8, -330, 330);
    const int32_t gx = force > 0 ? (a.ex * thin) >> 8 : 0, gy = force > 0 ? a.ey : 0;
    const int32_t m = force > 0 ? imin(236, (force * high) >> 8) : (force * low) >> 8, lamp = force * 300 / R;
    const int32_t half = thin < 24 ? 4096 : R * 256 / thin;
    const int32_t j0 = imax(0, (my - R + 31) >> 5), j1 = imin(NY - 1, (my + R) >> 5), i0 = imax(0, (mx - half + 31) >> 5), i1 = imin(NX - 1, (mx + half) >> 5);
    for (int32_t j = j0; j <= j1; j++) {
      const int32_t dy = j * 32 - my, dy2 = dy * dy;
      Node* to = N + j * NX + i0;
      for (int32_t i = i0; i <= i1; i++, to++) {
        const int32_t dx = ((i * 32 - mx) * thin) >> 8, d = dx * dx + dy2;
        if (d >= R2) continue;
        const int32_t q = (d * inv) >> 20, f = SWELL[q], p = (f * m) >> 8;
        to->u += ((dx * p) >> 8) - ((gx * f) >> 12), to->v += ((dy * p) >> 8) - ((gy * f) >> 12);  // 256ths of an LED
        to->hi += (f * force) >> 12, to->all += f >> 4;
        to->li += (((dx + dy) * f) >> 12) * lamp;
      }
    }
  }
  // and under the whole net a swell much wider than the panel goes by
  const int32_t tide = k2 < 512 ? ((k2 * 42) >> 9) - 90 : (((k2 - 512) * 170) >> 9) - 48, p0 = at16(6), p1 = at16(7), far0 = turn ? log2q(imax(16384, mid) >> fine) * 2 : 0;
  const int32_t turn_ = turn, mid_ = mid, fine_ = fine, ca_ = ca, sa_ = sa, su_ = su, sv_ = sv;
  memset(SUM, 0, 1024 * sizeof(int32_t)), memset(PART, 0, 1024 * sizeof(int32_t));
  Node* to = N;
  for (int32_t j = 0; j < NY; j++) {
    const int32_t a0 = j * 700 + p0, a1 = p1 - j * 1400;
    int32_t far_ = sin16(a0) * 140 + sin16(a1) * 150, at = 0, by = 0;
    for (int32_t i = 0; i < NX; i++, to++, at += by) {
      if (!(i & 7)) at = far_, far_ = sin16(a0 + (i + 8) * 500) * 140 + sin16(a1 + (i + 8) * 250) * 150, by = (far_ - at) >> 3;  // worked out at every eighth node
      int32_t u = to->u, v = to->v, h = to->hi;
      if (to->all > 256) {
        const int32_t share = 65536 / to->all;
        u = (u * share) >> 16, v = (v * share) >> 16, h = (h * share) >> 16;
      }
      to->hi = clip(h + tide + (at >> 14), -256, 256);
      to->li = (560 * clip(256 - (to->li >> 8), 130, 360)) >> 8;  // 16ths of a step in COL
      u = i * 512 - 8064 - u, v = j * 512 - 16256 - v;
      if (turn_ && !((i | j) & 1)) {  // round a middle: worked out at every second node
        const int32_t x = u >> fine_, y = (mid_ - v) >> fine_;
        to->u = su_ + ((bearing(x, y) * (turn_ >> 4)) >> 12), to->v = sv_ - ((((log2q(imax(1, x * x + y * y)) - far0) >> 4) * ((turn_ * 113) >> 11)) >> 12);
      } else if (!turn_) {
        to->u = su_ + ((u * ca_ - v * sa_) >> 12), to->v = sv_ + ((u * sa_ + v * ca_) >> 12);
        tally(*to, (to->u >> 10) & 31);
      }
    }
  }
  if (!turn_) return;
  // the nodes between lie half way, and the net meets itself below its middle
  const auto halve = [](Node& n, const Node& a, const Node& b) {
    const int32_t by = b.u - a.u;
    n.u = a.u + ((by > 6144 ? by - 12288 : by < -6144 ? by + 12288 : by) >> 1), n.v = (a.v + b.v) >> 1;
  };
  for (int32_t j = 0; j < NY; j += 2)
    for (int32_t i = 1; i < NX; i += 2) halve(N[j * NX + i], N[j * NX + i - 1], N[j * NX + i + 1]);
  for (int32_t j = 1; j < NY; j += 2)
    for (int32_t i = 0; i < NX; i++) halve(N[j * NX + i], N[(j - 1) * NX + i], N[(j + 1) * NX + i]);
  for (int32_t n = 0; n < NODES; n++) tally(N[n], ((N[n].u >> 10) + 36) % 12);
}

static inline int32_t fold(int32_t v) { return v ^ (-(v >> 9) & 1023); }  // 0 to 1023 and back: v, or 1023 - v past the middle
static inline uint32_t dim(uint32_t c, int32_t t) { return (((c & 0xff00ff) * t >> 8) & 0xff00ff) | (((c & 0xff00) * t >> 8) & 0xff00); }  // t of 256ths of a colour
static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); }

enum Kind { BANDS, MOONS, RINGS };
// ROUND: the net is bent round a middle, and meets itself below it. The frame is dark to begin with, and only what is lit is drawn.
template <Kind K, bool ROUND>
static void hang(int32_t lu, int32_t lv, int32_t wide) {
  const int32_t squeeze = imax(0, wide * 2 - 256);  // moons that touch are lit as one
  const int16_t* const far_ = FAR_;
  const int32_t* const own = SUM;
  const Node* n = N;
  for (int32_t y = 0; y < FRAME_H; y += 2, n++)
    for (int32_t x = 0; x < FRAME_W; x += 2, n++) {
      // four LEDs share their height and light, and look at the net each in its own place
      const Node &a = n[0], &b = n[1], &c = n[NX], &d = n[NX + 1];
      const int32_t au = a.u, av = a.v, bv = b.v, cv = c.v;
      int32_t bu = b.u, cu = c.u, du = d.u;
      if (ROUND) {
        bu += bu - au > 6144 ? -12288 : bu - au < -6144 ? 12288 : 0;
        cu += cu - au > 6144 ? -12288 : cu - au < -6144 ? 12288 : 0;
        du += du - au > 6144 ? -12288 : du - au < -6144 ? 12288 : 0;
      }
      const int32_t at = K == BANDS ? ((a.hi + b.hi + c.hi + d.hi) >> 3) + 128 : 0;
      int32_t out, g;  // how far a place is from the middle of its moon, and that moon's height
      const auto rim = [&](int32_t U, int32_t V) {
        out = far_[(fold(V & 1023) >> 3) * 64 + (fold(U & 1023) >> 3)];
        const int32_t mine = own[((V >> 5) & 992) + (ROUND ? ((U >> 10) + 36) % 12 : (U >> 10) & 31)];
        g = K == BANDS ? mix(at, mine, wide) : mine;
        return (((K == RINGS ? imin(RAD[g] - out, out - INNER[g]) : RAD[g] - out) * EDGE[g]) >> 11) + 128;
      };
      const int32_t U4 = (au + bu + cu + du) >> 2, V4 = (av + bv + cv + d.v) >> 2, open4 = rim(U4, V4);
      if (open4 < -350) continue;  // the last of the four is nearly two LEDs from its moon, so all four are night, and night is dark
      const int32_t li = (a.li + b.li + c.li + d.li) >> 2;
      const uint32_t* const ink = COL + ((a.hi + b.hi + c.hi + d.hi + 1056) >> 6) * 64;
      const auto lit = [&](int32_t px, int32_t py, int32_t U, int32_t V, int32_t open) {
        // how far toward the light this place is, and how far to the side; the edge of the dark is half an ellipse
        const int32_t u = (U & 1023) - 512, p = K == BANDS ? (u * squeeze) >> 8 : u, q = (V & 1023) - 512, along = (p * lu + q * lv) >> 8;
        int32_t moon = 256;
        if (!FULL[g]) {
          moon = ((along + ((REACH[g] * CHORD[imin(64, (iabs((q * lu - p * lv) >> 8) * INV[g]) >> 8)]) >> 8)) * DUSK[g]) >> 8;
          if (moon <= 0) return;
        }
        const uint32_t c = ink[clip((li + ((along * 440) >> 9) - ((out * out) >> 11)) >> 4, 0, 63)];
        put(px, py, dim(c, (imin(256, open) * imin(256, moon)) >> 8));
      };
      if (open4 > 0) lit(x + 1, y + 1, U4, V4, open4);
      const int32_t U1 = (au + bu) >> 1, V1 = (av + bv) >> 1, U2 = (au + cu) >> 1, V2 = (av + cv) >> 1;
      int32_t open = rim(U2, V2);
      if (open > 0) lit(x, y + 1, U2, V2, open);
      open = rim(U1, V1);
      if (open > 0) lit(x + 1, y, U1, V1, open);
      open = rim(au, av);
      if (open > 0) lit(x, y, au, av, open);
    }
}
template <Kind K>
static void show(int32_t wide) {
  const int32_t lu = cos16(glow) >> 6, lv = sin16(glow) >> 6;  // which way the light comes from across the net
  if (turn) hang<K, true>(lu, lv, wide);
  else hang<K, false>(lu, lv, wide);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (N && FAR_ && SUM && PART) {
    const int32_t k1 = (k_[0] + 128) >> 8, k2 = (k_[1] + 128) >> 8, k4 = (k_[3] + 128) >> 8;
    weave(k1, k2, k4);
    lay(k2, k4);
    for (int32_t c = 0; c < 1024; c++)
      if (PART[c]) SUM[c] = (SUM[c] / PART[c] + 256) >> 1;  // and from here on it is where to look in the tables
    const int32_t sharp = ((pitch >> 4) * 15) >> 1;
    for (int32_t g = 0; g <= 256; g++) EDGE[g] = (imin(ZOOM[g], 290) * sharp) >> 6;  // how sharp a rim is there, an LED wide
    if (k1 < 0) show<BANDS>(256 + k1);
    else if (k1 == 0) show<MOONS>(256);
    else show<RINGS>(256);
    // the little sun in the middle of the rolled net, and the dark about it
    const int32_t size = (k4 - 128) * 14, rim = size * 2 + 128, top_ = 64 + ((256 - k4) >> 1);
    for (int32_t y = imax(0, top_ - 15); k4 > 128 && y < imin(FRAME_H, top_ + 15); y++)
      for (int32_t x = 17; x < 47; x++) {
        const int32_t dx = x * 256 - 8064, dy = (y - 64) * 256 + 128 - mid, d = root(dx * dx + dy * dy);
        if (d <= rim) put(x, y, dim(COL[32 * 64 + clip(60 - (d >> 6), 0, 63)], clip(size - d + 128, 0, 256)));
      }
  }
  PFCanvas::present();
}
}  // namespace Groundswell
