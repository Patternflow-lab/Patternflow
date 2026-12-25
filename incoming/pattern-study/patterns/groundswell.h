// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Groundswell
// Author:  patternflow-lab
// Lineage: original, pattern round 698; a lattice of dots drawn through the slope of a height field, the bulging grids of op art, over a small collision simulation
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
// touches only the nodes under it, and each costs nine multiplies and two table
// lookups; then every node is turned with the net, four multiplies, with one
// division where weights overlap. An LED is the middle of two or four nodes: two
// lookups say how far it is from a dot and from a line, two multiplies how much
// of it is covered, and a dark one stops there. A lit one costs four multiplies
// for its shade and three for its colour. When a knob moves, Weave writes a table
// of 4096 and Roll one of 1025. The first update() draws the seed and runs two
// and a half seconds. PFMem gives 50 KB, for the nodes and the two tables of a
// quarter of a cell. No libm, and nothing allocated after setup().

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
constexpr int32_t PACE = 1500;                        // how fast a weight likes to go, 4096ths of an LED a tick
static const int16_t SIGN[MOST] = {256, -256, 256, -256, 256, 256, -256, 256, 256, -256, 256, -256};
static const int16_t GIRTH[MOST] = {250, 226, 236, 256, 212, 240, 220, 256, 230, 214, 246, 224};  // how big each is among its fellows, Q8
static const uint32_t RATE[8] = {5200000, 6900000, 1500000, 2300000, 900000, 3100000, 1300000, 2100000};  // how fast each clock runs, 2^32 to a turn
// from dark to light: a stripe where the cloth stands high and where it hangs, and the cloth between stripes in the same two places
static const uint32_t UP[5] = {0x44203c, 0xb04c58, 0xf48880, 0xfcb4ac, 0xffe0da}, MID[5] = {0x40184c, 0x7c3c88, 0xb868bc, 0xdca0d8, 0xf4d8f0};
static const uint32_t DOWN[5] = {0x0c3c38, 0x109078, 0x34ccaa, 0x88ecd0, 0xdcfcf0}, BEDUP[5] = {0x200a20, 0x240c22, 0x280e24, 0x30142a, 0x381c34};
static const uint32_t BEDMID[5] = {0x1c0828, 0x200a2c, 0x240c30, 0x2c1238, 0x341844}, BEDDOWN[5] = {0x062020, 0x082828, 0x0a3030, 0x0c3c3c, 0x104848};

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
static int16_t *FAR_ = nullptr, *LINE = nullptr;  // by the place in a quarter of a cell: how far from the dot, and how far inside a line
static Weight P[MOST];
static int16_t SIN[1025];         // Q14, Bhaskara's rational sine
static uint32_t COL[33 * 64], BED[33 * 64];  // the colour of a stripe and of the cloth under it, by the height of the cloth and by its light
static int16_t RAD[257], ZOOM[257], LEVEL[257];  // what the net is made of, by its height
static int16_t PULL[1025], SWELL[1025];                     // a weight's own shape, by the square of the way out
static uint32_t ph[8];
static int32_t k_[4], want[4], was[4];
static int32_t ca, sa, co, si, su, sv, pitch, rest, over, kick, kv, acc;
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

// 33 heights from the deepest hole to the top of a swell, and 64 levels of light
static void dye(uint32_t* col, const uint32_t* down, const uint32_t* mid, const uint32_t* up) {
  for (int32_t k = 0; k < 33; k++)
    for (int32_t i = 0; i < 64; i++) {
      const int32_t g = i >> 4, f = i & 15, t = clip(128 + (k - 16) * 12, 0, 256);
      uint32_t c = 0;
      for (int32_t s = 16; s >= 0; s -= 8) {
        const auto at = [&](const uint32_t* p) {
          const int32_t a = (p[g] >> s) & 255, b = (p[g + 1] >> s) & 255;
          return a + (((b - a) * f) >> 4);
        };
        c |= (uint32_t)(t < 128 ? mix(at(down), at(mid), t * 2) : mix(at(mid), at(up), t * 2 - 256)) << s;
      }
      col[k * 64 + i] = c;
    }
}

void setup() {
  if (!N) N = (Node*)PFMem::alloc(NODES * sizeof(Node));
  if (!FAR_) FAR_ = (int16_t*)PFMem::alloc(4096 * sizeof(int16_t));
  if (!LINE) LINE = (int16_t*)PFMem::alloc(4096 * sizeof(int16_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  if (FAR_)
    for (int32_t j = 0; j < 64; j++)
      for (int32_t i = 0; i < 64; i++) FAR_[j * 64 + i] = root((508 - i * 8) * (508 - i * 8) + (508 - j * 8) * (508 - j * 8));
  dye(COL, DOWN, MID, UP);
  dye(BED, BEDDOWN, BEDMID, BEDUP);
  for (int32_t i = 0; i < 4; i++) was[i] = 9999;
  fresh = true;
}

static inline int32_t herd(int32_t k3) { return k3 < -170 ? 1 : k3 < -64 ? 2 : k3 <= 0 ? 5 : 5 + ((k3 * 7) >> 8); }
static inline int32_t reach(int32_t n) { return n == 1 ? 17400 : n == 2 ? 12000 : 9000 - imax(0, n - 5) * 540; }

// How the net lies: it turns a little one way and the other, and slides along; under rollers it lies square to the panel.
static void pose(int32_t k2, int32_t k3, int32_t k4) {
  const int32_t thin = k4 < 0 ? 256 + k4 : 256, slack = k2 < 512 ? 150 + ((k2 * 106) >> 9) : 256 + (((k2 - 512) * 150) >> 9);
  const int32_t wide = ((k3 < 0 ? 3600 - k3 * 5 : 3600 - ((k3 * 500) >> 8)) * slack) >> 8;
  pitch = imax(1000, wide - ((wide * k4 * (k4 > 0 ? 128 : 110)) >> 16));  // a cell of the net, 256ths of an LED
  const int32_t a = ((((sin16(at16(2)) * 6500 + sin16(at16(3)) * 3000) >> 14) * thin) >> 8) + (k4 > 0 ? k4 * 64 : 0), scale = 67108864 / pitch;
  ca = (cos16(a) * scale) >> 18, sa = (sin16(a) * scale) >> 18;  // 1024ths of a cell to 256 LEDs / 4096
  co = cos16(a) >> 6, si = sin16(a) >> 6;
  su = (((sin16(at16(4)) * 3000) >> 14) * thin) >> 8;
  sv = (sv + 10) & 0xffffff;
}

static void step() {
  const int32_t k2 = k_[1] >> 8, k3 = k_[2] >> 8, k4 = k_[3] >> 8, n = herd(k3), hoop = k4 > 0 ? k4 : 0, thin = k4 < 0 ? 256 + k4 : 256, hold = k2 > 512 ? k2 - 512 : 0;
  const int32_t round_ = reach(n) - ((reach(n) * hoop * 100) >> 16), size = round_ + ((round_ * hold) >> 11);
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
      const int32_t dx = (((b.x - a.x) >> 8) * thin) >> 8, dy = (b.y - a.y) >> 8, near_ = ((a.r + b.r) * (176 + (hoop >> 2))) >> 12;  // 16ths of an LED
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
  // The net catches on a weight by the dot nearest its top, and hops to the next one when that is nearer.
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

static inline int32_t top(int32_t k2) { return k2 < 512 ? 190 : 190 + (((k2 - 512) * 44) >> 9); }   // how hard a swell magnifies, Q8
static inline int32_t deep(int32_t k2) { return k2 < 512 ? 150 + ((k2 * 60) >> 9) : 210; }           // and how hard a hole crowds

// What the net is made of: tables by the place in a cell and by the height of the net.
static void weave(int32_t k1, int32_t k2) {
  if (was[0] == k1 && was[1] == k2) return;
  // to the left the seams across close and the bands between the others split into thin stripes; to the right the tiles draw in to round pearls
  const int32_t shut = clip(56 - k1 * 2, 0, 256), thin = imax(0, -k1 * 2 - 256), half = k1 < 0 ? mix(436, -140, thin) : mix(436, 200, k1), between = mix(-300, 290, thin);
  if (was[0] != k1)
    for (int32_t j = 0, i = 0; j < 64; j++)
      for (int32_t e = 0; e < 64; e++, i++) {
        const int32_t a = 508 - e * 8, b = 508 - j * 8;
        LINE[i] = imax(half - imax((a * (256 - shut)) >> 8, b), between - (512 - b));
      }
  was[0] = k1, was[1] = k2;
  const int32_t high = top(k2), low = deep(k2);
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t h = i * 2 - 256, a = iabs(h);
    RAD[i] = mix(340, h > 0 ? 460 : 400, a);
    ZOOM[i] = 65536 / (h > 0 ? 256 - ((high * a * 230) >> 16) : 256 + ((low * a * 230) >> 16));  // how much wider a cell is there, Q8
    LEVEL[i] = 21 + ((a * (a + 40) * 37) >> 16);
  }
}
// A weight's own shape: how high the net stands over it, and how far the net is drawn to it, both by the square of the way out. A ball, or a hoop.
static void mould(int32_t k4) {
  const int32_t ring = imax(0, k4), crest = ring * 2;  // where it stands highest: the middle of a ball, half way out in a hoop
  if (was[2] == ring) return;
  was[2] = ring;
  for (int32_t q = 0; q <= 1024; q++) {
    const int32_t o = 1024 - q, ball = (o * o) >> 8, t = (q * o) >> 8, hoop = -(((t * 12 / 5) * (1024 - 2 * q)) >> 10);
    const int32_t g = q < crest ? (crest - q) * 2 : (q - crest) * 1024 / (1024 - crest), near_ = 1024 - g, far_ = 1024 - ((g * g) >> 10);
    PULL[q] = mix(ball, hoop, ring);
    SWELL[q] = q < crest ? (far_ * far_) >> 8 : mix((near_ * near_) >> 8, (far_ * far_) >> 8, ring);
  }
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
        const int32_t q = (d * inv) >> 20, pull = PULL[q], p = (pull * m) >> 8, f = SWELL[q];
        to->u += ((dx * p) >> 8) - ((gx * pull) >> 12), to->v += ((dy * p) >> 8) - ((gy * pull) >> 12);  // 256ths of an LED
        to->hi += (f * force) >> 12, to->all += f >> 4;
        to->li += (((dx + dy) * pull) >> 12) * lamp;
      }
    }
  }
  // and under the whole net a swell much wider than the panel goes by
  const int32_t tide = k2 < 512 ? ((k2 * 82) >> 9) - 130 : (((k2 - 512) * 170) >> 9) - 48, p0 = at16(6), p1 = at16(7);
  Node* to = N;
  for (int32_t j = 0; j < NY; j++) {
    const int32_t a0 = j * 700 + p0, a1 = p1 - j * 1400;
    int32_t far_ = sin16(a0) * 120 + sin16(a1) * 130, at = 0, by = 0;
    for (int32_t i = 0; i < NX; i++, to++, at += by) {
      if (!(i & 7)) at = far_, far_ = sin16(a0 + (i + 8) * 500) * 120 + sin16(a1 + (i + 8) * 250) * 130, by = (far_ - at) >> 3;  // worked out at every eighth node
      int32_t u = to->u, v = to->v, h = to->hi;
      if (to->all > 256) {
        const int32_t share = 65536 / to->all;
        u = (u * share) >> 16, v = (v * share) >> 16, h = (h * share) >> 16;
      }
      u = i * 512 - 8064 - u, v = j * 512 - 16256 - v;
      to->u = su + ((u * ca - v * sa) >> 12), to->v = sv + ((u * sa + v * ca) >> 12);
      to->hi = clip(h + tide + (at >> 14), -256, 256);
      to->li = (LEVEL[(to->hi + 256) >> 1] * clip(256 - (to->li >> 8), 130, 360)) >> 4;  // 16ths of a step in COL
    }
  }
}

static inline int32_t fold(int32_t v) { return v ^ (-(v >> 9) & 1023); }  // 0 to 1023 and back: v, or 1023 - v past the middle

static int32_t sharp, lx, ly;
static int32_t SILK[64];     // the lines of LINE, down the middle of a cell
static int16_t SHEEN[1024];  // how much the light from the top left adds at each of 32 x 32 places on a pearl, 16ths of a step in COL

// Four LEDs share their height and light, and look at the net each in its own place.
struct Four {
  int32_t rad, zoom, li;
  const uint32_t* ink;
  uint32_t rb, g;  // the cloth under them: red and blue at once, and green
};
enum Kind { STRIPES, TILES, PEARLS, BOTH };
template <Kind K>
static inline void led(int32_t x, int32_t y, int32_t U, int32_t V, const Four& f) {
  const int32_t v = V & 1023;
  int32_t e, lit = f.li;
  if (K == STRIPES) {
    e = SILK[fold(v) >> 3];  // the same all along
  } else {
    const int32_t u = U & 1023;
    const int32_t o = (fold(v) >> 3) * 64 + (fold(u) >> 3);
    e = K == TILES ? LINE[o] : f.rad - FAR_[o];
    if (K == BOTH) e = imax(e, LINE[o]);
    lit += SHEEN[(v >> 5) * 32 + (u >> 5)];
  }
  const int32_t cover = clip(((e * f.zoom) >> 11) + 110, 0, 256);
  const uint32_t c = f.ink[clip(lit >> 4, 0, 63)];
  const uint32_t rb = ((c & 0xff00ff) - f.rb) * cover + (f.rb << 8), g = (((c >> 8) & 255) - f.g) * cover + (f.g << 8);
  PFCanvas::setPixel(x, y, rb >> 24, g >> 8, (rb >> 8) & 255);
}

template <Kind K>
static void cloth() {
  const Node* n = N;
  for (int32_t y = 0; y < FRAME_H; y += 2, n++) {
    // the left pair of nodes and the right pair: the upper one, and the sum of the two
    int32_t au = n->u, av = n->v, cu = au + n[NX].u, cv = av + n[NX].v, ch = n->hi + n[NX].hi, cl = n->li + n[NX].li;
    for (int32_t x = 0; x < FRAME_W; x += 2) {
      n++;
      const int32_t bu = n->u, bv = n->v, du = bu + n[NX].u, dv = bv + n[NX].v, dh = n->hi + n[NX].hi, dl = n->li + n[NX].li;
      const int32_t h = (ch + dh) >> 2, li = (cl + dl) >> 2, g = (h + 256) >> 1, row = ((h + 264) >> 4) * 64;
      const uint32_t bed = BED[row + clip(li >> 4, 0, 63)];
      const Four f = {RAD[g], (ZOOM[g] * sharp) >> 6, li, COL + row, bed & 0xff00ff, (bed >> 8) & 255};
      led<K>(x, y, au, av, f);
      led<K>(x + 1, y, (au + bu) >> 1, (av + bv) >> 1, f);
      led<K>(x, y + 1, cu >> 1, cv >> 1, f);
      led<K>(x + 1, y + 1, (cu + du) >> 2, (cv + dv) >> 2, f);
      au = bu, av = bv, cu = du, cv = dv, ch = dh, cl = dl;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (N && FAR_ && LINE) {
    const int32_t k1 = (k_[0] + 128) >> 8, k2 = (k_[1] + 128) >> 8, k4 = (k_[3] + 128) >> 8;
    weave(k1, k2);
    mould(k4);
    lay(k2, k4);
    // a dot is lit from the top left, as a pearl is, and has a sharper rim; a stripe is not
    const int32_t dot = imin(256, 512 + k1 * 2), ax = ((co - si) * dot) >> 11, ay = ((co + si) * dot) >> 11;
    sharp = ((pitch >> 4) * (k1 > 0 ? mix(14, 24, k1) : mix(14, 12, -k1))) >> 2;
    if (dot && (ax != lx || ay != ly || dot != was[3])) {
      lx = ax, ly = ay, was[3] = dot;
      for (int32_t j = 0, n = 0; j < 32; j++)
        for (int32_t i = 0; i < 32; i++) {
          const int32_t far_ = FAR_[((j < 16 ? j : 31 - j) * 64 + (i < 16 ? i : 31 - i)) * 4 + 130];  // from the middle of a pearl to the middle of this place
          SHEEN[n++] = imax(-290, -((((i * 32 - 496) * lx + (j * 32 - 496) * ly) * 9) >> 8) - ((imax(0, far_ - 170) * dot * 5) >> 10));
        }
    }
    if (!dot) {
      for (int32_t i = 0; i < 64; i++) SILK[i] = LINE[i * 64];
    }
    if (!dot) cloth<STRIPES>();
    else if (k1 <= 0) cloth<TILES>();
    else if (k1 > 255) cloth<PEARLS>();
    else cloth<BOTH>();
  }
  PFCanvas::present();
}
}  // namespace Groundswell
