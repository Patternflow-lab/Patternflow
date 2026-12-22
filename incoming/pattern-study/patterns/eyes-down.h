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
// COST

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
constexpr int32_t NB = 80;       // most pompoms, those on their way out among them
constexpr int32_t NE = 8;        // most eyes on one
static const uint8_t MANY[5] = {5, 8, 13, 23, 40};
static const int16_t MEAN[5] = {4250, 3400, 2660, 2000, 1500};  // how many, and their radius in 256ths of a LED
static const uint32_t DYES[10] = {0xff2e7a, 0xffc21a, 0x20c8f0, 0x7be028, 0x9a4cff, 0xff6a1a, 0xfff0e0, 0x18d0a0, 0xff3030, 0x3a66ff};
static const uint8_t MATES[10] = {6, 5, 6, 1, 0, 6, 8, 1, 1, 2};  // the yarn wound in with each
constexpr int32_t TS = 64, TC = 16;  // the wool is drawn once, 64 cells across and 16 to a pompom's radius
constexpr int32_t TUFTS = 520;

float tipK = 0.0f, pompomsK = 2.0f, eyesK = 0.0f, shagK = 0.06f;  // where the Lab opens them

struct Eye {
  int16_t x[3], y[3], r[3], ex, ey, er;
  int32_t X, Y, qx, qy, vx, vy, on;
};
struct Pom {
  int32_t x, y, a, vx, vy, w, x0, y0, a0, r, goal, big, c, d, yarn, hx, hy, hu, hv;
  Eye e[NE];
};

static uint8_t* mem = nullptr;
static uint32_t* BUF;     // the frame a column at a time, packed colours
static uint32_t* RAMP;    // each yarn from the dark between its tufts to the light on their tips
static Pom* B;
static uint8_t* WOOL[5];   // clipped, plain and long wool, then how long it must be to reach a cell, and which tufts are of the other yarn
static uint8_t* SMALL[5];  // a quarter of the cells, for small pompoms
static int16_t SINE[1024];
static int16_t ROUND[768], HANG[768], LEAN[768];
static uint32_t seed = 0, rs = 1;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, want = 2, have = 0, card = 0, dealt = 0;
static int32_t lean = 0, aim = 0, hold = 0, way = 1, dn = 0, G = 0, gx = 0, gy = 0, next = 0, ev = 0, et = 0, turn = 0, side = 1;
static uint8_t deck[10] = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9}, hand[4] = {0, 1, 2, 3};
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  uint32_t v = (uint32_t)n, r = 0, b = 1u << 30;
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
static inline int32_t sn(int32_t a) { return SINE[a & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[(a + 256) & 1023]; }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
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
  uint8_t *need = WOOL[3], *yarns = WOOL[4];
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
        S[p] = (uint8_t)(S[p] + (((((v * (k == 2 ? 88 + ((168 * t) >> 8) : 108 + ((148 * t) >> 8))) >> 8) - S[p]) * a) >> 8));
        if (k == 1 && a > 128) yarns[p] = yarn;
        if (k == 2 && a > 128) need[p] = (uint8_t)imin(need[p], clip(((t - 30) * 290) >> 8, 0, 254));
      }
  }
}

void setup() {
  if (mem) return;
  constexpr size_t size = 4 * (N + 640) + sizeof(Pom) * NB + 5 * (4096 + 1024);
  mem = (uint8_t*)PFMem::alloc(size);
  if (!mem) return;
  memset(mem, 0, size);
  BUF = (uint32_t*)mem;
  RAMP = BUF + N;
  B = (Pom*)(RAMP + 640);
  uint8_t* at = (uint8_t*)(B + NB);
  for (int32_t i = 0; i < 5; i++, at += 5120) {
    WOOL[i] = at;
    SMALL[i] = at + 4096;
  }
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t c = 0; c < 10; c++)
    for (int32_t k = 0; k < 64; k++) RAMP[c * 64 + k] = k < 32 ? dim(DYES[c], (uint32_t)(k * 8 + 8)) : mix(DYES[c], 0xffffff, (uint32_t)((k - 32) * 4));
  for (int32_t y = 0, p = 0; y < TS; y++)
    for (int32_t x = 0; x < TS; x++, p++) {
      const int32_t u = x * 2 - 63, v = y * 2 - 63;
      WOOL[3][p] = u * u + v * v < 760 ? 0 : 255;
    }
  wool(WOOL[0], 500, 0);
  wool(WOOL[1], 1520, 1);
  wool(WOOL[2], 2700, 2);
  for (int32_t y = 0, p = 0; y < 32; y++)
    for (int32_t x = 0; x < 32; x++, p++) {
      const int32_t q = y * 128 + x * 2;
      for (int32_t i = 0; i < 4; i++) SMALL[i][p] = (uint8_t)((WOOL[i][q] + WOOL[i][q + 1] + WOOL[i][q + 64] + WOOL[i][q + 65] + 2) >> 2);
      SMALL[4][p] = WOOL[4][q];
    }
  // by the square of the way out from the middle, 128 to the radius: the light on wool there, how far it can hang,
  // and how much of the light's own side it still shows
  for (int32_t i = 0; i < 768; i++) {
    const int32_t d = i * 512;
    ROUND[i] = (int16_t)(226 - (d >> 10) + (d > 50000 ? imin((d - 50000) >> 9, 150) : 0));
    HANG[i] = (int16_t)clip((isqrt(d) - 100) * 14, 0, 4400);
    LEAN[i] = (int16_t)(d > 52000 ? 58400 / isqrt(d) : 256);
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
  const int32_t sp = 82 + rnd(20), up = -18 - rnd(40), kind = rnd(9), n = 5 + rnd(3), a0 = rnd(1024);
  for (int32_t i = 0; i < NE; i++) {
    Eye& e = b.e[i];
    memset(&e, 0, sizeof(Eye));
    if (i == 0) {
      e.x[0] = (int16_t)(rnd(40) - 20);
      e.y[0] = (int16_t)(rnd(40) - 20);
      e.r[0] = (int16_t)(146 + rnd(26));
      e.x[1] = (int16_t)(kind ? -sp : 0);
      e.y[1] = (int16_t)(kind ? up : up >> 1);
      e.r[1] = (int16_t)(kind ? 80 + rnd(28) : 128);
      e.r[2] = (int16_t)(56 + rnd(30));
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
      const int32_t a = a0 + i * 1024 / (n - 1), d = 138 + rnd(30);
      e.x[2] = (int16_t)((cs(a) * d) >> 14);
      e.y[2] = (int16_t)((sn(a) * d) >> 14);
      e.r[2] = (int16_t)(46 + rnd(32));
    }
    if (!e.r[1]) {
      e.x[1] = e.x[2];
      e.y[1] = e.y[2];
    }
  }
}
static void look(Pom& b) {
  const int32_t j = k3 < 0 ? 0 : 1, f = k3 < 0 ? k3 + 256 : k3;
  for (Eye& e : b.e) {
    e.ex = (int16_t)(e.x[j] + (((e.x[j + 1] - e.x[j]) * f) >> 8));
    e.ey = (int16_t)(e.y[j] + (((e.y[j + 1] - e.y[j]) * f) >> 8));
    e.er = (int16_t)(e.r[j] + (((e.r[j + 1] - e.r[j]) * f) >> 8));
  }
}
// Places are in 4096ths of a LED and turns in 2^20ths.
static void pompom(Pom& b) {
  memset(&b, 0, sizeof(Pom));
  b.x = (8 + rnd(48)) * 4096;
  b.y = (8 + rnd(112)) * 4096;
  b.a = rnd(1024) * 1024;
  b.big = 206 + rnd(100);
  b.c = deal(deck, 10, card);
  card = (card + 1) % 10;
  b.d = MATES[b.c];
  const int32_t k = rnd(8);
  b.yarn = k < 4 ? 0 : k < 6 ? 1 : k == 6 ? 2 : 4;
  face(b);
  look(b);
}
static void crowd() {
  const int32_t n = MANY[want];
  while (have < n) pompom(B[have++]);
  for (int32_t i = 0; i < have; i++) B[i].goal = i < n ? (MEAN[want] * B[i].big) >> 8 : 0;
}

// how far round a turn carries the rim, and how much of a turn a way along the rim is
static inline int32_t along(int32_t a, int32_t r) { return (((a * r) >> 12) * 402) >> 10; }
static inline int32_t about(int32_t l, int32_t r) { return l * 10433 / r; }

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
    // let go of: nothing weighs anything until it lands
    if (et == 77)
      for (int32_t i = 0; i < have; i++) {
        B[i].vx += rnd(1500) - 750;
        B[i].vy += rnd(1500) - 750;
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
  if (o <= 0) return;
  p.x += nx * o;
  p.y += ny * o;
  const int32_t slip = (p.y - p.y0) * nx - (p.x - p.x0) * ny - along(p.a - p.a0, p.r), l = clip(-slip / 3, -(o >> 3), o >> 3);
  p.x -= l * ny;
  p.y += l * nx;
  p.a -= about(2 * l, p.r);
}
// everything out of everything else, the lighter one further, and what rubs turns
static void press() {
  const int32_t thick = 244 + ((k4 + 256) >> 4);  // longer wool keeps them further apart
  for (int32_t i = 0; i < have; i++) {
    Pom& p = B[i];
    const int32_t rp = (p.r * thick) >> 8;
    for (int32_t j = i + 1; j < have; j++) {
      Pom& q = B[j];
      const int32_t R = rp + ((q.r * thick) >> 8), dx = (p.x - q.x) >> 4, dy = (p.y - q.y) >> 4;
      if (dx >= R || dx <= -R || dy >= R || dy <= -R) continue;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= R * R) continue;
      const int32_t d = imax(isqrt(d2), 1), nx = dx * 1024 / d, ny = d2 ? dy * 1024 / d : 1024, o = (R - d) * 10;  // wool gives
      const int32_t mi = (p.r >> 4) * (p.r >> 4), mj = (q.r >> 4) * (q.r >> 4), wi = mj * 256 / (mi + mj), wj = 256 - wi;
      const int32_t oi = (o * wi) >> 8, oj = (o * wj) >> 8;
      p.x += (oi * nx) >> 10;
      p.y += (oi * ny) >> 10;
      q.x -= (oj * nx) >> 10;
      q.y -= (oj * ny) >> 10;
      const int32_t sx = p.x - p.x0 - q.x + q.x0, sy = p.y - p.y0 - q.y + q.y0;
      const int32_t slip = ((sy * nx - sx * ny) >> 10) - along(p.a - p.a0, p.r) - along(q.a - q.a0, q.r);
      const int32_t l = clip(-slip / 3, -(o >> 3), o >> 3), li = (l * wi) >> 8, lj = (l * wj) >> 8;
      p.x -= (li * ny) >> 10;
      p.y += (li * nx) >> 10;
      q.x += (lj * ny) >> 10;
      q.y -= (lj * nx) >> 10;
      p.a -= about(2 * li, p.r);
      q.a -= about(2 * lj, q.r);
    }
  }
  for (int32_t i = 0; i < have; i++) {
    Pom& p = B[i];
    const int32_t r = (p.r * 250) >> 4;
    wall(p, r - p.x, 1, 0);
    wall(p, p.x + r - W * 4096, -1, 0);
    wall(p, r - p.y, 0, 1);
    wall(p, p.y + r - H * 4096, 0, -1);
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
  const int32_t L = (((e.er * b.r) >> 8) * 112) >> 8, qx = e.qx >> 4, qy = e.qy >> 4, q2 = qx * qx + qy * qy;  // as far as it can go
  if (q2 > L * L) {
    const int32_t q = isqrt(q2), nx = qx * 1024 / q, ny = qy * 1024 / q, vn = (rx * nx + ry * ny) >> 10;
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

static void tick() {
  G = 430;
  gx = 0;
  gy = 0;
  hands();
  // tipped one way, given time to settle, and tipped the other
  if (--hold <= 0) {
    hold = 90 + rnd(150);
    if (rnd(5)) way = -way;
    aim = way * (rnd(4) ? 6000 + rnd(7500) : 14000 + rnd(9000));
  }
  lean += (aim - lean) / 26;
  // down is an angle in 65536ths of a turn, and the short way round to where it is going
  const int32_t to = k1 * 128 + lean + turn, d = ((to - dn + 98304) & 65535) - 32768;
  dn = (dn + d / 7) & 65535;
  const int32_t a = 256 + (dn >> 6);
  gx += (cs(a) * G) >> 14;
  gy += (sn(a) * G) >> 14;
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
    b.vx = clip(b.vx + gx - (b.vx >> 6), -14000, 14000);
    b.vy = clip(b.vy + gy - (b.vy >> 6), -14000, 14000);
    b.w -= b.w >> 5;
    b.x0 = b.x;
    b.y0 = b.y;
    b.a0 = b.a;
    b.x += b.vx;
    b.y += b.vy;
    b.a += b.w;
  }
  for (int32_t it = 0; it < 5; it++) press();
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
    dn = (k1 * 128) & 65535;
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

static void ball(const Pom& b) {
  const int32_t r = b.r;
  if (r < 200) return;
  const int32_t X = b.x >> 4, Y = b.y >> 4, ir = 1048576 / r, c = cs(b.a >> 10), z = sn(b.a >> 10);
  uint8_t* const* T = r < 2200 ? SMALL : WOOL;
  const int32_t sh = r < 2200 ? 1 : 0, j = k4 < 0 ? 0 : 1, f = k4 < 0 ? k4 + 256 : k4, ts = 6 - sh, lim = 64 >> sh, tc = TC >> sh, mid = 8192 >> sh;
  const uint8_t *S = T[j], *S2 = T[j + 1], *Q = T[3], *Y2 = T[4];
  const int32_t lng = (k4 + 256) >> 1;  // 0 to 256
  const int32_t reach = 296 + ((lng * 150) >> 8), R = (r * reach) >> 8, far = reach * reach;
  const uint32_t *g0 = RAMP + b.c * 64, *g1 = RAMP + b.d * 64;
  // which way the wool hangs, as the pompom sees it
  const int32_t hu = (((b.hx * c + b.hy * z) >> 14) * lng) >> 8, hv = (((b.hy * c - b.hx * z) >> 14) * lng) >> 8;
  const int32_t ox = (((b.hx * lng) >> 8) * r) >> 10, oy = (((b.hy * lng) >> 8) * r) >> 10;  // and how far down that puts it all
  for (int32_t x = imax((X + ox - R) >> 8, 0); x <= imin((X + ox + R) >> 8, W - 1); x++) {
    const int32_t u = ((x * 256 + 128 - X) * ir) >> 12, uu = u * u, u2 = ((x * 256 + 128 - X - ox) * ir) >> 12;
    if (u2 * u2 >= far) continue;
    const int32_t e = (isqrt(far - u2 * u2) * r) >> 8, ye = imin((Y + oy + e) >> 8, H - 1);
    int32_t y = imax((Y + oy - e) >> 8, 0);
    uint32_t* p = BUF + x * H + y;
    for (; y <= ye; y++, p++) {
      const int32_t v = ((y * 256 + 128 - Y) * ir) >> 12, d = uu + v * v, i = imin(d >> 9, 767), h = HANG[i];
      const int32_t tu = ((((u * c + v * z) >> 14) - ((h * hu) >> 14)) * tc + mid) >> 8, tv = ((((v * c - u * z) >> 14) - ((h * hv) >> 14)) * tc + mid) >> 8;
      int32_t a = 0, q = 0;
      if (tu >= 0 && tv >= 0 && tu < lim && tv < lim) {
        q = (tv << ts) + tu;
        a = clip((lng + 36 - Q[q]) * 8, 0, 256);
      }
      if (a < 256) {
        // what stands behind is in its shade
        const int32_t w = clip((92000 - (d - 76 * u - 120 * v + 5000)) >> 9, 0, 120);
        if (w) *p = dim(*p, (uint32_t)(256 - w));
      }
      if (!a) continue;
      const int32_t wl = S[q] + (((S2[q] - S[q]) * f) >> 8), li = clip(ROUND[i] - ((((u * 41 + v * 60) >> 8) * LEAN[i]) >> 8), 60, 310);
      const uint32_t col = (Y2[q] & b.yarn ? g1 : g0)[imin((wl * li) >> 10, 63)];
      *p = a > 255 ? col : mix(*p, col, (uint32_t)a);
    }
  }
}
// how much of a LED a disc covers, from the square of the way to its middle
static inline int32_t cover(int32_t r, int32_t inv, int32_t d2) {
  if (d2 >= (r + 128) * (r + 128)) return 0;
  if (r > 128 && d2 <= (r - 128) * (r - 128)) return 256;
  return clip((((r * r - d2) * inv) >> 20) + 128, 0, 256);
}
static void eye(const Pom& b, const Eye& e) {
  const int32_t r = (e.er * b.r) >> 8;
  if (r < 200) return;
  const int32_t X = e.X >> 4, Y = e.Y >> 4, rp = (r * 143) >> 8, px = X + (e.qx >> 4), py = Y + (e.qy >> 4);
  const int32_t rh = imax(r >> 2, 130), hx = X - ((r * 90) >> 8), hy = Y - ((r * 100) >> 8);
  const int32_t ir = 524288 / r, ip = 524288 / rp, ih = 524288 / rh, is = 23040 / r, rs2 = r + 90, iS = 524288 / rs2;
  for (int32_t x = imax((X - r - 200) >> 8, 0); x <= imin((X + r + 260) >> 8, W - 1); x++) {
    const int32_t cx = x * 256 + 128, dx = cx - X, ye = imin((Y + r + 330) >> 8, H - 1);
    int32_t y = imax((Y - r - 128) >> 8, 0);
    uint32_t* p = BUF + x * H + y;
    for (; y <= ye; y++, p++) {
      const int32_t cy = y * 256 + 128, dy = cy - Y, w = cover(r, ir, dx * dx + dy * dy);
      if (w < 256) {
        const int32_t k = cover(rs2, iS, (dx - 40) * (dx - 40) + (dy - 130) * (dy - 130));
        if (k) *p = dim(*p, (uint32_t)(256 - ((k * 140) >> 8)));
        if (!w) continue;
      }
      uint32_t q = mix(0xffffff, 0xb8c4e0, (uint32_t)clip(((dx + dy * 2 + r) * is) >> 8, 0, 256));
      const int32_t k = cover(rp, ip, (cx - px) * (cx - px) + (cy - py) * (cy - py));
      if (k) {
        q = mix(q, 0x060410, (uint32_t)k);
        const int32_t g = cover(rh, ih, (cx - hx) * (cx - hx) + (cy - hy) * (cy - hy));
        if (g) q = mix(q, 0xffffff, (uint32_t)g);
      }
      *p = w > 255 ? q : mix(*p, q, (uint32_t)w);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (mem) {
    for (int32_t y = 0; y < H; y++) {
      const uint32_t c = mix(0x4a24a0, 0x180a50, (uint32_t)(y * 2));
      for (uint32_t *p = BUF + y, *e = p + N; p < e; p += H) *p = c;
    }
    for (int32_t i = 0; i < have; i++) {
      ball(B[i]);
      for (const Eye& e : B[i].e)
        if (e.on) eye(B[i], e);
    }
    const uint32_t* p = BUF;
    for (int32_t x = 0; x < W; x++)
      for (int32_t y = 0; y < H; y++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  }
  PFCanvas::present();
}
}  // namespace EyesDown
