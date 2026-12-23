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
// Cost. Everything is integer. setup() takes 48 KB from the heap: how high the cream stands, how much of each lamp a
// face catches by its slope, and what the comb keeps off it. An LED costs four neighbours, one look at that table and
// four lamps added up. The table is worked out again every frame because the lamps never stop; the comb costs the box
// it is in. No libm call runs after setup().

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
constexpr int32_t LAMPS = 4, TALL = 5, GEL = 6;
static const uint8_t GELS[GEL][6] = {  // a lamp and the one across from it: the two together are white
    {255, 84, 56, 0, 171, 199},
    {255, 150, 0, 0, 105, 255},
    {255, 40, 90, 0, 215, 165},
    {255, 200, 0, 0, 55, 255},
    {255, 60, 150, 0, 195, 105},
    {150, 60, 255, 105, 195, 0},
};
static const int16_t ORDER[LAMPS] = {200, 320, 260, 380};  // when each comes back after the plain light, ticks

float wristK = 0.0f, teethK = 2.0f, lingerK = 0.0f, lampsK = 0.06f;  // where the Lab opens them

static uint32_t* lut = nullptr;
static int16_t *Z = nullptr, *INV = nullptr;
static uint8_t* M = nullptr;
static int16_t SINE[1024], DOME[65], comb[105];
static uint8_t SPEC[257], TONE[1024];
static int32_t age[32];
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k2 = 2, k3 = 0, k4 = 0, strokes = 0, dir = 1, wl = 0, ph = 0, X = 0, Y = 0, head = 0, at = 0, go = 0, stop = 0, v = 0;
static int32_t rest = 0, fly = 1, fx = 0, fy = 0, th = 0, rush = 0, q = 700, act = 0, g0 = 0, g1 = 0;
static bool init = false;
struct Pose {
  int32_t x, y, a, up;
};
static Pose P;
struct Lamp {
  int32_t r, g, b, gx, gy;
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
  uint8_t* m = (uint8_t*)PFMem::alloc(4096 * 6 + N * 3);
  if (!m) return;
  lut = (uint32_t*)m;
  INV = (int16_t*)(lut + 4096);
  Z = INV + 4096;
  M = (uint8_t*)(Z + N);
  memset(Z, 0, N * 2);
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
static bool out() { return X < -(16 << 12) || X > (80 << 12) || Y < -(16 << 12) || Y > (144 << 12); }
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
  while (at > round - 260 && !out()) {
    X -= cosine(head) >> 3;
    Y -= sine(head) >> 3;
    head = (head - bend(--at)) & 65535;
  }
  go = 0;
  stop = at + 230 + rnd(120);
  stop += (rnd(160) * (256 - round)) >> 8;
  cutComb();
}
static void stamp() {
  const int32_t c = cosine(head), n = sine(head), X8 = X >> 4, Y8 = Y >> 4;
  const int32_t rx = ((iabs(n) * (HW + 1024)) >> 14) + ((iabs(c) * 1500) >> 14) + 256, ry = ((iabs(c) * (HW + 1024)) >> 14) + ((iabs(n) * 1500) >> 14) + 256;
  const int32_t bow = imin(imin(go * 24, 2600), (stop - at) * 60 + 500);
  const int32_t y0 = clip((Y8 - ry) >> 8, 0, H), y1 = clip((Y8 + ry) >> 8, 0, H), x0 = clip((X8 - rx) >> 8, 0, W), x1 = clip((X8 + rx) >> 8, 0, W);
  for (int32_t y = y0; y < y1; y++) {
    int16_t* p = Z + y * W + x0;
    const int32_t dx = x0 * 256 - X8, dy = y * 256 - Y8;
    int32_t rf = dx * c + dy * n, ru = dy * c - dx * n;
    for (int32_t x = x0; x < x1; x++, p++, rf += c * 256, ru -= n * 256) {
      const int32_t f = rf >> 14;
      if (f < -320 || f > 1400) continue;
      const int32_t u = ru >> 14, e = iabs(u) - HW;
      if (e < 0) {
        if (f < 128) *p = comb[(u + HW) >> 6];
        else {
          const int32_t h = (bow * (1400 - f)) >> 11;
          if (h > *p) *p = (int16_t)h;
        }
      } else if (e < 1024 && f < 128) {
        const int32_t h = comb[0] + e * 5;
        if (h < *p) *p = (int16_t)h;
      }
    }
  }
  go++;
}
static bool stroke() {
  stamp();
  const int32_t cx = X >> 16, cy = Y >> 16;
  if (cx >= 0 && cx < 4 && cy >= 0 && cy < 8) age[cy * 4 + cx] = strokes;
  head = (head + bend(at++)) & 65535;
  X += cosine(head) >> 3;
  Y += sine(head) >> 3;
  if (at < stop && (at <= 0 || !out())) return false;
  // off the cream, and over to where the next one starts
  fx = X;
  fy = Y;
  const int32_t from = head;
  newStroke();
  rest = fly = 14 + rnd(20) + (imax(iabs(X - fx), iabs(Y - fy)) >> 14);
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
  g0 = first ? rnd(GEL) : (g0 + 1 + rnd(GEL - 1)) % GEL;
  g1 = (g0 + 1 + rnd(GEL - 1)) % GEL;
}
static void lamps() {
  if (++q == 130) gels(false);
  if (q <= act) return;
  q = 0;
  act = 2700 + rnd(1800);
}
static void sink(int32_t first, int32_t step) {
  const int32_t b = k3 >= 0 ? 620 - ((k3 * 620) >> 8) : 620 + ((k3 * k3 * 5000) >> 16);
  for (int32_t y = first; y < H; y += step) {
    int16_t* p = Z + y * W;
    const int16_t *up = y ? p - W : p, *dn = y < H - 1 ? p + W : p;
    for (int32_t x = 0; x < W; x++) {
      const int32_t z = p[x], m = (p[x ? x - 1 : x] + p[x < W - 1 ? x + 1 : x] + up[x] + dn[x]) >> 2;
      p[x] = (int16_t)(z + (((m - z) * b * 4 - z * b + 32768) >> 16));
    }
  }
}
static void tick() {
  t++;
  lamps();
  const int32_t hurry = rush > 0 ? 3 : 1;  // a turned knob is combed in at once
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
  if (k3 < 256) sink((int32_t)(t & 15u), 16);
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
  k4 = knob256(lampsK);
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    head = rnd(65536);
    act = 2100 + rnd(900);
    gels(true);
    newStroke();
    for (int32_t k = 0; k < 16; k++) {
      while (!stroke()) {
      }
      if (k3 < 256)
        for (int32_t j = 0; j < 9; j++) sink(0, 1);
    }
    rest = 0;
    while (go < 60) stroke();
  } else if (recut) cutComb();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline int32_t ramp(int32_t a, int32_t from, int32_t n) { return clip((a - from) * 256 / n, 0, 256); }
// what the comb keeps off the cream of one lamp: a slanted patch from its teeth to its back
static void shade(int32_t l, int32_t dx, int32_t dy) {
  const int32_t c = cosine(P.a), n = sine(P.a), of = ((dx * c + dy * n) >> 14) * TALL, ou = ((dy * c - dx * n) >> 14) * TALL;
  if (iabs(of) < 256) return;
  // where the patch starts, if the comb is in the air
  const int32_t px = P.x + ((dx * P.up) >> 8), py = P.y + ((dy * P.up) >> 8), rec = 65536 / of, ex = dx * TALL, ey = dy * TALL;
  const int32_t rx = (iabs(n) * HW) >> 14, ry = (iabs(c) * HW) >> 14;
  const int32_t x0 = clip((px + imin(ex, 0) - rx) >> 8, 0, W), x1 = clip(((px + imax(ex, 0) + rx) >> 8) + 2, 0, W);
  const int32_t y0 = clip((py + imin(ey, 0) - ry) >> 8, 0, H), y1 = clip(((py + imax(ey, 0) + ry) >> 8) + 2, 0, H);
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
// how much of each lamp a face catches by the way it leans, a byte a lamp, and what the comb keeps off the cream
static void light() {
  const int32_t el = k4 > 0 ? 3600 - ((k4 * 2400) >> 8) : 3600, lz = sine(el) >> 4, ch = cosine(el), spread = k4 < 0 ? 256 + k4 : 256;
  const int32_t kh = 262144 / isqrt((2048 + 2 * lz) * 1024);  // one over the length of lamp and eye together, Q8
  const int32_t wa = 165 + ((110 * sine((int32_t)(t * 23u + 9000u))) >> 14), house = q < 260 ? imin(ramp(q, 30, 40), 256 - ramp(q, 200, 60)) : 0;
  memset(M, 0, N);
  for (int32_t l = 0; l < LAMPS; l++) {
    Lamp& L = lamp[l];
    const uint8_t* g = GELS[l & 1 ? g1 : g0] + (l & 2 ? 3 : 0);
    const int32_t own = l & 1 ? 330 - wa : wa, plain = l ? 0 : 440 * house;
    const int32_t w = ((240 + (((own - 240) * ramp(q, 440, 240)) >> 8)) * (q < 130 ? 256 - ramp(q, l * 14, 40) : ramp(q, ORDER[l], 60))) >> 8;
    L.r = (g[0] * w * 2 + plain) >> 8;
    L.g = (g[1] * w * 2 + plain) >> 8;
    L.b = (g[2] * w * 2 + plain) >> 8;
    const int32_t az = (int32_t)(t * 14u) + (((l - 1) * 16384 * spread) >> 8), lx = (cosine(az) * ch) >> 18, ly = (sine(az) * ch) >> 18;
    L.gx = (lx * 7) >> 4;
    L.gy = (ly * 7) >> 4;
    const int16_t* inv = INV;
    uint32_t* T = lut;
    for (int32_t j = 0; j < 64; j++) {
      int32_t a = 32 * lx - (j - 32) * ly + 16 * lz;
      for (int32_t i = 0; i < 64; i++, inv++, T++, a -= lx) {
        uint32_t e = 0;
        if (a > 0) {
          const int32_t s = *inv, h = imin((((a + 16384) * s) >> 18) * kh >> 8, 256);
          e = (uint32_t)imin((((a * s) >> 18) * 210 >> 8) + SPEC[h], 255) << (l * 8);
        }
        *T = l ? *T | e : e;
      }
    }
    shade(l, -lx * 256 / imax(lz, 200), -ly * 256 / imax(lz, 200));
  }
}
// a face in that light: a is how much of each lamp it catches, m what the comb keeps off it, k how deep in the cream it lies, near what each lamp gives there
static inline uint32_t lit(const int32_t* near, uint32_t a, uint32_t m, int32_t k) {
  int32_t r = 1500, g = 1500, b = 2500;
  for (int32_t l = 0; l < LAMPS; l++, a >>= 8, m >>= 2) {
    const int32_t e = ((int32_t)(a & 255u) * near[l] * (4 - (int32_t)(m & 3u))) >> 17;
    r += lamp[l].r * e;
    g += lamp[l].g * e;
    b += lamp[l].b * e;
  }
  r = (r * k) >> 16;
  g = (g * k) >> 16;
  b = (b * k) >> 16;
  int32_t o = imax(imax(r, g), b) - 230;  // more than a colour can be goes to white
  if (o > 0) {
    o = (o * 7) >> 4;
    r += o;
    g += o;
    b += o;
  }
  return ((uint32_t)TONE[imin(r, 1023)] << 16) | ((uint32_t)TONE[imin(g, 1023)] << 8) | TONE[imin(b, 1023)];
}
static inline void nearness(int32_t* near, int32_t x, int32_t y) {
  for (int32_t l = 0; l < LAMPS; l++) near[l] = 32768 + (x - 32) * lamp[l].gx + (y - 64) * lamp[l].gy;
}
static inline uint32_t cream(const int32_t* near, int32_t x, int32_t y) {
  const int32_t p = y * W + x;
  const int32_t i = clip(((Z[x < W - 1 ? p + 1 : p] - Z[x ? p - 1 : p]) >> 7) + 32, 0, 63), j = clip(((Z[y < H - 1 ? p + W : p] - Z[y ? p - W : p]) >> 7) + 32, 0, 63);
  return lit(near, lut[j * 64 + i], M[p], clip(160 + (Z[p] >> 4), 50, 256));
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }

void draw() {
  if (!lut) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  pose();
  light();
  int32_t near[LAMPS];
  for (int32_t y = 0; y < H; y++) {
    nearness(near, 0, y);
    for (int32_t x = 0; x < W; x++) {
      put(x, y, cream(near, x, y));
      for (int32_t l = 0; l < LAMPS; l++) near[l] += lamp[l].gx;
    }
  }
  // the comb leans the way it goes, and is as white as the cream
  const int32_t c = cosine(P.a), n = sine(P.a), cx = P.x + ((c * 640) >> 14), cy = P.y + ((n * 640) >> 14);
  const int32_t rx = ((iabs(n) * HW + iabs(c) * 900) >> 14) + 256, ry = ((iabs(c) * HW + iabs(n) * 900) >> 14) + 256;
  const uint32_t face = lut[(32 + ((n * 9) >> 14)) * 64 + 32 + ((c * 9) >> 14)], back = lut[(32 - ((n * 24) >> 14)) * 64 + 32 - ((c * 24) >> 14)];
  const int32_t x0 = clip((cx - rx) >> 8, 0, W), x1 = clip(((cx + rx) >> 8) + 1, 0, W), y1 = clip(((cy + ry) >> 8) + 1, 0, H);
  for (int32_t y = clip((cy - ry) >> 8, 0, H); y < y1; y++)
    for (int32_t x = x0; x < x1; x++) {
      const int32_t ax = x * 256 - cx, ay = y * 256 - cy, u = iabs((ay * c - ax * n) >> 14), a = (ax * c + ay * n) >> 14, e = imin(imin(HW + 256 - u, 900 - iabs(a)), 256);
      if (e <= 0) continue;
      nearness(near, x, y);
      const uint32_t s = a > 520 ? lit(near, back, 0, 250) : lit(near, face, 0, 236 + (a >> 4));
      put(x, y, e < 256 ? mix(cream(near, x, y), s, (uint32_t)e) : s);
    }
  PFCanvas::present();
}
}  // namespace AllOfItWhite
