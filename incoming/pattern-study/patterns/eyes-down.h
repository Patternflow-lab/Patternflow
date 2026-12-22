// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Eyes Down
// Author:  patternflow-lab
// Lineage: original, pattern round 657
// Twin:    incoming/pattern-study/patterns/eyes-down.js (the JavaScript is the source of truth)
// Round:   657
//
// The device's copy of Eyes Down, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 119 KB in one piece from the heap: the frame, which pompom owns each LED,
// three textures of wool, and the light on a ball for each of 76 by 76 places across it. PFMem takes PSRAM first. The
// wool is cut to length again only when K4 moves, so a LED of it is one read of the light, one of the cut wool and one
// of its colour, and a LED behind a nearer pompom is not drawn. The first frame runs 200 ticks, so that the heap has
// already settled. No libm call runs after setup().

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

namespace EyesDown {
const char* NAME = "Eyes Down";
const char* const KNOB_LABELS[4] = {"Tip", "Pompoms", "Eyes", "Shag"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t Q = 4096;      // places are in 4096ths of a LED and turns in 2^20ths
constexpr int32_t NB = 28;       // most pompoms
constexpr int32_t NE = 8;        // most eyes on one
constexpr int32_t NP = 400;      // most pairs of them near enough to touch
static const uint8_t MANY[5] = {5, 8, 12, 19, 28};
static const int16_t MEAN[5] = {4250, 3400, 2720, 2120, 1650};  // how many, and their radius in 256ths of a LED
static const uint32_t DYES[14] = {0xff2e7a, 0xffc21a, 0x20c8f0, 0x7be028, 0x9a4cff, 0xff6a1a, 0xffdaa8, 0x18d0a0, 0xff3030, 0x3a66ff, 0xff9ac0, 0x9cf4c0, 0xb8a8ff, 0xe030d8};
static const uint8_t MATES[14] = {6, 5, 6, 1, 0, 6, 8, 1, 1, 2, 4, 9, 1, 2};  // the yarn wound in with each
constexpr int32_t TS = 64, TC = 16;  // the wool is drawn once, 64 cells across and 16 to a pompom's radius
constexpr int32_t TUFTS = 520;
constexpr int32_t RUNG = 80;  // a yarn's place in RAMP: 64 steps and room to run over

float tipK = 0.0f, pompomsK = 2.0f, eyesK = 0.0f, shagK = 0.06f;  // where the Lab opens them

struct Eye {
  int16_t x[3], y[3], r[3], ex, ey, er;
  int32_t X, Y, qx, qy, vx, vy, on;
};
struct Pom {
  int32_t x, y, a, vx, vy, w, x0, y0, a0, r, q, goal, big, c, d, yarn, hx, hy, hu, hv, sx, sy, mx, my, mr, out;
  Eye e[NE];
};
struct Pair {
  uint8_t i, j;
  int16_t R, wi;
};

static uint8_t* mem = nullptr;
static uint32_t* BUF;     // the frame a column at a time, packed colours
static uint32_t* RAMP;    // each yarn from the dark between its tufts to the light on their tips
static Pom* B;
static Pair* P;
static int32_t* LAMP;     // the light, for each 16th of a radius across and down from the middle of a pompom
static uint16_t* CUT;     // the wool as long as K4 has it
static uint8_t* WOOL[3];  // clipped, plain and long, each 4096 cells and then a quarter as many for small pompoms
static uint8_t* OWN;      // the last pompom to cover each LED whole, so those behind it are not drawn there
static uint8_t* NEED;     // how long the wool must be to reach a cell, 255 for never
static uint8_t* YARN;     // which tufts are of the other yarn: here and there, a belt, a half
static uint32_t PEARL[33];  // the white of an eye, from the light round to the shade
static int16_t SINE[1024];
static uint32_t seed = 0, rs = 1;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, len = 999, solid[2], sag = 0, want = 2, have = 0, np = 0, card = 0, dealt = 0;
static int32_t lean = 0, aim = 0, pick = 400, hold = 0, way = 1, dn = 0, G = 0, gx = 0, gy = 0, next = 0, ev = 0, et = 0, turn = 0, side = 1;
static uint8_t deck[14] = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13}, hand[4] = {0, 1, 2, 3};
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static uint8_t ROOT[256];  // 16 times the root of each number up to 255
static inline int32_t isqrt(int32_t n) {
  if (n < 256) return n > 0 ? ROOT[n] >> 4 : 0;
  // the root of the top 8 bits, put right once by dividing, is out by one at most
  const int32_t s = (25 - __builtin_clz((uint32_t)n)) & ~1;
  int32_t r = ((ROOT[n >> s] + 1) << (s >> 1)) >> 4;
  r = (r + n / r) >> 1;
  return r - (r * r > n);
}
static inline int32_t sn(int32_t a) { return SINE[a & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[(a + 256) & 1023]; }
// one colour over another, and the same with what is under it in shade
static inline uint32_t over(uint32_t a, uint32_t b, uint32_t k, uint32_t z) {
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) { return over(a, b, k, 256u - k); }
static inline uint32_t dim(uint32_t c, uint32_t k) { return ((((c & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((c & 0xff00u) * k) >> 8) & 0xff00u); }
static int32_t rnd(int32_t q) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % q;
}
static int32_t step(int32_t q) {
  seed ^= seed << 13;
  seed ^= seed >> 17;
  seed ^= seed << 5;
  return (int32_t)(seed >> 16) % q;
}
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }

// tuft over tuft, from the rim in to the middle
static void wool(uint8_t* S, int32_t L, int32_t k) {
  seed = 0x5eed1234;
  memset(S, k ? 64 : 150, TS * TS);
  for (int32_t i = 0; i < TUFTS; i++) {
    const bool thin = k == 2 && (i & 1);  // long wool lies in fewer, thicker locks
    const int32_t ph = (isqrt((TUFTS - i) * 65536 / TUFTS) * 244) >> 8, up = sn(ph);
    const int32_t th = step(1024), tw = th + step(147) - 73, len = (((L * (90 + ((192 * up) >> 14))) >> 8) * (180 + step(154))) >> 8;
    const int32_t wd = (k == 2 ? 440 : 310) + step(130), v = k == 2 ? 176 + step(80) : 184 + step(72);
    const int32_t x0 = (cs(th) * ((up * 3768) >> 14)) >> 14, y0 = (sn(th) * ((up * 3768) >> 14)) >> 14;
    const int32_t dx = (cs(tw) * len) >> 14, dy = (sn(tw) * len) >> 14, ll = imax(len * len, 1);
    const uint8_t yarn = (uint8_t)((step(256) < 90 ? 1 : 0) | (iabs(y0) < 1200 ? 2 : 0) | (x0 > 0 ? 4 : 0));
    if (thin) continue;
    const int32_t ax = clip((imin(x0, x0 + dx) - wd + 8064) >> 8, 0, 63), bx = clip((imax(x0, x0 + dx) + wd + 8320) >> 8, 0, 63);
    const int32_t ay = clip((imin(y0, y0 + dy) - wd + 8064) >> 8, 0, 63), by = clip((imax(y0, y0 + dy) + wd + 8320) >> 8, 0, 63);
    for (int32_t y = ay; y <= by; y++)
      for (int32_t x = ax; x <= bx; x++) {
        const int32_t ux = x * 256 - 8064 - x0, uy = y * 256 - 8064 - y0, t = clip((ux * dx + uy * dy) / ((ll >> 4) + 1) * 16, 0, 256);
        const int32_t ex = ux - ((dx * t) >> 8), ey = uy - ((dy * t) >> 8), r = (wd * (256 - ((t * 154) >> 8))) >> 8, e = ex * ex + ey * ey;
        if (e >= (r + 128) * (r + 128)) continue;
        const int32_t a = imin(r + 128 - isqrt(e), 256), p = y * TS + x;
        S[p] = (uint8_t)(S[p] + (((((v * (k == 2 ? 88 + ((168 * t) >> 8) : 150 + ((106 * t) >> 8))) >> 8) - S[p]) * a) >> 8));
        if (k == 1 && a > 128) YARN[p] = yarn;
        if (k == 2 && a > 128) NEED[p] = (uint8_t)imin(NEED[p], clip(((t - 30) * 290) >> 8, 0, 254));
      }
  }
}

void setup() {
  if (mem) return;
  constexpr size_t size = 4 * (N + RUNG * 14) + sizeof(Pom) * NB + 4 * 5776 + sizeof(Pair) * NP + 7 * 5120 + N;
  mem = (uint8_t*)PFMem::alloc(size);
  if (!mem) return;
  memset(mem, 0, size);
  BUF = (uint32_t*)mem;
  RAMP = BUF + N;
  B = (Pom*)(RAMP + RUNG * 14);
  LAMP = (int32_t*)(B + NB);
  P = (Pair*)(LAMP + 5776);
  CUT = (uint16_t*)(P + NP);
  uint8_t* at = (uint8_t*)(CUT + 5120);
  for (int32_t i = 0; i < 3; i++, at += 5120) WOOL[i] = at;
  NEED = at;
  YARN = at + 5120;
  OWN = YARN + 5120;
  for (int32_t i = 0, r = 0; i < 256; i++) {
    while ((r + 1) * (r + 1) <= i * 256) r++;
    ROOT[i] = (uint8_t)r;
  }
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t c = 0; c < 14; c++)
    for (int32_t k = 0; k < RUNG; k++) RAMP[c * RUNG + k] = k < 32 ? dim(DYES[c], (uint32_t)(k * 8 + 8)) : mix(DYES[c], 0xffffff, (uint32_t)((imin(k, 63) - 32) * 4));
  for (int32_t i = 0; i < 33; i++) PEARL[i] = mix(0xffffff, 0xb8c4e0, (uint32_t)(i * 8));
  for (int32_t y = 0, p = 0; y < TS; y++)
    for (int32_t x = 0; x < TS; x++, p++) {
      const int32_t u = x * 2 - 63, v = y * 2 - 63;
      NEED[p] = u * u + v * v < 760 ? 0 : 255;
    }
  wool(WOOL[0], 500, 0);
  wool(WOOL[1], 1520, 1);
  wool(WOOL[2], 2700, 2);
  for (int32_t y = 0, p = 4096; y < 32; y++)
    for (int32_t x = 0; x < 32; x++, p++) {
      const int32_t q = y * 128 + x * 2;
      for (int32_t i = 0; i < 4; i++) {
        uint8_t* T = i < 3 ? WOOL[i] : NEED;
        T[p] = (uint8_t)((T[q] + T[q + 1] + T[q + 64] + T[q + 65] + 2) >> 2);
      }
      YARN[p] = YARN[q];
    }
  // how much light falls on wool there, how far wool there can hang and how much of its shade falls on what stands
  // behind, in 9, 9 and 7 bits
  for (int32_t i = 0, p = 0; i < 76; i++)
    for (int32_t j = 0; j < 76; j++, p++) {
      const int32_t u = i * 16 - 600, v = j * 16 - 600, d = u * u + v * v, r = isqrt(d);
      const int32_t on = 226 - (d >> 10) + (d > 50000 ? imin((d - 50000) >> 9, 150) : 0) - (u * 41 + v * 60) / (imax(r, 228) + 28);
      LAMP[p] = clip(on, 60, 310) | (clip(((r - 100) * 14) >> 4, 0, 275) << 9) | (clip((87000 - d + 76 * u + 120 * v) >> 9, 0, 120) << 18);
    }
}

// the next of a shuffled hand, each once before any comes again
static int32_t deal(uint8_t* cards, int32_t n, int32_t at) {
  const int32_t j = at + rnd(n - at);
  const uint8_t c = cards[j];
  cards[j] = cards[at];
  cards[at] = c;
  return c;
}

// Where its eyes are glued and how big they are, in 256ths of its radius, in the three ways K3 goes between: one great
// eye, a pair, a faceful.
static void face(Pom& b) {
  const int32_t sp = 82 + rnd(20), up = -18 - rnd(40), kind = rnd(9), few = want > 2, n = few ? 3 + (rnd(3) >> 1) : 5 + rnd(3), a0 = rnd(1024);
  for (int32_t i = 0; i < NE; i++) {
    Eye& e = b.e[i];
    memset(&e, 0, sizeof(Eye));
    if (i == 0) {
      e.x[0] = (int16_t)(rnd(20) - 10);
      e.y[0] = (int16_t)(rnd(20) - 10);
      e.r[0] = (int16_t)(208 + rnd(28));
      e.x[1] = (int16_t)(kind ? -sp : 0);
      e.y[1] = (int16_t)(kind ? up : up >> 1);
      e.r[1] = (int16_t)(kind ? 80 + rnd(28) : 128);
      e.r[2] = (int16_t)(62 + rnd(30));
      if (few) {
        e.x[2] = (int16_t)((cs(a0) * 112) >> 14);
        e.y[2] = (int16_t)((sn(a0) * 112) >> 14);
        e.r[2] = (int16_t)(e.r[2] + 24);
      }
      continue;
    }
    e.x[0] = b.e[0].x[0];
    e.y[0] = b.e[0].y[0];
    if (i == 1 && kind) {
      e.x[1] = (int16_t)sp;
      e.y[1] = (int16_t)(up + rnd(30) - 15);
      e.r[1] = (int16_t)(74 + rnd(34));
    } else if (i == 2 && kind == 1) {
      e.x[1] = (int16_t)(rnd(20) - 10);
      e.y[1] = (int16_t)(up + 112);
      e.r[1] = 62;
    }
    if (i < n) {
      const int32_t a = a0 + i * 1024 / (few ? n : n - 1), d = (few ? 104 : 150) + rnd(24);
      e.x[2] = (int16_t)((cs(a) * d) >> 14);
      e.y[2] = (int16_t)((sn(a) * d) >> 14);
      e.r[2] = (int16_t)((few ? 84 : 56) + rnd(34));
    }
    if (!e.r[1]) {
      e.x[1] = e.x[2];
      e.y[1] = e.y[2];
    }
  }
}
static void look(Pom& b) {
  const int32_t j = k3 < 0 ? 0 : 1, f = k3 < 0 ? k3 + 256 : k3;
  for (int32_t i = 0; i < NE; i++) {
    Eye& e = b.e[i];
    e.ex = (int16_t)(e.x[j] + (((e.x[j + 1] - e.x[j]) * f) >> 8));
    e.ey = (int16_t)(e.y[j] + (((e.y[j + 1] - e.y[j]) * f) >> 8));
    // the faceful is glued on one eye after another
    e.er = (int16_t)(j && !e.r[1] ? (e.r[2] * clip((f - i * 36 + 36) * 6, 0, 256)) >> 8 : e.r[j] + (((e.r[j + 1] - e.r[j]) * f) >> 8));
  }
}
static void style(Pom& b) {
  b.x = (8 + rnd(48)) * Q;
  b.y = (8 + rnd(112)) * Q;
  b.a = rnd(1024) * 1024;
  b.big = 206 + rnd(100);
  b.c = deal(deck, 14, card);
  card = (card + 1) % 14;
  b.d = MATES[b.c];
  const int32_t k = rnd(8);
  b.yarn = k < 4 ? 0 : k < 6 ? 1 : k == 6 ? 2 : 4;
  face(b);
  look(b);
}
static void pompom(Pom& b) {
  memset(&b, 0, sizeof(Pom));
  style(b);
}
static void crowd() {
  const int32_t n = MANY[want];
  while (have < n) pompom(B[have++]);
  for (int32_t i = 0; i < have; i++) B[i].goal = i < n ? (MEAN[want] * B[i].big) >> 8 : 0;
}

// how far round a turn carries the rim
static inline int32_t along(int32_t a, int32_t r) { return (((a * r) >> 12) * 402) >> 10; }

// what the hands do now and then
static void hands() {
  static const uint8_t LAST[4] = {78, 66, 200, 64};
  if (et > 0) et--;
  else if (--next <= 0) {
    ev = deal(hand, 4, dealt);
    dealt = (dealt + 1) & 3;
    et = LAST[ev];
    next = 240 + rnd(420);
    side = rnd(2) ? 1 : -1;
  } else return;
  if (ev == 0) {
    // let go of: nothing weighs anything until it lands, and it all comes up off the floor
    if (et == 77) {
      const int32_t a = 768 + (dn >> 6);
      for (int32_t i = 0; i < have; i++) {
        const int32_t v = 1200 + rnd(3600);
        B[i].vx += ((cs(a) * v) >> 14) + rnd(3000) - 1500;
        B[i].vy += ((sn(a) * v) >> 14) + rnd(3000) - 1500;
      }
    }
    G = et ? 0 : 12000;
  } else if (ev == 1) {
    // shaken
    const int32_t k = (sn(et * 62) * 1500) >> 14, a = 256 + (dn >> 6);
    gx -= (sn(a) * k) >> 14;
    gy += (cs(a) * k) >> 14;
  } else if (ev == 2) {
    // turned right over
    const int32_t u = 200 - et;
    turn = side * (u * u * (600 - 2 * u) / 7813) * 64;
    if (!et) turn = 0;
  } else if (et % 21 == 0) G = -9000;  // knocked on, from under
}

static void wall(Pom& p, int32_t o, int32_t nx, int32_t ny) {
  p.x += nx * o;
  p.y += ny * o;
  const int32_t slip = (p.y - p.y0) * nx - (p.x - p.x0) * ny - along(p.a - p.a0, p.r), l = clip((-slip * 85) >> 8, -(o >> 3), o >> 3);
  p.x -= l * ny;
  p.y += l * nx;
  p.a -= (l * p.q) >> 9;
}
// which are near enough to touch before the next tick
static void near() {
  const int32_t thick = 244 + ((k4 + 256) >> 4);  // longer wool keeps them further apart
  np = 0;
  for (int32_t i = 0; i < have; i++) {
    Pom& p = B[i];
    const int32_t rp = (p.r * thick) >> 8, m = (p.r >> 4) * (p.r >> 4);
    p.q = 10683392 / p.r;
    for (int32_t j = i + 1; j < have && np < NP; j++) {
      const Pom& q = B[j];
      const int32_t R = rp + ((q.r * thick) >> 8), far = R + 400, dx = (p.x - q.x) >> 4, dy = (p.y - q.y) >> 4;
      if (dx >= far || dx <= -far || dy >= far || dy <= -far || dx * dx + dy * dy >= far * far) continue;
      const int32_t mj = (q.r >> 4) * (q.r >> 4);
      P[np++] = {(uint8_t)i, (uint8_t)j, (int16_t)R, (int16_t)(mj * 256 / (m + mj))};
    }
  }
}
// everything out of everything else, the lighter one further, and what rubs turns
static void press() {
  for (const Pair *k = P, *end = P + np; k < end; k++) {
    Pom &p = B[k->i], &q = B[k->j];
    const int32_t R = k->R, dx = (p.x - q.x) >> 4, dy = (p.y - q.y) >> 4;
    if (dx >= R || dx <= -R || dy >= R || dy <= -R) continue;
    const int32_t d2 = dx * dx + dy * dy;
    if (d2 >= R * R) continue;
    const int32_t d = imax(isqrt(d2), 1), v = 1048576 / d, nx = (dx * v) >> 10, ny = d2 ? (dy * v) >> 10 : 1024, o = (R - d) * 10;  // wool gives
    const int32_t wi = k->wi, wj = 256 - wi, oi = (o * wi) >> 8, oj = (o * wj) >> 8;
    p.x += (oi * nx) >> 10;
    p.y += (oi * ny) >> 10;
    q.x -= (oj * nx) >> 10;
    q.y -= (oj * ny) >> 10;
    const int32_t sx = p.x - p.x0 - q.x + q.x0, sy = p.y - p.y0 - q.y + q.y0;
    const int32_t slip = ((sy * nx - sx * ny) >> 10) - along(p.a - p.a0, p.r) - along(q.a - q.a0, q.r);
    const int32_t l = clip((-slip * 85) >> 8, -(o >> 3), o >> 3), li = (l * wi) >> 8, lj = (l * wj) >> 8;
    p.x -= (li * ny) >> 10;
    p.y += (li * nx) >> 10;
    q.x += (lj * ny) >> 10;
    q.y -= (lj * nx) >> 10;
    p.a -= (li * p.q) >> 9;
    q.a -= (lj * q.q) >> 9;
  }
  for (int32_t i = 0; i < have; i++) {
    Pom& p = B[i];
    const int32_t r = (p.r * 250) >> 4;
    if (p.out == 1) continue;
    if (p.out == 2) {
      // on its way in over the edge
      const int32_t x = clip(p.x, r, W * Q - r), y = clip(p.y, r, H * Q - r);
      if (p.x == x && p.y == y) p.out = 0;
      p.x += clip(x - p.x, -500, 500);
      p.y += clip(y - p.y, -500, 500);
      continue;
    }
    if (p.x < r) wall(p, r - p.x, 1, 0);
    else if (p.x > W * Q - r) wall(p, p.x + r - W * Q, -1, 0);
    if (p.y < r) wall(p, r - p.y, 0, 1);
    else if (p.y > H * Q - r) wall(p, p.y + r - H * Q, 0, -1);
  }
}
// A pupil falls like anything else, until the rim of its eye stops it. It keeps no more than a little of the knock and
// slides on round, so it swings to rest at the bottom.
static void roll(const Pom& b, Eye& e, int32_t c, int32_t z) {
  const int32_t X = b.x + ((((e.ex * c - e.ey * z) >> 14) * b.r) >> 4), Y = b.y + ((((e.ex * z + e.ey * c) >> 14) * b.r) >> 4);
  const int32_t mx = e.on ? X - e.X : b.vx, my = e.on ? Y - e.Y : b.vy;
  e.X = X;
  e.Y = Y;
  if (!e.on) {
    e.on = 1;
    e.vx = mx;
    e.vy = my;
  }
  int32_t rx = e.vx + gx - mx, ry = e.vy + gy - my;
  rx = clip(rx - (rx >> 6), -30000, 30000);
  ry = clip(ry - (ry >> 6), -30000, 30000);
  e.qx += rx;
  e.qy += ry;
  const int32_t L = (((e.er * b.r) >> 8) * 100) >> 8, qx = e.qx >> 4, qy = e.qy >> 4, q2 = qx * qx + qy * qy;  // as far as it can go
  if (q2 > L * L) {
    const int32_t n = 1048576 / isqrt(q2), nx = (qx * n) >> 10, ny = (qy * n) >> 10, vn = (rx * nx + ry * ny) >> 10;
    e.qx = (nx * L) >> 6;
    e.qy = (ny * L) >> 6;
    if (vn > 0) {
      const int32_t k = (vn * 370) >> 8;
      rx -= (k * nx) >> 10;
      ry -= (k * ny) >> 10;
    }
    rx -= rx >> 5;
    ry -= ry >> 5;
  }
  e.vx = rx + mx;
  e.vy = ry + my;
}

// Every so often one is lifted out from among the rest, and another dropped in where it went.
static void swap() {
  if (--pick <= 0) {
    pick = (3000 + rnd(2000)) / MANY[want];
    Pom& b = B[rnd(have)];
    if (b.goal && !b.out) b.out = 1;
  }
  for (int32_t i = 0; i < have; i++) {
    Pom& b = B[i];
    if (b.out != 1) continue;
    const int32_t m = b.r * 24, at = 768 + (dn >> 6) + rnd(200) - 100;  // off the edge, whichever way is up
    if (b.x > -m && b.x < W * Q + m && b.y > -m && b.y < H * Q + m) continue;
    style(b);
    b.goal = b.r = (MEAN[want] * b.big) >> 8;
    b.x = clip(W * Q / 2 + cs(at) * 70, -m, W * Q + m);
    b.y = clip(H * Q / 2 + sn(at) * 70, -m, H * Q + m);
    b.vx = b.vy = b.w = b.hx = b.hy = b.hu = b.hv = 0;
    b.out = 2;
  }
}

static void tick() {
  // tipped one way, given time to settle, and tipped the other
  if (--hold <= 0) {
    hold = 90 + rnd(150);
    if (rnd(5)) way = -way;
    aim = way * (rnd(4) ? 6000 + rnd(7500) : 14000 + rnd(9000));
  }
  lean += (aim - lean) / 26;
  G = 430;
  gx = 0;
  gy = 0;
  hands();
  // down is an angle in 65536ths of a turn, and the short way round to where it is going; far over it is held firmer
  const int32_t to = k1 * 96 + lean * (360 - iabs(k1)) / 360 + turn, d = ((to - dn + 98304) & 65535) - 32768;
  dn = (dn + d / 7) & 65535;
  const int32_t a = 256 + (dn >> 6);
  gx += (cs(a) * G) >> 14;
  gy += (sn(a) * G) >> 14;
  swap();
  for (int32_t i = 0; i < have; i++) {
    Pom& b = B[i];
    b.r += (b.goal - b.r) / 9;
    if (iabs(b.goal - b.r) < 9) b.r = b.goal;
    if (b.r < 128) {
      if (!b.goal) {
        have--;
        memmove(B + i, B + i + 1, sizeof(Pom) * (size_t)(have - i));
        i--;
        continue;
      }
      b.r = 128;
    }
    const int32_t up = b.out == 1 ? -3 : 1;
    b.vx = clip(b.vx + gx * up - (b.vx >> 6), -14000, 14000);
    b.vy = clip(b.vy + gy * up - (b.vy >> 6), -14000, 14000);
    b.w -= b.w >> 5;
    b.x0 = b.x;
    b.y0 = b.y;
    b.a0 = b.a;
    b.x += b.vx;
    b.y += b.vy;
    b.a += b.w;
  }
  near();
  for (int32_t i = 0; i < 4; i++) press();
  for (int32_t i = 0; i < have; i++) {
    Pom& b = B[i];
    b.vx = b.x - b.x0;
    b.vy = b.y - b.y0;
    b.w = clip(b.a - b.a0, -60000, 60000);
    b.a &= 1048575;
    // long wool hangs, and lags behind
    b.hu += (gx - b.hx) * 3 / 32 - (b.hu >> 3);
    b.hv += (gy - b.hy) * 3 / 32 - (b.hv >> 3);
    b.hx = clip(b.hx + b.hu - (b.vx >> 6), -900, 900);
    b.hy = clip(b.hy + b.hv - (b.vy >> 6), -900, 900);
    const int32_t c = cs(b.a >> 10), z = sn(b.a >> 10);
    for (Eye& e : b.e) {
      if (e.er) roll(b, e, c, z);
      else e.on = 0;
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tipK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pompomsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &eyesK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &shagK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!mem) return;
  const int32_t was = k3, n = (knob256(pompomsK, 0, 1024) + 128) >> 8;
  k1 = knob256(tipK, -256, 256);
  k3 = knob256(eyesK, -256, 256);
  k4 = knob256(shagK, -256, 256);
  if (!init) {
    rs = (uint32_t)esp_random();
    if (!rs) rs = 1;
    dn = (k1 * 96) & 65535;
    next = 1000;
    want = n;
    crowd();
    for (int32_t i = 0; i < have; i++) B[i].r = B[i].goal;
    for (int32_t i = 0; i < 200; i++) tick();
    hold = 20;
    next = 150 + rnd(150);
    init = true;
  } else if (n != want) {
    want = n;
    crowd();
  }
  if (k3 != was)
    for (int32_t i = 0; i < have; i++) look(B[i]);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// The wool as long as K4 has it: how much of a cell it covers, how light it is and which yarn, in 7, 6 and 3 bits.
static void trim() {
  const int32_t j = k4 < 0 ? 0 : 1, f = k4 < 0 ? k4 + 256 : k4, reach = (((k4 + 256) * 90) >> 8) + 36;
  const uint8_t *S = WOOL[j], *L = WOOL[j + 1];
  for (int32_t p = 0; p < 5120; p++)
    CUT[p] = (uint16_t)(((NEED[p] > 250 ? 0 : clip((reach - NEED[p]) * 2, 0, 64)) << 9) | (((S[p] + (((L[p] - S[p]) * f) >> 8)) >> 2) << 3) | YARN[p]);
  len = k4;
  // how far out from the middle nothing shows through it, in 256ths of a radius
  int32_t in = 1 << 24, on = 1 << 24;
  for (int32_t y = 0, p = 0; y < 64; y++)
    for (int32_t x = 0; x < 64; x++, p++)
      if (CUT[p] < 64 << 9) in = imin(in, (x * 2 - 63) * (x * 2 - 63) + (y * 2 - 63) * (y * 2 - 63));
  for (int32_t y = 0, p = 4096; y < 32; y++)
    for (int32_t x = 0; x < 32; x++, p++)
      if (CUT[p] < 64 << 9) on = imin(on, (x * 2 - 31) * (x * 2 - 31) + (y * 2 - 31) * (y * 2 - 31));
  solid[0] = isqrt(in * 64) - 24;
  solid[1] = isqrt(on * 256) - 40;
  sag = clip(((solid[0] - 100) * 14) >> 4, 0, 275);
}
// how far the wool of each hangs, and what each hides of those behind it
static void hide() {
  const int32_t lng = (k4 + 256) >> 1;
  memset(OWN, 0, N);
  for (int32_t i = 0; i < have; i++) {
    Pom& b = B[i];
    b.sx = (clip(b.hx, -512, 512) * lng) >> 8;
    b.sy = (clip(b.hy, -512, 512) * lng) >> 8;
    // the middle of its wool has sunk with the rest
    const int32_t X = b.mx = (b.x >> 4) + ((((b.sx * sag) >> 8) * b.r) >> 10), Y = b.my = (b.y >> 4) + ((((b.sy * sag) >> 8) * b.r) >> 10), R = b.mr = (b.r * solid[b.r < 2200]) >> 8;
    if (!i || b.r < 200) continue;
    for (int32_t x = imax((X - R + 127) >> 8, 0), xe = imin((X + R - 128) >> 8, W - 1); x <= xe; x++) {
      const int32_t dx = x * 256 + 128 - X, e = isqrt(R * R - dx * dx), y0 = imax((Y - e + 127) >> 8, 0), y1 = imin((Y + e - 128) >> 8, H - 1);
      if (y1 >= y0) memset(OWN + x * H + y0, i, (size_t)(y1 - y0 + 1));
    }
  }
}
template <int32_t small>
static void ball(const Pom& b, int32_t me) {
  const int32_t r = b.r, X = b.x >> 4, Y = b.y >> 4, ir = 1048576 / r, c = cs(b.a >> 10), z = sn(b.a >> 10), lng = (k4 + 256) >> 1;
  constexpr uint32_t m = (64 >> small) - 1;
  constexpr int32_t tc = TC >> small;
  const uint32_t yarn = (uint32_t)b.yarn;
  const uint16_t* const T = CUT + (small << 12);
  const uint32_t* const g[2] = {RAMP + b.c * RUNG, RAMP + b.d * RUNG};
  // which way the wool hangs, as the pompom sees it, and how far down that puts it all
  const uint32_t hang = ((uint32_t)((((b.sy * c - b.sx * z) >> 14) * tc) >> 8) << 16) + (uint32_t)((((b.sx * c + b.sy * z) >> 14) * tc) >> 8);
  const int32_t CX = X + ((b.sx * r) >> 10), CY = Y + ((b.sy * r) >> 10), reach = 298 + ((lng * 120) >> 8), R = (r * reach) >> 8, far = reach * reach;
  const int32_t R1 = b.mr;
  // from one LED to the next in 1024ths of a cell, down in the high half of the word and across in the low
  const int32_t k = (tc << 18) / r, kc = (k * c) >> 14, kz = (k * z) >> 14, dv = ir * 256;
  const uint32_t on = ((uint32_t)kc << 16) + (uint32_t)kz;
  for (int32_t x = imax((CX - R) >> 8, 0), xe = imin((CX + R) >> 8, W - 1); x <= xe; x++) {
    const int32_t dx = x * 256 + 128 - X, u = (dx * ir) >> 12, u2 = ((x * 256 + 128 - CX) * ir) >> 12;
    if (u2 * u2 >= far) continue;
    const int32_t e = (isqrt(far - u2 * u2) * r) >> 8;
    const int32_t* const col = LAMP + ((u + 608) >> 4) * 76 + 38;
    const uint8_t* const own = OWN + x * H;
    int32_t y0 = imax((CY - e + 127) >> 8, 0), y1 = imin((CY + e - 128) >> 8, H - 1);
    while (y0 <= y1 && own[y0] > me) y0++;
    while (y0 <= y1 && own[y1] > me) y1--;
    if (y0 > y1) continue;
    const int32_t dy = y0 * 256 + 128 - Y;
    int32_t v = dy * ir;
    uint32_t t = ((uint32_t)(((dy * kc - dx * kz) >> 8) + (32768 >> small)) << 16) + (uint32_t)(((dx * kc + dy * kz) >> 8) + (32768 >> small));
    uint32_t *p = BUF + x * H + y0, *const pe = BUF + x * H + y1 + 1, *in = pe, *out = pe;  // nothing shows through between in and out
    const int32_t mx = x * 256 + 128 - b.mx;
    if (iabs(mx) < R1) {
      const int32_t w = isqrt(R1 * R1 - mx * mx);
      in = BUF + x * H + clip((b.my - w + 127) >> 8, y0, y1 + 1);
      out = BUF + x * H + clip((b.my + w + 128) >> 8, y0, y1 + 1);
    }
    for (;;) {
      for (uint32_t* const e1 = p < in ? in : pe; p < e1; p++, v += dv, t += on) {
        const uint32_t l = (uint32_t)col[v >> 16], w = t - ((l >> 9) & 511) * hang, c = T[((w >> (20 + small)) & (m * (m + 1))) | ((w >> 10) & m)], a = (c >> 9) * 4;
        *p = over(*p, g[(c & yarn) != 0][(((c >> 3) & 63) * (l & 511)) >> 8], a, ((256 - a) * (256 - (l >> 18))) >> 8);  // what stands behind is in its shade
      }
      if (p >= pe) break;
      for (; p < out; p++, v += dv, t += on) {
        const uint32_t l = (uint32_t)col[v >> 16], w = t - ((l >> 9) & 511) * hang, c = T[((w >> (20 + small)) & (m * (m + 1))) | ((w >> 10) & m)];
        *p = g[(c & yarn) != 0][(((c >> 3) & 63) * (l & 511)) >> 8];
      }
      in = p;
      if (p >= pe) break;
    }
  }
}
// how much of a LED a disc covers, from the square of the way to its middle
static inline int32_t cover(int32_t rr, int32_t inv, int32_t d2) { return clip((((rr - d2) * inv) >> 19) + 128, 0, 256); }
static inline int32_t sq(int32_t v) { return v * v; }
static void dot(int32_t X, int32_t Y, int32_t r, uint32_t c, int32_t me) {
  const int32_t ir = 262144 / r, rr = r * r, out = sq(r + 128);
  for (int32_t x = imax((X - r) >> 8, 0), xe = imin((X + r) >> 8, W - 1); x <= xe; x++) {
    const int32_t dx = x * 256 + 128 - X, xx = dx * dx, e = isqrt(out - xx);
    for (int32_t p = x * H + imax((Y - e + 127) >> 8, 0), pe = x * H + imin((Y + e - 128) >> 8, H - 1), dy = (p & 127) * 256 + 128 - Y; p <= pe; p++, dy += 256)
      if (OWN[p] <= me) BUF[p] = mix(BUF[p], c, (uint32_t)cover(rr, ir, xx + dy * dy));
  }
}
static void eye(const Pom& b, const Eye& e, int32_t me) {
  const int32_t r = (e.er * b.r) >> 8;
  if (r < 300) return;
  const int32_t X = e.X >> 4, Y = e.Y >> 4, deep = clip((r - 700) >> 1, 0, 140), rs2 = deep ? r + 90 : r, fx = deep ? 40 : 0, fy = deep ? 130 : 0;  // its shadow, but none from a tiny one
  const int32_t ir = 262144 / r, is = 262144 / rs2, slope = 737280 / r, rr = r * r, out = sq(r + 128), ss = rs2 * rs2, so = sq(rs2 + 128);
  for (int32_t x = imax((X - r) >> 8, 0), xe = imin((X + rs2 + fx) >> 8, W - 1); x <= xe; x++) {
    const int32_t dx = x * 256 + 128 - X, xx = dx * dx, sx = sq(dx - fx);
    const uint8_t* const own = OWN + x * H;
    int32_t y = imax((Y - isqrt(out - xx) + 127) >> 8, 0), ye = imin((Y + fy - 128 + isqrt(so - sx)) >> 8, H - 1);
    while (y <= ye && own[y] > me) y++;
    while (y <= ye && own[ye] > me) ye--;
    for (uint32_t* p = BUF + x * H + y; y <= ye; y++, p++) {
      const int32_t dy = y * 256 + 128 - Y, w = cover(rr, ir, xx + dy * dy);
      *p = over(*p, PEARL[clip(((dx + dy * 2 + r) * slope) >> 21, 0, 32)], (uint32_t)w, (uint32_t)(((256 - w) * (256 - ((cover(ss, is, sx + sq(dy - fy)) * deep) >> 8))) >> 8));
    }
  }
  // the pupil, and in one wide enough to spare the LEDs the light it carries about
  dot(X + (e.qx >> 4), Y + (e.qy >> 4), (r * 156) >> 8, 0x060410, me);
  if (r > 1700) dot(X + (e.qx >> 4) - ((r * 46) >> 8), Y + (e.qy >> 4) - ((r * 52) >> 8), (r * 54) >> 8, 0xffffff, me);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (mem) {
    if (len != k4) trim();
    // the box is lined with striped paper
    for (int32_t y = 0; y < H; y++) {
      BUF[y] = mix(0x4426a0, 0x1c0e58, (uint32_t)(y * 2));
      BUF[4 * H + y] = mix(0x2a1478, 0x0f0638, (uint32_t)(y * 2));
    }
    for (int32_t x = 1; x < W; x++)
      if (x != 4) memcpy(BUF + x * H, BUF + ((x + 4) & 8 ? 4 * H : 0), H * 4);
    hide();
    for (int32_t i = 0; i < have; i++) {
      if (B[i].r < 200) continue;
      if (B[i].r < 2200) ball<1>(B[i], i);
      else ball<0>(B[i], i);
      for (int32_t j = NE - 1; j >= 0; j--)
        if (B[i].e[j].on) eye(B[i], B[i].e[j], i);  // the second comes out from behind the great one
    }
    const uint32_t* p = BUF;
    for (int32_t x = 0; x < W; x++)
      for (int32_t y = 0; y < H; y++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  }
  PFCanvas::present();
}
}  // namespace EyesDown
