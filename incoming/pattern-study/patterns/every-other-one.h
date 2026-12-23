// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Every Other One
// Author:  patternflow-lab
// Lineage: the photomaton transformation (Jean-Paul Delahaye and Philippe Mathieu, Pour la Science, 1997)
// Twin:    incoming/pattern-study/patterns/every-other-one.js (the JavaScript is the source of truth)
// Round:   675
//
// The device's copy of Every Other One, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. A frame draws one poster of 64 x 128 as two inks and how much of the second, and no colours:
// the shares wear different ones. Then each LED looks up which column and which row of the poster it was dealt, and mixes
// two inks of the share it belongs to. The column and row tables are the whole of the deal. They are worked out once a frame,
// or once a line for the lines that are on their way. setup() takes 40 KB from the heap for how far and which way each LED
// lies from the eye of the swirl, and for the rows of a deal under way. No libm call runs after setup(), nor in it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace EveryOtherOne {
const char* NAME = "Every Other One";
const char* const KNOB_LABELS[4] = {"Way", "Shares", "Climb", "Handful"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t FLOOR_ = 102;  // first row of the floor
constexpr int32_t REST_Y = 88;   // the ball's centre when it stands
constexpr int32_t R = 19;        // its radius
constexpr int32_t WAYS = 12;     // colourways
constexpr int32_t INKS = 8, LIVE = 7;  // to a colourway: ground, its stripe, the ball's two, the floor, the dark, the shine, and a spare
static const uint32_t INK[WAYS * INKS] = {
    0x1b1f8a, 0x2f4fd8, 0xff4a2a, 0xfff0c8, 0xffb81a, 0x0a0a30, 0xffffff, 0,
    0xff4f86, 0xff86aa, 0x12c8b0, 0xfff4dc, 0x3a1a78, 0x5c0f3a, 0xffffff, 0,
    0x0f8a5c, 0x35b87a, 0xffcf33, 0xfff6d8, 0xd02828, 0x06351f, 0xffffff, 0,
    0xf26a10, 0xffa03a, 0x3412a0, 0xffeccc, 0x36b8ee, 0x5a1e00, 0xffffff, 0,
    0x4a1fb8, 0x7a4ae8, 0xb8f03a, 0xf4ffd8, 0xff5aa0, 0x180548, 0xffffff, 0,
    0x189fd8, 0x62c8f0, 0xff3f78, 0xffffff, 0xffdf40, 0x003a58, 0xffffff, 0,
    0xd8203a, 0xf04a50, 0x2ad0e0, 0xffefd8, 0x1a2a78, 0x4a0414, 0xffffff, 0,
    0xf0b010, 0xffd040, 0xd82070, 0xfff8e0, 0x1878c0, 0x5a3400, 0xffffff, 0,
    0x0a7a88, 0x20a8b0, 0xff8a30, 0xfff2d0, 0x7a2a90, 0x02303a, 0xffffff, 0,
    0xe8d0a0, 0xfff0d0, 0xe03030, 0x2048b0, 0x20a070, 0x201830, 0xffffff, 0,
    0x140f28, 0x4a36a4, 0xff3a50, 0xf8f8f8, 0xd8d8e8, 0x000008, 0xffffff, 0,
    0x88c818, 0xb0e040, 0x5a18a8, 0xfff8e0, 0xf04828, 0x1c3a00, 0xffffff, 0,
};
static const uint32_t FLOORS[WAYS * 2] = {  // two more floors each colourway will stand on
    0x8a3ad8, 0xff7a20, 0xff8a28, 0x1c68c8, 0xff8a28, 0x282070, 0xf4e0c0, 0x18a078, 0x2848c8, 0x6a2a98, 0xffb830, 0xff78b0,
    0x30b848, 0x108870, 0x9a40d0, 0x8a2ad0, 0x18b878, 0xff8030, 0x10a090, 0x6a2ab0, 0xe83850, 0xffa820, 0x18a878, 0x1888d0,
};
static const uint32_t STRIPES[WAYS * 2] = {  // and two bolder stripes, for the backdrops drawn large
    0xd030a0, 0xffc830, 0x0a4a90, 0xffd84a, 0xc02080, 0x1c48b8, 0xff9a28, 0xf0602a, 0x40d8a0, 0xf08a70, 0x2a5ad0, 0xffe040,
    0x12a0b0, 0x7a2ad0, 0x28c8e0, 0xd81e5a, 0x2090e0, 0xf4f0d8, 0x5a1a90, 0xfff0c0, 0xffd8a0, 0x80c8c0, 0xb01e46, 0x0c8a6a,
};
static const uint8_t HAND[18] = {0, 0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4};  // how thick a handful is, 2^this columns and 2^this rows, for each eighth of the knob
static const uint32_t BALLS[WAYS] = {  // and another first colour for the ball
    0x40d8f0, 0x2848e0, 0xff5a9a, 0x108060, 0x30e0e0, 0x6a20c0, 0xffe850, 0x2a40d0, 0xb8f040, 0xd0389a, 0x30d8c0, 0x2048d0,
};
static const uint8_t BOLD[9] = {0, 1, 2, 1, 2, 0, 2, 0, 1};  // which stripe a colourway wears, from one time to the next
static const int16_t LEAN[3] = {176, 118, 62};  // how far each skin's pole leans our way, 1024 to the turn

struct Scene {
  int32_t kind, big, bold, ball, at, pace, floor;
  uint8_t ways[16];
};

float wayK = 0.0f, sharesK = 2.0f, climbK = 0.0f, handfulK = 0.06f;  // where the Lab opens them

static uint16_t *ANG = nullptr, *RAD = nullptr;  // each LED from the eye of the swirl: the angle, 65536 to the turn, and how far, 1/16 LED
static uint8_t* yt = nullptr;                    // the rows of a deal under way, one table for each column
static int16_t SINE[1024];
static uint8_t ROOT[1025];
static uint16_t EASE[257];
static int32_t REC[257];
static uint16_t pic[N], yz[H], xz[W], cz[W];
static uint8_t yr[H], xt[W], col[W];  // where a row and a column were before all the deals
static int32_t ex[W];
static uint16_t BAND[512];  // a stripe and the ground, soft where they meet, and half as soft for the backdrops drawn large
static uint32_t py4[2 * 32 * INKS], pal[2 * 64 * INKS];

static uint32_t rs = 1;
static bool init = false, first = true, byCount = false, whole = false, high = false;
static int32_t acc = 0;
static int32_t lb = 0, lc = 0, px = 6, py = 7, kx = 0, ky = 0, ax = -1, dir = 1, prog = 0, dur = 48, rest = 22;  // the dealer
static int32_t n = 2, tx = 1, ty = 1, side = 0, climb = 0, gx = 0, gy = 0;
static int32_t fly = 36, flyN = 62, apex = 60 * 256, x0 = 20 * 256, x1 = 44 * 256, hit = 0, sq = 0, skin = 0, many = 0, roll = 0, spin = 0, rv = 400, sv = 900, tilt = 176, tw = 0;  // the ball
static int32_t burst = 400, burstX = 32, since = 0, next = WAYS;
static uint8_t bag[WAYS], worn[WAYS];
static Scene scenes[2];
static int32_t cur = 1;  // which of the two is the new one

static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t a, int32_t lo, int32_t hi) { return a < lo ? lo : a > hi ? hi : a; }
static int32_t rnd(int32_t k) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * (uint32_t)k) >> 16);
}
static int32_t isqrt(int32_t a) {
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= a) r += b;
  return r;
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t w) {  // w/16 of b
  const uint32_t z = 16 - w;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * w) >> 4) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * w) >> 4) & 0xff00);
}

// ground and stripe, and how much of the stripe, 0 to 16; either end is one ink and needs no mixing
static const uint16_t SHADE[17] = {0, 72, 136, 200, 264, 328, 392, 456, 520, 584, 648, 712, 776, 840, 904, 968, 1};
static inline uint16_t shade(int32_t w) { return SHADE[clip(8 + w, 0, 16)]; }
static inline uint32_t blend(uint32_t a, uint32_t b, uint32_t v, uint32_t w) {  // v/256 of a and w/256 of b
  return ((((a & 0xff00ff) * v + (b & 0xff00ff) * w) >> 8) & 0xff00ff) | ((((a & 0xff00) * v + (b & 0xff00) * w) >> 8) & 0xff00);
}

void setup() {
  if (yt) return;
  uint8_t* m = (uint8_t*)PFMem::alloc(N * 5);
  if (!m) return;
  ANG = (uint16_t*)m;
  RAD = ANG + N;
  for (int32_t a = 0; a < 1024; a++) {  // Bhaskara's sine, Q14
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = 2 * x - 63, dy = 2 * (y - FLOOR_) + 1, a1 = iabs(dx), a2 = iabs(dy), lo = imin(a1, a2), hi = imax(a1, a2);
      const int32_t t = lo * 1024 / hi, a = t * 8 + ((t * (1024 - t) * 2848) >> 20), b = a1 >= a2 ? a : 16384 - a, c = dx < 0 ? 32768 - b : b;
      ANG[y * W + x] = (uint16_t)(dy < 0 ? -c : c);
      RAD[y * W + x] = (uint16_t)isqrt(64 * (dx * dx + dy * dy));
    }
  for (int32_t i = 0; i <= 1024; i++) ROOT[i] = (uint8_t)((isqrt((1024 - i) * 1024) * 255) >> 10);  // the root of 1 - q, 255 for one
  for (int32_t i = 0; i <= 256; i++) {                                                               // still, then over, then still
    const int32_t t = clip(i - 40, 0, 176) * 256 / 176;
    EASE[i] = (uint16_t)((t * t * (768 - 2 * t)) >> 16);
    REC[i] = 16777216 / (512 - i);
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t v = iabs(i * 256 - 32640) - 16384;
    BAND[i] = shade(v >> 9);
    BAND[256 + i] = shade(v >> 8);
  }
  yt = m + N * 4;
}

static void shuffle(uint8_t* p) {
  for (int32_t i = 0; i < WAYS; i++) p[i] = (uint8_t)i;
  for (int32_t i = 0; i < WAYS - 1; i++) {
    const int32_t j = i + rnd(WAYS - i);
    const uint8_t t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
}
// a new backdrop: what is drawn on it, how fast it goes, and which colourway each of the sixteen shares wears
static void dress(Scene& b, const Scene& last) {
  int32_t k = rnd(5);
  if (k >= last.kind) k++;
  b.kind = k;
  b.at = rnd(65536);
  b.pace = 120 + rnd(160);
  if (!rnd(2)) b.pace = -b.pace;
  // the whole picture goes through all twelve before any comes back, and comes back on another floor
  if (next == WAYS) {
    shuffle(bag);
    next = 0;
    if (bag[0] == last.ways[0]) bag[0] = bag[7], bag[7] = last.ways[0];
  }
  const int32_t w = bag[next++], c = worn[w];
  uint8_t* p = b.ways;
  worn[w] = (uint8_t)(c == 8 ? 0 : c + 1);
  b.floor = c % 3;
  b.bold = BOLD[c];
  b.ball = (c >> 1) & 1;
  b.big = b.bold ? 1 : rnd(2);
  shuffle(p);
  int32_t j = 0;
  while (p[j] != w) j++;
  p[j] = p[0];
  p[0] = (uint8_t)w;
  for (int32_t i = 0; i < 4; i++) p[12 + i] = p[(i + 2) & 3];
}

static int32_t nearest(int32_t d, int32_t p) {
  const int32_t a = ((d % p) + p) % p;
  return a * 2 > p ? a - p : a;
}

static void dealer() {
  if (ax >= 0) {
    if (++prog < dur) return;
    if (ax == 0) kx = (kx + dir + px) % px, gx -= dir;
    else ky = (ky + dir + py) % py, gy -= dir;
    ax = -1;
    if (!byCount) gx = nearest(tx - kx, px), gy = nearest(ty - ky, py);
    if (gx || gy) rest = first ? 8 : kx > 2 || ky > 3 ? 1 : 18;
    else {
      first = false;
      byCount = true;
      rest = whole ? 130 + rnd(90) : 240 + rnd(150);
    }
    return;
  }
  if (--rest > 0) return;
  if (!byCount) {
    gx = nearest(tx - kx, px), gy = nearest(ty - ky, py), whole = false;
    if (gx == 0 && gy == 0) {  // here already
      first = false;
      byCount = true;
      rest = 240;
      return;
    }
  }
  if (gx == 0 && gy == 0) {
    if (whole) whole = false, gx = tx, gy = ty;  // out to the favourite again
    else {
      const int32_t r = rnd(4);
      if (n == 0 || side != 0 || r == 2) {  // one way all round, and back to here
        if (side > 0 || (side == 0 && rnd(2))) gx = px;
        else gy = py;
      } else if (r == 3) gx = -kx, gy = -ky, whole = true;  // gather them up again
      else gx = (px - kx) % px, gy = (py - ky) % py, whole = true;  // go on dealing until it is one
    }
    if (gx == 0 && gy == 0) {
      rest = 60;
      return;
    }
  }
  ax = iabs(gy) * px >= iabs(gx) * py ? 1 : 0;
  dir = (ax ? gy : gx) < 0 ? -1 : 1;
  prog = 0;
  dur = first ? 42 : kx > 2 || ky > 3 ? 28 : 58;
}

static void ball() {
  roll = (roll + rv) & 65535;
  spin = (spin + sv) & 65535;
  tw = (tw + 113) & 65535;
  tilt = LEAN[skin] + ((SINE[tw >> 6] * 46) >> 14);
  since++;
  burst = imin(400, burst + 5 + (burst >> 5));
  for (Scene& b : scenes) b.at = (b.at + b.pace) & 0xfffff;
  if (hit > 0) {
    hit--;
    sq = (SINE[((12 - hit) * 512 / 12) & 1023] * 88) >> 14;
    if (hit > 0) return;
    sq = 0;
    fly = 0;
    x0 = x1;
    x1 = (20 + rnd(25)) * 256;
    high = many > 3 && rnd(7) == 0;  // thrown half off the top
    many++;
    const int32_t h = high ? 98 : 46 + rnd(28);
    apex = h * 256;
    flyN = high ? 96 : 52 + (h - 46) * 17 / 28;
    sv = 500 + rnd(900);
    rv = (x1 > x0 ? 1 : -1) * (200 + rnd(400));
    return;
  }
  if (++fly < flyN) return;
  hit = 12;
  if (since > 150 && (since > 420 || rnd(2))) {
    cur ^= 1;
    dress(scenes[cur], scenes[cur ^ 1]);
    if (rnd(2)) skin = (skin + 1 + rnd(2)) % 3;
    burst = 0;
    burstX = x1 >> 8;
    since = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wayK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sharesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &climbK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &handfulK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!yt) return;
  const int32_t way = clip(PFMath::ifloor(wayK * 256.0f), -256, 256), k = clip(PFMath::ifloor(sharesK + 0.5f), 0, 4), hand = clip(PFMath::ifloor(handfulK * 8.0f + 0.5f), 0, 8);
  const int32_t b = HAND[hand * 2], c = HAND[hand * 2 + 1];
  climb = clip(PFMath::ifloor(climbK * 512.0f), -512, 512);
  // of so many deals, how many go side by side and how many one over the other
  const int32_t d = way * k;  // 512 for one deal
  int32_t u = (k & 1) ? ((k - 1) >> 1) + ((d - 44 * k + 512) >> 9) : (k >> 1) + (d < 0 ? -((-d + 256) >> 9) : (d + 256) >> 9);
  u = clip(u, 0, k);
  const int32_t qx = 6 - b, qy = 7 - c, v = imin(k - u, qy - 1);
  u = imin(u, qx - 1);
  const int32_t lean = way > 200 ? 1 : way < -200 ? -1 : 0;
  if (!init) {
    init = true;
    rs = esp_random();
    scenes[0].kind = 5;
    scenes[0].ways[0] = 255;
    scenes[0].pace = 160;
    for (int32_t i = 0; i < WAYS; i++) worn[i] = (uint8_t)rnd(9);
    dress(scenes[1], scenes[0]);
    scenes[1].kind = 0;
    px = qx, py = qy, lb = b, lc = c, n = -1;
    if (u + v > 2) kx = imax(0, u - 1), ky = imax(0, u + v - 2 - kx);
  }
  if (b != lb || c != lc) lb = b, lc = c, px = qx, py = qy, kx = imin(kx, qx - 1), ky = imin(ky, qy - 1), ax = -1, n = -1;
  if (u != tx || v != ty || k != n || lean != side) {
    tx = u, ty = v, n = k, side = lean;
    byCount = false;
    if (ax < 0 && rest > 12 && !first) rest = 12;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    dealer();
    ball();
  }
}

// ---- the poster ----
// a row of a backdrop: how much of the stripe's ink each LED has, 0 to 16, from x a up to b
static void backdrop(const Scene& s, int32_t y, int32_t a, int32_t b, uint16_t* out, uint16_t set) {
  const uint16_t *A = ANG + y * W, *D = RAD + y * W;
  const bool big = s.big;
  const uint16_t* B = BAND + (big ? 256 : 0);
  switch (s.kind) {
    case 0: {  // a swirl
      const int32_t k = big ? 4 : 8, l = big ? 70 : 120, p = s.at * 6, g = big ? 1 : 0;
      for (int32_t x = a; x < b; x++) {
        const int32_t d = iabs(((A[x] * k + D[x] * l - p) & 65535) - 32768) - 16384;
        out[x] = set | shade((d * (D[x] << g)) >> 17);
      }
      break;
    }
    case 1: {  // rings
      const int32_t k = big ? 112 : 208, p = s.at * 6;
      for (int32_t x = a; x < b; x++) out[x] = set | B[((D[x] * k - p) >> 8) & 255];
      break;
    }
    case 2: {  // waves
      const int32_t k = big ? 16 : 24, p = y * (big ? 1800 : 3300) + s.at * 4, q = s.at >> 6;
      for (int32_t x = a; x < b; x++) out[x] = set | B[((p + ((SINE[(x * k + q) & 1023] * 5) >> 1)) >> 8) & 255];
      break;
    }
    case 3: {  // slanting stripes
      const int32_t k = big ? 1100 : 2300, p = s.at * 5 + y * k;
      for (int32_t x = a; x < b; x++) out[x] = set | B[((p + x * k) >> 8) & 255];
      break;
    }
    case 4: {  // dots, bigger lower down
      const int32_t g = big ? 10 : 16, v = y * g + (s.at >> 4), o = ((v >> 7) & 1) * 64, cy = (v & 127) - 60, q = 18 + ((y * 44) >> 7), e = q * q - cy * cy, h = big ? 7 : 8;
      for (int32_t x = a; x < b; x++) {
        const int32_t cx = ((x * g + o) & 127) - 60;
        out[x] = set | shade((e - cx * cx) >> h);
      }
      break;
    }
    default: {  // zigzags
      const int32_t k = big ? 2200 : 3900, p = s.at * 6 + y * k;
      for (int32_t x = a; x < b; x++) out[x] = set | B[((p + iabs((x & 31) - 16) * k) >> 8) & 255];
    }
  }
}

// one LED of the poster: an ink, another ink << 3, how much of the other << 6, which backdrop's colours << 11
static void poster() {
  const Scene &now = scenes[cur], &old = scenes[cur ^ 1];
  const bool all = burst > 130;
  const int32_t r2 = burst * burst, f = hit > 0 ? 0 : fly, fn = flyN;
  const int32_t h = apex * 4 * f * (fn - f) / (fn * fn);  // how high it is, Q8
  const int32_t cx = hit > 0 ? x1 : x0 + (x1 - x0) * f / fn;
  const int32_t ry = R * (256 - sq), rx = R * (256 + (sq >> 1)), cy = REST_Y * 256 - h + (R * 256 - ry) - 128;
  const int32_t sx = (R * (256 - imin(150, h >> 7))) >> 8;  // the shadow draws in as the ball climbs
  for (int32_t x = 0; x < W; x++) {
    const int32_t e = (x * 256 - cx) / sx;
    ex[x] = e * e;
  }
  for (int32_t y = 0; y < H; y++) {
    uint16_t* P = pic + y * W;
    const int32_t by = y - 106, left = r2 - by * by;
    int32_t a = 0, b = W;  // the new backdrop's from a up to b
    if (!all) {
      while (a < W && (a - burstX) * (a - burstX) >= left) a++;
      b = a;
      while (b < W && (b - burstX) * (b - burstX) < left) b++;
    }
    if (y >= FLOOR_) {
      const int32_t ey = (y - 109) * 256 / 5, e = 65536 - ey * ey, g = (y - FLOOR_) >> 3;
      for (int32_t x = 0; x < W; x++) P[x] = (uint16_t)(44 | imax(clip(8 + ((e - ex[x]) >> 12), 0, 14), g) << 6 | (x >= a && x < b ? 2048 : 0));
    } else {
      if (a > 0) backdrop(old, y, 0, a, P, 0);
      if (b > a) backdrop(now, y, a, b, P, 2048);
      if (b < W) backdrop(old, y, b, W, P, 0);
    }
  }
  const int32_t co = SINE[((roll >> 6) + 256) & 1023], si = SINE[roll >> 6], ct = SINE[(tilt + 256) & 1023], st = SINE[tilt];
  const int32_t y0 = imax(0, (cy - ry) >> 8), y1 = imin(H - 1, (cy + ry + 255) >> 8), xa = imax(0, (cx - rx) >> 8), xb = imin(W - 1, (cx + rx + 255) >> 8);
  const int32_t irx = 16777216 / rx, iry = 16777216 / ry, sp = spin >> 6;
  const int32_t ca = SINE[(sp + 256) & 1023], sa = SINE[sp], cb = SINE[(sp + 427) & 1023], sb = SINE[(sp + 171) & 1023], cc = SINE[(sp + 598) & 1023], sd = SINE[(sp + 342) & 1023];
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t v = ((y * 256 - cy) * iry) >> 16;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t u = ((x * 256 - cx) * irx) >> 16, q = u * u + v * v;  // 256 to the edge
      if (q >= 66100) continue;
      uint16_t& P = pic[y * W + x];
      const int32_t sc = P & 2048;
      if (q >= 58000) {  // the rim, and its soft edge over whatever is behind
        if (q < 62000) P = (uint16_t)(45 | sc);
        else P = (uint16_t)((((P >> 6) & 31) > 8 ? (P >> 3) & 7 : P & 7) | 40 | (16 - ((q - 62000) >> 8)) << 6 | sc);
        continue;
      }
      // turn it: the roll in the picture's plane, then the pole towards us; the segments run round the pole
      const int32_t wz = ROOT[q >> 6], uu = (u * co + v * si) >> 14, vv = (v * co - u * si) >> 14;
      const int32_t va = (vv * ct - wz * st) >> 14, wa = (vv * st + wz * ct) >> 14, av = iabs(va);
      int32_t odd, near;
      if (skin == 1) {  // hoops
        const int32_t m = (va + 300) % 150;
        odd = m > 75 ? 1 : 0;
        near = odd ? imin(m - 75, 150 - m) : imin(m, 75 - m);
      } else {
        const int32_t e = (uu * ca + wa * sa) >> 14, g = (uu * cb + wa * sb) >> 14, k = (uu * cc + wa * sd) >> 14;
        odd = (e > 0 ? 1 : 0) ^ (g > 0 ? 1 : 0) ^ (k > 0 ? 1 : 0);
        near = imin(imin(iabs(e), iabs(g)), iabs(k));
        if (skin == 2) {  // checks
          if (av < 86) odd ^= 1;
          near = imin(near, iabs(av - 86));
        }
      }
      int32_t a = odd ? 2 : 3, b = odd ? 3 : 2, w = near < 14 ? 7 - (near >> 1) : 0;
      if (skin != 1 && av > 238) a = 4, b = 4, w = 0;             // the cap at the pole
      const int32_t nl = (wz * 12 - u * 9 - v * 11) >> 4;         // light from the upper left
      if (nl > 272) b = 6, w = imin(16, 3 + ((nl - 272) >> 1));
      else if (nl < 40 && w == 0) b = 5, w = imin(9, (40 - nl) >> 4);
      P = (uint16_t)(a | b << 3 | w << 6 | sc);
    }
  }
}

// ---- the deal ----
// a line's place s/256 of the way through a deal, to its place before the deal
static inline int32_t before(int32_t x, int32_t len, int32_t l, int32_t s) {
  const int32_t c = REC[s];
  if (l == 0) {
    const int32_t half = len >> 1, j = (x * c) >> 16, k = half - 1 - (((len - 1 - x) * c) >> 16);
    return j < half && (k < 0 || !(x & 1)) ? 2 * j : 2 * k + 1;
  }
  if (s == 0) return x;
  // by the handful: the first pile's stay on top, and where neither pile lies the nearer one's edge is drawn out
  const int32_t b = 1 << l, p = 512 - s, m = len >> (l + 1), xr = len - 1 - x;
  const int32_t j = imin(m - 1, ((x * c) >> 16) >> l), r = x - ((j * b * p) >> 8);
  if (r < b) return 2 * j * b + r;
  const int32_t k = imin(m - 1, ((xr * c) >> 16) >> l), q = xr - ((k * b * p) >> 8);
  if (q < b) return (2 * (m - 1 - k) + 1) * b + b - 1 - q;
  return r <= q ? 2 * j * b + b - 1 : (2 * (m - 1 - k) + 1) * b;
}
// k deals take a line's number and turn its bits round by k
static inline int32_t turn(int32_t p, int32_t k, int32_t bits, int32_t l) {
  const int32_t h = p >> l;
  return ((((h << k) | (h >> (bits - k))) & ((1 << bits) - 1)) << l) | (p & ((1 << l) - 1));
}
static inline uint32_t under(int32_t f) { return (uint32_t)((f * (16 - f) * 5) >> 6); }  // while two piles pass, the second lies in the shade of the first
static uint32_t ink(const Scene& b, int32_t w, int32_t i) {
  return i == 4 && b.floor ? FLOORS[(b.floor - 1) * WAYS + w] : i == 1 && b.bold ? STRIPES[(b.bold - 1) * WAYS + w] : i == 2 && b.ball ? BALLS[w] : INK[w * INKS + i];
}

// one LED: the poster's two inks in the colours of its share, darker by j/16
static inline __attribute__((always_inline)) void put(int32_t x, int32_t y, uint32_t p, const uint32_t* o, uint32_t j) {
  o += (p & 2048) >> 2;
  const uint32_t w = (p >> 6) & 31;
  uint32_t l = o[p & 7];
  if (w) l = mix(l, o[(p >> 3) & 7], w);
  if (j) l = mix(l, 0, j);
  PFCanvas::setPixel(x, y, (uint8_t)(l >> 16), (uint8_t)(l >> 8), (uint8_t)l);
}

// how far the inks of so many pictures sink into one colour, 0 to 16: when they are too small to be pictures
static int32_t sunk(int32_t x, int32_t y) { return lb > 1 ? 0 : clip((x + y - 5) * 4, 0, 13); }

void draw() {
  if (!yt || !init) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  poster();
  const int32_t q = ax < 0 ? 0 : prog * 384 / dur;  // 256 for a line, and 128 for the last to start
  const bool dealt = ax == 1;
  // the rows, a table for each column. Coming to deal k + 1, a share is known by its last three deals.
  int32_t k0 = ky, fy = 0;
  if (dealt) {
    if (dir < 0) k0 = (k0 + py - 1) % py;
    for (int32_t y = 0; y < H; y++) yr[y] = (uint8_t)turn(y, k0, py, lc);
    for (int32_t c = 0, was = -1; c < W; c++) {
      const int32_t g = clip(q - c * 2, 0, 256), e = EASE[dir > 0 ? g : 256 - g];
      uint8_t* T = yt + c;
      if (e == was)
        for (int32_t y = 0; y < H; y++, T += W) *T = T[-1];
      else
        for (int32_t y = 0; y < H; y++, T += W) *T = yr[before(y, H, lc, e)];
      was = e;
    }
    const int32_t g = clip(q - 64, 0, 256);
    fy = (EASE[dir > 0 ? g : 256 - g] + 8) >> 4;
  } else
    for (int32_t y = 0; y < H; y++) yr[y] = (uint8_t)turn(y, k0, py, lc);
  for (int32_t r = 0; r < H; r++) yz[r] = (uint16_t)(((((r >> lc) << 2) >> k0) & (dealt ? 7 : 3)) * INKS);
  int32_t calm = sunk(kx, ky);
  if (ax >= 0) {
    const int32_t to = ax ? sunk(kx, (ky + dir + py) % py) : sunk((kx + dir + px) % px, ky);
    calm += ((to - calm) * EASE[clip(to < calm ? q + 40 : q - 64, 0, 256)]) >> 8;  // it comes up sooner than it goes under
  }
  const int32_t from = burst > 130 ? 1 : 0, ny = dealt ? 8 : 4;
  for (int32_t sc = from; sc < 2; sc++) {
    const Scene& b = scenes[sc ? cur : cur ^ 1];
    for (int32_t u = 0; u < 4; u++)
      for (int32_t v = 0; v < ny; v++) {
        const int32_t a = b.ways[u * 4 + (v & 3)], c = b.ways[u * 4 + (k0 == py - 1 ? 0 : v >> 1)];
        uint32_t* o = py4 + (sc * 32 + u * 8 + v) * INKS;
        for (int32_t i = 0; i < LIVE; i++) o[i] = fy == 0 ? ink(b, a, i) : mix(ink(b, a, i), ink(b, c, i), fy);
        if (v > 3)
          for (int32_t i = 0; i < LIVE; i++) o[i] = mix(o[i], 0, under(fy));
        if (calm) {
          for (int32_t i = 1; i < LIVE; i++) o[i] = mix(o[i], o[0], calm);
        }
      }
  }
  // a handful of four lines or more has its first one dark, like the joint between two tiles
  const int32_t mx = lb > 1 ? (1 << lb) - 1 : 0, nx = lb > 1 ? 0 : 1, my = lc > 1 ? (1 << lc) - 1 : 0, nq = lc > 1 ? 0 : 1;
  const bool plain = lb < 2 && lc < 2;
  int32_t last = -1, seen = -1, held = -1;
  for (int32_t y = 0; y < H; y++) {
    int32_t v = kx * 256;
    if (ax == 0) v += dir * clip(q - y, 0, 256);
    v += climb > 0 ? (climb * (127 - y)) >> 7 : (-climb * y) >> 7;
    v = (v + px * 256) % (px * 256);
    int32_t k = v >> 8, e = v & 255;
    if (climb) {  // whole pictures for half the way, and the parting between them
      e = clip((e - 64) * 2, 0, 256);
      if (e == 256) {
        e = 0;
        k = k + 1 == px ? 0 : k + 1;
      }
    }
    e = EASE[e];
    const int32_t u = k * 512 + e;
    const int32_t m = e == 0 ? 3 : 7, fx = dealt ? ((e + 16) >> 5) * 2 : (e + 8) >> 4, z = k * 32 + (e == 0 ? 31 : fx);
    if (u != last) {
      last = u;
      if (k != held) {
        held = k;
        for (int32_t x = 0; x < W; x++) {
          const int32_t p = turn(x, k, px, lb);
          col[x] = (uint8_t)p;
          cz[x] = (uint16_t)(((((p >> lb) << 2) >> k) & 7) * 8 * INKS);
        }
      }
      if (e == 0) {
        for (int32_t x = 0; x < W; x++) xt[x] = col[x], xz[x] = cz[x] & (3 * 8 * INKS);
      } else if (lb == 0) {  // before(), a line at a time
        const int32_t c = REC[e];
        for (int32_t x = 0, f = 0, g = (W - 1) * c; x < W; x++, f += c, g -= c) {
          const int32_t j = f >> 16, i = W / 2 - 1 - (g >> 16), p = j < W / 2 && (i < 0 || !(x & 1)) ? 2 * j : 2 * i + 1;
          xt[x] = col[p];
          xz[x] = cz[p];
        }
      } else
        for (int32_t x = 0; x < W; x++) {
          const int32_t p = before(x, W, lb, e);
          xt[x] = col[p];
          xz[x] = cz[p];
        }
    }
    // the inks of the shares this row will meet: with the rows at rest it lies all in one of them
    const int32_t only = dealt ? 0 : yz[yr[y]], key = z * 256 + only;
    if (key != seen) {
      seen = key;
      for (int32_t sc = from; sc < 2; sc++)
        for (int32_t a = 0; a <= m; a++) {
          const uint32_t *A = py4 + (sc * 32 + (a & 3) * 8) * INKS + only, *B = py4 + (sc * 32 + (k == px - 1 ? 0 : a >> 1) * 8) * INKS + only;
          uint32_t* o = pal + (sc * 64 + a * 8) * INKS + only;
          // how much of either ink, and less of both under the other pile
          const uint32_t d = a > 3 ? 16 - under(fx) : 16, v = fx * d, w = (16 - fx) * d;
          for (int32_t j = 0; j < (dealt ? ny : 1); j++, A += INKS, B += INKS, o += INKS)
            for (int32_t i = 0; i < LIVE; i++) o[i] = e == 0 ? A[i] : blend(A[i], B[i], w, v);
        }
    }
    if (!dealt) {
      const int32_t r = yr[y];
      const uint16_t* P = pic + r * W;
      const uint32_t* O = pal + yz[r];
      const uint32_t dark = (r & my) == nq ? lc + 3 : 0;
      if (plain)
        for (int32_t x = 0; x < W; x++) put(x, y, P[xt[x]], O + xz[x], 0);
      else
        for (int32_t x = 0; x < W; x++) put(x, y, P[xt[x]], O + xz[x], dark + ((xt[x] & mx) == nx ? lb + 3 : 0));
    } else {
      const uint8_t* T = yt + y * W;
      for (int32_t x = 0; x < W; x++) {
        const int32_t c = xt[x], r = T[c];
        put(x, y, pic[r * W + c], pal + xz[x] + yz[r], plain ? 0 : ((c & mx) == nx ? lb + 3 : 0) + ((r & my) == nq ? lc + 3 : 0));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace EveryOtherOne
