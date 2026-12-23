// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Which Way Is Up
// Author:  patternflow-lab
// Lineage: original, pattern round 668
// Twin:    incoming/pattern-study/patterns/which-way-is-up.js (the JavaScript is the source of truth)
// Round:   668
//
// The device's copy of Which Way Is Up, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 54 KB from the heap in one piece: the frame, 256 heights of sky and sea in
// 16 steps of roughness, and the tables that stand in for roots and divisions. A tick mixes four of those heights again,
// and a metre ridden lays a metre of rail. A frame is the sky and the sea, worked out at the corners of 4 by 4 blocks
// and looked up between them, then the track from its far end as strokes. Far off, a stroke stands for two or four
// metres of rail and a hoop has 8 sides where a near one has 20. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace WhichWayIsUp {
const char* NAME = "Which Way Is Up";
const char* const KNOB_LABELS[4] = {"Course", "Hoops", "Seat", "Drop"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t F = 52, CX = 32 * 256, CY = 58 * 256;  // LEDs to the radian, and where on the panel straight ahead is
constexpr int32_t KN = 64, AHEAD = 52;  // knots of track kept, a metre apart, and how many of them are drawn
constexpr int32_t SHORT = 9 * 256;      // how long a stretch of rail may look and still go down as one stroke
constexpr int32_t NEAR = 180;           // 256ths of a metre: nothing nearer than this is drawn
constexpr int32_t GW = W / 4 + 1, GH = H / 4 + 1;  // the corners of the 4 by 4 blocks the sky and the sea are worked out at
// Hours of the day. The sky from its edge up, the sea from its edge down, the sun, the cloud, the crest of a wave
constexpr int32_t HOURS = 8, HOUR = 1800;  // and how many sixtieths of a second each lasts
static const uint32_t SETS[HOURS][12] = {
    {0xffb046, 0xf0505a, 0x9c2c96, 0x56207c, 0x34125c, 0x30a0a4, 0x18868e, 0x106a7e, 0x0e566c, 0xfff0be, 0xff7a6e, 0x2896a0},
    {0x5078d2, 0x2c44b0, 0x182c86, 0x101e64, 0x0a1446, 0x3c5ac8, 0x203cac, 0x182c90, 0x12206c, 0xf0f4ff, 0x6478c8, 0x7896e6},
    {0x50f0be, 0x1ea0aa, 0x146e8c, 0x0c4c70, 0x083450, 0x1ea078, 0x0c7c54, 0x085c3a, 0x06482c, 0xe6fff0, 0x3cc8b4, 0x1eaa96},
    {0xffe08c, 0xff8c8c, 0xa88cd2, 0x6c70cc, 0x4450a8, 0x5ac8c8, 0x1ea0b4, 0x0c78a0, 0x08587e, 0xffffe6, 0xffc8b4, 0x50c8be},
    {0xffdc50, 0xff6e28, 0xd21e3c, 0x8c1440, 0x560c38, 0xaa3244, 0x861e3c, 0x64142e, 0x4a1026, 0xfffac8, 0xff963c, 0xdc3c50},
    {0xff8cc8, 0xc83cc8, 0x5a28c8, 0x2c1eb4, 0x1a1284, 0x8c32b4, 0x5a1e96, 0x38126e, 0x260c50, 0xffe6f0, 0xf06ed2, 0xa03cb4},
    {0xf0ff78, 0x8cdc50, 0x28a064, 0x0f6c50, 0x0a4a3a, 0x6ea028, 0x32782d, 0x1a5426, 0x123c1e, 0xffffe0, 0xc8f08c, 0xb4e650},
    {0xd2ffff, 0x64d2ff, 0x2896f0, 0x1464d2, 0x0a3caa, 0x50e6dc, 0x14bed2, 0x0a8cc8, 0x0666a8, 0xffffff, 0xf0ffff, 0x78f0dc},
};
// the track's colours, going round once in 585 m
static const uint32_t PAINT[8] = {0xff2d6f, 0xff7a1a, 0xffd21a, 0x78ff3c, 0x14e6a0, 0x14b4ff, 0x5a5cff, 0xc83cff};
static const int16_t SKYAT[5] = {0, 20, 90, 240, 512}, SEAAT[4] = {0, 40, 170, 512};

float course = 0.0f, hoops = 2.0f, seat = 0.0f, drop = 0.06f;  // where the Lab opens them

static uint32_t* BUF = nullptr;
static uint32_t* SKY = nullptr;   // 256 heights from straight down to straight up, 16 colours each from still to rough
static uint16_t* IL = nullptr;    // for every fourth LED of every fourth row: 65536 over how far it is from the eye, in half LEDs
static uint16_t* REC = nullptr;   // 65536 over it
static int16_t* COS = nullptr;    // and how much of it is along the level, 4096 all
static uint8_t* GLOW = nullptr;   // the sun and the air round it, by how far off the sun it is
static uint8_t* ROAD = nullptr;   // and its road on the water
static int16_t SINE[1024];
static uint16_t INV[256];         // 32768 over the root of it
static uint32_t RAMP[64];
enum Mode : uint8_t { STEER, LOOP, ROLL, IMMEL, DIVE, TURN };
static int32_t kp[KN][3];
static int16_t kt[KN][3], ku[KN][3], kr[KN][3];
static struct { int16_t pr, lean; uint32_t rs; } kd[KN];  // the pilot's hands and his dice there
static uint32_t rs = 1, t = 0;
static int32_t us = 0, run = 0, row = 0, k1 = 0, k3 = 0, k4 = 0, step = 8, head = 0, count = 0;
static int32_t P[3] = {0, 0, 0}, T[3] = {0, 16384, 0}, U[3] = {0, 0, 16384};  // where the rails have got to, along them and up from them
static int32_t lift = 0;  // how far up your hands are
static int32_t root = 0, last = -99, c1 = 0, c4 = 0;  // the knot the rails were last laid again from, when, and the knobs then
static int32_t left = 0, len = 1, side = 1, bend = 0, want = 0, pr = 0, lean = 0, seq = 0;
static Mode mode = STEER;
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mul(int32_t a, int32_t b) { return (a * b + 8192) >> 14; }
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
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
  const uint32_t rb = a & 0xff00ffu, g = a & 0xff00u;
  return (((rb << 8) + ((b & 0xff00ffu) - rb) * k) >> 8 & 0xff00ffu) | (((g << 8) + ((b & 0xff00u) - g) * k) >> 8 & 0xff00u);
}
static void unit(int32_t* v) {
  const int32_t l = isqrt((uint32_t)(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]));
  for (int32_t a = 0; a < 3; a++) v[a] = v[a] * 16384 / l;
}
static void across(const int32_t* a, const int32_t* b, int32_t* o) {
  o[0] = mul(a[1], b[2]) - mul(a[2], b[1]);
  o[1] = mul(a[2], b[0]) - mul(a[0], b[2]);
  o[2] = mul(a[0], b[1]) - mul(a[1], b[0]);
}
static inline int32_t dot(const int32_t* a, const int32_t* b) { return mul(a[0], b[0]) + mul(a[1], b[1]) + mul(a[2], b[2]); }
static inline void turn(int32_t* o, const int32_t* a, int32_t k) {
  for (int32_t i = 0; i < 3; i++) o[i] += mul(a[i], k);
}

static int32_t topOf() { return 16 + (((k4 + 256) * 20) >> 8); }
// laying the track: a pilot flies ahead and the rails go where he went
static void lay() {
  const int32_t top = topOf();
  int32_t R[3], o[3] = {0, 0, 0}, slip = 0;
  across(T, U, R);
  const int32_t pr0 = pr, lean0 = lean;
  const uint32_t rs0 = rs;
  if (left <= 0) {
    // hills, banked turns, loops, half loops and corkscrews stand in a row, and Course is how far along it he picks
    const int32_t q = seq++, h = P[2] >> 8, half = top >> 1, spread = rnd(240), v = (((k1 + 256) * 3) >> 1) + (q < 2 ? 0 : spread - 120);
    const Mode way = v < 130 ? STEER : v < 330 ? TURN : v < 450 ? LOOP : v < 560 ? (h > half && h > 21 ? DIVE : IMMEL) : ROLL, was = mode;
    const bool level = iabs(T[2]) < 6000 && U[2] > 12000;
    side = rnd(2) ? 1 : -1;
    bend = q < 2 ? 0 : (rnd(5) - 2) * 450;
    mode = STEER;
    if (!q && way != ROLL) {
      want = 4;
      left = 26;
    } else if (way == TURN) {
      mode = TURN;
      left = 24 + rnd(24);
      want = 5 + rnd(half);
    } else if (way == STEER || (was != STEER && was != TURN)) {
      // over a hill or down it, and always between two that go over
      want = h > half ? 4 + rnd(5) : top - rnd(top >> 2);
      left = 14 + (((256 - k1) * 14) >> 9) + rnd(8);
    } else if (way == ROLL ? U[2] > 7000 && (h > 8 || T[2] > -3000) : level) {
      mode = way;
      len = left = way == LOOP ? 46 : way == ROLL ? 30 : 41;
    } else {
      want = h;
      left = 8;
    }
  }
  left--;
  const int32_t at = len - left;
  if (mode == LOOP) {
    turn(o, R, 2238);
    o[2] += 197 * side;
    slip = 18 * side;
  } else if (mode == ROLL) {
    turn(o, T, 3431 * side);
    turn(o, R, 819);
  } else if (mode == IMMEL) turn(o, at <= 25 ? R : T, at <= 25 ? 2059 : 3217 * side);
  else if (mode == DIVE) turn(o, at <= 16 ? T : R, at <= 16 ? 3217 * side : 2059);
  else {
    const int32_t to = clip((want * 256 - P[2]) * 6, -14100, 12300);
    pr += clip(clip(((to - T[2]) * 90) >> 8, -1800, 2130) - pr, -500, 500);
    lean += (((mode == TURN ? side * 1230 : bend) - lean) * 31) >> 8;
    const int32_t flat = imax(isqrt((uint32_t)(T[0] * T[0] + T[1] * T[1])), 3000);
    o[0] += T[1] * pr / flat;
    o[1] -= T[0] * pr / flat;
    o[2] -= lean;
    // lean into it, or come back upright
    turn(o, T, U[2] < 0 ? (R[2] < 0 ? -1970 : 1970) : clip(((lean * 11 + R[2]) * 77) >> 8, -2460, 2460));
  }
  const int32_t i = count++ % KN;
  kd[i] = {(int16_t)pr0, (int16_t)lean0, rs0};
  for (int32_t a = 0; a < 3; a++) {
    kp[i][a] = P[a];
    kt[i][a] = (int16_t)T[a];
    ku[i][a] = (int16_t)U[a];
    kr[i][a] = (int16_t)R[a];
    P[a] += ((T[a] + 32) >> 6) + ((R[a] * slip) >> 14);
  }
  int32_t c[3];
  across(o, T, c);
  for (int32_t a = 0; a < 3; a++) T[a] += c[a];
  across(o, U, c);
  for (int32_t a = 0; a < 3; a++) U[a] += c[a];
  unit(T);
  const int32_t d = dot(T, U);
  for (int32_t a = 0; a < 3; a++) U[a] -= mul(T[a], d);
  unit(U);
}

// Course or Drop has moved: back to the knot a second ahead, and the rails from there on again. While the hand is on the
// knob it stays the same knot and the same dice, so the track bends with it
static void relay() {
  if ((int32_t)t - last > 45 || root < head + 9) root = head + 16;
  last = (int32_t)t;
  const int32_t i = root % KN;
  for (int32_t a = 0; a < 3; a++) {
    P[a] = kp[i][a];
    T[a] = kt[i][a];
    U[a] = ku[i][a];
  }
  pr = kd[i].pr;
  lean = kd[i].lean;
  rs = kd[i].rs;
  count = root;
  left = seq = 0;
  mode = STEER;
  while (count < head + KN - 1) lay();
}

static uint32_t tint(int32_t i, int32_t e) {
  const int32_t at = (int32_t)(t % (uint32_t)(HOURS * HOUR)) + HOURS * HOUR + 700 - e, n = at / HOUR;
  return mix(SETS[n % HOURS][i], SETS[(n + 1) % HOURS][i], (uint32_t)clip((at - (n + 1) * HOUR + 360) * 256 / 360, 0, 256));
}
// how much of a wave's colour, or a cloud's, 16 steps of roughness get: a wave is brightest along its top, a cloud has an edge
static const uint8_t WAVE[16] = {0, 0, 0, 0, 0, 0, 0, 0, 14, 36, 64, 96, 130, 164, 196, 220}, PUFF[16] = {0, 0, 0, 0, 0, 0, 24, 56, 90, 116, 132, 144, 152, 160, 166, 170};
// one of the 256 heights a LED can look at, in every step of roughness
static void skies(int32_t i) {
  const int32_t e = i >= 128 ? (i - 128) * 4 : 508 - i * 4, late = i * 4;
  int32_t j = 0;
  uint32_t c, over;
  if (i >= 128) {
    while (j < 3 && e >= SKYAT[j + 1]) j++;
    c = mix(tint(j, late), tint(j + 1, late), (uint32_t)((e - SKYAT[j]) * 256 / (SKYAT[j + 1] - SKYAT[j])));
    over = tint(10, 700);
  } else {
    while (j < 2 && e >= SEAAT[j + 1]) j++;
    c = mix(tint(5 + j, late), tint(6 + j, late), (uint32_t)((e - SEAAT[j]) * 256 / (SEAAT[j + 1] - SEAAT[j])));
    over = tint(11, 300);
  }
  if (i == 128) c = mix(c, tint(5, late), 70);  // the edge of the sea is not a stair
  if (i == 127) c = mix(c, tint(0, late), 70);
  for (int32_t k = 0; k < 16; k++) SKY[i * 16 + k] = mix(c, over, i >= 128 ? PUFF[k] : WAVE[k]);
}

void setup() {
  if (BUF) return;
  uint8_t* m = (uint8_t*)PFMem::alloc(N * 4 + 4096 * 4 + GW * GH * 2 + 1025 * 2 * 2 + 420 + 104);
  if (!m) return;
  SKY = (uint32_t*)(m + N * 4);
  IL = (uint16_t*)(SKY + 4096);
  REC = IL + GW * GH;
  COS = (int16_t*)(REC + 1025);
  GLOW = (uint8_t*)(COS + 1025);
  ROAD = GLOW + 420;
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t i = 0; i < 64; i++) RAMP[i] = mix(PAINT[i >> 3], PAINT[((i >> 3) + 1) & 7], (uint32_t)((i & 7) * 32));
  for (int32_t y = 0; y < GH; y++)
    for (int32_t x = 0; x < GW; x++) {
      const int32_t u = 8 * x - 63, v = 115 - 8 * y;
      IL[y * GW + x] = (uint16_t)(65536 * 16 / isqrt((uint32_t)((u * u + v * v + 4 * F * F) * 256)));
    }
  for (int32_t i = 1; i <= 1024; i++) REC[i] = (uint16_t)imin(65536 / i, 65535);
  for (int32_t i = 0; i <= 1024; i++) COS[i] = (int16_t)isqrt((uint32_t)((1048576 - i * i) * 16));
  for (int32_t i = 1; i < 256; i++) INV[i] = (uint16_t)isqrt((uint32_t)((1 << 30) / i));
  for (int32_t i = 0; i < 420; i++) {
    const int32_t far = 23000 / (100 + 2 * i) - 25;
    GLOW[i] = (uint8_t)clip(far, 0, 180);
  }
  for (int32_t i = 0; i < 104; i++) ROAD[i] = (uint8_t)imax(18900 / (70 + 4 * i) - 39, 0);
  BUF = (uint32_t*)m;
}

void update(float dt, const InputFrame& input) {
  if (!BUF) return;
  PFParams::apply(input, 0, &course, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &hoops, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &seat, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &drop, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(course, -256, 256);
  k3 = knob256(seat, -256, 256);
  k4 = knob256(drop, -256, 256);
  static const uint8_t STEP[5] = {0, 24, 12, 6, 3};
  step = STEP[clip(PFMath::ifloor(hoops + 0.5f), 0, 4)];
  const int32_t top = topOf();
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    P[2] = (top - 6) * 256;
    for (int32_t i = 0; i < 256; i++) skies(i);
    while (count < KN - 1) lay();
  } else if (k1 != c1 || k4 != c4) relay();
  c1 = k1;
  c4 = k4;
  const int32_t took = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t h = kp[head % KN][2] >> 8;
  run += isqrt((uint32_t)(40 + 10 * imax(top + 2 - h, 0)) << 16) * took;  // a metre a second, 256ths, and a metre is 256 million
  us += took;
  while (us >= 16667) {
    us -= 16667;
    t++;
    const int32_t i2 = (head + 2) % KN;
    lift += kt[i2][2] < -5200 && ku[i2][2] > 0 ? (300 - lift) >> 4 : -((lift + 15) >> 4);  // hands up while the track falls away
    for (int32_t i = 0; i < 4; i++) skies(row = (row + 1) & 255);  // round the whole of it once a second
  }
  while (run >= 256000000) {
    run -= 256000000;
    head++;
    lay();
  }
}

// a stroke between two points of the panel, 256ths of a LED, ha and hb half as wide as it is there
static void stroke(int32_t x0, int32_t y0, int32_t ha, int32_t x1, int32_t y1, int32_t hb, uint32_t col) {
  const int32_t hm = imax(ha, hb) + 128, tail = 200 + ((hm * 41) >> 8);  // and how far past its ends it goes, to meet the next one round a bend
  if (imax(x0, x1) + hm < 0 || imin(x0, x1) - hm > W * 256 || imax(y0, y1) + hm < 0 || imin(y0, y1) - hm > H * 256) return;
  const int32_t dx = x1 - x0, dy = y1 - y0, sh = imax(iabs(dx), iabs(dy)) > 16383 ? 5 : 0;
  const int32_t n = (dx >> sh) * (dx >> sh) + (dy >> sh) * (dy >> sh);
  int32_t ux = 4096, uy = 0, L = 0, hs = 0;  // along it, Q12, how long it is and how fast it widens
  if (n >= 64) {
    const int32_t e = (31 - __builtin_clz((uint32_t)n)) & ~1, inv = INV[n >> (e - 6)], d = (e >> 1) + sh;
    ux = (dx * inv) >> d;
    uy = (dy * inv) >> d;
    L = (dx * ux + dy * uy) >> 12;
    hs = clip((((hb - ha) * inv) >> d), -1024, 1024);
  }
  // the box round it, and where a row can meet it at all, unless it lies almost along the row
  const int32_t bx = ((hm * iabs(uy)) >> 12) + ((iabs(ux) * tail) >> 12), by = ((hm * iabs(ux)) >> 12) + ((iabs(uy) * tail) >> 12);
  const int32_t ra = imax((imin(y0, y1) - by + 127) >> 8, 0), rb = imin((imax(y0, y1) + by - 128) >> 8, H - 1);
  const int32_t xa = imax((imin(x0, x1) - bx + 127) >> 8, 0), xb = imin((imax(x0, x1) + bx - 128) >> 8, W - 1);
  if (ra > rb || xa > xb) return;
  if (iabs(dy) > iabs(dx)) {  // the steep ones: what a row needs follows from the row before, and the ends fade a row at a time
    const int32_t rec = REC[imin(iabs(uy) >> 2, 1024)], ex = ((hm * rec) >> 6) + 16, qy = ra * 256 + 128 - y0, sl = dx * 256 / dy;
    int32_t xq = qy * sl, lq = (uy < 0 ? -qy : qy) * rec, aq = qy * ux;
    for (int32_t y = ra; y <= rb; y++, xq += sl * 256, lq += (uy < 0 ? -256 : 256) * rec, aq += ux * 256) {
      const int32_t xc = x0 + (xq >> 8), a = imax(xa, (xc - ex + 127) >> 8), b = imin(xb, (xc + ex - 128) >> 8), l = lq >> 6;
      const int32_t wide = ha + ((clip(l, 0, L) * hs) >> 12) + 128, most = clip(imin(l, L - l) + tail, 0, 256);
      int32_t pd = aq - (a * 256 + 128 - x0) * uy;
      for (uint32_t *p = BUF + y * W + a, *end = BUF + y * W + b; p <= end; p++, pd -= uy * 256) *p = mix(*p, col, (uint32_t)clip(wide - iabs(pd >> 12), 0, most));
    }
    return;
  }
  const bool some = iabs(dx) <= 12 * iabs(dy) && iabs(dy) > 64;
  const int32_t sl = some ? dx * 256 / dy : 0, ex = some ? ((hm * REC[imin(iabs(uy) >> 2, 1024)]) >> 6) + 16 : 0;
  for (int32_t y = ra; y <= rb; y++) {
    const int32_t qy = y * 256 + 128 - y0;
    int32_t a = xa, b = xb;
    if (some) {
      const int32_t xc = x0 + ((qy * sl) >> 8);
      a = imax(a, (xc - ex + 127) >> 8);
      b = imin(b, (xc + ex - 128) >> 8);
    }
    if (a > b) continue;
    const int32_t qx = a * 256 + 128 - x0;
    int32_t al = qx * ux + qy * uy, pd = qy * ux - qx * uy;
    const int32_t wide = ha + ((clip((al >> 12) + (((b - a) * ux) >> 5), 0, L) * hs) >> 12) + 128;
    for (uint32_t *p = BUF + y * W + a, *end = BUF + y * W + b; p <= end; p++, al += ux * 256, pd -= uy * 256) {
      const int32_t l = al >> 12;
      *p = mix(*p, col, (uint32_t)clip(imin(wide - iabs(pd >> 12), imin(l, L - l) + tail), 0, 256));
    }
  }
}
// a point as the eye has it, 256ths of a metre right, up and ahead, and where on the panel that is
struct Pt {
  int32_t x, y, z, sx, sy, m;
};
static inline void see(Pt& p) {
  if (p.z < NEAR) return;
  p.m = F * 65536 / p.z;
  p.sx = (p.x * p.m) >> 8;
  p.sy = (p.y * p.m) >> 8;
}
static inline bool near(const Pt& a, const Pt& b) { return a.z > 1500 && b.z > 1500 && imax(iabs(a.sx - b.sx), iabs(a.sy - b.sy)) < SHORT; }
static void nearer(Pt& a, const Pt& b) {  // a is too near: bring it up to where it can be seen
  const int32_t k = (NEAR - a.z) * 4096 / (b.z - a.z);
  a.x += ((b.x - a.x) * k) >> 12;
  a.y += ((b.y - a.y) * k) >> 12;
  a.z = NEAR;
  see(a);
}
// a rod between two of them, w wide in 256ths of a metre and never under least
static void rod(const Pt& p, const Pt& q, int32_t w, int32_t least, uint32_t col) {
  if (p.z < NEAR && q.z < NEAR) return;
  Pt c;
  const Pt *a = &p, *b = &q;
  if (p.z < NEAR) {
    nearer(c = p, q);
    a = &c;
  } else if (q.z < NEAR) {
    nearer(c = q, p);
    b = &c;
  }
  if (imax(imax(iabs(a->sx), iabs(a->sy)), imax(iabs(b->sx), iabs(b->sy))) > 131071) return;
  stroke(CX + a->sx, CY - a->sy, imax((w * a->m) >> 9, least), CX + b->sx, CY - b->sy, imax((w * b->m) >> 9, least), col);
}
static int32_t cc[KN][3], cr[KN][3], cn[KN][3];
static inline void spot(Pt& p, int32_t i, int32_t r, int32_t u) {  // r right of knot i and u up from it
  p.x = cc[i][0] + ((cr[i][0] * r + cn[i][0] * u) >> 14);
  p.y = cc[i][1] + ((cr[i][1] * r + cn[i][1] * u) >> 14);
  p.z = cc[i][2] + ((cr[i][2] * r + cn[i][2] * u) >> 14);
  see(p);
}

// a corner of a block: how far up it looks, 1024 straight up, how near the sun, 4096 at it, and how rough the water or
// the cloud is there, nothing where that is far off
struct Air {
  int32_t e, sd, k;
};
static void corners(int32_t row, const int32_t (*V)[3], const int32_t* S, const int32_t* A, int32_t tt, Air* o) {
  const int32_t *R = V[0], *Up = V[1], *Fw = V[2], v = 115 - 8 * row;
  const uint16_t* ir = IL + row * GW;
  int32_t er = R[2] * -63 + Up[2] * v + Fw[2] * 2 * F, sr = S[0] * -63 + S[1] * v + S[2] * 2 * F;
  int32_t xr = R[0] * -63 + Up[0] * v + Fw[0] * 2 * F, yr = R[1] * -63 + Up[1] * v + Fw[1] * 2 * F;
  for (int32_t i = 0; i < GW; i++, o++, er += R[2] * 8, sr += S[0] * 8, xr += R[0] * 8, yr += R[1] * 8) {
    const int32_t il = ir[i], e = ((er >> 4) * il) >> 16;
    o->e = clip(e, -1020, 1020);
    o->sd = ((sr >> 2) * il) >> 16;
    o->k = -256;
    const int32_t D = ((e >= 0 ? 46 * 256 : imax(A[2], 64)) * REC[clip(iabs(e), 1, 1024)]) >> 6;  // how far off it meets the water, or the cloud
    if (D >= (e >= 0 ? 130 * 256 : 96 * 256)) continue;
    const int32_t wx = ((((xr >> 4) * il) >> 16) * D >> 10) + A[0], wy = ((((yr >> 4) * il) >> 16) * D >> 10) + A[1];
    if (e < 0) {
      const int32_t a = SINE[((wx >> 3) + (wy >> 5) + (tt >> 1)) & 1023], q = (D * 85) >> 13;  // a swell, and where along itself it breaks
      o->k = (((a + SINE[((wy * 5 >> 4) + (wx >> 4) + (a >> 6) + tt) & 1023]) * (255 - q)) >> 15) - q;
    } else {
      const int32_t a = SINE[((wx >> 4) - (wy >> 5) + (tt >> 3)) & 1023], q = (D * 60) >> 13;
      o->k = imax((((a + SINE[((wy >> 3) + (wx >> 5) + (a >> 5)) & 1023]) * (255 - q)) >> 15) - q, -256);
    }
  }
}

// your own hands, so far up, first a little larger in the dark and then in the light of the hour
static void hands(int32_t high, int32_t tt, uint32_t lit) {
  for (int32_t k = -1; k < 2; k += 2) {
    const int32_t x = (32 + k * 23) * 256 + (SINE[(tt * 23 + k * 90) & 1023] >> 5), y = 40400 - high * 54 + (SINE[(tt * 17 + k * 200) & 1023] >> 5);
    for (int32_t g = 250; g >= 0; g -= 250) {
      const uint32_t c = g ? 0x140820 : lit;
      stroke(x + k * 900, y + 9500, 850 + g, x, y, 670 + g, c);  // the arm, the palm, the thumb and four fingers
      stroke(x, y, 940 + g, x - k * 60, y - 1350, 1050 + g, c);
      stroke(x - k * 720, y - 300, 340 + g, x - k * 2100, y - 2000, 250 + g, c);
      for (int32_t r = -3; r < 4; r += 2) stroke(x + r * 280, y - 1750, 280 + g, x + r * 445, y - (iabs(r) > 1 ? 3550 : 4150), 215 + g, c);
    }
  }
}

// the rows in front of you, the farthest first: the back of a car, and two heads with their hands up as high as yours
static void between(Pt& p, int32_t i, int32_t g, int32_t r, int32_t u) {  // r right of the track and u up from it, g 4096ths of the way from knot i to the next
  Pt a, b;
  spot(a, i, r, u);
  spot(b, i + 1, r, u);
  p.x = a.x + (((b.x - a.x) * g) >> 12);
  p.y = a.y + (((b.y - a.y) * g) >> 12);
  p.z = a.z + (((b.z - a.z) * g) >> 12);
  see(p);
}
static void rows(int32_t f, int32_t high, uint32_t lit) {
  Pt a, b;
  for (int32_t n = 4; n > 0; n--) {
    const int32_t far = f + n * 10240 - (256 - k3) * 160, i = far >> 12, g = far & 4095;
    if (far < 4096) continue;
    const uint32_t car = RAMP[(n * 16 + 40) & 63];
    between(a, i, g, -130, 70);
    between(b, i, g, 130, 70);
    rod(a, b, 230, 200, mix(0, car, 90));
    between(a, i, g, -150, 170);
    between(b, i, g, 150, 170);
    rod(a, b, 60, 150, car);
    for (int32_t k = -1; k < 2; k += 2) {
      between(a, i, g, k * 88, 215);
      between(b, i, g, k * 88, 280);
      rod(a, b, 92, 190, mix(0x30101c, lit, (uint32_t)((n * 5 + k) % 3 * 50)));
      if (high > 12)
        for (int32_t q = -1; q < 2; q += 2) {
          const int32_t sway = SINE[(t * 19 + (uint32_t)(n * 300 + k * 90 + q * 40)) & 1023] >> 10;
          between(a, i, g, k * 88 + q * 48, 190);
          between(b, i, g, k * 88 + q * 60 + ((sway * high) >> 8), 190 + ((high * 230) >> 8));
          rod(a, b, 34, 120, lit);
        }
    }
  }
}

void draw() {
  if (!BUF) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t f = run / 62500;  // 4096ths of a metre past the knot
  int32_t A[3], V[3][3];  // where the eye is, and what is right of it, up from it and ahead
  int32_t *R = V[0], *Up = V[1], *Fw = V[2];
  const int32_t i0 = head % KN, i1 = (head + 1) % KN, j0 = (head + 3) % KN, j1 = (head + 4) % KN;
  // where the seat is
  const int32_t up = k3 >= 0 ? 440 + k3 * 5 / 2 : (440 * SINE[(256 - k3 * 2) & 1023]) >> 14, out = k3 >= 0 ? 0 : (440 * SINE[(-k3 * 2) & 1023]) >> 14;
  for (int32_t a = 0; a < 3; a++) {
    Up[a] = ku[i0][a] + (((ku[i1][a] - ku[i0][a]) * f) >> 12);
    Fw[a] = kt[j0][a] + (((kt[j1][a] - kt[j0][a]) * f) >> 12);
    A[a] = kp[i0][a] + (((kp[i1][a] - kp[i0][a]) * f) >> 12) + ((Up[a] * up + (kr[i0][a] + (((kr[i1][a] - kr[i0][a]) * f) >> 12)) * out) >> 14);
  }
  unit(Fw);
  const int32_t d = dot(Fw, Up);
  for (int32_t a = 0; a < 3; a++) Up[a] -= mul(Fw[a], d);
  unit(Up);
  across(Fw, Up, R);
  // the sky and the sea
  const uint32_t sun = tint(9, 512);
  const int32_t tt = (int32_t)(t & 0xfffffu), az = tt >> 5, SX = SINE[(az + 85) & 1023], SY = SINE[(az + 341) & 1023];
  int32_t S[3];
  for (int32_t a = 0; a < 3; a++) S[a] = (V[a][0] * SX + V[a][1] * SY) >> 14;
  uint32_t* p = BUF;
  const int32_t sunx = S[2] > 1000 ? 32 * 16 + F * 16 * S[0] / S[2] : -9999, suny = S[2] > 1000 ? 58 * 16 - F * 16 * S[1] / S[2] : 0;  // 16ths of a LED
  Air edge[2][GW], at[GW], rise[GW];
  const uint32_t* sky = SKY + 128 * 16;
  corners(0, V, S, A, tt, edge[0]);
  for (int32_t y = 0; y < H; y++) {
    if (!(y & 3)) {
      const Air* f0 = edge[(y >> 2) & 1];
      Air* f1 = edge[((y >> 2) + 1) & 1];
      corners((y >> 2) + 1, V, S, A, tt, f1);
      for (int32_t i = 0; i < GW; i++) {
        at[i] = {f0[i].e * 4, f0[i].sd * 4, f0[i].k * 4};
        rise[i] = {f1[i].e - f0[i].e, f1[i].sd - f0[i].sd, f1[i].k - f0[i].k};
      }
    } else
      for (int32_t i = 0; i < GW; i++) {
        at[i].e += rise[i].e;
        at[i].sd += rise[i].sd;
        at[i].k += rise[i].k;
      }
    // four LEDs at a time: the bare colour first, then the rough of it, then the sun, and only where there is any
    for (int32_t i = 0; i < W / 4; i++, p += 4) {
      const Air &a = at[i], &b = at[i + 1];
      const int32_t de = b.e - a.e, dk = b.k - a.k, ds = b.sd - a.sd;
      int32_t e = a.e * 4, k = a.k * 4;
      for (uint32_t* o = p; o < p + 4; o++, e += de, k += dk) *o = sky[((e >> 7) * 16) + ((k + 4096) >> 9)];
      if (a.sd <= 2590 * 4 && b.sd <= 2590 * 4) continue;
      int32_t sd = a.sd * 4;
      e = a.e * 4;
      for (int32_t q = 0; q < 4; q++, e += de, sd += ds) {
        int32_t m = 0;
        if (e >= 0) {
          if (sd > 3260 * 16) m = GLOW[imax(65536 - sd, 0) >> 5];
          if (sd > 4030 * 16) {  // its edge is worked out to the LED
            const int32_t dx = (i * 4 + q) * 16 + 8 - sunx, dy = y * 16 + 8 - suny;
            m = imax(m, clip((8600 - dx * dx - dy * dy) >> 3, 0, 256));
          }
        } else {
          // its road on the water, wider the nearer it comes
          const int32_t g = COS[imin(-e >> 4, 1024)] - (sd >> 4);
          if (g < 414) m = imin(((ROAD[imax(g, 0) >> 2] * (60 + imax((a.k * 4 + dk * q) >> 4, 0))) >> 8) + (e >> 8), 256);
        }
        if (m > 0) p[q] = mix(p[q], sun, (uint32_t)m);
      }
    }
  }
  // the track, seen from here
  for (int32_t i = 0; i < AHEAD; i++) {
    const int32_t q = (head + i) % KN, x = kp[q][0] - A[0], y = kp[q][1] - A[1], z = kp[q][2] - A[2];
    for (int32_t a = 0; a < 3; a++) {
      const int32_t* v = V[a];
      cc[i][a] = (x * v[0] + y * v[1] + z * v[2]) >> 14;
      cr[i][a] = (kr[q][0] * v[0] + kr[q][1] * v[1] + kr[q][2] * v[2]) >> 14;
      cn[i][a] = (ku[q][0] * v[0] + ku[q][1] * v[1] + ku[q][2] * v[2]) >> 14;
    }
  }
  // a stretch of it is a metre, or two or four of them together where that looks short, and the farthest goes first
  static uint8_t order[KN], span[KN];
  static Pt rl[KN], rr[KN], sp[KN];
  for (int32_t i = 0; i < AHEAD; i++) {
    spot(rl[i], i, -192, 0);
    spot(rr[i], i, 192, 0);
  }
  int32_t n = 0;
  for (int32_t i = 0; i < AHEAD - 1;) {
    const int32_t z = cc[i][2], no = head + i;
    int32_t m = 1;
    while (m < (z > 14 * 256 ? 4 : 2) && !(no & (m * 2 - 1)) && i + m * 2 < AHEAD && (!step || no % step + m * 2 <= step) && near(rl[i], rl[i + m * 2]) && near(rr[i], rr[i + m * 2])) m *= 2;
    if (z >= -900) {
      int32_t j = n++;
      for (; j > 0 && cc[order[j - 1]][2] <= z; j--) order[j] = order[j - 1];
      order[j] = (uint8_t)i;
      span[i] = (uint8_t)m;
    }
    spot(sp[i], i, 0, -205);
    i += m;
    spot(sp[i], i, 0, -205);
  }
  for (int32_t k = 0; k < n; k++) {
    const int32_t i = order[k], j = i + span[i], z = cc[i][2], no = head + i;
    const uint32_t fog = (uint32_t)clip(300 - (z >> 6), 70, 256);
    const int32_t hue = (no * 7) >> 6;
    const uint32_t ca = mix(0, RAMP[hue & 63], fog);
    if (z < 8 * 256) rod(sp[i], sp[j], 72, 90, mix(0, ca, 115));
    if (!(no & (z > 14 * 256 ? 3 : 1))) rod(rl[i], rr[i], 72, 77, mix(0, RAMP[(hue + 28) & 63], fog));
    rod(rl[i], rl[j], 67, 128, ca);
    rod(rr[i], rr[j], 67, 128, ca);
    Pt a, b;
    if (z < 800) {
      const uint32_t hi = mix(ca, 0xffffff, (uint32_t)(150 - (z * 3 >> 4)));
      for (int32_t r = -182; r < 300; r += 384) {
        spot(a, i, r, 22);
        spot(b, j, r, 22);
        rod(a, b, 18, 0, hi);
      }
    }
    // a hoop thins to nothing on its way off, the odd ones first
    const int32_t thin = clip((((no % 24 ? (no % 12 ? (no % 6 ? 15 : 24) : 40) : 60) << 8) - z) >> 2, 0, 256);
    if (step && no % step == 0 && thin) {
      const int32_t wide = step > 6 ? 77 : step > 3 ? 100 : 130;  // and the closer they stand the bolder they are
      const int32_t m = z > 7000 ? 8 : z > 4000 ? 10 : z > 2200 ? 14 : 20;
      const uint32_t hc = mix(0, RAMP[(hue + 32 + (no / step % 3) * 6) & 63], fog);
      spot(a, i, 0, 1305);
      for (int32_t q = 1; q <= m; q++) {
        const int32_t g = (q * 1024 / m) & 1023;
        spot(b, i, (SINE[g] * 870) >> 14, 435 + ((SINE[(g + 256) & 1023] * 870) >> 14));
        rod(a, b, (wide * thin) >> 8, ((215 * thin) >> 8) - 100, hc);
        a = b;
      }
    }
  }
  const uint32_t lit = mix(sun, 0xf07846, 140);
  const int32_t high = imin(lift, 256);
  if (k3 > 0) rows(f, high, lit);
  if (high > 12 && k3 > -40) hands(high, tt, lit);
  p = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace WhichWayIsUp
