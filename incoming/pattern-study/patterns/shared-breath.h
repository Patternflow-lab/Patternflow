// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Shared Breath
// Author:  patternflow-lab
// Lineage: two-balloon experiment, rubber elasticity after Mooney (1940) and Rivlin (1948), pattern round 649
// Twin:    incoming/pattern-study/patterns/shared-breath.js (the JavaScript is the source of truth)
// Round:   649
//
// The device's copy of Shared Breath, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() works out one balloon lying on its side
// in 128 x 128 cells, how near its edge each cell is and which of seven prints
// covers it, and the light on it in 64 x 64. With each balloon's own colours and
// its rows that is 66 KB from the heap. A step, sixty a second, moves air between
// the balloons and the hose four times over, then pushes apart every pair that
// touches. The wall, the shadows on it and the light that shines out of the
// balloons are worked out every fourth LED and filled in between. A balloon's
// left and right ends are looked for once a frame, each row beginning where the
// row before it ended. In a row, 64 bits a balloon say which LEDs are its own.
// Where two overlap the one whose middle is nearest by its size keeps the LED,
// and the wall is left out where a balloon hides it. An LED on a balloon costs
// three additions and three looks into a table, and one on its rim two
// multiplications more a channel pair. A balloon's 128 colours are mixed again
// when it has stretched by an eighth of its limp size. No libm call runs after
// setup().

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

namespace SharedBreath {
const char* NAME = "Shared Breath";
const char* const KNOB_LABELS[4] = {"Greed", "Balloons", "Air", "Lamp"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t MB = 24;       // most balloons
constexpr int32_t NC = 10;       // colours
constexpr int32_t NB = 24;       // most drops of colour in the hose

static const int32_t CNT[5] = {5, 8, 12, 17, 24};            // how many hang on the hose
static const int32_t RL[5] = {1800, 1470, 1220, 1040, 880};  // how wide a limp one is, by how many: half its width, LEDs Q8

// rubber, deep where it is slack and pale where it is stretched, and what is printed on it
static const uint8_t SKIN[NC][9] = {
    {222, 0, 18, 255, 84, 84, 255, 246, 226},      // red
    {240, 76, 0, 255, 158, 50, 255, 248, 220},     // orange
    {236, 164, 0, 255, 222, 84, 226, 20, 40},      // yellow
    {0, 144, 44, 84, 232, 110, 255, 250, 200},     // green
    {0, 132, 146, 60, 222, 214, 255, 240, 230},    // teal
    {8, 44, 214, 84, 146, 255, 255, 236, 120},     // blue
    {104, 16, 204, 182, 104, 255, 255, 220, 240},  // violet
    {232, 12, 112, 255, 126, 186, 255, 246, 240},  // pink
    {206, 196, 190, 255, 248, 236, 226, 16, 60},   // white, red print
    {206, 196, 190, 255, 248, 236, 16, 70, 220},   // white, blue print
};
// the wall behind, by turns
constexpr int32_t NW = 7;
static const uint8_t WALL[NW][3] = {
    {16, 104, 124}, {30, 70, 150}, {92, 50, 150}, {150, 44, 92}, {160, 72, 36}, {146, 112, 24}, {36, 116, 66},
};

float greedK = 0.0f, balloonsK = 2.0f, airK = 0.0f, lampK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];  // Bhaskara's sine, 1024 to the turn, Q14
static uint8_t* mem = nullptr;
static uint16_t* RM;      // a balloon on its side: how near the edge, 128 at it, and above that byte what is printed there, a bit a print
static uint8_t *LF, *GL;  // the lamp on a ball, 0..40, and its reflection, 0..63,
static uint8_t* LG;       // and the two together at this Lamp, wider at either side for what lies off the ball
static int32_t lf = -1;
constexpr int32_t GW = 17, GH = 33;
static uint8_t WL[GW * GH];      // the light on the wall, every fourth LED,
static int32_t WF[GH][GW][3];  // and the wall as lit in a frame, Q8, then Q4 with red and blue in one
static int32_t HW[32], HR[32];  // half the hose's width along a row, by the square of how it leans, and 64 over it, Q12
static bool tablesBuilt = false;

struct Balloon {
  int32_t l, k;                 // how far it is stretched, Q16; how stiff its rubber has got, Q20
  int32_t p, q, g, v;           // its pressure Q14, what it took this tick, how wide its neck is open, its air Q8
  int32_t nx, ny, x, y, ux, uy;  // its nozzle and its middle, LEDs Q8, and which way it points, Q14
  int32_t ra, rb, rr;           // half its length and width, LEDs Q8, and the square, LEDs Q4
  int32_t c, pr, ph, off, em, z;
  int32_t rk;
  int32_t* RP;  // its colours by light, bare and printed
  // for a frame
  int32_t lit, ax, ay, bx, by, iv, lim, in, x0, x1, sx, sy, sr, si, gr, gi;
  uint8_t BT[64];
  // for a row: where its cells start, the run of LEDs it covers, what is left of that and what was a row ago
  int32_t A, C, Am, Cm, r0, r1;
  uint64_t m, up;
  int8_t *S, *E;
};
static Balloon B[MB];
struct Drop {
  int32_t on, y, c, a;
};
static Drop D[NB];
static int32_t PT[258];                 // pressure by stretch, Q14, 32 to the unit
static int32_t Q[MB + 2];               // pressure along the hose, Q14
static int32_t fx = 0, fy = 0, fr = 0, ft = 0;  // where one burst and how long ago
static int32_t pop = 1500;              // ticks to the next burst
static int32_t init = 0, t = 0, acc = 0, n = 0, nr = 2, ph = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, kp = 999;
static uint32_t rs = 1;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sn(int32_t a) { return SIN[a & 1023]; }

static int32_t isqrt(int32_t v) {
  int32_t r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static int32_t rnd(uint32_t m) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * m) >> 16);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

// the angle whose sine is v (Q14), -256..256
static int32_t arc(int32_t v) {
  int32_t a = 0;
  const int32_t m = iabs(v);
  while (a < 256 && SIN[a] < m) a++;
  return v < 0 ? -a : a;
}

static void tables() {
  if (tablesBuilt) return;
  if (!mem) mem = (uint8_t*)PFMem::alloc((size_t)(MB * (128 * 4 + H * 2) + 128 * 128 * 2 + 64 * 64 * 4));
  if (!mem) return;
  uint8_t* p = mem;
  for (int32_t j = 0; j < MB; j++) {
    B[j].RP = (int32_t*)p;
    p += 128 * 4;
  }
  RM = (uint16_t*)p;
  p += 128 * 128 * 2;
  LF = p;
  p += 64 * 64;
  GL = p;
  p += 64 * 64;
  LG = p;
  p += 64 * 128;
  for (int32_t j = 0; j < MB; j++) {
    B[j].S = (int8_t*)p;
    p += H;
    B[j].E = (int8_t*)p;
    p += H;
  }
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t h = a & 511, q = h * (512 - h), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SIN[a] = (int16_t)(a < 512 ? v : -v);
  }
  // the balloon, 50 cells to its radius, the neck at +a
  for (int32_t j = 0; j < 128; j++)
    for (int32_t i = 0; i < 128; i++) {
      const int32_t a = i * 2 + 1 - 112, b = j * 2 + 1 - 128;  // 100ths of a radius
      int32_t A, w;  // the same place on a ball, and half the balloon's width there, 100ths
      if (a <= 69) {
        A = a;
        w = a <= -100 ? 0 : isqrt(10000 - a * a);
      } else {
        A = 69 + (a - 69) * 26 / 63;
        w = 72 - (a - 69) * 62 / 63;
      }
      int32_t near = 255;
      if (a <= 133) {
        const int32_t r2 = a <= -100 ? a * a + b * b : w < 1 ? 60000 : A * A + (b * b * 100 / w) * (10000 - A * A) / (w * 100);
        near = least(r2 * 128 / 10000, 255);
      }
      // latitude from the crown and longitude, both 1024 to the turn
      const int32_t la = 256 + arc(clip(A * 16384 / 100, -16384, 16384));
      const int32_t lo = w < 1 ? 0 : arc(clip(b * 16384 / w, -16384, 16384));
      int32_t m = 0;
      {
        // dots, set in rows round the axis, fewer near the crown
        const int32_t row = (la + 40) / 80, y = la + 40 - row * 80 - 40;
        const int32_t cl = SIN[clip(la, 0, 512)];  // how far round it is there
        const int32_t nd = 1 + ((cl * 12) >> 14), st = 1024 / nd;
        const int32_t l2 = lo + 1024 + (row & 1 ? st >> 1 : 0), x = l2 - l2 / st * st - (st >> 1);
        const int32_t ex = (x * cl) >> 14;
        if (ex * ex + y * y < 540) m |= 1;
      }
      if ((la / 64) & 1) m |= 2;                                                      // hoops
      if (((lo + 1024 + 32) >> 6) & 1) m |= 4;                                         // gores
      if (((lo * 2 + la + 2048) >> 6) & 2) m |= 8;                                     // a twist
      if (((lo + 1024 + iabs(((la + 512) & 127) - 64)) >> 6) & 1) m |= 16;  // zigzag down its length
      if (la > 170 && la < 260) m |= 32;                                              // one broad band
      if (la < 120 || (la > 300 && la < 340)) m |= 64;                                // a cap and a ring
      RM[j * 128 + i] = (uint16_t)(near | m << 8);
    }
  // the lamp, up and to the left: 64 cells across 2.8 radii
  for (int32_t j = 0; j < 64; j++)
    for (int32_t i = 0; i < 64; i++) {
      int32_t u = (i * 2 + 1 - 64) * 280 / 128, v = (j * 2 + 1 - 64) * 280 / 128;  // 100ths
      const int32_t d = u * u + v * v;
      if (d > 9600) {
        const int32_t q = isqrt(d);
        u = u * 98 / q;
        v = v * 98 / q;
      }
      const int32_t z = isqrt(10000 - u * u - v * v);
      const int32_t f = -u * 46 - v * 58 + z * 67;  // cosine, 10000ths
      int32_t l = f > 0 ? f * 34 / 10000 : 0;
      // light the wall sends back to the far rim
      const int32_t b = u * 60 + v * 70 - z * 20;
      if (b > 4600) l += (b - 4600) * 9 / 4600;
      LF[j * 64 + i] = (uint8_t)clip(l + 5, 0, 40);
      // a window, bent round the shoulder
      const int32_t s = u + v + 84, q = u - v;
      const int32_t g = 100 - s * s * 100 / 420 - q * q * 100 / 1900;
      GL[j * 64 + i] = (uint8_t)(g > 0 ? clip(g * 63 / 60, 0, 63) : 0);
    }
  for (int32_t y = 0; y < GH; y++)
    for (int32_t x = 0; x < GW; x++) {
      const int32_t dx = x * 4 - 14, dy = y * 4 - 24;
      WL[y * GW + x] = (uint8_t)(96 + 150 * 5200 / (5200 + dx * dx + dy * dy));
    }
  for (int32_t i = 0; i < 32; i++) {
    HW[i] = 700 * isqrt(65536 + i * 4096 + 2048) / 256;
    HR[i] = (1 << 18) / HW[i];
  }
  tablesBuilt = true;
}

// pressure by stretch: the skin's pull over the ball's curve, 1/l - 1/l^7, and a second term that wins
// late, more of it for a rubber that shares
static void rubber() {
  kp = k1;
  const int32_t al = k1 < 0 ? 36 + -k1 * 230 / 256 : 36 - k1 * 25 / 256;  // Q10
  for (int32_t i = 0; i < 258; i++) {
    if (i <= 32) {
      PT[i] = 0;
      continue;
    }
    const int32_t a = (32 << 14) / i;  // 1/l Q14
    const int32_t a2 = (a * a) >> 14, a4 = (a2 * a2) >> 14, a7 = (((a4 * a2) >> 14) * a) >> 14;
    const int32_t l2 = i * i;  // Q10
    int32_t p = a - a7;
    p += (((p * al) >> 10) * l2) >> 10;
    if (i > 180) p += (i - 180) * (i - 180) * 3;  // the end of its stretch
    PT[i] = p;
  }
}

static inline int32_t hoseX(int32_t y) { return 8192 + ((sn(((y * 11) >> 8) + ph) * 5000) >> 14); }  // y and x LEDs Q8

static void hang(Balloon& b, bool fresh) {
  b.l = fresh ? 65536 : 78000 + rnd(40000);
  b.k = 1 << 20;
  // the colour fewest of the others wear
  int32_t best = 1000;
  for (int32_t i = 0; i < NC; i++) {
    int32_t u = rnd(8);
    for (int32_t j = 0; j < n; j++)
      if (&B[j] != &b && B[j].z && iabs(B[j].c - i) < (i > 7 ? 2 : 1)) u += 8;
    if (u < best) {
      best = u;
      b.c = i;
    }
  }
  b.pr = rnd(8);
  b.ph = rnd(1024);
  b.off = 0;
  b.rk = -1;
  b.z = fresh ? 0 : 256;
}

static void string(int32_t i) {
  nr = i;
  n = CNT[i];
  for (int32_t j = 0; j < n; j++) {
    hang(B[j], false);
    B[j].ux = 0;
    B[j].uy = 0;
    Q[j + 1] = 8000;
  }
}

// sets a balloon at the end of its neck, along the way it points
static void aim(Balloon& b) {
  const int32_t x = b.ux >> 2, y = b.uy >> 2;
  int32_t m = isqrt(x * x + y * y);
  if (m < 1) m = 1;
  b.ux = x * 16384 / m;
  b.uy = y * 16384 / m;
  const int32_t o = (b.ra * 338) >> 8;
  b.x = b.nx + ((b.ux * (o >> 1)) >> 13);
  b.y = b.ny + ((b.uy * (o >> 1)) >> 13);
}

static void drops() {
  const int32_t st = 132 * 256 / n;
  for (int32_t i = 0; i < NB; i++) {
    Drop& d = D[i];
    if (!d.on) continue;
    d.a++;
    const int32_t j = clip((d.y + 512) / st, 0, n - 1);
    // down the pressure
    const int32_t g = (Q[j] ? Q[j] : Q[1]) - (Q[j + 2] ? Q[j + 2] : Q[n]);
    d.y += clip(g >> 3, -260, 260);
    if (d.a > 30 && B[j].q > 9000 && iabs(d.y - B[j].ny) < 700) d.on = 0;
    if (d.a > 900 || d.y < -600 || d.y > H * 256 + 600) d.on = 0;
  }
}

static void burst() {
  if (ft > 0) ft--;
  if (pop > 0) pop--;
  for (int32_t j = 0; j < n; j++) {
    Balloon& b = B[j];
    if (b.off) {
      // everything near is thrown back
      if (b.off > 100)
        for (int32_t i = 0; i < n; i++) {
          Balloon& e = B[i];
          const int32_t dx = (e.x - fx) >> 5, dy = (e.y - fy) >> 5, d2 = dx * dx + dy * dy;
          if (i == j || e.off || d2 > 160000) continue;
          e.ux += (dx * (160000 - d2)) >> 14;
          e.uy += (dy * (160000 - d2)) >> 14;
        }
      if (--b.off == 0) {
        hang(b, true);
        b.ux = 0;
        b.uy = 0;
      }
      continue;
    }
    if (pop == 0 && b.l > 290000) {
      pop = 1200 + rnd(1500);
      fx = b.x;
      fy = b.y;
      fr = b.ra;
      ft = 24;
      b.off = 110;
    }
  }
}

static void tick() {
  const int32_t rl = RL[nr];
  const int32_t tire = 300 - (k1 > 0 ? (k1 * 190) >> 8 : 0);  // how soon a big one tires
  t++;
  if ((t & 7) == 0) ph = (ph + ((t >> 3) & 1 ? 0 : 1)) & 1023;
  // the air the pump wants in all of them, Q8, coming and going like a breath
  const int32_t br = 256 + ((sn(t) * 72) >> 14) + ((sn((t * 195) >> 9) * 46) >> 14);
  const int32_t av = 17 * 256 + k3 * 10;  // Q8 a balloon
  const int32_t want = ((n * av) >> 8) * br;
  int32_t sum = 0;
  for (int32_t j = 0; j < n; j++) {
    Balloon& b = B[j];
    const int32_t l8 = b.l >> 8, L8 = (l8 * l8) >> 8;
    b.v = (L8 * l8) >> 8;
    sum += b.v;
    const int32_t nz = (sn(((t * 37) >> 6) + b.ph) + sn(((t * 23) >> 6) + b.ph * 3)) >> 6;  // +-512
    const int32_t tg = 4096 + least((L8 * tire) >> 8, 6400) + nz;
    b.k += ((tg << 8) - b.k) >> 9;
    b.g = 52 * L8 / (L8 + 512);
    b.q = 0;
  }
  const int32_t pm = clip((want - sum) >> 5, -560, 560) * 32 / n;
  for (int32_t r = 0; r < 4; r++) {
    Q[0] = Q[1];
    Q[n + 1] = Q[n];
    int32_t left = Q[0];
    for (int32_t j = 0; j < n; j++) {
      Balloon& b = B[j];
      const int32_t here = Q[j + 1], i = b.l >> 11, e = PT[i] + (((PT[i + 1] - PT[i]) * (b.l & 2047)) >> 11);
      b.p = (e * (b.k >> 8)) >> 12;
      const int32_t q = b.off ? here * (b.off > 45 ? 3 : 0) : ((here - b.p) * b.g) >> 4;
      if (!b.off) {
        const int32_t l8 = b.l >> 8, L8 = (l8 * l8) >> 8;
        b.l = clip(b.l + q * 256 / (3 * L8), 65600, 430000);
        b.q += q;
      }
      const int32_t h = here + (((left + Q[j + 2] - 2 * here) * 85) >> 8) - (q >> 3) + (r ? 0 : pm);
      left = here;
      Q[j + 1] = clip(h, 0, 60000);
    }
  }
  // where they hang
  for (int32_t j = 0; j < n; j++) {
    Balloon& b = B[j];
    b.ny = -512 + (j * 2 + 1) * 132 * 128 / n;
    b.nx = hoseX(b.ny);
    const int32_t r = ((b.l >> 8) * rl) >> 8;                        // LEDs Q8
    const int32_t el = b.l < 131072 ? (131072 - b.l) >> 8 : 0;  // how limp, 0..256
    b.ra = r + ((r * el * 90) >> 16);
    b.rb = r - ((r * el * 52) >> 16);
    if (b.z < 256) {
      b.z += 8;
      b.ra = (b.ra * b.z) >> 8;
      b.rb = (b.rb * b.z) >> 8;
    }
    if (b.off) {
      // torn into strips, they snap back to the neck and hang there
      const int32_t k = b.off > 98 ? b.off - 98 : 0;  // 12..0
      b.ra = 700 + fr * k * k / 160;
      b.rb = 520 + fr * k / 13;
    }
    if (b.ra < 300) b.ra = 300;
    if (b.rb < 300) b.rb = 300;
    b.rr = ((b.ra >> 4) * (b.rb >> 4)) >> 4;  // Q4
    // which way it would point if nothing leaned on it: across the panel, one up and one down
    int32_t wx = clip((8192 - b.nx) * 4, -16384, 16384);
    const int32_t wy = (j & 1 ? 1 : -1) * (15000 - ((iabs(wx) * 11) >> 4));
    wx += sn(t * 2 + b.ph * 5) >> 3;
    if (b.ux == 0 && b.uy == 0) {
      b.ux = wx;
      b.uy = wy;
    } else {
      b.ux += (wx - b.ux) >> 6;
      b.uy += (wy - b.uy) >> 6;
    }
    aim(b);
  }
  for (int32_t j = 0; j < n; j++)
    for (int32_t i = j + 1; i < n; i++) {
      Balloon &a = B[j], &b = B[i];
      if (a.off || b.off) continue;
      const int32_t dx = (b.x - a.x) >> 4, dy = (b.y - a.y) >> 4, R = ((a.ra + b.ra) * 15) >> 8;  // Q4
      if (iabs(dx) >= R || iabs(dy) >= R) continue;
      const int32_t d2 = dx * dx + dy * dy, R2 = R * R;
      if (d2 >= R2) continue;
      const int32_t k = 256 - d2 * 16 / ((R2 >> 4) + 1);  // how deep, 0..256
      const int32_t ma = b.rr * 256 / (a.rr + b.rr);      // the smaller gives way
      a.x -= (dx * 16 * ((k * ma) >> 8)) >> 11;
      a.y -= (dy * 16 * ((k * ma) >> 8)) >> 11;
      b.x += (dx * 16 * ((k * (256 - ma)) >> 8)) >> 11;
      b.y += (dy * 16 * ((k * (256 - ma)) >> 8)) >> 11;
    }
  for (int32_t j = 0; j < n; j++) {
    Balloon& b = B[j];
    // the edges of the panel push back a little
    const int32_t m = (b.ra * 5) >> 3;
    if (b.x < m) b.x += (m - b.x) >> 4;
    if (b.x > W * 256 - m) b.x -= (b.x - W * 256 + m) >> 4;
    if (b.y < m) b.y += (m - b.y) >> 4;
    if (b.y > H * 256 - m) b.y -= (b.y - H * 256 + m) >> 4;
    b.ux = (b.x - b.nx) * 2;
    b.uy = (b.y - b.ny) * 2;
    if (b.ux == 0 && b.uy == 0) b.uy = 100;
    aim(b);
    // what it gives up goes down the hose in drops of its own colour
    if (b.q < 0 && !b.off) {
      b.em -= b.q >> 4;
      if (b.em > 26000) {
        b.em = 0;
        for (int32_t i = 0; i < NB; i++)
          if (!D[i].on) {
            D[i] = {1, b.ny, b.c, 0};
            break;
          }
      }
    }
  }
  drops();
  burst();
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &greedK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &balloonsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &airK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(greedK, -256, 256);
  k2 = knob256(balloonsK, 0, 1024);
  k3 = knob256(airK, -256, 256);
  k4 = knob256(lampK, -256, 256);
  if (kp != k1) rubber();
  const int32_t c = (k2 + 128) >> 8;
  if (!init) {
    rs = (uint32_t)esp_random();
    ph = rnd(1024);
    string(c);
    for (int32_t i = 0; i < 700; i++) tick();  // twelve seconds in when the panel opens
    init = 1;
  }
  if (nr != c) string(c);
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// a balloon's colours from its shaded side to its shine, the skin and then the print, which only comes
// out as the rubber opens: on a limp one its parts are narrower than an LED
static void dye(Balloon& b, int32_t sk) {
  b.rk = sk;
  const uint8_t* K = SKIN[b.c];
  const int32_t pr = sk < 10 ? 70 + sk * 17 : 268 - sk * 3;
  for (int32_t m = 0; m < 2; m++)
    for (int32_t v = 0; v < 64; v++) {
      int32_t rgb = 0;
      for (int32_t c = 0; c < 3; c++) {
        const int32_t base = K[c] + (K[c + 3] - K[c]) * sk / 32;
        const int32_t e = m ? base + (K[c + 6] - base) * pr / 256 : base;
        const int32_t q = v < 32 ? e * (v + 3) / 34 : e + (255 - e) * (v - 31) / 34;
        rgb = (rgb << 8) | q;
      }
      b.RP[m * 64 + v] = rgb;
    }
}

static inline uint64_t run(int32_t s, int32_t e) {  // LEDs s to e - 1 of a row
  return e <= s ? 0 : (~(uint64_t)0 >> (64 - (e - s))) << s;
}
// how near a balloon's middle an LED of the row is, 128 under what the map has
static inline int32_t near(const Balloon& b, int32_t x) {
  return (RM[(((b.C + b.bx * x) >> 9) & 0x3F80) + ((b.A + b.ax * x) >> 16)] & 255) - 128;
}

// the run of LEDs a balloon covers in each row, S to E - 1, from its middle row up and then down, each
// looked for where the last one was. A row that only grazes it, where a cell's width may leave a gap, and
// every row of a torn one have E negative: there each LED is asked again.
static void spans(Balloon& b) {
  const int32_t x0 = b.x0, x1 = b.x1, ax = b.ax, bx = b.bx, ay = (b.ay >> 6) * 64, by = (b.by >> 6) * 64, lim = b.lim;
  const int32_t my = clip(b.y >> 8, 0, H - 1), mx = clip(b.x >> 8, 0, W - 1), ry = (my * 256 + 128 - b.y) >> 2;
  const int32_t rx = (x0 * 256 + 128 - b.x) >> 2;
  const int32_t Am = 56 * 65536 + rx * (ax >> 6) + ry * (b.ay >> 6) - x0 * ax;
  const int32_t Cm = 64 * 65536 + rx * (bx >> 6) + ry * (b.by >> 6) - x0 * bx;
  b.Am = Am - my * ay;
  b.Cm = Cm - my * by;
  b.r0 = my;
  b.r1 = my - 1;
  int32_t s0 = mx, e0 = mx + 1;
  for (int32_t way = 1; way >= -1; way -= 2) {
    int32_t s = s0, e = e0, A = Am, C = Cm;
    for (int32_t y = my; y >= 0 && y < H; y += way, A += way * ay, C += way * by) {
      const auto at = [&](int32_t x) -> int32_t {  // how near the edge
        const int32_t a = (A + ax * x) >> 16, c = (C + bx * x) >> 16;
        return (a | c) & ~127 ? 255 : RM[c * 128 + a] & 255;
      };
      if (at(s) < lim) {
        while (s > x0 && at(s - 1) < lim) s--;
      } else {
        const int32_t z = least(e + 2, x1);
        const int32_t was = s;
        while (s < z && at(s) >= lim) s++;
        if (s >= z) {
          s = was - 1;
          while (s >= x0 && s > was - 3 && at(s) >= lim) s--;
          if (s < x0 || s == was - 3) break;
          e = s + 1;
          while (s > x0 && at(s - 1) < lim) s--;
        }
      }
      if (e <= s) e = s + 1;
      if (at(e - 1) < lim) {
        while (e < x1 && at(e) < lim) e++;
      } else {
        while (at(e - 1) >= lim) e--;
      }
      bool gaps = false;
      if (at((s + e) >> 1) + 16 > lim) {
        for (int32_t g = 1; g < 5 && s - g >= x0; g++)
          if (at(s - g) < lim) s -= g, g = 0;
        for (int32_t g = 0; g < 4 && e + g < x1; g++)
          if (at(e + g) < lim) e += g + 1, g = -1;
        gaps = true;
      }
      b.S[y] = (int8_t)s;
      b.E[y] = (int8_t)(gaps || b.off ? -e : e);
      if (y == my) {
        s0 = s;
        e0 = e;
      }
      if (way > 0) b.r1 = y;
      else b.r0 = y;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < W * H; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // how much of the light is inside the balloons and how much is left on the wall, 0..256
  const int32_t back = ((k4 + 256) * (k4 + 256)) >> 10, front = 256 - ((back * 226) >> 8);
  if (lf != front) {
    lf = front;
    for (int32_t j = 0; j < 64; j++)
      for (int32_t i = 0; i < 128; i++) {
        const int32_t q = j * 64 + clip(i - 32, 0, 63);
        LG[j * 128 + i] = (uint8_t)(((LF[q] * front) >> 8) + ((GL[q] * 5) >> 3));
      }
  }
  // the wall's colour, turning from one to the next
  const int32_t wi = (t >> 12) % NW, wf = clip(((t >> 2) & 1023) - 700, 0, 324);
  const uint8_t *w0 = WALL[wi], *w1 = WALL[(wi + 1) % NW];
  const int32_t wk = 236 - ((back * 200) >> 8);
  int32_t wc[3];
  for (int32_t c = 0; c < 3; c++) wc[c] = ((w0[c] + (w1[c] - w0[c]) * wf / 324) * wk) >> 8;
  for (int32_t j = 0; j < n; j++) {
    Balloon& b = B[j];
    b.m = b.up = 0;
    b.r0 = H;
    if (b.off && b.off < 40) continue;
    const int32_t st = b.off ? 6 : clip((b.l - 65536) >> 13, 0, 31);  // how stretched, 0..31
    if (b.rk != st) dye(b, st);
    // the light that comes through the skin, by how near the edge: least at the rim, where it is thick
    const int32_t thru = 12 + st;
    b.lit = most(0, ((back * (44 + st * 7)) >> 8) - 12);
    for (int32_t i = 0; i < 64; i++) {
      const int32_t e = i > 31 ? 31 : i;  // 32 is the edge
      b.BT[i] = (uint8_t)((back * (12 + ((thru * (1024 - e * e)) >> 10))) >> 8);
    }
    const int32_t ka = 838860800 / b.ra, kb = 838860800 / b.rb;
    b.ax = -(((ka >> 6) * (b.ux >> 2)) >> 6);
    b.ay = -(((ka >> 6) * (b.uy >> 2)) >> 6);
    b.bx = -(((kb >> 6) * (b.uy >> 2)) >> 6);
    b.by = ((kb >> 6) * (b.ux >> 2)) >> 6;
    b.iv = 95800000 / b.ra;  // cells to an LED, Q14
    b.lim = 128 + 32768 / b.ra;
    b.in = 128 - (32768 + b.ra - 1) / b.ra;  // no nearer the edge than this, and it covers the whole LED
    const int32_t R = b.ra + 256;
    b.x0 = clip(least(b.x - R, b.nx - 300) >> 8, 0, W);
    b.x1 = clip((most(b.x + R, b.nx + 300) >> 8) + 1, 0, W);
    // its shadow, down and to the right, and the ring its own light reaches
    b.sx = b.x + 500 + (b.ra >> 3);
    b.sy = b.y + 760 + (b.ra >> 3);
    b.sr = (b.rb >> 4) + 44;
    b.si = (1 << 26) / (b.sr * b.sr);
    b.gr = b.rb * 3 / 32 + 60;
    b.gi = (1 << 26) / (b.gr * b.gr);
    spans(b);
  }
  // the wall every fourth LED: its colour, the shadow each balloon throws on it, and what shines out of
  // each balloon
  for (int32_t y = 0; y < GH; y++)
    for (int32_t x = 0; x < GW; x++)
      for (int32_t c = 0; c < 3; c++) WF[y][x][c] = wc[c] * WL[y * GW + x] * 2;
  for (int32_t j = 0; j < n; j++) {
    const Balloon& b = B[j];
    if (b.off) continue;
    const uint8_t* K = SKIN[b.c];
    const int32_t kr = 290 - K[0], kg = 290 - K[1], kb = 290 - K[2];
    const int32_t g = b.sr >> 6, x0 = most(0, (b.sx >> 10) - g - 1), x1 = least(GW, (b.sx >> 10) + g + 2);
    for (int32_t y = most(0, (b.sy >> 10) - g - 1), z = least(GH, (b.sy >> 10) + g + 2); y < z; y++) {
      const int32_t dy = (y * 1024 + 128 - b.sy) >> 4, h = b.sr * b.sr - dy * dy;
      if (h <= 0) continue;
      for (int32_t x = x0; x < x1; x++) {
        const int32_t dx = (x * 1024 + 128 - b.sx) >> 4, e = h - dx * dx;
        if (e <= 0) continue;
        const int32_t k = (least((((e >> 6) * b.si) >> 14) * 3, 100) * front) >> 8;
        int32_t* f = WF[y][x];
        f[0] -= ((f[0] >> 7) * k * kr) >> 8;
        f[1] -= ((f[1] >> 7) * k * kg) >> 8;
        f[2] -= ((f[2] >> 7) * k * kb) >> 8;
      }
    }
  }
  for (int32_t j = 0; j < n; j++) {
    const Balloon& b = B[j];
    if (b.off || !b.lit) continue;
    const uint8_t* K = SKIN[b.c];
    const int32_t g = b.gr >> 6, x0 = most(0, (b.x >> 10) - g - 1), x1 = least(GW, (b.x >> 10) + g + 2);
    for (int32_t y = most(0, (b.y >> 10) - g - 1), z = least(GH, (b.y >> 10) + g + 2); y < z; y++) {
      const int32_t dy = (y * 1024 + 128 - b.y) >> 4, h = b.gr * b.gr - dy * dy;
      if (h <= 0) continue;
      for (int32_t x = x0; x < x1; x++) {
        const int32_t dx = (x * 1024 + 128 - b.x) >> 4, e = h - dx * dx;
        if (e <= 0) continue;
        const int32_t k = ((((e >> 6) * b.gi) >> 14) * b.lit) >> 6;
        int32_t* f = WF[y][x];
        for (int32_t c = 0; c < 3; c++) f[c] += K[c] * k;
      }
    }
  }
  for (int32_t y = 0; y < GH; y++)
    for (int32_t x = 0; x < GW; x++) {
      int32_t* f = WF[y][x];
      f[0] = least(f[0], 65280) >> 4 << 16 | least(f[2], 65280) >> 4;
      f[1] = least(f[1], 65280) >> 4;
    }
  uint32_t out[W];                                       // a row
  uint32_t wu[20] = {}, wv[20] = {}, du[20] = {}, dv[20] = {};  // the wall along it every fourth LED, and what a row adds
  // the drops there are
  int32_t dy[NB], nd = 0;
  const uint8_t* dk[NB];
  for (int32_t i = 0; i < NB; i++)
    if (D[i].on) {
      dy[nd] = D[i].y;
      dk[nd++] = SKIN[D[i].c] + 3;
    }
  // the balloons by the row they begin in
  int8_t next[MB], row[MB];
  int32_t nx = 0, nb = 0;
  for (int32_t j = 0; j < n; j++) {
    if (B[j].r1 < B[j].r0) continue;  // off the panel
    int32_t i = nx++;
    for (; i > 0 && B[next[i - 1]].r0 > B[j].r0; i--) next[i] = next[i - 1];
    next[i] = (int8_t)j;
  }
  int32_t hx0 = hoseX(0), nn = 0;
  uint64_t above = 0;
  for (int32_t y = 0; y < H; y++) {
    const int32_t yc = y * 256 + 128;
    // the balloons this row crosses, in their order along the hose
    int32_t k = 0;
    for (int32_t i = 0; i < nb; i++)
      if (B[row[i]].r1 >= y) row[k++] = row[i];
    nb = k;
    for (; nn < nx && B[next[nn]].r0 == y; nn++) {
      int32_t i = nb++;
      for (; i > 0 && row[i - 1] > next[nn]; i--) row[i] = row[i - 1];
      row[i] = next[nn];
      B[next[nn]].m = 0;
    }
    // whose each LED is: the balloon whose middle is nearest, by its own size
    uint64_t all = 0, hid = 0, both = 0;  // and where nothing of the wall can show: well inside one, and not in two
    for (int32_t j = 0; j < nb; j++) {
      Balloon& b = B[row[j]];
      b.up = b.m;
      b.A = b.Am + y * ((b.ay >> 6) * 64);
      b.C = b.Cm + y * ((b.by >> 6) * 64);
      const int32_t s = b.S[y], e = iabs(b.E[y]);
      b.m = run(s, e);
      if (!b.off && e - s > 16) {
        // the pear is hollow toward its neck, so a row may leave its depth between two deep places
        const int32_t q = (e - s) >> 2, deep = b.in - 140;
        if (near(b, s + 2 * q) <= deep && near(b, s + q) <= deep && near(b, e - 1 - q) <= deep && near(b, s + 8) <= deep + 8 && near(b, e - 9) <= deep + 8) hid |= run(s + 8, e - 8);
      }
      if (b.E[y] < 0)
        for (uint64_t m = b.m; m; m &= m - 1) {
          const int32_t x = __builtin_ctzll(m), c = RM[((b.C + b.bx * x) >> 16) * 128 + ((b.A + b.ax * x) >> 16)];
          if ((c & 255) >= b.lim || (b.off && !(c & 1024))) b.m &= ~((uint64_t)1 << x);
        }
      if (b.m & all) {
        both |= b.m & all;
        for (int32_t i = 0; i < j; i++) {
          Balloon& a = B[row[i]];
          for (uint64_t m = a.m & b.m; m; m &= m - 1) {
            const int32_t x = __builtin_ctzll(m);
            if (near(b, x) * b.rr < near(a, x) * a.rr) a.m &= ~((uint64_t)1 << x);
            else b.m &= ~((uint64_t)1 << x);
          }
        }
      }
      all |= b.m;
    }
    hid &= ~both;
    // the wall
    if ((y & 3) == 0) {
      const int32_t(*f)[3] = WF[y >> 2], (*f1)[3] = WF[(y >> 2) + 1];
      for (int32_t i = 0; i < GW; i++) {
        wu[i] = f[i][0] * 4;
        wv[i] = f[i][1] * 4;
        du[i] = f1[i][0] - f[i][0];
        dv[i] = f1[i][1] - f[i][1];
      }
    } else {
      for (int32_t i = 0; i < 20; i++) wu[i] += du[i];
      for (int32_t i = 0; i < 20; i++) wv[i] += dv[i];
    }
    for (int32_t i = 0; i < 16; i++) {
      if (((uint32_t)(hid >> (i * 4)) & 15) == 15) continue;
      const uint32_t u = wu[i] * 4, d = wu[i + 1] - wu[i], v = wv[i] * 4, g = wv[i + 1] - wv[i];
      uint32_t* o = out + i * 4;
      o[0] = (u >> 8 & 0xFF00FF) | (v & 0xFF00);
      o[1] = ((u + d) >> 8 & 0xFF00FF) | ((v + g) & 0xFF00);
      o[2] = ((u + d * 2) >> 8 & 0xFF00FF) | ((v + g * 2) & 0xFF00);
      o[3] = ((u + d * 3) >> 8 & 0xFF00FF) | ((v + g * 3) & 0xFF00);
    }
    if (ft) {
      // the puff of a burst, running outward over the wall
      const int32_t R = (fr >> 5) + (24 - ft) * 6, dy = (yc - fy) >> 5, R2 = R * R, h = dy * dy;
      for (uint64_t m = ~hid; m; m &= m - 1) {
        const int32_t x = __builtin_ctzll(m), dx = (x * 256 + 128 - fx) >> 5, d2 = dx * dx + h;
        if (d2 >= R2) continue;
        const int32_t k = d2 * 40 / R2, e = (((k * k) >> 4) * ft) >> 4, c = out[x];
        out[x] = least((c >> 16) + e, 255) << 16 | least((c >> 8 & 255) + e, 255) << 8 | least((c & 255) + e, 255);
      }
    }
    // the hose: a white tube, lit from the left, and the colour that runs in it
    const int32_t hx = hoseX(yc), hx1 = hoseX(yc + 128), lean = ((hx1 - hx0) * (hx1 - hx0)) >> 12, hw = HW[lean], hr = HR[lean];
    hx0 = hx1;
    if (uint64_t m = ~hid & run(clip((hx - hw) >> 8, 0, W), clip(((hx + hw) >> 8) + 1, 0, W))) {
      int32_t cr = 255, cg = 246, cb = 232;
      for (int32_t i = 0; i < nd; i++) {
        const int32_t e = 1100 - iabs(yc - dy[i]);
        if (e <= 0) continue;
        const uint8_t* K = dk[i];
        const int32_t k = e > 640 ? 256 : (e * 102) >> 8;  // the ends thin out
        cr += ((K[0] - cr) * k) >> 8;
        cg += ((K[1] - cg) * k) >> 8;
        cb += ((K[2] - cb) * k) >> 8;
      }
      for (; m; m &= m - 1) {
        const int32_t x = __builtin_ctzll(m), s = ((x * 256 + 128 - hx) * hr) >> 12;
        if (s <= -64 || s >= 64) continue;
        const int32_t e = iabs(s + 14), lv = ((250 - ((e * e) >> 5)) * (256 - ((back * 170) >> 8))) >> 8;
        out[x] = (cr * lv) >> 8 << 16 | (cg * lv) >> 8 << 8 | (cb * lv) >> 8;
      }
    }
    // the balloons
    for (int32_t i = 0; i < nb; i++) {
      const Balloon& b = B[row[i]];
      // a crease where it leans on another
      const uint64_t dark = (((all & ~b.m) << 1) | (above & ~b.up)) & b.m;
      const uint8_t *lg = LG + clip((((yc - b.y) * b.iv) >> 22) + 32, 0, 63) * 128 + 64, *BT = b.BT;
      const int32_t *RP = b.RP, dA = b.ax, dC = b.bx, iv = b.iv << 8, pr = b.pr + 8, in = b.in, ra = b.ra;
      for (uint64_t m = b.m; m;) {
        const int32_t s = __builtin_ctzll(m);
        const uint64_t rest = ~(m >> s);
        const int32_t e = rest ? s + __builtin_ctzll(rest) : 64;
        m = e > 63 ? 0 : m >> e << e;
        int32_t A = b.A + dA * s, C = b.C + dC * s, U = (s * 256 + 128 - b.x) * b.iv;
        const uint64_t d = dark >> s;
        for (int32_t x = s; x < e; x++, A += dA, C += dC, U += iv) {
          const int32_t c = RM[((C >> 9) & 0x3F80) + (A >> 16)], r2 = c & 255;
          int32_t l = BT[r2 >> 2] + lg[U >> 22];
          if (d && (dark >> x) & 1) l = (l * 5) >> 3;
          uint32_t q = RP[(((c >> pr) & 1) << 6) + least(l, 63)];
          if (r2 > in) {
            // its rim, laid over the wall
            const uint32_t a = most(128 + (((128 - r2) * ra) >> 8), 0), w = out[x];
            q = (((w & 0xFF00FF) * (256 - a) + (q & 0xFF00FF) * a) >> 8 & 0xFF00FF) | (((w & 0xFF00) * (256 - a) + (q & 0xFF00) * a) >> 8 & 0xFF00);
          }
          out[x] = q;
        }
      }
    }
    above = all;
    for (int32_t x = 0; x < W; x++) PFCanvas::setPixel(x, y, (uint8_t)(out[x] >> 16), (uint8_t)(out[x] >> 8), (uint8_t)out[x]);
  }
  PFCanvas::present();
}
}  // namespace SharedBreath
