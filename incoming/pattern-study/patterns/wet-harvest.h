// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wet Harvest
// Author:  patternflow-lab
// Lineage: original, pattern round 655
// Twin:    incoming/pattern-study/patterns/wet-harvest.js (the JavaScript is the source of truth)
// Round:   655
//
// The device's copy of Wet Harvest, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer.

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

namespace WetHarvest {
const char* NAME = "Wet Harvest";
const char* const KNOB_LABELS[4] = {"Haul", "Booms", "Crop", "Breeze"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t Q = 4096;      // places are in 4096ths of a LED
constexpr int32_t NB = 400;      // most berries
constexpr int32_t NM = 210;      // most floats, on all the booms
constexpr int32_t NP = NB + NM;
constexpr int32_t LINK = 9421;  // from one float to the next, 2.3 LEDs
constexpr int32_t LINKS = 16777216 / ((LINK * LINK) >> 12);
constexpr int32_t GW = 26, GH = 42, G0 = 20 * Q;  // cells of 4 LEDs, from 20 LEDs outside the panel
static const uint8_t FLOATS[5] = {124, 84, 66, 50, 42};  // on each boom, by how many booms there are
static const uint8_t RAD[4] = {25, 28, 31, 19};          // how big each size looks, 16ths of a LED
static const int32_t WIDE[4] = {13200, 14700, 16200, 9830};  // and how wide it is to what it touches
static const int16_t ASIDE[5] = {0, 1, GW - 1, GW, GW + 1};

float haulK = 0.0f, boomsK = 2.0f, cropK = 0.0f, breezeK = 0.06f;  // where the Lab opens them

enum : uint8_t { BEAT, LAY, HAUL, PUMP, OFF };
enum : uint8_t { GONE, AFLOAT, RIDING };

struct Thing {
  int32_t x, y, vx, vy;
  int16_t next;
  uint8_t st, size, skin, age;
  int8_t own;
};
struct Cell {
  uint8_t vine, bed, fruit, foam;
};
struct Boom {
  int32_t* path;
  int32_t i, at, M, m, tm, mid, s, e, turn, side, cx, cy, rx, ry, gx, gy, cnt, pump, belt, out, bx, by;
  int32_t lanes, lane, up, dir, mx, my, want, done;
  uint8_t ph, spill;
};

static uint8_t* mem = nullptr;
static Thing* T;
static Cell* CE;       // what each LED of water is: the vines under it, its depth, what they bear, the foam
static uint32_t* BUF;  // the frame, packed colours
static uint8_t* RIP;   // the ripples, a tile of 64 by 64
static uint8_t* COV;   // a ball by size, place between LEDs, LED: how much of it is covered, how lit it is
static uint8_t* LIT;
static uint32_t* WATER;  // 256 steps
static uint32_t* BERRY;  // six skins by 64
static uint32_t* FLOAT;  // 64
static int32_t* PUSH;    // 1024
static int32_t* NEARBY;  // 384
static int16_t* SINE;    // 1024
static int16_t* HEAD;    // the first thing in each cell
static Boom B[5];
static int32_t INVD[16];
static int32_t k1 = 0, k3 = 0, k4 = 0, tight = 9999, want = 0, n = 0, acc = 0, slot = 0;
static int32_t gust = 0, gustX = 0, gustD = 1, nextGust = 0, drift = 0;
static uint32_t t = 0, rs = 1;
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t isqrt(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}
static inline int32_t hash(int32_t a, int32_t b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return (int32_t)((h ^ (h >> 16)) & 255u);
}
static inline int32_t sn(int32_t a) { return SINE[a & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[(a + 256) & 1023]; }
// value noise, u and v in 256ths of a cell; p by r cells and it comes round again
static int32_t noise(int32_t u, int32_t v, int32_t p, int32_t r, int32_t k) {
  const int32_t i = u >> 8, j = v >> 8, x = u & 255, y = v & 255;
  const int32_t f = (x * x * (768 - 2 * x)) >> 16, g = (y * y * (768 - 2 * y)) >> 16;
  const int32_t i1 = i + 1 < p ? i + 1 : 0, j1 = j + 1 < r ? j + 1 : 0, o = k * 977;
  const int32_t a = hash(i, j + o) * (256 - f) + hash(i1, j + o) * f, b = hash(i, j1 + o) * (256 - f) + hash(i1, j1 + o) * f;
  return (a * (256 - g) + b * g) >> 16;
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }

static void ramp(const uint32_t* stops, int32_t m, uint32_t* out, int32_t len) {
  m--;
  for (int32_t i = 0; i < len; i++) {
    const int32_t p = i * m * 256 / (len - 1), j = imin(p >> 8, m - 1);
    out[i] = mix(stops[j], stops[j + 1], (uint32_t)(p - j * 256));
  }
}

void setup() {
  if (mem) return;
  const size_t bytes = sizeof(Thing) * NP + sizeof(Cell) * N + 4 * N + 4096 + 2 * 6400 + 4 * (256 + 384 + 64) + 4 * (1024 + 384) + 4 * 312 * 5 + 2 * 1024 + 2 * GW * GH;
  mem = (uint8_t*)PFMem::alloc(bytes);
  if (!mem) return;
  uint8_t* q = mem;
  T = (Thing*)q, q += sizeof(Thing) * NP;
  CE = (Cell*)q, q += sizeof(Cell) * N;
  BUF = (uint32_t*)q, q += 4 * N;
  WATER = (uint32_t*)q, q += 4 * 256;
  BERRY = (uint32_t*)q, q += 4 * 384;
  FLOAT = (uint32_t*)q, q += 4 * 64;
  PUSH = (int32_t*)q, q += 4 * 1024;
  NEARBY = (int32_t*)q, q += 4 * 384;
  for (int32_t i = 0; i < 5; i++) B[i].path = (int32_t*)q, q += 4 * 312;
  SINE = (int16_t*)q, q += 2 * 1024;
  HEAD = (int16_t*)q, q += 2 * GW * GH;
  RIP = q, q += 4096;
  COV = q, q += 6400;
  LIT = q;
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, r = p * (512 - p), v = (int32_t)((int64_t)65536 * r / (327680 - r));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t y = 0; y < 64; y++)
    for (int32_t x = 0; x < 64; x++) RIP[y * 64 + x] = (uint8_t)((noise(x * 32, y * 80, 8, 20, 1) * 2 + noise(x * 64, y * 160, 16, 40, 2)) >> 2);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      Cell& c = CE[y * W + x];
      c.vine = (uint8_t)clip(((noise(x * 72, y * 72, 99, 99, 5) * 2 + noise(x * 176, y * 176, 99, 99, 6)) >> 1) - 124, 0, 150);
      c.bed = (uint8_t)((noise(x * 24, y * 24, 99, 99, 7) + noise(x * 56, y * 56, 99, 99, 8)) >> 1);
    }
  static const uint32_t WS[6] = {0x030c22, 0x05183c, 0x07305c, 0x0e5482, 0x3c90b4, 0x9cd4e4};
  static const uint32_t BS[6][5] = {
      {0x300006, 0x880416, 0xc40a22, 0xe41c2a, 0xff8c78}, {0x380206, 0xa00c14, 0xe01c1c, 0xf83420, 0xffa884},
      {0x1c000c, 0x500220, 0x82042a, 0xa80c34, 0xec6478}, {0x36000c, 0x940828, 0xd01038, 0xec2448, 0xff9498},
      {0x480804, 0xb42c14, 0xec4420, 0xff6428, 0xffc890}, {0x581818, 0xc06050, 0xf08c74, 0xffb098, 0xffe8d8}};
  static const uint32_t FS[4] = {0x5c2c00, 0xf09a00, 0xffd020, 0xfff4a0};
  ramp(WS, 6, WATER, 256);
  for (int32_t i = 0; i < 6; i++) ramp(BS[i], 5, BERRY + i * 64, 64);
  ramp(FS, 4, FLOAT, 64);
  // a ball as the panel shows it: for each of four sizes and each eighth of a LED it can stand at, 5 by 5 LEDs of
  // how much of each it covers and how lit it is there
  for (int32_t c = 0; c < 4; c++)
    for (int32_t p = 0; p < 64; p++)
      for (int32_t i = 0; i < 25; i++) {
        const int32_t r = RAD[c], ox = ((i % 5) - 2) * 16 + 1 - 2 * (p & 7), oy = (i / 5 - 2) * 16 + 1 - 2 * (p >> 3);
        int32_t m = 0, l = 0;
        for (int32_t k = 0; k < 16; k++) {
          const int32_t x = ox + (k & 3) * 4, y = oy + (k >> 2) * 4, d = r * r - x * x - y * y;
          if (d <= 0) continue;
          m++;
          l += clip(((isqrt((uint32_t)d * 256) * 43 >> 4) - x * 31 - y * 35) / r + 10, 0, 63);
        }
        COV[(c * 64 + p) * 25 + i] = (uint8_t)imin(m * 16, 255);
        LIT[(c * 64 + p) * 25 + i] = (uint8_t)(m ? l / m : 0);
      }
  // By the square of how far apart two things are, 256 where they should be: how much of the way between them to
  // move each, Q12. Past that, berries that nearly touch pull together a little.
  for (int32_t i = 0; i < 1024; i++) PUSH[i] = isqrt(2147483648u / (uint32_t)(2 * i + 1)) - 2048;
  for (int32_t i = 0; i < 384; i++) NEARBY[i] = i < 256 ? imin(PUSH[i], 9000) >> 1 : -((SINE[(i - 256) * 4] * 14) >> 14);
}

// how near things may come, by size; berries ride up on one another when the boom is hauled hard
static void fit() {
  const int32_t k = k1 > 0 ? 256 - ((k1 * 54) >> 8) : 256;
  for (int32_t a = 0; a < 4; a++)
    for (int32_t b = 0; b < 4; b++) {
      int32_t d = (WIDE[a] + WIDE[b]) >> 1;
      if (a < 3 && b < 3) d = (d * k) >> 8;
      INVD[a * 4 + b] = 16777216 / ((d * d) >> 12);
    }
  tight = k1;
}

static void berry(int32_t x, int32_t y, int32_t own, int32_t age) {
  for (int32_t k = 0; k < NB; k++) {
    slot = slot + 1 < NB ? slot + 1 : 0;
    Thing& b = T[slot];
    if (b.st != GONE) continue;
    b.st = AFLOAT;
    b.x = x;
    b.y = y;
    b.vx = b.vy = 0;
    b.own = (int8_t)own;
    b.age = (uint8_t)age;
    b.size = (uint8_t)rnd(3);
    const int32_t c = rnd(16);
    b.skin = c < 5 ? 0 : c < 9 ? 1 : c < 11 ? 2 : c < 13 ? 3 : c < 15 ? 4 : 5;
    return;
  }
}

// how many berries a strip gives
static int32_t crop() {
  const int32_t p = 274 / n;
  return clip(k3 < 0 ? p + ((p * 200 * k3) >> 16) : p + ((p * 115 * k3) >> 16), 12, (NB - 10) / n);
}
static inline int32_t tall() { return H / n; }
static inline Boom& strip(int32_t y) { return B[imin(y * n / H, n - 1)]; }

// where the boom will lie: in from one side and round an oval as long as it is
static void plan(Boom& b) {
  int32_t* P = b.path;
  constexpr int32_t top = 29 * Q;
  b.side = rnd(2) ? 1 : -1;
  b.turn = rnd(2) ? 1 : -1;
  b.cx = (26 + rnd(13) + ((k4 * 7) >> 8)) * Q;  // where the wind will have them
  b.cy = (b.mid + rnd(9) - 4) * Q;
  // a circle of that length, squeezed to fit the strip and pulled out sideways by as much
  const int32_t r = (b.M - 2) * LINK * 10 / 63, low = ((tall() >> 1) - rnd(3)) * Q;
  int32_t ry = imin(r, low), rx = 2 * r - ry;
  if (rx > top) {
    ry = 2 * r - top;
    rx = top;
  }
  b.rx = rx;
  b.ry = ry;
  const int32_t sx = b.cx + b.side * rx, edge = b.side > 0 ? 67 * Q : -3 * Q;
  b.e = clip(iabs(edge - sx) / LINK, 1, 30);
  for (int32_t k = 0; k < b.e; k++) {
    P[k * 2] = edge + (sx - edge) * k / b.e;
    P[k * 2 + 1] = b.cy - b.turn * (3 * Q * (b.e - k) / b.e);
  }
  int32_t a = b.side > 0 ? 0 : 512 * 256;
  for (int32_t k = b.e; k < b.e + b.M + 1; k++) {
    const int32_t c = cs(a >> 8) >> 2, d = sn(a >> 8) >> 2, u = rx >> 4, v = ry >> 4;
    P[k * 2] = b.cx + ((c * u) >> 8);
    P[k * 2 + 1] = b.cy + ((d * v) >> 8);
    const int32_t lx = (d * u) >> 14, ly = (c * v) >> 14;  // how far a step of angle goes, 64ths of a LED
    a += b.turn * b.side * (LINK * 652 / imax(isqrt((uint32_t)(lx * lx + ly * ly)), 64));
  }
}
static void lane(Boom& b) {
  const int32_t l = b.up ? b.lanes - 1 - b.lane : b.lane;
  b.my = (b.mid - (tall() >> 1)) * Q + tall() * Q * (2 * l + 1) / (2 * b.lanes);
}
static void beat(Boom& b) {
  b.ph = BEAT;
  b.lanes = clip(tall() / 13, 1, 4);
  b.lane = 0;
  b.done = 0;
  b.want = crop();
  plan(b);
  b.dir = rnd(2) ? 1 : -1;
  b.mx = b.dir > 0 ? -12 * Q : 76 * Q;
  b.up = rnd(2);
  lane(b);
}
static void lay(Boom& b) {
  b.ph = LAY;
  b.s = 0;
}
static inline void put(int32_t p, int32_t x, int32_t y) {
  Thing& f = T[p];
  f.x = x;
  f.y = y;
  f.vx = f.vy = 0;
  f.st = AFLOAT;
}

// the field as it stands when the panel comes on: one strip hauled in, the next being boomed, the next beaten
static void start() {
  n = want + 1;
  for (int32_t i = 0; i < NP; i++) T[i].st = GONE;
  const int32_t M = FLOATS[want];
  for (int32_t i = 0; i < n; i++) {
    Boom& b = B[i];
    int32_t* path = b.path;
    b = Boom();
    b.path = path;
    b.i = i;
    b.at = NB + i * M;
    b.M = M;
    b.ph = BEAT;
    b.mid = H * (2 * i + 1) / (2 * n);
    b.turn = b.side = b.out = b.lanes = b.dir = 1;
    for (int32_t k = 0; k < M; k++) {
      T[b.at + k].size = 3;
      T[b.at + k].own = (int8_t)i;
    }
    const int32_t o = (i + 3 - ((n >> 1) % 3)) % 3, c = crop();
    plan(b);
    if (o == 0) {
      for (int32_t k = 0; k < c; k++) {
        const int32_t a = rnd(1024), r = isqrt((uint32_t)rnd(256) * 200);
        berry(b.cx + (((cs(a) >> 6) * ((b.rx >> 4) * r >> 8)) >> 4), b.cy + (((sn(a) >> 6) * ((b.ry >> 4) * r >> 8)) >> 4), i, 255);
      }
      for (int32_t k = 0; k < M; k++) put(b.at + k, b.path[(b.e + k) * 2], b.path[(b.e + k) * 2 + 1]);
      b.m = M;
      b.ph = HAUL;
      b.cnt = c;
      b.tm = 700 + rnd(200);
    } else if (o == 1) {
      for (int32_t k = 0; k < c; k++) {
        const int32_t x = rnd(1024) << 8, y = (b.mid - (tall() >> 1)) * Q + (rnd(tall() * 16) << 8);
        berry(x, y, -1, 255);
      }
      lay(b);
    } else beat(b);
  }
  for (int32_t y = 0; y < H; y++) {
    const uint8_t f = strip(y).ph == BEAT ? 255 : 0;
    for (int32_t p = y * W; p < y * W + W; p++) CE[p].fruit = f, CE[p].foam = 0;
  }
  gust = 0;
  nextGust = 900 + rnd(900);
}

// which berries are inside the boom
static void census(Boom& b) {
  const int32_t m = b.m;
  const Thing* F = T + b.at;
  int32_t c = 0;
  for (int32_t i = 0; i < NB; i++) {
    Thing& g = T[i];
    if (g.st != AFLOAT || (g.own >= 0 && g.own != b.i)) continue;
    const int32_t x = g.x >> 4, y = g.y >> 4;
    bool on = false;
    int32_t xj = F[m - 1].x >> 4, yj = F[m - 1].y >> 4;
    for (int32_t k = 0; k < m; k++) {
      const int32_t xk = F[k].x >> 4, yk = F[k].y >> 4;
      if ((yk > y) != (yj > y) && x < xk + (xj - xk) * (y - yk) / (yj - yk)) on = !on;
      xj = xk;
      yj = yk;
    }
    g.own = on ? (int8_t)b.i : (int8_t)-1;
    if (on) c++;
  }
  b.cnt = c;
}

// white water, r LEDs about a place
static void froth(int32_t x, int32_t y, int32_t r, int32_t k) {
  const int32_t cx = x >> 12, cy = y >> 12, e = r * r + 1;
  for (int32_t v = imax(cy - r, 0); v <= imin(cy + r, H - 1); v++)
    for (int32_t u = imax(cx - r, 0); u <= imin(cx + r, W - 1); u++) {
      const int32_t d = (u - cx) * (u - cx) + (v - cy) * (v - cy);
      uint8_t& f = CE[v * W + u].foam;
      if (d < e) f = (uint8_t)imin(255, f + k * (e - d) / e);
    }
}

static void off(Boom& b, int32_t tm) {
  b.ph = OFF;
  b.tm = tm;
  for (int32_t i = 0; i < NB; i++) {
    Thing& g = T[i];
    if (g.own != b.i || g.st != AFLOAT) continue;
    g.own = -1;
    g.vx += (g.x - b.gx) >> 7;
    g.vy += (g.y - b.gy) >> 7;
  }
}

static void step(Boom& b) {
  b.tm--;
  if (b.ph == BEAT) {
    b.mx += b.dir * 1250;
    const int32_t ix = b.mx >> 12, iy = b.my >> 12;
    if (ix > -7 && ix < 71) {
      const int32_t u = ix - b.dir * 5;
      for (int32_t v = imax(iy - 7, 0); v <= imin(iy + 7, H - 1); v++)
        for (int32_t w = imax(u - 1, 0); w <= imin(u + 1, W - 1); w++) {
          Cell& c = CE[v * W + w];
          c.fruit >>= 1;
          c.foam = (uint8_t)imin(255, c.foam + (iabs(v - iy) > 5 ? 26 : 14));
        }
      const int32_t due = b.want * (b.lane * 64 + clip(b.dir > 0 ? ix : 63 - ix, 0, 64)) / (64 * b.lanes);
      while (b.done < due) {
        const int32_t x = u * Q + (rnd(64) << 7), y = b.my + (rnd(256) - 128) * 208;
        berry(x, y, -1, 0);
        b.done++;
      }
    }
    if (ix < -14 || ix > 78) {
      b.lane++;
      if (b.lane >= b.lanes) lay(b);
      else {
        b.dir = -b.dir;
        lane(b);
      }
    }
    return;
  }
  if (b.ph == LAY) {
    const int32_t* P = b.path;
    const int32_t last = (b.e + b.M - 1) << 8;
    b.s = imin(b.s + 34, last);  // 256ths of a link
    for (int32_t k = 0; k < b.M; k++) {
      const int32_t a = b.s - k * 256, p = b.at + k;
      if (a < 0) {
        T[p].st = GONE;
        continue;
      }
      const int32_t j = (a >> 8) * 2, f = a & 255;
      put(p, P[j] + (((P[j + 2] - P[j]) * f) >> 8), P[j + 1] + (((P[j + 3] - P[j + 1]) * f) >> 8));
    }
    if (b.s == last) {
      b.ph = HAUL;
      b.m = b.M;
      b.tm = 420 + rnd(360);
      census(b);
    }
    return;
  }
  if (b.ph == OFF) {
    if (b.belt > 0) b.belt -= 4;
    if (b.tm > 0) return;
    b.belt = b.m = 0;
    for (int32_t k = 0; k < b.M; k++) T[b.at + k].st = GONE;
    if (b.spill) {
      b.spill = 0;
      plan(b);
      lay(b);
    } else beat(b);
    return;
  }
  if ((t + (uint32_t)b.i * 7u) % 24u == 0) census(b);
  // as many floats round the loop as what it holds needs, and the rest hauled out of it
  const int32_t room = 202 - ((k1 * (k1 > 0 ? 70 : b.ph == PUMP ? 84 : 290)) >> 8);  // 16ths of a square LED to a berry
  const int32_t need = clip((isqrt((uint32_t)(((b.cnt + 2) * room) >> 4) * 51472u) << 6) / LINK, 7, b.M);
  if ((t & 7) == 0) b.m += b.m > need ? -1 : b.m < need ? 1 : 0;
  if (b.ph == HAUL) {
    if (b.tm > 0) return;
    // a raft waits for the next to be boomed, so the field is never bare
    if (n > 1 && b.tm > -1200) {
      bool next = false;
      for (int32_t i = 0; i < n; i++) next = next || (i != b.i && (B[i].ph == HAUL || (B[i].ph == LAY && B[i].s > B[i].M * 128)));
      if (!next) return;
    }
    if (rnd(6) == 0) {
      b.spill = 1;
      off(b, 330);
      return;
    }
    b.ph = PUMP;
    b.belt = b.pump = 0;
    b.out = b.cx > 32 * Q ? 1 : -1;
    b.bx = b.out > 0 ? 51 * Q : 13 * Q;
    b.by = b.cy;
    b.tm = 3600;
  } else if (b.belt < 256) b.belt += 4;
  else if (b.cnt <= 2 || b.tm <= 0) off(b, 260);
}

// everything afloat keeps out of everything else's way
static void contact() {
  memset(HEAD, 0xff, 2 * GW * GH);
  for (int32_t i = 0; i < NP; i++) {
    Thing& a = T[i];
    if (a.st != AFLOAT) continue;
    const int32_t c = clip((a.x + G0) >> 14, 1, GW - 2) + clip((a.y + G0) >> 14, 0, GH - 2) * GW;
    a.next = HEAD[c];
    HEAD[c] = (int16_t)i;
  }
  for (int32_t c = 0; c < GW * (GH - 1); c++)
    for (int32_t i = HEAD[c]; i >= 0; i = T[i].next) {
      Thing& a = T[i];
      const int32_t* inv = INVD + a.size * 4;
      for (int32_t q = 0; q < 5; q++)
        for (int32_t j = q ? HEAD[c + ASIDE[q]] : a.next; j >= 0; j = T[j].next) {
          Thing& b = T[j];
          const int32_t dx = a.x - b.x, dy = a.y - b.y;
          if ((uint32_t)(dx + 16383) > 32766u || (uint32_t)(dy + 16383) > 32766u) continue;
          const int32_t u = (((dx * dx + dy * dy) >> 12) * inv[b.size]) >> 16;
          if (u >= 384) continue;
          int32_t k = NEARBY[u];
          bool mi = true, mj = true;
          if (i >= NB || j >= NB) {
            if (k < 0) continue;
            // a boom that is being laid does not give
            const bool li = i >= NB && B[a.own].ph == LAY, lj = j >= NB && B[b.own].ph == LAY;
            if (li || lj) {
              k *= 2;
              mi = !li;
              mj = !lj;
            } else if (i >= NB && j >= NB && iabs(i - j) < 3) continue;
          }
          const int32_t px = (dx * k) >> 12, py = (dy * k) >> 12;
          if (mi) {
            a.x += px;
            a.y += py;
            a.vx += px >> 3;
            a.vy += py >> 3;
          }
          if (mj) {
            b.x -= px;
            b.y -= py;
            b.vx -= px >> 3;
            b.vy -= py >> 3;
          }
        }
    }
}
static inline void tie(Thing& a, Thing& b) {
  const int32_t dx = clip(a.x - b.x, -30000, 30000), dy = clip(a.y - b.y, -30000, 30000);
  const int32_t u = (((dx * dx + dy * dy) >> 12) * LINKS) >> 16, k = imin(PUSH[u < 1023 ? u : 1023], 6000);
  const int32_t px = (dx * k) >> 12, py = (dy * k) >> 12;
  a.x += px;
  a.y += py;
  a.vx += px >> 3;
  a.vy += py >> 3;
  b.x -= px;
  b.y -= py;
  b.vx -= px >> 3;
  b.vy -= py >> 3;
}
static void links(Boom& b) {
  Thing* F = T + b.at;
  for (int32_t r = 0; r < 3; r++) {
    for (int32_t k = 0; k + 1 < b.M; k++) tie(F[k], F[k + 1]);
    if (b.ph != OFF) tie(F[0], F[b.m - 1]);
  }
  if (b.ph != OFF)
    for (int32_t k = 0; k < b.m; k++) {
      F[k].x = clip(F[k].x, Q, 63 * Q);
      F[k].y = clip(F[k].y, Q, 127 * Q);
    }
}

static void tick() {
  t++;
  drift = (drift + 6 + (k4 >> 3)) & 2047;
  for (int32_t i = 0; i < n; i++) step(B[i]);
  // a gust crosses now and then
  if (--nextGust <= 0) {
    nextGust = 1300 + rnd(1700);
    gust = 1;
    gustD = k4 > 24 ? 1 : k4 < -24 ? -1 : rnd(2) ? 1 : -1;
    gustX = gustD > 0 ? -20 * Q : 84 * Q;
  }
  if (gust) {
    gustX += gustD * 2600;
    if (gustX < -24 * Q || gustX > 88 * Q) gust = 0;
  }
  const int32_t wind = (k4 * 38) >> 8, t0 = (int32_t)t;
  for (int32_t i = 0; i < NP; i++) {
    Thing& a = T[i];
    if (a.st != AFLOAT) continue;
    if (i < NB && a.age < 255) a.age = (uint8_t)imin(255, a.age + 8);
    int32_t w = wind;
    if (gust && iabs(a.x - gustX) < 14 * Q) w += gustD * 60;
    a.vx += (sn((a.y >> 9) + (a.x >> 11) + t0 * 2) >> 9) + w - (a.vx >> 3);
    a.vy += (cs((a.x >> 9) - (a.y >> 11) + t0) >> 9) - (a.vy >> 3);
  }
  for (int32_t q = 0; q < n; q++) {
    Boom& b = B[q];
    if (b.ph < HAUL) {
      // while the boom goes round, the crew blow the berries that lie wide of it in towards the middle
      if (b.ph == LAY || b.lane == b.lanes - 1) {
        const int32_t half = (tall() * Q) >> 1, rx = b.rx >> 8, ry = b.ry >> 8;
        for (int32_t i = 0; i < NB; i++) {
          Thing& a = T[i];
          if (a.own >= 0 || a.st != AFLOAT || iabs(a.y - b.mid * Q) > half) continue;
          const int32_t dx = b.cx - a.x, dy = b.cy - a.y, u = dx / rx, v = dy / ry;
          if (u * u + v * v < 48000) continue;
          a.vx += dx >> 11;
          a.vy += dy >> 11;
        }
      }
      continue;
    }
    Thing* F = T + b.at;
    const int32_t o = b.side;
    if (b.ph == OFF) {
      for (int32_t k = 0; k < b.M; k++) F[k].vx += o * (50 + k * 5);
      continue;
    }
    // the raft is held where it was boomed, then brought to the pump
    int32_t cx = 0, cy = 0;
    for (int32_t k = 0; k < b.m; k++) {
      cx += F[k].x >> 4;
      cy += F[k].y >> 4;
    }
    b.gx = cx = (cx / b.m) * 16;
    b.gy = cy = (cy / b.m) * 16;
    int32_t gx = b.cx, gy = b.cy;
    if (b.ph == PUMP) {
      gx = b.bx - b.out * imax(b.m * LINK * 10 / 63 - 5 * Q, 0);
      gy = b.by;
    }
    const int32_t fx = clip((gx - cx) >> 8, -90, 90), fy = clip((gy - cy) >> 8, -90, 90);
    const bool draws = b.ph == PUMP && b.belt >= 256;
    for (int32_t i = 0; i < NB; i++) {
      Thing& a = T[i];
      if (a.own != b.i || a.st != AFLOAT) continue;
      a.vx += fx;
      a.vy += fy;
      if (draws) {
        a.vx += clip((b.bx - a.x) >> 10, -24, 24);
        a.vy += clip((b.by - a.y) >> 10, -24, 24);
      }
    }
    for (int32_t k = 0; k < b.m; k++) {
      F[k].vx += fx;
      F[k].vy += fy;
    }
    for (int32_t k = b.m; k < b.M; k++) F[k].vx += o * (b.ph == PUMP ? 24 : 70);
    if (!draws) continue;
    b.pump += 40 + (b.cnt >> 1);
    int32_t best = -1, bd = 1638400;
    for (int32_t i = 0; i < NB; i++) {
      Thing& a = T[i];
      if (a.own != b.i || a.st != AFLOAT) continue;
      const int32_t dx = (b.bx - a.x) >> 4, dy = (b.by - a.y) >> 4;
      if (iabs(dx) > 3500 || iabs(dy) > 3500) continue;
      const int32_t d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = i;
      }
      a.vx += dx >> 6;
      a.vy += dy >> 6;
    }
    if (b.pump >= 256 && best >= 0) {
      b.pump = 0;
      T[best].st = RIDING;
      b.cnt--;
    }
    if ((t & 3) == 0) froth(b.bx - b.out * 2 * Q, b.by, 4, 40);
  }
  for (int32_t i = 0; i < NP; i++) {
    Thing& a = T[i];
    if (a.st == AFLOAT) {
      a.x += a.vx;
      a.y += a.vy;
      if (i < NB) {
        a.x = clip(a.x, Q, 63 * Q);  // the banks
        if (a.y < -5 * Q || a.y > 133 * Q) {
          a.st = GONE;
          a.own = -1;
        }
      }
    } else if (a.st == RIDING) {
      const Boom& b = B[a.own];
      a.x += b.out * 1000;
      a.y += (b.by + (hash(i, 3) - 128) * 26 - a.y) >> 3;
      if (a.x < -3 * Q || a.x > 67 * Q) {
        a.st = GONE;
        a.own = -1;
      }
    }
  }
  contact();
  for (int32_t i = 0; i < n; i++)
    if (B[i].ph >= HAUL) links(B[i]);
  // the foam goes, and the next crop reddens under the water
  for (int32_t k = 0; k < 16; k++) {
    const int32_t y = (int32_t)((t * 16u + (uint32_t)k) & 127u);
    const int32_t up = strip(y).ph >= HAUL ? 3 : 0;
    for (int32_t p = y * W; p < y * W + W; p++) {
      Cell& c = CE[p];
      c.foam = (uint8_t)(c.foam - ((c.foam + 15) >> 4));
      c.fruit = (uint8_t)imin(255, c.fruit + up);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &haulK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &boomsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cropK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &breezeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!mem) return;
  k1 = knob256(haulK, -256, 256);
  k3 = knob256(cropK, -256, 256);
  k4 = knob256(breezeK, -256, 256);
  const int32_t w = (knob256(boomsK, 0, 1024) + 128) >> 8;
  if (tight != k1) fit();
  if (!init || w != want) {
    if (!init) {
      rs = (uint32_t)esp_random();
      if (!rs) rs = 1;
    }
    want = w;
    start();
    for (int32_t i = init ? 200 : 0; i < 260; i++) tick();
    init = true;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// a ball at a place, its colours from pal, k in 256ths of it there and l steps lighter
static void ball(int32_t x, int32_t y, int32_t c, const uint32_t* pal, int32_t k, int32_t l) {
  const int32_t X = x >> 9, Y = y >> 9, u = (X >> 3) - 2, v = (Y >> 3) - 2, o = (c * 64 + (Y & 7) * 8 + (X & 7)) * 25;
  const uint8_t* a = COV + o;
  const uint8_t* s = LIT + o;
  const int32_t i0 = imax(-u, 0), i1 = imin(W - u, 5);
  for (int32_t j = 0; j < 5; j++, a += 5, s += 5) {
    if ((uint32_t)(v + j) >= (uint32_t)H) continue;
    uint32_t* p = BUF + (v + j) * W + u;
    for (int32_t i = i0; i < i1; i++)
      if (a[i]) p[i] = mix(p[i], pal[clip(s[i] + l, 0, 63)], (uint32_t)(a[i] * k) >> 8);
  }
}
// and the dark it leaves on the water, down and to the right
static void under(int32_t x, int32_t y, int32_t c, int32_t k) {
  const int32_t X = (x + 2600) >> 9, Y = (y + 3600) >> 9, u = (X >> 3) - 2, v = (Y >> 3) - 2;
  const uint8_t* a = COV + (c * 64 + (Y & 7) * 8 + (X & 7)) * 25;
  const int32_t i0 = imax(-u, 0), i1 = imin(W - u, 5);
  for (int32_t j = 0; j < 5; j++, a += 5) {
    if ((uint32_t)(v + j) >= (uint32_t)H) continue;
    uint32_t* p = BUF + (v + j) * W + u;
    for (int32_t i = i0; i < i1; i++)
      if (a[i]) p[i] = mix(p[i], 0x020814u, (uint32_t)(a[i] * k) >> 8);
  }
}
// one of the crew from above, facing (fx, fy): shoulders, two hands, a hat
static void hand(int32_t x, int32_t y, int32_t fx, int32_t fy, uint32_t coat) {
  const int32_t l = imax(isqrt((uint32_t)((fx >> 6) * (fx >> 6) + (fy >> 6) * (fy >> 6))), 1), cx = x >> 12, cy = y >> 12;
  fx = fx * 4 / l;
  fy = fy * 4 / l;  // 256 long
  for (int32_t j = imax(cy - 5, 0); j <= imin(cy + 5, H - 1); j++)
    for (int32_t i = imax(cx - 5, 0); i <= imin(cx + 5, W - 1); i++) {
      const int32_t dx = (i * Q + 2048 - x) >> 8, dy = (j * Q + 2048 - y) >> 8;  // 16ths of a LED
      const int32_t a = (dx * fx + dy * fy) >> 8, c = iabs((dy * fx - dx * fy) >> 8), r = a * a + c * c;
      const int32_t body = clip(900 - ((a * a * 300 + c * c * 96) >> 8), 0, 256), arm = clip(600 - (a - 34) * (a - 34) - (c - 30) * (c - 30), 0, 256);
      const int32_t hat = clip(860 - r, 0, 256), k = imax(body, arm);
      uint32_t& p = BUF[j * W + i];
      if (k) p = mix(p, coat, (uint32_t)k);
      if (hat) p = mix(p, r < 220 ? 0xfff4d0u : 0xe0b870u, (uint32_t)hat);
    }
}
// the belt that lifts the berries out over the side
static void belt(const Boom& b) {
  const int32_t o = b.out, k = imin(b.belt, 256), edge = o > 0 ? 67 * Q : -3 * Q;
  const int32_t tip = (edge + ((b.bx - edge) >> 8) * k) >> 12, y = b.by >> 12, run = o * ((int32_t)(t * 1000u) >> 8);
  const int32_t i0 = o > 0 ? imax(tip, 0) : 0, i1 = o > 0 ? W - 1 : imin(tip, W - 1);
  for (int32_t j = imax(y - 3, 0); j <= imin(y + 3, H - 1); j++)
    for (int32_t i = i0; i <= i1; i++) BUF[j * W + i] = iabs(j - y) == 3 ? 0xa8b8c8u : ((i * 16 - run) & 127) < 32 ? 0x50647cu : 0x202c40u;
  for (int32_t i = 0; i < NB; i++)
    if (T[i].st == RIDING && T[i].own == b.i) ball(T[i].x, T[i].y, T[i].size, BERRY + T[i].skin * 64, 256, 6);
}
// the beater from above: a reel that thrashes the water behind a small tractor
static void beater(const Boom& b) {
  const int32_t x = b.mx >> 12, y = b.my >> 12, d = b.dir, spin = (int32_t)(t * 24u), roll = (int32_t)(t >> 2);
  for (int32_t j = -7; j <= 7; j++)
    for (int32_t i = -6; i <= 7; i++) {
      const int32_t u = x + i * d, v = y + j, w = iabs(j);
      if (u < 0 || u >= W || v < 0 || v >= H) continue;
      uint32_t c;
      if (i <= -3) c = w == 7 ? 0x707880 : ((i * 64 + spin) & 255) < 100 ? 0xf0f4f0 : 0x38424c;
      else if (w <= 2) c = i == 7 ? 0xfff0a0 : i >= 3 ? (w == 0 ? 0xffa820 : 0xf07800) : i >= 0 ? (w < 2 ? 0xffe8b0 : 0x802800) : 0xc85c00;
      else if (w <= 4 && ((i >= -2 && i <= 2) || (i >= 5 && i <= 6 && w == 3))) c = ((i * 2 + roll) & 3) < 2 ? 0x101418 : 0x303840;
      else continue;
      BUF[v * W + u] = c;
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!mem || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the water: sky in it, two sets of ripples crossing, and the vines showing through where they still bear
  const int32_t r1 = drift >> 5, r2 = (int32_t)(t * 9u) >> 5, gu = gust ? gustX >> 12 : -999, far = (int32_t)(t >> 2);
  uint32_t* buf = BUF;
  const Cell* c = CE;
  for (int32_t y = 0; y < H; y++) {
    const int32_t v = (y * 7 + (int32_t)(t >> 1)) & 32767, c0 = noise(far & 16383, v, 64, 128, 11), c1 = noise((far + 420) & 16383, v, 64, 128, 11);
    const uint8_t* A = RIP + ((y + r2) & 63) * 64;
    const uint8_t* D = RIP + ((y - r2) & 63) * 64;
    int32_t sky = c0 * 64;
    for (int32_t x = 0; x < W; x++, sky += c1 - c0, buf++, c++) {
      const int32_t rip = A[(x - r1) & 63] + D[(x + r1 + 29) & 63] - 188;
      int32_t l = (sky >> 7) + (c->bed >> 2) + (rip >> 1) - 12;
      const int32_t g = iabs(x - gu);
      if (g < 14) l += (rip * (14 - g)) >> 4;
      uint32_t w = WATER[clip(l, 0, 255)];
      const int32_t f = (c->fruit * c->vine) >> 8;
      if (f) w = mix(w, 0x641428u, (uint32_t)f);
      if (c->foam) {
        const int32_t e = (c->foam * clip(rip + 150, 40, 256)) >> 8;
        if (e > 4) w = mix(w, 0xc8e4ecu, (uint32_t)e);
      }
      *buf = w;
    }
  }
  for (int32_t i = 0; i < NB; i++)
    if (T[i].st == AFLOAT) under(T[i].x, T[i].y, T[i].size, 150);
  const int32_t s5 = (int32_t)(t * 5u), s3 = (int32_t)(t * 3u);
  for (int32_t i = 0; i < NB; i++) {
    const Thing& a = T[i];
    if (a.st != AFLOAT) continue;
    // the swell goes through a raft as light
    const int32_t l = (sn((a.x >> 8) + (a.y >> 7) + s5) + sn((a.x >> 7) - (a.y >> 8) - s3)) >> 12;
    ball(a.x, a.y, a.size, BERRY + a.skin * 64, a.age + 1, l);
  }
  for (int32_t q = 0; q < n; q++) {
    const Boom& b = B[q];
    const Thing* F = T + b.at;
    for (int32_t k = 0; k < b.M; k++)
      if (F[k].st) under(F[k].x, F[k].y, 3, 130);
    for (int32_t k = 0; k < b.M; k++)
      if (F[k].st) ball(F[k].x, F[k].y, 3, FLOAT, 256, 0);
    if (b.belt > 0) belt(b);
    if (b.ph == LAY) {
      if (F[1].st) hand(F[0].x, F[0].y, F[0].x - F[1].x, F[0].y - F[1].y, 0x18a8f0u);
    } else if (b.ph == HAUL || b.ph == PUMP) {
      hand(F[0].x, F[0].y, F[0].x - b.gx, F[0].y - b.gy, 0x18a8f0u);
      const Thing& h = F[b.m >> 1];
      if (b.m > 16) hand(h.x, h.y, b.gx - h.x, b.gy - h.y, 0x80e020u);
    } else if (b.ph == BEAT) beater(b);
  }
  buf = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, buf++) PFCanvas::setPixel(x, y, (uint8_t)(*buf >> 16), (uint8_t)(*buf >> 8), (uint8_t)*buf);
  PFCanvas::present();
}
}  // namespace WetHarvest
