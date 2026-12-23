// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: All of It White
// Author:  patternflow-lab
// Lineage: original, pattern round 672
// Twin:    incoming/pattern-study/patterns/all-of-it-white.js (the JavaScript is the source of truth)
// Round:   672
//
// The device's copy of All of It White, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 80 KB from the heap: how high the cream stands, how it stood before this
// stroke, how much of each lamp a face catches by its slope, what that comes to, and what the comb keeps off it. An LED
// costs four neighbours and one look at that table. The table is worked out a sixteenth at a time because the lamps are
// slow, and all of it only while they change colour; the comb costs the box it is in. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace AllOfItWhite {
const char* NAME = "All of It White";
const char* const KNOB_LABELS[4] = {"Wrist", "Teeth", "Linger", "Lamps"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;             // 60 ticks a second
constexpr int32_t HW = 13 * 256;            // half the comb, 256ths of an LED
constexpr int32_t TURN = 386, REACH = 13;   // as tight as the hand turns, 65536ths of a turn to the half LED, and how far off that puts the middle of the turn, LEDs
constexpr int32_t LEFT = 140;  // of 256, how much of what was there shows through the next stroke at the most
constexpr int32_t LAMPS = 4, TALL = 5, GEL = 5, LOW = 4, TOP = 60;  // nothing leans further than the slopes between these two
static const uint8_t GELS[GEL][6] = {  // a lamp and the one across from it: the two together are white. Round the wheel, and a set is two that lie side by side
    {255, 70, 48, 0, 180, 205},
    {255, 140, 8, 0, 112, 250},
    {255, 205, 0, 20, 60, 255},
    {140, 225, 0, 120, 50, 255},
    {0, 205, 150, 255, 50, 95},
};
static const int16_t ORDER[LAMPS] = {200, 320, 260, 380};  // when each comes back after the plain light, ticks

float wristK = 0.0f, teethK = 2.0f, lingerK = 0.0f, lampsK = 0.06f;  // where the Lab opens them

static uint32_t *lut = nullptr, *tint = nullptr;
static int16_t *Z = nullptr, *U = nullptr, *INV = nullptr;
static uint8_t* M = nullptr;
static int16_t SINE[1024], DOME[65], comb[105];
static uint8_t SPEC[257], TONE[1024];
constexpr int32_t NEAR = 14;     // the lamps are near, so one side of the panel sees them from another side
static const uint8_t BAY[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};
static int16_t OX[4][W];  // where an LED is, and a grain, as a lean
static uint16_t DEEP[1024];  // how much light gets down to where it lies, in 32nds of an LED from -16
static int32_t age[32];
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k2 = 2, k3 = 0, k4 = 0, strokes = 0, dir = 1, wl = 0, ph = 0, X = 0, Y = 0, head = 0, at = 0, go = 0, stop = 0, v = 0;
static int32_t rest = 0, fly = 1, fx = 0, fy = 0, th = 0, rush = 0, q = 700, act = 0, g0 = 0, g1 = 0, turn = 0, all = 0, lz = 0;
static bool init = false;
struct Pose {
  int32_t x, y, a, up;
};
static Pose P;
struct Box {
  int32_t x0, y0, x1, y1;
};
static Box box = {W, H, 0, 0};  // where the comb keeps any lamp off
struct Lamp {
  int32_t r, g, b, lx, ly;
};
static Lamp lamp[LAMPS];

static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t a, int32_t lo, int32_t hi) { return a < lo ? lo : a > hi ? hi : a; }
static int32_t knob256(float a) { return clip(PFMath::ifloor(a * 256.0f), -256, 256); }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static int32_t isqrt(int32_t a) {
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= a) r += b;
  return r;
}
static inline int32_t sine(int32_t a) { return SINE[(a >> 6) & 1023]; }  // 65536 to the turn
static inline int32_t cosine(int32_t a) { return SINE[((a >> 6) + 256) & 1023]; }

void setup() {
  if (lut) return;
  uint8_t* m = (uint8_t*)PFMem::alloc(4096 * 10 + N * 5);
  if (!m) return;
  lut = (uint32_t*)m;
  tint = lut + 4096;
  INV = (int16_t*)(tint + 4096);
  Z = INV + 4096;
  U = Z + N;
  M = (uint8_t*)(U + N);
  memset(Z, 0, N * 5);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, r = p * (512 - p), s = (int32_t)((int64_t)65536 * r / (327680 - r));
    SINE[a] = (int16_t)(a < 512 ? s : -s);
  }
  // one over the length of a face's normal, Q12, by its slope in 16ths each way
  for (int32_t j = 0; j < 64; j++)
    for (int32_t i = 0; i < 64; i++) INV[j * 64 + i] = (int16_t)(1048576 / isqrt((256 + (i - 32) * (i - 32) + (j - 32) * (j - 32)) * 256));
  for (int32_t i = 0; i <= 256; i++) {
    int32_t a = i;
    for (int32_t k = 0; k < 4; k++) a = (a * a) >> 8;  // to the 16th
    SPEC[i] = (uint8_t)(a >> 1);
  }
  for (int32_t i = 0; i <= 64; i++) DOME[i] = (int16_t)(1024 - i * (i * 3 + 64) * 2048 / (64 * 256));  // a ridge from its top to the cut beside it
  for (int32_t i = 0; i < 1024; i++) TONE[i] = (uint8_t)(i < 176 ? i : 255 - 6400 / (i - 96));
  for (int32_t i = 0; i < 1024; i++) DEEP[i] = (uint16_t)clip(205 + (((i - 512) * 21) >> 3), 45, 256);
  for (int32_t j = 0; j < 4; j++)
    for (int32_t x = 0; x < W; x++) OX[j][x] = (int16_t)(4096 + BAY[j * 4 + (x & 3)] * 8 - (x - 32) * NEAR);
}

// the comb for one stroke: how high it leaves the cream, every quarter LED across it, 1024 to the LED
static void cutComb() {
  const int32_t n = k2 + 1, amp = 26 * 1024 * 19 / (n * 100);
  for (int32_t i = 0; i <= 104; i++) {
    const int32_t a = i * n, r = imin(a / 104, n - 1), d = iabs((a - r * 104) * 2 - 104);  // 0 on a ridge's top, 104 in the cut
    comb[i] = (int16_t)((DOME[d * 64 / 104] * amp) >> 10);
  }
}
// which way the hand is turning, 65536ths of a turn to the half LED
static int32_t bend(int32_t i) {
  const int32_t wave = (TURN * sine(i * wl + ph)) >> 14, a = iabs(k1);
  return k1 < 0 ? (wave * (256 - a)) >> 8 : (wave * (256 - a) + dir * TURN * a) >> 8;
}
static bool off(int32_t m) { return X < -(m << 12) || X > ((W + m) << 12) || Y < -(m << 12) || Y > ((H + m) << 12); }
static void newStroke() {
  // it goes where the cream has stood longest
  int32_t best = 0, old = 1 << 30;
  const int32_t o = rnd(32), round = imax(k1, 0);
  for (int32_t k = 0; k < 32; k++) {
    const int32_t c = (k + o) & 31;
    if (age[c] < old) {
      old = age[c];
      best = c;
    }
  }
  strokes++;
  dir = rnd(2) ? 1 : -1;
  wl = 256 + rnd(200);
  ph = rnd(65536);
  head = (head + 12000 + rnd(20000)) & 65535;
  int32_t x = (best & 3) * 16 + 4;
  x += rnd(8);
  const int32_t y = (best >> 2) * 16 + 4 + rnd(8);
  x += ((clip(x, 20, 44) - x) * round) >> 8;
  X = (x << 12) + ((sine(head) * dir * REACH * round) >> 10);
  Y = (y << 12) - ((cosine(head) * dir * REACH * round) >> 10);
  // and it starts far enough back to be at full stretch there
  at = 0;
  while (at > round - 260 && !off(15)) {
    X -= cosine(head) >> 3;
    Y -= sine(head) >> 3;
    head = (head - bend(--at)) & 65535;
  }
  go = 0;
  stop = at + 230 + rnd(120);
  stop += (rnd(160) * (256 - round)) >> 8;
  cutComb();
  if (k3 > 0) memcpy(U, Z, N * 2);  // what this one is combed over, N further on than Z
}
static void stamp() {
  const int32_t c = cosine(head), n = sine(head), X8 = X >> 4, Y8 = Y >> 4;
  const int32_t rx = ((iabs(n) * (HW + 1024)) >> 14) + ((iabs(c) * 1500) >> 14) + 256, ry = ((iabs(c) * (HW + 1024)) >> 14) + ((iabs(n) * 1500) >> 14) + 256;
  const int32_t left = imax(k3, 0) * LEFT, own = 65536 - (left >> 2);
  const int32_t deep = imin(go, stop - at);  // it goes in a little at a time and comes out the same way
  const int32_t bow = imin(imin(go * 24, 2600), (stop - at) * 60 + 500);
  const int32_t y0 = clip((Y8 - ry) >> 8, 0, H), y1 = clip((Y8 + ry) >> 8, 0, H), x0 = clip((X8 - rx) >> 8, 0, W), x1 = clip((X8 + rx) >> 8, 0, W);
  for (int32_t y = y0; y < y1; y++) {
    const int32_t dy = y * 256 - Y8;
    int32_t a = x0, e = x1;
    if (iabs(c) > 1600) {  // only as far along the row as the teeth and the wave before them reach
      const int32_t s0 = (-512 * 16384 - dy * n) / c, s1 = (1401 * 16384 - dy * n) / c;
      a = imax(a, (X8 + imin(s0, s1) - 1) >> 8);
      e = imin(e, ((X8 + imax(s0, s1)) >> 8) + 2);
    }
    int16_t* p = Z + y * W + a;
    const int32_t dx = a * 256 - X8;
    int32_t rf = dx * c + dy * n, ru = dy * c - dx * n;
    for (int32_t x = a; x < e; x++, p++, rf += c * 256, ru -= n * 256) {
      const int32_t f = rf >> 14;
      if (f < -512 || f > 1400) continue;
      const int32_t u = ru >> 14, d = iabs(u) - HW;
      if (d < 0) {
        if (f < 128) {
          const int32_t h = left ? (comb[(u + HW) >> 6] * own + p[N] * left) >> 16 : comb[(u + HW) >> 6];
          *p = (int16_t)(deep < 16 ? *p + (((h - *p) * deep) >> 4) : h);
        } else {
          const int32_t h = (bow * (1400 - f)) >> 11;
          if (h > *p) *p = (int16_t)h;
        }
      } else if (d < 1024 && f < 128 && deep > 15) {
        const int32_t h = comb[0] + d * 5;
        if (h < *p) *p = (int16_t)h;
      }
    }
  }
}
static bool stroke() {
  if (at & 1) stamp();
  go++;
  const int32_t cx = X >> 16, cy = Y >> 16;
  if (cx >= 0 && cx < 4 && cy >= 0 && cy < 8) age[cy * 4 + cx] = strokes;
  head = (head + bend(at++)) & 65535;
  X += cosine(head) >> 3;
  Y += sine(head) >> 3;
  if (at < stop && (at <= 0 || !off(15))) return false;
  // off the cream, and over to where the next one starts
  fx = X;
  fy = Y;
  const int32_t from = head;
  newStroke();
  rest = fly = 10 + rnd(14) + (imax(iabs(X - fx), iabs(Y - fy)) >> 15);
  th = ((head - from + 16384) & 32767) - 16384;  // a comb is the same comb the other way round
  return true;
}
// where the comb is: its middle in 256ths of an LED, which way it faces, and how far off the cream
static void pose() {
  if (!rest) {
    P = {X >> 4, Y >> 4, head, 0};
    return;
  }
  const int32_t a = 256 - rest * 256 / fly, k = (a * a * (768 - 2 * a)) >> 16;
  P.x = (fx >> 4) + ((((X - fx) >> 6) * k) >> 6);
  P.y = (fy >> 4) + ((((Y - fy) >> 6) * k) >> 6);
  P.a = head - th + ((th * k) >> 8);
  P.up = (a * (256 - a) * 7) >> 8;
}
// the lamps: a while of colour, then the plain light, then the next colours one lamp at a time
static void gels(bool first) {
  g0 = first ? rnd(GEL) : (g0 + 2 + rnd(2)) % GEL;
  g1 = (g0 + 1) % GEL;
}
static void lamps() {
  if (++q == 130) gels(false);
  if (q <= act) return;
  q = 0;
  act = 2700 + rnd(1800);
}
// how far the cream sinks in one go, or in several at once
static void sink(int32_t first, int32_t step, int32_t times) {
  const int32_t b = imin((k3 >= 0 ? 620 - ((k3 * 620) >> 8) : 620 + ((k3 * k3 * 5000) >> 16)) * times, 12000);
  for (int32_t y = first; y < H; y += step) {
    int16_t* p = Z + y * W;
    const int16_t *up = y ? p - W : p, *dn = y < H - 1 ? p + W : p;
    int32_t l = p[0], z = l;
    for (int32_t x = 0; x < W; x++) {
      const int32_t r = x < W - 1 ? p[x + 1] : z, m = (l + r + up[x] + dn[x]) >> 2;
      l = p[x] = (int16_t)(z + (((m * 4 - z * 5) * b + 32768) >> 16));
      z = r;
    }
  }
}
static void tick() {
  t++;
  lamps();
  const int32_t hurry = rush > 0 ? 3 : off(2) ? 2 : 1;  // a turned knob is combed in at once, and nobody waits for a comb that is out of sight
  if (rush > 0) rush--;
  if (rest > 0) rest = imax(rest - hurry, 0);
  else {
    v += imin(imin(go * 5 + 260, 860), (stop - at) * 7 + 300) * hurry;
    while (v >= 256) {
      v -= 256;
      if (!stroke()) continue;
      v = 0;
      break;
    }
  }
  if (k3 < 256) sink((int32_t)(t & 15u), 16, 1);
}

static inline int32_t ramp(int32_t a, int32_t from, int32_t n) { return clip((a - from) * 256 / n, 0, 256); }
// how much of lamp l a face catches by the way it leans, a byte a lamp, every step-th row of slopes
static void facing(int32_t l, int32_t first, int32_t step) {
  const int32_t lx = lamp[l].lx, ly = lamp[l].ly, kh = 262144 / isqrt((2048 + 2 * lz) * 1024);  // one over the length of lamp and eye together, Q8
  const uint32_t keep = ~(255u << (l * 8));
  for (int32_t j = LOW + first; j < TOP; j += step) {
    const int16_t* inv = INV + j * 64;
    uint32_t* T = lut + j * 64;
    int32_t a = (32 - LOW) * lx - (j - 32) * ly + 16 * lz;
    for (int32_t i = LOW; i < TOP; i++, a -= lx) {
      uint32_t e = 0;
      if (a > 0) e = (uint32_t)imin((((a * inv[i]) >> 18) * 210 >> 8) + SPEC[imin((((a + 16384) * inv[i]) >> 18) * kh >> 8, 256)], 255);
      T[i] = (T[i] & keep) | (e << (l * 8));
    }
  }
}
// the four lamps on a face that leans the way p says, m what the comb keeps off it; a steep one lies in its neighbour's shade
static uint32_t lit(int32_t p, uint32_t m) {
  const uint32_t a = lut[p];
  const int32_t w = (INV[p] >> 4) - 16;
  const int32_t e0 = (int32_t)((a & 255u) * (4u - (m & 3u))), e1 = (int32_t)(((a >> 8) & 255u) * (4u - ((m >> 2) & 3u)));
  const int32_t e2 = (int32_t)(((a >> 16) & 255u) * (4u - ((m >> 4) & 3u))), e3 = (int32_t)((a >> 24) * (4u - (m >> 6)));
  int32_t r = 1500 + lamp[0].r * e0 + lamp[1].r * e1 + lamp[2].r * e2 + lamp[3].r * e3;
  int32_t g = 1500 + lamp[0].g * e0 + lamp[1].g * e1 + lamp[2].g * e2 + lamp[3].g * e3;
  int32_t b = 2500 + lamp[0].b * e0 + lamp[1].b * e1 + lamp[2].b * e2 + lamp[3].b * e3;
  r = (r * w) >> 18;
  g = (g * w) >> 18;
  b = (b * w) >> 18;
  int32_t o = imax(imax(r, g), b) - 230;  // more than a colour can be goes to white
  if (o > 0) {
    o = (o * 7) >> 4;
    r += o;
    g += o;
    b += o;
  }
  return ((uint32_t)TONE[imin(r, 1023)] << 16) | ((uint32_t)TONE[imin(g, 1023)] << 8) | TONE[imin(b, 1023)];
}
// where the lamps are and how bright, and a part of the slopes looked at again: they are slow, so sixteen frames see to all of them
static void light() {
  const int32_t el = k4 > 0 ? 3600 - ((k4 * 2400) >> 8) : 3600, ch = cosine(el), spread = k4 < 0 ? 256 + k4 : 256;
  const int32_t wa = 165 + ((110 * sine((int32_t)(t * 23u + 9000u))) >> 14), house = q < 260 ? imin(ramp(q, 30, 40), 256 - ramp(q, 200, 60)) : 0;
  lz = sine(el) >> 4;
  for (int32_t l = 0; l < LAMPS; l++) {
    Lamp& L = lamp[l];
    const uint8_t* g = GELS[l & 1 ? g1 : g0] + (l & 2 ? 3 : 0);
    const int32_t own = l & 1 ? 330 - wa : wa, plain = (l ? 120 : 560) * house;
    const int32_t w = ((240 + (((own - 240) * ramp(q, 440, 240)) >> 8)) * (q < 130 ? 256 - ramp(q, l * 14, 40) : ramp(q, ORDER[l], 60))) >> 8;
    L.r = (g[0] * w * 2 + plain) >> 8;
    L.g = (g[1] * w * 2 + plain) >> 8;
    L.b = (g[2] * w * 2 + plain) >> 8;
    const int32_t az = (int32_t)(t * 14u) + (((l - 1) * 16384 * spread) >> 8);
    L.lx = (cosine(az) * ch) >> 18;
    L.ly = (sine(az) * ch) >> 18;
  }
  const int32_t step = all || q < 440 ? 1 : q < 700 ? 4 : 16;
  if (all) {
    do facing(--all & 3, 0, 1);
    while (all >= LAMPS);
  } else facing(turn >> 2, turn & 3, 4);
  for (int32_t j = LOW + (turn & (step - 1)); j < TOP; j += step)
    for (int32_t i = j * 64 + LOW; i < j * 64 + TOP; i++) tint[i] = lit(i, 0);
}

void update(float dt, const InputFrame& input) {
  if (!lut) return;
  PFParams::apply(input, 0, &wristK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &teethK, 0.0f, 5.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &lingerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampsK, -1.0f, 1.0f, 2.0f / 48.0f);
  const int32_t n1 = knob256(wristK), n2 = clip(PFMath::ifloor(teethK + 0.5f), 0, 5), n3 = knob256(lingerK);
  const bool recut = n2 != k2;
  if (init && (recut || n1 != k1 || n3 != k3)) rush = 90;
  k1 = n1;
  k2 = n2;
  k3 = n3;
  const int32_t n4 = knob256(lampsK);
  if (n4 != k4) all = LAMPS;
  if (!init) all = LAMPS * 2 - 1;  // all four before the first frame, and one a frame after that
  k4 = n4;
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    head = rnd(65536);
    act = 2100 + rnd(900);
    gels(true);
    newStroke();
    for (int32_t k = 0; k < 12; k++) {
      while (!stroke()) {
      }
      if (k3 < 256)
        for (int32_t j = 0; j < 2; j++) sink(0, 1, 5);
    }
    rest = 0;
    while (go < 60) stroke();
  } else if (recut) cutComb();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
  turn = (turn + 1) & 15;
  light();
}

// what the comb keeps off the cream of one lamp: a slanted patch from its teeth to its back
static void shade(int32_t l, int32_t dx, int32_t dy) {
  const int32_t c = cosine(P.a), n = sine(P.a), of = ((dx * c + dy * n) >> 14) * TALL, ou = ((dy * c - dx * n) >> 14) * TALL;
  if (iabs(of) < 256) return;
  // where the patch starts, if the comb is in the air
  const int32_t px = P.x + ((dx * P.up) >> 8), py = P.y + ((dy * P.up) >> 8), rec = 65536 / of, ex = dx * TALL, ey = dy * TALL;
  const int32_t rx = (iabs(n) * HW) >> 14, ry = (iabs(c) * HW) >> 14;
  const int32_t x0 = clip((px + imin(ex, 0) - rx) >> 8, 0, W), x1 = clip(((px + imax(ex, 0) + rx) >> 8) + 2, 0, W);
  const int32_t y0 = clip((py + imin(ey, 0) - ry) >> 8, 0, H), y1 = clip(((py + imax(ey, 0) + ry) >> 8) + 2, 0, H);
  if (x0 >= x1 || y0 >= y1) return;
  box = {imin(box.x0, x0), imin(box.y0, y0), imax(box.x1, x1), imax(box.y1, y1)};
  for (int32_t y = y0; y < y1; y++) {
    uint8_t* p = M + y * W + x0;
    const int32_t ax = x0 * 256 - px, ay = y * 256 - py;
    int32_t rf = ax * c + ay * n, ru = ay * c - ax * n;
    for (int32_t x = x0; x < x1; x++, p++, rf += c * 256, ru -= n * 256) {
      const int32_t a = ((rf >> 14) * rec) >> 8;  // 256 at the far edge
      if (a < 0 || a > 280) continue;
      const int32_t u = HW - iabs((ru >> 14) - ((a * ou) >> 8));
      if (u <= 0) continue;
      *p |= (uint8_t)(imin(imin(imin(u >> 7, (a >> 4) + 1), (280 - a) >> 4), 3) << (l * 2));
    }
  }
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }

static inline uint32_t dim(uint32_t c, uint32_t k) { return ((((c & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((c & 0xff00u) * k) >> 8) & 0xff00u); }
static inline uint32_t more(uint32_t a, uint32_t k) { return a * k >> 8 > 255u ? 255u : a * k >> 8; }
// where in the tables a lean is: i across, j down, in 128ths of a step
static inline int32_t place(int32_t i, int32_t j) {
  i >>= 7;
  j >>= 7;
  if ((uint32_t)(i - LOW) >= (uint32_t)(TOP - LOW)) i = i < LOW ? LOW : TOP - 1;
  if ((uint32_t)(j - LOW) >= (uint32_t)(TOP - LOW)) j = j < LOW ? LOW : TOP - 1;
  return j * 64 + i;
}
// an LED of cream, by which way it leans and how deep it lies
static inline uint32_t see(int32_t x, int32_t y) {
  const int32_t p = y * W + x, d = OX[y & 3][x] + (x - y + 32) * NEAR;
  const int32_t q1 = place(Z[x < W - 1 ? p + 1 : p] - Z[x ? p - 1 : p] + OX[y & 3][x], Z[y < H - 1 ? p + W : p] - Z[y ? p - W : p] + d);
  return dim(M[p] ? lit(q1, M[p]) : tint[q1], DEEP[(Z[p] >> 5) + 512]);
}

// a row of cream, and whether the comb may keep a lamp off some of it
template <bool shaded>
static inline void row(int32_t y) {
  const int16_t *p = Z + y * W, *up = y ? p - W : p, *dn = y < H - 1 ? p + W : p, *ox = OX[y & 3];
  const uint8_t* m = M + y * W;
  int32_t a = p[0], z = a, dy = (32 - y) * NEAR;
  for (int32_t x = 0; x < W; x++, dy += NEAR) {
    const int32_t b = x < W - 1 ? p[x + 1] : z, o = ox[x], at1 = place(b - a + o, dn[x] - up[x] + o + dy);
    const uint32_t c = shaded && m[x] ? lit(at1, m[x]) : tint[at1], k = DEEP[(z >> 5) + 512], rb = (c & 0xff00ffu) * k;
    PFCanvas::setPixel(x, y, (uint8_t)(rb >> 24), (uint8_t)(((c >> 8) & 255u) * k >> 8), (uint8_t)(rb >> 8));
    a = z;
    z = b;
  }
}

void draw() {
  if (!lut) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = box.y0; y < box.y1; y++) memset(M + y * W + box.x0, 0, box.x1 - box.x0);
  box = {W, H, 0, 0};
  pose();
  const int32_t z1 = imax(lz, 200);
  for (int32_t l = 0; l < LAMPS; l++) shade(l, -lamp[l].lx * 256 / z1, -lamp[l].ly * 256 / z1);
  for (int32_t y = 0; y < H; y++) {
    if (y >= box.y0 && y < box.y1) row<true>(y);
    else row<false>(y);
  }
  // the comb leans the way it goes, and is as white as the cream
  const int32_t c = cosine(P.a), n = sine(P.a), cx = P.x + ((c * 640) >> 14), cy = P.y + ((n * 640) >> 14);
  const int32_t rx = ((iabs(n) * HW + iabs(c) * 900) >> 14) + 256, ry = ((iabs(c) * HW + iabs(n) * 900) >> 14) + 256;
  const uint32_t flat = tint[32 * 64 + 32], k = (uint32_t)(1400 - lz * 3), top = (more(flat >> 16, k) << 16) | (more((flat >> 8) & 255u, k) << 8) | more(flat & 255u, k);  // it is up nearer the lamps
  const uint32_t face = tint[(32 + ((n * 9) >> 14)) * 64 + 32 + ((c * 9) >> 14)], back = tint[(32 + ((n * -22) >> 14)) * 64 + 32 + ((c * -22) >> 14)];
  const int32_t x0 = clip((cx - rx) >> 8, 0, W), x1 = clip(((cx + rx) >> 8) + 1, 0, W), y1 = clip(((cy + ry) >> 8) + 1, 0, H);
  for (int32_t y = clip((cy - ry) >> 8, 0, H); y < y1; y++)
    for (int32_t x = x0; x < x1; x++) {
      const int32_t ax = x * 256 - cx, ay = y * 256 - cy, u = iabs((ay * c - ax * n) >> 14), a = (ax * c + ay * n) >> 14, e = imin(imin(HW + 256 - u, 900 - iabs(a)), 256);
      if (e <= 0) continue;
      const uint32_t v1 = a > 560 ? back : a < -560 ? face : top;
      put(x, y, e < 256 ? mix(see(x, y), v1, (uint32_t)e) : v1);
    }
  PFCanvas::present();
}
}  // namespace AllOfItWhite
