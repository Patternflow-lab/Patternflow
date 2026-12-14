// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Friend and Foe
// Author:  patternflow-lab
// Lineage: the Heroes and Cowards game of theatre and drama workshops, as Uri Wilensky's NetLogo model Heroes and Cowards turned it into agents (2013); original code, pattern round 492.
// Twin:    incoming/pattern-study/patterns/friend-and-foe.js (the JavaScript is the source of truth)
//
// The device's copy of Friend and Foe, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, files up to 240 players into a grid of 2-LED
// cells. Half of them, every other one, sum their pushes from the players in
// the nine cells round them and walk toward their targets with one integer
// square root; the other half do the same on the next step. A frame clears
// the frame buffer, lays five tail points and a head for each player, each
// two by two LEDs at most, and two dotted threads and a ring for the one
// followed. setup() builds the sine table and allocates the frame and the
// tails, 31.5 KB, once. No libm call runs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FriendAndFoe {
const char* NAME = "Friend and Foe";
const char* const KNOB_LABELS[4] = {"Nerve", "Players", "Grudge", "Circle"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int32_t NMAX = 240;    // players at most
constexpr int32_t PRE = 480;     // steps before the first frame, with the room's own nerve at zero
constexpr int32_t HL = 8;        // tail points a player keeps, one every second step
constexpr int32_t VMAX = 80;     // 256ths of an LED a step
constexpr int32_t NEAR = 13;     // speed toward the target, 256ths of the distance a step
constexpr int32_t TURN = 2;      // a player's choice, every other step, closes 1/4 of the gap to the wanted velocity
constexpr int32_t RP = 512;      // personal space, 2 LEDs
constexpr int32_t R2 = RP * RP;
constexpr int32_t CELL = 9;      // grid cells of 2 LEDs, so the nine round a player hold everyone within 2 LEDs
constexpr int32_t GW = 32;
constexpr int32_t GH = 64;
constexpr int32_t FLASH = 24;    // steps a new pick flashes
constexpr int32_t WATCH = 360;   // steps one player is followed
constexpr int32_t FADE = 60;     // steps the threads fade in and out
constexpr int32_t MOOD = 26000;  // the room's nerve, up to this far either way, 65536ths of the share
constexpr int32_t DRIFT = 6;     // everyone's walk together, 256ths of an LED a step
constexpr int32_t TURNMAX = 1440; // its way turns at most a turn in 48 seconds
constexpr int32_t COVER = 2048;  // a coward stands half the friend-foe distance behind the friend
constexpr int32_t TRIES = 24;    // random tries for a pick inside the circle
constexpr int32_t XM = (W << 8) - 1;  // the floor wraps
constexpr int32_t YM = (H << 8) - 1;

float nerveK = 0.0f, playersK = 2.0f, grudgeK = 0.0f, circleK = 0.06f;  // where the Lab opens them

static const int32_t RATES[10] = {109, 194, 345, 614, 1092, 1942, 3453, 6141, 10923, 10923};
static const int32_t CIRCLES[10] = {5, 7, 10, 14, 20, 28, 40, 64, 144, 144};  // LEDs, by Circle
static const int32_t HERO[4][3] = {{255, 176, 64}, {255, 138, 52}, {255, 206, 96}, {246, 118, 72}};
static const int32_t COWARD[4][3] = {{72, 160, 255}, {96, 120, 255}, {56, 204, 240}, {128, 142, 255}};

static int16_t SIN[4096];
static uint8_t* FB = nullptr;   // this frame
static int16_t* HX = nullptr;   // tail points
static int16_t* HY = nullptr;

static int32_t px_[NMAX], py_[NMAX], vx[NMAX], vy[NMAX];
static int32_t ax[NMAX], ay[NMAX];
static int16_t fr[NMAX], fo[NMAX];
static uint16_t rank_[NMAX];
static int16_t role[NMAX], flash[NMAX];
static int16_t headG[GW * GH], link_[NMAX];
static uint8_t CR[NMAX * 3];  // this frame's colours

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t steps = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t nOn = 0, pickAcc = 0, ph3 = 0, who = 0, wt = 0;
static int32_t mood = 0, moodTo = 0, moodT = 0, turn = 0, turnT = 0;

static bool ready() { return FB && HX && HY; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
// a shift that rounds toward zero, so neither way is favoured
static inline int32_t sh(int32_t v, int32_t k) { return v < 0 ? -((-v) >> k) : v >> k; }
// the shorter way round the floor
static inline int32_t wx_(int32_t d) { return ((d + (W << 7)) & XM) - (W << 7); }
static inline int32_t wy_(int32_t d) { return ((d + (H << 7)) & YM) - (H << 7); }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t res = 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)n)) & ~1);  // the highest power of four not above n
  while (bit != 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(nerveK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(playersK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(grudgeK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(circleK * 4096.0f)));
}

// 24 at 0, 192 at the opening, 240 at 4
static inline int32_t playersOf() { return k2V <= 4096 ? 24 + ((k2V * 168) >> 12) : 192 + (((k2V - 4096) * 48) >> 12); }
static int32_t shareOf() {
  int32_t s = ((k1V + 4096) << 3) + mood;
  if (s < 0) s = 0;
  if (s > 65536) s = 65536;
  return s;
}
static int32_t circleOf() {
  const int32_t u = (k4V + 4096) << 3;
  const int32_t i = u >> 13;
  const int32_t f = u & 8191;
  const int32_t r = (CIRCLES[i] << 8) + ((((CIRCLES[i + 1] - CIRCLES[i]) << 8) * f) >> 13);
  return r >= (144 << 8) ? 0x7fffffff : r * r;
}
static int32_t rateOf() {
  const int32_t u = (k3V + 4096) << 3;
  const int32_t i = u >> 13;
  const int32_t f = u & 8191;
  return RATES[i] + (((RATES[i + 1] - RATES[i]) * f) >> 13);
}

static inline bool nearTo(int32_t i, int32_t j, int32_t r2) {
  const int32_t dx = wx_(px_[i] - px_[j]);
  const int32_t dy = wy_(py_[i] - py_[j]);
  return dx * dx + dy * dy <= r2;
}

// a friend and a different foe, each the first of a few random tries that stands within the circle
static void pickFor(int32_t i, int32_t n) {
  const int32_t r2 = circleOf();
  int32_t a = 0;
  for (int32_t t = 0; t < TRIES; t++) {
    a = rndInt(n);
    while (a == i) a = rndInt(n);
    if (nearTo(i, a, r2)) break;
  }
  int32_t b = 0;
  for (int32_t t = 0; t < TRIES; t++) {
    b = rndInt(n);
    while (b == i || b == a) b = rndInt(n);
    if (nearTo(i, b, r2)) break;
  }
  fr[i] = (int16_t)a;
  fo[i] = (int16_t)b;
}

static void step() {
  // the room's nerve heads for a new level every 4 to 10 seconds
  if (--moodT <= 0) {
    moodTo = rndInt(2 * MOOD + 1) - MOOD;
    moodT = 240 + rndInt(360);
  }
  mood += sh(moodTo - mood, 6);
  // the way everyone walks together turns, faster or slower, one way or the other
  if (--turnT <= 0) {
    turn = rndInt(2 * TURNMAX + 1) - TURNMAX;
    turnT = 120;
  }
  ph3 = (ph3 + turn) & 4194303;
  const int32_t DX = sh(SIN[((ph3 >> 10) + 1024) & 4095] * DRIFT, 14);
  const int32_t DY = sh(SIN[(ph3 >> 10) & 4095] * DRIFT, 14);
  const int32_t n = playersOf();
  nOn = n;
  const int32_t share = shareOf();

  for (int32_t i = 0; i < n; i++)
    if (fr[i] >= n || fo[i] >= n) pickFor(i, n);
  pickAcc += rateOf();
  while (pickAcc >= 65536) {
    pickAcc -= 65536;
    const int32_t i = rndInt(n);
    pickFor(i, n);
    flash[i] = FLASH;
  }

  wt++;
  if (wt >= WATCH || who >= n) {
    wt = 0;
    who = rndInt(n);
  }

  for (int32_t c = 0; c < GW * GH; c++) headG[c] = -1;
  for (int32_t i = 0; i < n; i++) {
    const int32_t c = (py_[i] >> CELL) * GW + (px_[i] >> CELL);
    link_[i] = headG[c];
    headG[c] = (int16_t)i;
  }

  // half the players, every other one, look round and choose their step this
  // step, the other half the next, each choosing twice as much at a time
  const int32_t half = steps & 1;

  for (int32_t i = half; i < n; i += 2) {
    int32_t qx = 0, qy = 0;
    const int32_t cx = px_[i] >> CELL;
    const int32_t cy = py_[i] >> CELL;
    for (int32_t oy = -1; oy <= 1; oy++) {
      const int32_t row = ((cy + oy) & (GH - 1)) * GW;
      for (int32_t ox = -1; ox <= 1; ox++) {
        for (int32_t j = headG[row + ((cx + ox) & (GW - 1))]; j >= 0; j = link_[j]) {
          if (j == i) continue;
          const int32_t dx = wx_(px_[i] - px_[j]);
          if (dx >= RP || dx <= -RP) continue;
          const int32_t dy = wy_(py_[i] - py_[j]);
          if (dy >= RP || dy <= -RP) continue;
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 >= R2) continue;
          if (d2 == 0) {
            qx += i > j ? 8 : -8;
            continue;
          }
          const int32_t f = (R2 - d2) >> 10;
          qx += sh(dx * f, 10);
          qy += sh(dy * f, 10);
        }
      }
    }
    ax[i] = qx;
    ay[i] = qy;
  }

  for (int32_t i = half; i < n; i += 2) {
    const int32_t a = fr[i];
    const int32_t b = fo[i];
    int32_t tx, ty;
    if ((int32_t)rank_[i] < share) {
      tx = px_[a] + sh(wx_(px_[b] - px_[a]), 1);
      ty = py_[a] + sh(wy_(py_[b] - py_[a]), 1);
    } else {
      tx = px_[a] + sh(wx_(px_[a] - px_[b]) * COVER, 12);
      ty = py_[a] + sh(wy_(py_[a] - py_[b]) * COVER, 12);
    }
    const int32_t dx = wx_(tx - px_[i]);
    const int32_t dy = wy_(ty - py_[i]);
    const int32_t d = isqrt(dx * dx + dy * dy);
    int32_t wx = 0, wy = 0;
    if (d > 0) {
      int32_t s = (d * NEAR) >> 8;
      if (s > VMAX) s = VMAX;
      wx = (dx * s) / d;
      wy = (dy * s) / d;
    }
    wx += DX;
    wy += DY;
    vx[i] += sh(wx - vx[i], TURN) + (ax[i] << 1);
    vy[i] += sh(wy - vy[i], TURN) + (ay[i] << 1);
  }

  for (int32_t i = 0; i < n; i++) {
    px_[i] = (px_[i] + vx[i]) & XM;
    py_[i] = (py_[i] + vy[i]) & YM;
    const int32_t want = (int32_t)rank_[i] < share ? 256 : 0;
    if (role[i] < want) role[i] = (int16_t)imin(want, role[i] + 16);
    else if (role[i] > want) role[i] = (int16_t)imax(want, role[i] - 16);
    if (flash[i] > 0) flash[i]--;
  }

  steps = (steps + 1) & 0x3fffffff;
  if ((steps & 1) == 0) {
    const int32_t j = (steps >> 1) % HL;
    for (int32_t i = 0; i < n; i++) {
      HX[i * HL + j] = (int16_t)px_[i];
      HY[i * HL + j] = (int16_t)py_[i];
    }
  }
}

static void begin() {
  seed = rnd32() | 1u;
  mood = 0;
  moodTo = 0;
  moodT = PRE;
  turn = 0;
  turnT = 0;
  for (int32_t i = 0; i < NMAX; i++) {
    // everyone starts in the middle of the room, inside a ring 40 LEDs across
    int32_t ox, oy;
    do {
      ox = rndInt(40 << 8) - (20 << 8);
      oy = rndInt(40 << 8) - (20 << 8);
    } while (ox * ox + oy * oy > (20 << 8) * (20 << 8));
    px_[i] = (W << 7) + ox;
    py_[i] = (H << 7) + oy;
    vx[i] = 0;
    vy[i] = 0;
    flash[i] = 0;
    rank_[i] = (uint16_t)(nextR() >> 16);
    for (int32_t j = 0; j < HL; j++) {
      HX[i * HL + j] = (int16_t)px_[i];
      HY[i * HL + j] = (int16_t)py_[i];
    }
  }
  const int32_t n = playersOf();
  nOn = n;
  for (int32_t i = 0; i < NMAX; i++) pickFor(i, n);
  const int32_t share = shareOf();
  for (int32_t i = 0; i < NMAX; i++) role[i] = (int32_t)rank_[i] < share ? 256 : 0;
  who = rndInt(n);
  wt = 0;
  steps = 0;
  pickAcc = 0;
  ph3 = 0;
  for (int32_t s = 0; s < PRE; s++) step();
}

// -------- drawing --------

static inline void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t w) {
  if (w <= 0) return;
  uint8_t* p = FB + ((y & (H - 1)) * W + (x & (W - 1))) * 3;
  int32_t v = p[0] + ((r * w) >> 16);
  p[0] = (uint8_t)(v > 255 ? 255 : v);
  v = p[1] + ((g * w) >> 16);
  p[1] = (uint8_t)(v > 255 ? 255 : v);
  v = p[2] + ((b * w) >> 16);
  p[2] = (uint8_t)(v > 255 ? 255 : v);
}

static void dotAt(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  const int32_t X = (x - 128) >> 8;
  const int32_t Y = (y - 128) >> 8;
  const int32_t fx = (x - 128) & 255;
  const int32_t fy = (y - 128) & 255;
  add(X, Y, r, g, b, (256 - fx) * (256 - fy));
  add(X + 1, Y, r, g, b, fx * (256 - fy));
  add(X, Y + 1, r, g, b, (256 - fx) * fy);
  add(X + 1, Y + 1, r, g, b, fx * fy);
}

static void thread(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t r, int32_t g, int32_t b) {
  const int32_t dx = x1 - x0;
  const int32_t dy = y1 - y0;
  const int32_t ad = imax(iabs(dx), iabs(dy));
  const int32_t n = ad >> 8;
  if (n < 4) return;
  for (int32_t k = 2; k < n - 1; k += 2) dotAt(x0 + (dx * k) / n, y0 + (dy * k) / n, r, g, b);
}

static void ring(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  const int32_t X = x >> 8;
  const int32_t Y = y >> 8;
  for (int32_t dy = -3; dy <= 3; dy++)
    for (int32_t dx = -3; dx <= 3; dx++) {
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= 6 && d2 <= 12) add(X + dx, Y + dy, r, g, b, 65536);
    }
}

static void colourOf(int32_t i, int32_t* out) {
  const int32_t* h = HERO[i & 3];
  const int32_t* c = COWARD[i & 3];
  const int32_t t = role[i];
  out[0] = c[0] + (((h[0] - c[0]) * t) >> 8);
  out[1] = c[1] + (((h[1] - c[1]) * t) >> 8);
  out[2] = c[2] + (((h[2] - c[2]) * t) >> 8);
  const int32_t f = flash[i];
  if (f > 0) {
    const int32_t u = (f * 256) / FLASH;
    out[0] += ((255 - out[0]) * u) >> 8;
    out[1] += ((255 - out[1]) * u) >> 8;
    out[2] += ((255 - out[2]) * u) >> 8;
  }
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t tt = Q24 - x2 / 72;
      tt = Q24 - ((x2 * tt) / Q24) / 42;
      tt = Q24 - ((x2 * tt) / Q24) / 20;
      tt = Q24 - ((x2 * tt) / Q24) / 6;
      SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!HX) HX = (int16_t*)PFMem::alloc(NMAX * HL * sizeof(int16_t));
  if (!HY) HY = (int16_t*)PFMem::alloc(NMAX * HL * sizeof(int16_t));
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &nerveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &playersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &grudgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &circleK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  memset(FB, 0, W * H * 3);
  const int32_t n = nOn;
  const int32_t cur = (steps >> 1) % HL;
  int32_t col[3];
  for (int32_t i = 0; i < n; i++) {
    colourOf(i, col);
    CR[i * 3] = (uint8_t)col[0];
    CR[i * 3 + 1] = (uint8_t)col[1];
    CR[i * 3 + 2] = (uint8_t)col[2];
    for (int32_t a = 3; a < HL; a++) {
      const int32_t j = (cur + a) % HL;
      const int32_t w = a * a * 2;  // 18..98 of 256, the newest brightest
      add((HX[i * HL + j] + 128) >> 8, (HY[i * HL + j] + 128) >> 8, col[0], col[1], col[2], w << 8);
    }
  }
  if (who < n) {
    int32_t u = 256;
    if (wt < FADE) u = (wt * 256) / FADE;
    else if (wt > WATCH - FADE) u = ((WATCH - wt) * 256) / FADE;
    const int32_t a = fr[who];
    const int32_t b = fo[who];
    thread(px_[who], py_[who], px_[who] + wx_(px_[a] - px_[who]), py_[who] + wy_(py_[a] - py_[who]), (200 * u) >> 8, (230 * u) >> 8, (210 * u) >> 8);
    thread(px_[who], py_[who], px_[who] + wx_(px_[b] - px_[who]), py_[who] + wy_(py_[b] - py_[who]), (255 * u) >> 8, (40 * u) >> 8, (70 * u) >> 8);
    ring(px_[who], py_[who], (150 * u) >> 8, (150 * u) >> 8, (150 * u) >> 8);
  }
  for (int32_t i = 0; i < n; i++) dotAt(px_[i], py_[i], CR[i * 3], CR[i * 3 + 1], CR[i * 3 + 2]);
  const uint8_t* p = FB;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}

}  // namespace FriendAndFoe
