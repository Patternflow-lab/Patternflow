// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Not Quite Set
// Author:  patternflow-lab
// Lineage: original, pattern round 664
// Twin:    incoming/pattern-study/patterns/not-quite-set.js (the JavaScript is the source of truth)
// Round:   664
//
// The device's copy of Not Quite Set, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer and there is no frame buffer: a row of 64 LEDs is painted from the wall forward and sent.
// setup() builds the sine and its inverse, the shine by the way the surface faces, ten flavours in 64 depths and six
// pieces of fruit, about 10 KB. A frame first writes each jelly's outline row by row. Then a LED of jelly costs two
// looks at that outline to find which row of the round it sees, one for the flutes, one or two for the flavour and one
// for the shine. No libm call and no allocation after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NotQuiteSet {
const char* NAME = "Not Quite Set";
const char* const KNOB_LABELS[4] = {"Set", "Moulds", "Jolt", "Fruit"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667, SUB = 4;  // 60 ticks a second, four steps of the springs in each
constexpr int32_t NS = 7, NT = 12;        // slices in a jelly, and jellies kept
constexpr int32_t ONE = 16384;            // a LED
constexpr int32_t TILT = 36;              // how far from above we look, of 256
constexpr int32_t RP = 360;               // rows of outline kept for one frame
constexpr int32_t SHADE = 960;            // the foot stands in its own shade
constexpr int32_t NM = 7, NF = 10, NPO = 14, NFR = 6, NB = 6;

float setK = 0.0f, mouldsK = 2.0f, joltK = 0.0f, fruitK = 0.06f;  // where the Lab opens them

struct Mould {
  uint8_t p[17];  // the outline from crown to foot in 16 steps, percent of the foot
  int16_t d;      // how deep the flutes are
  int16_t n;      // how many
  int16_t sw;     // how far they swirl
  int16_t h;      // how tall
};
static const Mould MOULDS[NM] = {
    {{0, 36, 51, 60, 67, 73, 77, 81, 84, 87, 89, 91, 93, 95, 97, 99, 100}, 240, 10, 0, 100},
    {{0, 44, 58, 66, 72, 77, 80, 83, 86, 88, 90, 92, 93, 95, 96, 98, 100}, 256, 9, 170, 96},
    {{0, 36, 49, 57, 62, 64, 64, 61, 70, 84, 91, 95, 98, 100, 100, 100, 97}, 220, 12, 0, 118},
    {{0, 40, 52, 55, 51, 60, 73, 78, 78, 72, 80, 92, 98, 100, 100, 97, 90}, 0, 1, 0, 112},
    {{0, 58, 70, 74, 77, 79, 81, 83, 85, 87, 89, 90, 92, 94, 96, 98, 100}, 0, 1, 0, 86},
    {{0, 50, 68, 75, 78, 80, 81, 82, 83, 84, 85, 86, 87, 88, 90, 94, 100}, 256, 7, 0, 122},
    {{0, 34, 47, 52, 50, 56, 68, 74, 74, 70, 76, 88, 95, 98, 98, 95, 88}, 230, 8, 0, 104},
};
// flavours: where the jelly is thin, in between, and deep
static const uint32_t FLAV[NF][3] = {
    {0xff8ca8, 0xff1440, 0x96001e}, {0xffe08a, 0xffa000, 0xd25a00}, {0xc8ff96, 0x3cdc32, 0x007828}, {0x9cd8ff, 0x1478ff, 0x0a1eb4}, {0xe0aaff, 0xaa28ff, 0x5a0096},
    {0xffc896, 0xff5a0a, 0xb41e00}, {0xa0fff0, 0x00d2be, 0x006478}, {0xffffff, 0xf4ecff, 0xa88cdc}, {0xffb4e6, 0xff3cb4, 0xa00a78}, {0xfff89a, 0xffe014, 0xf09600},
};
// what is poured into one mould, from the crown down
static const uint8_t POUR[NPO][4] = {{0, 7, 0, 7}, {3, 7, 3, 6}, {2, 7, 8, 0}, {0, 5, 1, 9}, {4, 8, 7, 8}, {6, 3, 4, 3}, {5, 8, 7, 0}, {9, 2, 6, 2}, {8, 4, 3, 4}, {1, 7, 5, 7}, {2, 9, 7, 2}, {0, 8, 4, 0}, {7, 6, 7, 3}, {4, 0, 5, 1}};
static const uint8_t HGT[5] = {88, 43, 32, 25, 20}, WID[5] = {31, 27, 24, 21, 18};  // LEDs, by how many are asked for

struct Jelly {
  int32_t X[NS], Y[NS], A[NS], VX[NS], VY[NS], VA[NS];
  int32_t m, rb, h, sl, q, on, ox, oa, nl, f[4], thr, turn;
  int32_t bk[NB], ba[NB], bv[NB], bd[NB], bt[NB];
  int32_t r0, r1, o, head, foot;
};
static Jelly pool[NT];
static Jelly* T[NT];
static int32_t n = 0, cam = 0, camx = 0, nextT = 60, knock = 200, kt = 0, kdir = 1, kx = 0, ky = 0, lastf = 0, lastm = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static uint32_t rs = 1, acc = 0;
static bool started = false;

static int16_t SINE[1024], ASIN[257];
static uint8_t COSU[257];
static uint16_t SPA[1024], SPC[1024];
static uint32_t RAMP[NF * 64], GLOW[NF], FRUIT[NFR * 256];
static uint16_t NYT[1024];  // how far up a slope faces, by how steep it is
static int32_t clearK = -1;

// the outlines of this frame, a row of a jelly's axis to an entry: the middle, half the width and its inverse, how far down the
// jelly, how far round, how it shines, how deep the flutes are, the flavour it starts in, and where in the row the next one begins
static int32_t CX[RP], RR[RP], IV[RP];
static int16_t RV[RP], RA[RP], RS[RP], RD[RP], RJ[RP];
static uint8_t RL[RP];
static int32_t PX[NT * NB], PY[NT * NB], PZ[NT * NB], PS[NT * NB];  // where the fruit is, how far round, how big
static int32_t HR[H], HG[H], HB[H], WALL[W];
static uint32_t ROW[W];
static int16_t LS[W];

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 16) % (uint32_t)m);
}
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
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >> 8) & 0xff00);
}
// the same mix for a colour with its cover in the top byte
static inline uint32_t mixa(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >> 8) & 0xff00ff) | ((((a >> 8) & 0xff00ff) * z + ((b >> 8) & 0xff00ff) * k) & 0xff00ff00);
}
static int32_t bell(int32_t x, int32_t w) {  // 256 in the middle
  const int32_t q = x * x * 256 / (w * w);
  return (int32_t)(65536 / (256 + (int64_t)q + (int64_t)q * q / 300));
}

// a flavour by how much jelly the light came through, in 64 steps; the clearer it is the more of the dark behind shows
static void flavours(int32_t clear) {
  for (int32_t f = 0; f < NF; f++) {
    for (int32_t i = 0; i < 64; i++)
      RAMP[f * 64 + i] = mix(i < 32 ? mix(FLAV[f][0], FLAV[f][1], i * 8) : mix(FLAV[f][1], FLAV[f][2], (i - 32) * 8), 0x180a30, (clear * i) >> 6);
    GLOW[f] = mix(FLAV[f][0], FLAV[f][1], 240);
  }
}

void setup() {
  // Bhaskara's sine, 1024 to the turn, Q8, and from it the angle whose sine is i/256
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i), q = imin(256, v * 4096 / (1310720 - 4 * v));
    SINE[i] = (int16_t)q;
    SINE[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0, a = 0; i <= 256; i++) {
    COSU[i] = (uint8_t)imin(255, isqrt(65536 - i * i));
    while (a < 256 && SINE[a] < i) a++;
    ASIN[i] = (int16_t)a;
  }
  // how a wet surface shines by the way it faces round: a sharp light from the left, a sheen beside it, a soft one from the right
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t a = i - 512;
    const int32_t p = bell(a + 104, 44), q = imin(256, ((bell(a + 104, 30) * 60) >> 8) + ((bell(a - 196, 44) * 80) >> 8)), g = a * 4;
    SPA[i] = (uint16_t)(p < 14 ? 0 : p);
    SPC[i] = (uint16_t)(q < 14 ? 0 : q);
    NYT[i] = (uint16_t)bell(clip(g * 256 / isqrt(65536 + g * g), -255, 255) - 150, 80);
  }
  for (int32_t x = 0; x < W; x++) WALL[x] = 190 - iabs(x * 3 - 95);
  // fruit, cut and whole, 16 x 16 with the cover in the top byte
  for (int32_t k = 0; k < NFR; k++)
    for (int32_t y = 0; y < 16; y++)
      for (int32_t x = 0; x < 16; x++) {
        const int32_t dx = x * 2 - 15, dy = y * 2 - 15, r2 = dx * dx + dy * dy, r = isqrt(r2 * 256);  // 16ths, 240 at the rim
        const int32_t ax = iabs(dx), ay = iabs(dy), dg = iabs(dx + dy), dh = iabs(dx - dy);
        const int32_t sp = imin(imin(ax, ay), imin(dg * 3 / 4, dh * 3 / 4)), wet = (dx + 5) * (dx + 5) + (dy + 5) * (dy + 5);
        int32_t al = clip((236 - r) * 12, 0, 255);
        uint32_t c;
        if (k == 0) c = r > 200 ? 0xff7a00 : r > 176 ? 0xffe6b0 : sp < 2 || r < 40 ? 0xffd890 : 0xff9614;
        else if (k == 1) c = r < 64 ? 0xf4ffd0 : r < 124 && sp < 2 ? 0x143c00 : r > 210 ? 0x50a000 : 0x8ce61e;
        else if (k == 2) c = wet < 14 ? 0xffffff : mix(0xff2846, 0x8c0014, clip((dx + dy + 14) * 8, 0, 256));
        else if (k == 3) {
          const int32_t h = dy < 0 ? r2 - ax * 5 : r2 + ax * ax - 20 + dy * 2;
          al = clip((172 - h) * 6, 0, 255);
          c = h > 96 ? 0xff143c : h > 40 ? 0xff7884 : 0xffe6e0;
        } else if (k == 4) c = r < 60 && ((dx + dy) & 2) ? 0x141e64 : wet < 14 ? 0xc8dcff : mix(0x4664f0, 0x1e1e82, clip((dx + dy + 14) * 8, 0, 256));
        else {
          const int32_t q = imin(imin(ax + ay * 3, ay + ax * 3), 64), e = imax(ax, ay) * 3 + imin(ax, ay) * 9;
          al = clip((64 - e) * 10, 0, 255);
          c = q < 10 ? 0xffffff : 0xfff0b4;
        }
        FRUIT[k * 256 + y * 16 + x] = ((uint32_t)al << 24) | c;
      }
  for (int32_t i = 0; i < NT; i++) T[i] = &pool[i];
}

// a jelly is turned out with its foot at `foot`, on its way down
static void spawn(int32_t foot, int32_t vy) {
  Jelly* const last = T[NT - 1];
  for (int32_t i = NT - 1; i > 0; i--) T[i] = T[i - 1];
  T[0] = last;
  if (n < NT) n++;
  Jelly& t = *last;
  int32_t m;
  do m = rnd(NM);
  while (m == lastm);
  lastm = m;
  t.m = m;
  const int32_t q = clip(k2 - 256, 0, 1024), i = imin(3, q >> 8), fr = q - i * 256;
  const int32_t hh = HGT[i] * 256 + (HGT[i + 1] - HGT[i]) * fr, ww = WID[i] * 256 + (WID[i + 1] - WID[i]) * fr;  // Q8
  t.h = hh * MOULDS[m].h / 100 * (86 + rnd(34)) / 100;
  t.rb = ww * (86 + rnd(16)) / 100;
  t.sl = t.h * 64 / NS;  // between two slices, Q14
  const int32_t u = t.sl >> 10;
  t.q = clip(256 * 7744 / (u * u) * (65 + rnd(90)) / 100, 16, 1400);  // springs by the slice: 256 where slices are 5.5 LEDs apart
  t.nl = rnd(7) ? 2 + rnd(2) : 4;
  int32_t bc = 99, bp = 0;  // the pouring least like the last one
  for (int32_t z = 0; z < 6; z++) {
    const int32_t c = (lastf + 1 + rnd(NPO - 1)) % NPO;
    int32_t v = 0;
    for (int32_t a = 0; a < t.nl; a++)
      for (int32_t b = 0; b < 3; b++)
        if (POUR[c][a] == POUR[lastf][b]) v += b ? 1 : 2;
    if (v < bc) {
      bc = v;
      bp = c;
    }
  }
  lastf = bp;
  for (int32_t j = 0; j < 4; j++) t.f[j] = POUR[bp][j];
  if (m == 4 && rnd(2)) {  // a custard under its caramel
    t.f[0] = 5;
    t.f[1] = t.f[2] = t.f[3] = 7;
    t.nl = 4;
  }
  t.thr = 66 + rnd(184);
  t.on = 0;
  t.ox = 0;
  t.oa = 0;
  t.turn = rnd(1024);
  for (int32_t j = 0; j < NB; j++) {
    t.bk[j] = rnd(NFR);
    t.ba[j] = (j * 397 + rnd(120)) & 1023;
    t.bv[j] = 300 + ((j * 5) % NB) * 560 / (NB - 1) + rnd(70);
    t.bd[j] = 130 + rnd(50);
    t.bt[j] = j * 45 - 30 + rnd(40);
  }
  const int32_t x = T[1]->X[0] - (T[1]->X[0] - camx) * 3 / 4 + (rnd(201) - 100) * (30 + ((k3 + 256) >> 3)) * 4;
  const int32_t vx = (rnd(201) - 100) * (2 + ((k3 + 256) >> 6));
  const int32_t va = (rnd(201) - 100) * (4 + ((k3 + 256) >> 5));
  for (int32_t j = 0; j < NS; j++) {
    t.X[j] = x;
    t.Y[j] = foot - (NS - 1 - j) * t.sl - (t.sl >> 1);
    t.VX[j] = vx;
    t.VY[j] = vy;
    t.A[j] = 0;
    t.VA[j] = va;
  }
}

static void springs() {
  // Set: how fast a sideways shove and a squeeze travel, slices 5.5 LEDs apart
  const int32_t KX = 330 + ((k1 * 230) >> 8), KC = 1150 + ((k1 * 700) >> 8), DX = 40, DC = 130, G = 46;
  for (int32_t i = 0; i < n; i++) {
    Jelly& t = *T[i];
    int32_t *const X = t.X, *const Y = t.Y, *const A = t.A, *const VX = t.VX, *const VY = t.VY, *const VA = t.VA;
    const int32_t sx = (KX * t.q) >> 8, sc = (KC * t.q) >> 8, half = t.sl >> 1, e = NS - 1;
    for (int32_t j = 0; j < NS - 1; j++) {
      const int32_t c = t.sl - (Y[j + 1] - Y[j]);
      int32_t fy = ((c * sc) >> 14) - (((VY[j + 1] - VY[j]) * DC) >> 14);
      if (c > half) fy += (c - half) >> 2;
      const int32_t fx = (((X[j + 1] - X[j]) * sx) >> 14) + (((VX[j + 1] - VX[j]) * DX) >> 14);
      const int32_t fa = (((A[j + 1] - A[j]) * sx) >> 14) + (((VA[j + 1] - VA[j]) * DX) >> 14);
      VY[j] -= fy;
      VY[j + 1] += fy;
      VX[j] += fx;
      VX[j + 1] -= fx;
      VA[j] += fa;
      VA[j + 1] -= fa;
    }
    if (i < n - 1) {  // what it stands on
      Jelly& u = *T[i + 1];
      const int32_t r = (t.sl + u.sl) >> 1, c = r - (u.Y[0] - Y[e]), q = (t.q + u.q) >> 1, k = (KX * q) >> 8;
      if (!t.on && c > 0) {
        t.on = 1;
        t.ox = X[e] - u.X[0];
        t.oa = A[e] - u.A[0];
      }
      if (t.on && c < -(ONE + (ONE >> 1))) t.on = 0;
      if (t.on) {
        int32_t fy = ((c * ((KC * q) >> 8)) >> 14) - (((u.VY[0] - VY[e]) * DC) >> 14);
        if (c > r >> 1) fy += (c - (r >> 1)) >> 2;
        const int32_t fx = (((u.X[0] + t.ox - X[e]) * k) >> 14) + (((u.VX[0] - VX[e]) * DX) >> 14);
        const int32_t fa = (((u.A[0] + t.oa - A[e]) * k) >> 14) + (((u.VA[0] - VA[e]) * DX) >> 14);
        VY[e] -= fy;
        u.VY[0] += fy;
        VX[e] += fx;
        u.VX[0] -= fx;
        VA[e] += fa;
        u.VA[0] -= fa;
      }
    } else {
      VX[e] = kx;
      VY[e] = ky;
      VA[e] = 0;
    }
    const int32_t dy = t.on ? 90 : 0;
    for (int32_t j = 0; j < NS; j++) {
      if (i < n - 1 || j < e) VY[j] += G - ((VY[j] * dy + 8192) >> 14);
      VX[j] -= (VX[j] * 24 + 8192) >> 14;
      VA[j] -= (VA[j] * 24 + 8192) >> 14;
      X[j] += VX[j];
      Y[j] += VY[j];
      A[j] += VA[j];
    }
  }
}
static void tick() {
  nextT--;
  knock--;
  const int32_t hard = k3 + 256;  // 0..512
  if (nextT <= 0) {
    const int32_t fast = 700 + hard * 18 + (rnd(6) ? 0 : hard * 12);
    spawn(T[0]->Y[0] - 36 * ONE, fast);
    nextT = 250 + rnd(130) - (hard >> 2);
  }
  if (knock <= 0) {
    kt = 24;
    kdir = rnd(2) ? 1 : -1;
    knock = 200 + rnd(260) - (hard >> 2);
  }
  kx = ky = 0;
  if (kt) {
    kt--;
    const int32_t a = 700 + hard * 5;
    kx = kt >= 12 ? kdir * a : -kdir * a;
    ky = kt >= 12 ? -(a >> 1) : a >> 1;
  }
  for (int32_t i = 0; i < SUB; i++) springs();
  const Jelly& top = T[0]->on ? *T[0] : *T[1];
  cam += (top.Y[0] - 30 * ONE - cam) >> 5;
  camx += (((top.X[0] + T[2]->X[0]) >> 1) - camx) >> 5;
  while (n > 3 && T[n - 2]->Y[NS - 1] - cam > (H + 6) * ONE) n--;
  if (cam < -(1 << 27)) {
    const int32_t d = cam;
    cam = 0;
    for (int32_t i = 0; i < n; i++)
      for (int32_t j = 0; j < NS; j++) T[i]->Y[j] -= d;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &setK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &mouldsK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &joltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &fruitK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = clip(PFMath::ifloor(setK * 256.0f + 0.5f), -256, 256);
  k2 = clip(PFMath::ifloor(mouldsK * 256.0f + 0.5f), 256, 1280);
  k3 = clip(PFMath::ifloor(joltK * 256.0f + 0.5f), -256, 256);
  k4 = clip(PFMath::ifloor(fruitK * 256.0f + 0.5f), -256, 256);
  if (!started) {
    started = true;
    rs = esp_random() | 1u;
    for (int32_t i = 0; i < 9; i++) spawn(n ? T[0]->Y[0] - (T[0]->sl >> 1) : 0, 0);
    cam = T[0]->Y[0] - 30 * ONE;
    for (int32_t i = 0; i < 260; i++) {
      nextT = 20;
      tick();
    }
  }
  acc += (uint32_t)clip((int32_t)(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= (uint32_t)TICK) {
    acc -= TICK;
    tick();
  }
}

static int32_t outline(Jelly& t, int32_t o) {
  const Mould& M = MOULDS[t.m];
  const int32_t *const Y = t.Y, *const X = t.X, *const A = t.A, sl = t.sl;
  const int32_t r0 = imax(((Y[0] - (sl >> 1) - cam) >> 14) + 1, -8), r1 = imin((Y[NS - 1] + (sl >> 1) - cam) >> 14, H);
  t.r0 = r0;
  t.r1 = r1;
  t.o = o;
  t.head = ((Y[0] - (sl >> 1) - cam) >> 6) - 128;
  t.foot = ((Y[NS - 1] + (sl >> 1) - cam) >> 6) + 128;
  if (r1 < r0 || o + r1 - r0 >= RP) {
    t.r1 = r0 - 1;
    return o;
  }
  int32_t ST[NS];
  for (int32_t j = 0; j < NS; j++) {  // 256 at rest, more where it is squashed
    const int32_t a = j ? j - 1 : 0, b = j < NS - 1 ? j + 1 : j;
    ST[j] = clip((b - a) * sl / imax(16, (Y[b] - Y[a]) >> 8), 150, 640);
  }
  const int32_t flute = 200 + ((k1 * 56) >> 8), slope = t.rb * 1311 / t.h;  // Q8 of a rise over a run, with the hundred of the percent in it
  int32_t j = 0, inv = 0, at = -1, lay = -1;
  for (int32_t r = r0; r <= r1; r++, o++) {
    const int32_t y = r * ONE + cam;
    while (j < NS - 1 && Y[j + 1] <= y) j++;
    int32_t x = X[j], a = A[j], st = ST[j], v = j * 256 + 128;
    if (at != j) {
      at = j;
      inv = (1 << 22) / imax(256, (j < NS - 1 ? Y[j + 1] - Y[j] : sl) >> 4);
    }
    if (y < Y[0] || j == NS - 1) v += clip((y - Y[j]) / (sl >> 8), -128, 127);
    else {
      const int32_t k = clip((((y - Y[j]) >> 4) * inv) >> 14, 0, 256);
      v += k;
      x += ((X[j + 1] - X[j]) >> 8) * k;
      a += (((A[j + 1] - A[j]) >> 4) * k) >> 4;
      st += ((ST[j + 1] - st) * k) >> 8;
    }
    v = v * 4 / NS;  // 0..1023 from the crown to the foot
    const int32_t i = v >> 6, p0 = M.p[i], dp = M.p[i + 1] - p0;
    const int32_t R = imax(200, ((t.rb * (p0 * 64 + dp * (v & 63))) >> 6) * (150 + ((st * 106) >> 8)) / 25600);  // Q8
    CX[o] = 8192 + ((x - camx) >> 6);
    RR[o] = R;
    IV[o] = (1 << 24) / R;
    RV[o] = (int16_t)v;
    RA[o] = (int16_t)(((a >> 6) + t.turn + ((M.sw * v) >> 10)) & 1023);
    RS[o] = (int16_t)NYT[clip(((dp * slope * st) >> 18) + 512, 0, 1023)];
    RD[o] = (int16_t)((M.d * imin(256, v * 2) * flute) >> 16);
    const int32_t l = imin(t.nl - 1, (v * t.nl) >> 10);
    RL[o] = (uint8_t)l;
    RJ[o] = 0;
    if (lay >= 0 && l != lay) {  // a new layer began between the last row and this one: it comes in over a row from there
      const int32_t v0 = RV[o - 1], b = ((l << 10) + t.nl - 1) / t.nl, k = clip((b - v0) * 256 / imax(1, v - v0), 1, 256);
      RJ[o - 1] = (int16_t)k;
      RJ[o] = (int16_t)(k - 256);
    }
    lay = l;
  }
  return o;
}
static void pieces(const Jelly& t, int32_t b) {
  for (int32_t j = 0; j < NB; j++) {
    PS[b + j] = 0;
    const int32_t big = imin(256, (k4 - t.bt[j]) * 6);
    if (big <= 0 || t.r1 < t.r0) continue;
    int32_t e = t.o;
    const int32_t end = t.o + t.r1 - t.r0;
    while (e < end && RV[e] < t.bv[j]) e++;
    const int32_t a = t.ba[j] + RA[e], z = SINE[(a + 256) & 1023];
    if (z < -150) continue;
    const int32_t q = (RR[e] * t.bd[j]) >> 8;
    PX[b + j] = CX[e] + ((q * SINE[a & 1023]) >> 8);
    PY[b + j] = (t.r0 + e - t.o) * 256 + ((((q * z) >> 8) * TILT) >> 8);
    PZ[b + j] = z;
    PS[b + j] = (((t.rb * 72) >> 8) * big) >> 8;  // half its width, Q8
  }
}
static inline int32_t layers(const Jelly& t) { return clip((t.thr - iabs(k4 - 15)) * 4, 0, 256); }

// one row of one jelly
static void body(const Jelly& t, int32_t i, int32_t y) {
  const Mould& M = MOULDS[t.m];
  const int32_t r0 = t.r0, base = t.o - r0, mn = M.n, y8 = y * 256, band = layers(t), head = t.head, foot = t.foot;
  const uint32_t* F[4];
  for (int32_t j = 0; j < 4; j++) F[j] = RAMP + t.f[j] * 64;
  // the outline is read a little higher than the row, since the front of the round shows lower than its axis
  const int32_t o = base + clip(y - 2, r0, t.r1), cx = CX[o], R = RR[o], iv = IV[o], sg = (R * TILT) >> 8;
  const int32_t xa = imax(0, (cx - R - 1) >> 8), xb = imin(W - 1, (cx + R - 1) >> 8);
  const bool whole = y8 - sg - head >= 256 && foot - y8 >= 256;
  int32_t d = xa * 256 + 128 - cx;
  for (int32_t x = xa; x <= xb; x++, d += 256) {
    const int32_t ad = iabs(d), u = imin(256, (ad * iv) >> 16), cu = COSU[u], yy = y8 - ((sg * cu) >> 8);
    int32_t cov = imin(256, R - ad + 128);
    if (!whole) cov = (cov * clip(imin(foot - yy, yy - head), 0, 256)) >> 8;
    LS[x] = 256;
    if (cov <= 0) continue;
    const int32_t e = base + imax(yy >> 8, r0), a = d < 0 ? -ASIN[u] : ASIN[u], v = RV[e], rd = RD[e];
    // how much jelly the light came through; what comes in at the upper left gathers at the lower right
    int32_t na = a + 512, q = cu;
    if (rd) {
      const int32_t fs = (((a + RA[e]) * mn) & 1023) - 512, fb = (((RA[e] + 512 - a) * mn) & 1023) - 512;
      na += (fs * rd) >> 10;
      q = (cu * (256 - ((((fs * fs) >> 10) * rd) >> 9) - ((((fb * fb) >> 10) * rd) >> 10))) >> 8;  // thinner in a groove, and in the flutes of the far side seen through it
    }
    q = clip(q - imax(0, (((d < 0 ? -u : u) * 130) >> 8) + (((v - 520) * 170) >> 10)), 0, 255) >> 2;
    uint32_t c = F[0][q];
    if (band) {  // the layer it is in, and at a join some of the one above or below
      const int32_t l = RL[e], j = RJ[e];
      uint32_t h = F[l][q];
      if (j) {
        const int32_t k = (yy & 255) - j;
        if (j > 0) {
          if (k > 0) h = mix(h, F[l + 1][q], k);
        } else if (k < 256) h = mix(F[l - 1][q], h, k);
      }
      c = band < 256 ? mix(c, h, band) : h;
    }
    if (v > SHADE) c = mix(c, 0, v - SHADE);
    const int32_t sp = imin(256, ((SPA[na & 1023] * RS[e]) >> 8) + SPC[na & 1023]);
    LS[x] = (int16_t)sp;
    if (sp) c = mix(c, 0xffffff, sp);
    ROW[x] = cov < 256 ? mix(ROW[x], c, cov) : c;
  }
  for (int32_t j = i * NB; j < i * NB + NB; j++) {  // the fruit set in it
    if (!PS[j]) continue;
    const int32_t h = PS[j], fy = (y8 - PY[j]) * 2048 / h + 1920;  // 256 to a sixteenth of it
    if (fy <= -256 || fy >= 4096) continue;
    const int32_t z = PZ[j], hw = (h * (150 + ((iabs(z) * 106) >> 8))) >> 8, fa = imax(xa + 1, (PX[j] - hw - 256) >> 8), fb = imin(xb - 1, (PX[j] + hw + 256) >> 8);
    const int32_t step = 2048 * 256 / hw, iy = fy >> 8, wy = fy & 255, deep = 232 - ((256 - z) >> 2);
    const uint32_t* const B = FRUIT + t.bk[j - i * NB] * 256;
    int32_t fx = (fa * 256 + 128 - PX[j]) * 2048 / hw + 1920;
    for (int32_t x = fa; x <= fb; x++, fx += step) {
      if (LS[x] > 255 || fx < 0 || fx >= 3840) continue;
      const int32_t at = iy * 16 + (fx >> 8), wx = fx & 255;
      const uint32_t c0 = iy < 0 ? 0 : mixa(B[at], B[at + 1], wx), c1 = iy > 14 ? 0 : mixa(B[at + 16], B[at + 17], wx), c = mixa(c0, c1, wy);
      const int32_t k = ((((int32_t)(c >> 24) * deep) >> 8) * (256 - LS[x])) >> 8;  // jelly in front of it tints it, and the wet light lies over it
      if (k) ROW[x] = mix(ROW[x], c & 0xffffff, k);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t clear = (imin(256, iabs(k4 - 15)) * 170) >> 8;
  if (clear != clearK) {
    clearK = clear;
    flavours(clear);
  }
  int32_t o = 0;
  for (int32_t i = 0; i < n; i++) {
    o = outline(*T[i], o);
    pieces(*T[i], i * NB);
  }
  // the light the jellies throw on the wall, spread up and down
  for (int32_t y = 0; y < H; y++) HR[y] = HG[y] = HB[y] = 0;
  for (int32_t i = n - 1; i >= 0; i--) {
    const Jelly& t = *T[i];
    const bool b = layers(t) > 128;
    for (int32_t r = imax(0, t.r0); r <= imin(H - 1, t.r1); r++) {
      const uint32_t c = GLOW[b ? t.f[RL[t.o + r - t.r0]] : t.f[0]];
      HR[r] = (int32_t)((c >> 10) & 0x3fc0);
      HG[r] = (int32_t)((c >> 2) & 0x3fc0);
      HB[r] = (int32_t)((c & 255) << 6);
    }
  }
  int32_t hr = 0, hg = 0, hb = 0;
  for (int32_t y = 0; y < H; y++) {
    HR[y] = hr += (HR[y] - hr) >> 3;
    HG[y] = hg += (HG[y] - hg) >> 3;
    HB[y] = hb += (HB[y] - hb) >> 3;
  }
  hr = hg = hb = 0;
  for (int32_t y = H - 1; y >= 0; y--) {
    HR[y] = hr += (HR[y] - hr) >> 3;
    HG[y] = hg += (HG[y] - hg) >> 3;
    HB[y] = hb += (HB[y] - hb) >> 3;
  }
  for (int32_t y = 0; y < FRAME_H; y++) {
    // the wall, where no jelly hides it
    int32_t ha = W, hz = W;
    for (int32_t i = 0; i < n; i++) {
      const Jelly& t = *T[i];
      if (y >= t.r0 + 8 && y <= t.r1 - 1) {
        const int32_t e = t.o + y - 2 - t.r0;
        ha = clip((CX[e] - RR[e] + 512) >> 8, 0, W);
        hz = clip((CX[e] + RR[e] - 512) >> 8, ha, W);
        break;
      }
    }
    const int32_t wr = HR[y], wg = HG[y], wb = HB[y];
    for (int32_t x = 0; x < W; x++) {
      if (x == ha) {
        x = hz;
        if (x >= W) break;
      }
      const int32_t k = WALL[x];
      ROW[x] = (uint32_t)(((14 + ((wr * k) >> 14)) << 16) | ((6 + ((wg * k) >> 14)) << 8) | (28 + ((wb * k) >> 14)));
    }
    for (int32_t i = n - 1; i >= 0; i--) {
      const Jelly& t = *T[i];
      if (t.r1 >= t.r0 && y >= t.r0 && y <= t.r1 + 5) body(t, i, y);
    }
    for (int32_t x = 0; x < FRAME_W; x++) {
      const uint32_t c = ROW[x];
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace NotQuiteSet
