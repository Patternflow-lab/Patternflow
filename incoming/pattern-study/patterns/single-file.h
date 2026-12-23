// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Single File
// Author:  patternflow-lab
// Lineage: original, pattern round 673
// Twin:    incoming/pattern-study/patterns/single-file.js (the JavaScript is the source of truth)
// Round:   673
//
// The device's copy of Single File, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SingleFile {
const char* NAME = "Single File";
const char* const KNOB_LABELS[4] = {"Dance", "Line", "Late", "Stand"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;       // 60 ticks a second
constexpr int32_t MOST = 17;          // dancers
constexpr int32_t HL = 512, CH = 10;  // ticks the line remembers, and numbers to a tick
constexpr int32_t UP = 0, FORE = 1, HAND = 2, SWAY = 6, SKIRT = 7, SPIN = 8, PEEK = 9;  // what they are; 3, 4 and 5 are the other arm
constexpr int32_t LEAN = 180;         // how long they lean out to see, ticks
constexpr int32_t WAIST = 15 * 256, POSES = 10, SETS = 12;
// poses: upper arm, forearm and hand, degrees up from level. Soft, and the same thing said square
static const int16_t SOFT[POSES][3] = {{-58, -34, 8}, {54, 96, 128}, {2, 66, 104}, {26, 4, 44}, {62, 58, 44}, {-36, 24, 70}, {22, -42, -80}, {82, 84, 88}, {-74, -60, -20}, {40, 78, 20}};
static const int16_t SQUARE[POSES][3] = {{-45, 45, 45}, {45, 135, 180}, {0, 90, 90}, {0, 0, 90}, {90, 90, 0}, {0, -90, -90}, {45, -45, 0}, {90, 90, 180}, {-90, 0, 0}, {0, 90, 0}};
// what they wear, from the first of the line to the last, and the light behind them
static const uint8_t RAMPS[SETS][15] = {
    {255, 196, 44, 255, 104, 16, 240, 30, 56, 196, 20, 140, 96, 40, 235},
    {120, 250, 220, 0, 176, 232, 40, 84, 250, 130, 40, 230, 226, 30, 150},
    {255, 70, 40, 255, 140, 16, 255, 220, 50, 70, 200, 100, 0, 140, 190},
    {255, 236, 205, 255, 130, 150, 236, 34, 96, 160, 16, 110, 90, 24, 170},
    {60, 110, 255, 0, 200, 230, 120, 240, 160, 250, 220, 50, 255, 110, 20},
    {226, 240, 60, 70, 210, 60, 0, 170, 150, 10, 96, 220, 90, 40, 210},
    {255, 40, 150, 170, 40, 230, 50, 80, 250, 0, 190, 235, 120, 245, 190},
    {20, 220, 110, 230, 230, 50, 255, 140, 16, 240, 40, 50, 150, 16, 100},
    {226, 170, 255, 255, 80, 200, 255, 76, 70, 255, 164, 20, 240, 226, 70},
    {255, 130, 20, 255, 80, 100, 230, 30, 160, 130, 40, 230, 30, 100, 250},
    {215, 235, 255, 70, 180, 255, 40, 90, 250, 110, 40, 235, 200, 30, 170},
    {150, 70, 255, 220, 40, 190, 250, 50, 60, 255, 140, 20, 255, 220, 70},
};
static const uint8_t BACK[SETS][6] = {  // the disc of light behind them, and what is round it
    {10, 40, 170, 44, 0, 70},
    {150, 8, 60, 10, 16, 84},
    {0, 116, 74, 0, 26, 74},
    {116, 20, 160, 0, 52, 66},
    {168, 60, 0, 60, 4, 44},
    {0, 104, 136, 34, 6, 84},
    {96, 0, 90, 84, 26, 0},
    {14, 24, 120, 104, 6, 30},
    {124, 88, 0, 0, 44, 52},
    {0, 112, 104, 84, 0, 40},
    {140, 0, 40, 0, 56, 34},
    {58, 20, 160, 0, 56, 104},
};
// three of those go with each, and none that goes with another set as like it
static const uint8_t BEHIND[SETS * 3] = {0, 10, 3, 1, 6, 4, 9, 8, 7, 5, 1, 11, 10, 8, 2, 6, 3, 10, 5, 2, 8, 0, 7, 11, 1, 7, 9, 11, 2, 5, 3, 5, 9, 4, 10, 11};
static const uint8_t SKIN[3] = {255, 214, 176}, GOLD[3] = {255, 206, 70};

float danceK = 0.0f, lineK = 2.0f, lateK = 0.0f, standK = 0.06f;  // where the Lab opens them

static uint32_t *px = nullptr, *cloth = nullptr, *hems = nullptr, *skin = nullptr, *gold = nullptr;  // the picture, and 64 shades of each thing for each dancer
static int16_t* hist = nullptr;    // what the first one did
static uint8_t *RAD = nullptr, *free0 = nullptr, *free1 = nullptr;  // how far an LED is from the middle of the light, and which part of a row nearer dresses hide
static int16_t SINE[1024], FAR[1024], ROUND[1024], ARC[129];
static uint16_t PER[512], PER2[512];
static uint32_t dark[64], lips[64], glow[256];
static uint32_t rs = 1, t = 0, worn = 0;
static int32_t acc = 0, k1 = 0, n = 9, k3 = 0, k4 = 0;
static int32_t kt = 0, kl = 0, pose = 0, pair = 0, same = 3, last = 0, from[6], now[6], to[6], arm[6], mill = 0, sk = 0, sp = 0, peek = 0;
static int32_t q = 160, alone = 60, end = 700, look = 0, late = 256, p0 = 0, p1 = 0, turn = 0, z0 = 256, z1 = 256, zoom = 256, x0 = 0, x1 = 0, shift = 0, wet = 256, back[6];
static uint32_t dyed = 0xffffffffu;
static bool init = false;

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
static inline int32_t ease(int32_t a) { return (((a * a) >> 8) * (768 - 2 * a)) >> 8; }  // 0 to 256
static inline int32_t deg(int32_t d) { return d * 65536 / 360; }

void setup() {
  if (px) return;
  uint8_t* m = (uint8_t*)PFMem::alloc(N * 5 + MOST * 64 * 16 + HL * CH * 2 + MOST * H * 2);
  if (!m) return;
  cloth = (uint32_t*)m + N;
  hems = cloth + MOST * 64;
  skin = hems + MOST * 64;
  gold = skin + MOST * 64;
  hist = (int16_t*)(gold + MOST * 64);
  RAD = (uint8_t*)(hist + HL * CH);
  free0 = RAD + N;
  free1 = free0 + MOST * H;
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, r = p * (512 - p), s = (int32_t)((int64_t)65536 * r / (327680 - r));
    SINE[a] = (int16_t)(a < 512 ? s : -s);
  }
  for (int32_t i = 0; i < 1024; i++) {
    FAR[i] = (int16_t)isqrt(i * 256);                           // how far off the middle, 256 at the rim, by the square of it
    ROUND[i] = (int16_t)(i < 256 ? isqrt((256 - i) * 256) : 0);  // and how much of a round thing faces us there
  }
  for (int32_t i = 0, a = 0; i <= 128; i++) {  // the angle across a round thing, 1024 to the turn, by where it is seen from -64 to 64
    while (a < 512 && SINE[(a + 256) & 1023] > (64 - i) * 256) a++;
    ARC[i] = (int16_t)a;
  }
  // one over how thick a limb is, Q16, and over the square of it, Q28, by fours
  for (int32_t i = 0; i < 512; i++) {
    PER[i] = (uint16_t)(65536 / (i * 4 + 2));
    PER2[i] = (uint16_t)(i < 16 ? 65535 : 268435456 / ((i * 4 + 2) * (i * 4 + 2)));
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) RAD[y * W + x] = (uint8_t)imin(isqrt((x * 2 - 63) * (x * 2 - 63) + (y * 2 - 100) * (y * 2 - 100)), 255);  // half LEDs
  for (int32_t i = 0; i < 64; i++) dark[i] = 0x380c24u, lips[i] = 0xdc1e32u;
  px = (uint32_t*)m;
}

static int32_t apart(const int16_t (*T)[3], int32_t a) { return iabs(T[a][0] - T[pose][0]) * 2 + iabs(T[a][1] - T[pose][1]); }
// the next pose, and whether the other arm does the same
static void nextKey() {
  kt = 0;
  const int32_t sq = imax(-k1, 0), soft = 256 - sq;
  const int32_t la = 78 + rnd(46), lb = 34 + rnd(3) * 17;
  kl = (la * soft + lb * sq) >> 8;
  int32_t p = rnd(POSES);
  const int16_t(*T)[3] = sq > 128 ? SQUARE : SOFT;
  for (int32_t k = 0; k < POSES && apart(T, p) < 150; k++) p = (p + 1) % POSES;  // a long way from this one, so that the copies fan out
  pose = p;
  if (--same < 0) {
    pair = rnd(5) < 3 ? 0 : 1 + rnd(2);
    same = 2 + rnd(4);
  }
  const int32_t other = pair == 0 ? p : pair == 1 ? (p + 3) % POSES : last;
  last = p;
  for (int32_t j = 0; j < 3; j++) {
    from[j] = now[j];
    from[j + 3] = now[j + 3];
    to[j] = deg((SOFT[p][j] * soft + SQUARE[p][j] * sq) / 256);
    to[j + 3] = deg((SOFT[other][j] * soft + SQUARE[other][j] * sq) / 256);
  }
}
// one tick of the first dancer's dance, written down for the others
static void dance() {
  const int32_t sq = imax(-k1, 0), w = imax(k1, 0);
  if (kt >= kl) nextKey();
  kt++;
  const int32_t run = imax(kl * (256 - ((sq * 150) >> 8)) / 256, 1), e = ease(imin(kt * 256 / run, 256));
  for (int32_t j = 0; j < 6; j++) now[j] = from[j] + (to[j] - from[j]) * e / 256;
  // the mill: what is left of the pose rides on arms that go round
  if (w > 0) mill = (mill + ((w * 520) >> 8)) & 65535;
  else if (mill) mill = mill < 32768 ? imax(mill - 500, 0) : (mill + imin(500, 65536 - mill)) & 65535;
  int16_t* A = hist + (t & (HL - 1)) * CH;
  const int32_t keep = 256 - ((w * 220) >> 8), lag = 40 + ((sq * 160) >> 8);
  for (int32_t j = 0; j < 6; j += 3) {
    // the forearm follows the upper arm and the hand the forearm, each a little behind
    arm[j] += ((((now[j] * keep) >> 8) - arm[j]) * (90 + (sq >> 1))) >> 8;
    arm[j + 1] += ((((now[j + 1] * keep) >> 8) - arm[j + 1]) * lag) >> 8;
    arm[j + 2] += ((((now[j + 2] * keep) >> 8) - arm[j + 2]) * (lag - 12)) >> 8;
    A[j] = (int16_t)(arm[j] + mill);
    A[j + 1] = (int16_t)(arm[j + 1] + mill - ((w * 2600) >> 8));
    A[j + 2] = (int16_t)(arm[j + 2] + mill - ((w * 6000) >> 8));
  }
  const int32_t sway = (sine((int32_t)(t * 291u)) * 5 + sine((int32_t)(t * 177u + 9000u)) * 4) >> 6;  // 256ths of an LED
  A[SWAY] = (int16_t)(sway >> 1);
  sk += ((sway * 5 - sk) * 9) >> 8;
  A[SKIRT] = (int16_t)sk;
  sp = (sp + ((sine((int32_t)(t * 61u)) * 5 + sine((int32_t)(t * 143u)) * 3) >> 9)) & 65535;
  A[SPIN] = (int16_t)sp;
  A[PEEK] = (int16_t)ease(clip(imin(peek * 5, (LEAN - peek) * 5), 0, 256));
  if (peek > 0) peek--;
}
// what they wear next: all twelve before one comes again, and then before another light
static int32_t nextRamp() {
  int32_t k = rnd(12);
  if (worn == 4095u) worn = 0, turn = (turn + 1) % 3;
  while (((worn >> k) & 1u) || p1 / 3 == k) k = (k + 5) % 12;
  worn |= 1u << k;
  return k * 3 + (k + turn) % 3;
}
// together, apart and together again
static void cue() {
  q++;
  if (q < 50) late = 256 - ease(q * 256 / 50);  // they catch up
  else if (q < 50 + alone) {
    late = 0;
    if (q == 60) {
      p0 = p1;
      p1 = nextRamp();
      wet = 0;
      z0 = zoom;  // and we see them from nearer or from further off
      x0 = shift;
      z1 = 196 + ((z0 - 196 + 34 + rnd(46)) % 110);
      x1 = (rnd(11) - 5) * 256;
    }
  } else late = ease(imin((q - 50 - alone) * 256 / 90, 256));
  if (q >= 60 && q <= 160) {
    const int32_t e = ease((q - 60) * 256 / 100);
    zoom = z0 + (((z1 - z0) * e) >> 8);
    shift = x0 + (((x1 - x0) * e) >> 8);
  }
  if (wet < 256) wet = imin(wet + 8, 256);
  if (q == look) peek = LEAN;
  if (q < end) return;
  q = 0;
  alone = 50 + rnd(40);
  end = 640 + rnd(420);
  look = rnd(2) ? 330 + rnd(160) : 0;
}

void update(float dt, const InputFrame& input) {
  if (!px) return;
  PFParams::apply(input, 0, &danceK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lineK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lateK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &standK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(danceK);
  n = clip(PFMath::ifloor(lineK * 4.0f + 1.5f), 1, MOST);
  k3 = knob256(lateK);
  k4 = knob256(standK);
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    t = (uint32_t)rnd(65536);
    p0 = p1 = nextRamp();
    end = 560 + rnd(200);
    nextKey();
    for (int32_t i = 0; i < HL; i++) dance(), t++;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    cue();
    dance();
    t++;
  }
}

static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline uint32_t rgb(int32_t r, int32_t g, int32_t b) { return ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b; }
// 64 steps of one colour from its shade to its shine
static void shades(uint32_t* L, int32_t r, int32_t g, int32_t b) {
  for (int32_t i = 0; i < 64; i++) {
    const int32_t k = imin(i * 6, 256), hi = imax(i - 46, 0) * 9, sh = imax(20 - i, 0) * 5;  // the darkest of it takes the colour of the light behind
    const int32_t rr = ((r * k) >> 8) + (((255 - r) * hi) >> 8) + ((back[0] * sh) >> 8), gg = ((g * k) >> 8) + (((255 - g) * hi) >> 8) + ((back[1] * sh) >> 8), bb = ((b * k) >> 8) + (((255 - b) * hi) >> 8) + ((back[2] * sh) >> 8);
    L[i] = rgb(clip(rr, 0, 255), clip(gg, 0, 255), clip(bb, 0, 255));
  }
}
static int32_t ramp(const uint8_t* R, int32_t x) {  // x: 0 for the first of the line, 1024 for the last
  const int32_t j = imin(x >> 8, 3), f = x - j * 256;
  return (R[j * 3] * (256 - f) + R[j * 3 + 3] * f) >> 8;
}
// everybody's colours, looked at again only when they change
static void dye() {
  const uint32_t key = (uint32_t)(wet < 256 ? 0x1000000 + wet : 0) + (uint32_t)(p1 * 32 + n);
  if (key == dyed) return;
  dyed = key;
  const uint8_t *R0 = RAMPS[p0 / 3], *R1 = RAMPS[p1 / 3], *B0 = BACK[BEHIND[p0]], *B1 = BACK[BEHIND[p1]];
  for (int32_t c = 0; c < 6; c++) back[c] = (B0[c] * (256 - wet) + B1[c] * wet) >> 8;
  for (int32_t i = 0; i < n; i++) {
    const int32_t x = n > 1 ? i * 1024 / (n - 1) : 0, xh = imin(x + 300, 1024), far = x >> 4, own = 30 + far * 2;
    int32_t c[3], h[3];
    for (int32_t k = 0; k < 3; k++) {
      c[k] = (ramp(R0 + k, x) * (256 - wet) + ramp(R1 + k, x) * wet) >> 8;
      h[k] = (((ramp(R0 + k, xh) * (256 - wet) + ramp(R1 + k, xh) * wet) >> 8) * 200) >> 8;  // her hem is dyed with the colour of those behind
    }
    shades(cloth + i * 64, c[0], c[1], c[2]);
    shades(hems + i * 64, h[0], h[1], h[2]);
    shades(skin + i * 64, (SKIN[0] * (256 - own) + c[0] * own) >> 8, (SKIN[1] * (256 - own) + c[1] * own) >> 8, (SKIN[2] * (256 - own) + c[2] * own) >> 8);
    shades(gold + i * 64, (GOLD[0] * (256 - far) + c[0] * far) >> 8, (GOLD[1] * (256 - far) + c[1] * far) >> 8, (GOLD[2] * (256 - far) + c[2] * far) >> 8);
  }
}

// a round limb from x, y along c, s for len, r0 thick at one end and r1 at the other, all 256ths of an LED. Lit from the upper left
static void limb(int32_t x, int32_t y, int32_t c, int32_t s, int32_t len, int32_t r0, int32_t r1, const uint32_t* L, const uint32_t* bands, int32_t band, bool grown) {
  const int32_t R = imax(r0, r1) + 200, ex = x + ((c * len) >> 14), ey = y + ((s * len) >> 14);
  const int32_t xa = clip((imin(x, ex) - R + 255) >> 8, 0, W), xb = clip(((imax(x, ex) + R) >> 8) + 1, 0, W), ya = clip((imin(y, ey) - R + 255) >> 8, 0, H), yb = clip(((imax(y, ey) + R) >> 8) + 1, 0, H);
  if (xa >= xb || ya >= yb) return;
  const int32_t taper = len ? (r1 - r0) * 256 / len : 0;
  // a slanted one only has to be looked for near its middle line
  const bool slant = iabs(s) > 3000;
  const int32_t lean = slant ? c * 256 / s : 0, half = slant ? R * 64 / (iabs(s) >> 8) + 256 : 0;
  for (int32_t yy = ya; yy < yb; yy++) {
    const int32_t dy = yy * 256 - y;
    int32_t a0 = xa, a1 = xb;
    if (slant) {
      const int32_t mid = x + ((dy * lean) >> 8);
      a0 = imax(a0, (mid - half) >> 8);
      a1 = imin(a1, ((mid + half) >> 8) + 1);
    }
    int32_t dx = a0 * 256 - x, along = dx * c + dy * s;
    uint32_t* F = px + yy * W + a0;
    for (int32_t xx = a0; xx < a1; xx++, F++, dx += 256, along += c * 256) {
      int32_t u = along >> 14;
      if (u < 0) {
        if (grown) continue;  // it goes on from the limb before it
        u = 0;
      } else if (u > len) u = len;
      const int32_t ox = dx - ((u * c) >> 14), oy = dy - ((u * s) >> 14), r = r0 + ((u * taper) >> 8);
      if (iabs(ox) > r + 200 || iabs(oy) > r + 200) continue;
      const uint32_t d = ((uint32_t)((ox * ox + oy * oy) >> 2) * PER2[r >> 2]) >> 18;
      if (d > 1023u) continue;
      const int32_t a = ((r * (256 - FAR[d])) >> 8) + 128;
      if (a <= 0) continue;
      const int32_t l = clip(9 + (ROUND[d] * 30 >> 8) - (((ox * 9 + oy * 15) * PER[r >> 2]) >> 16), 0, 63);
      const uint32_t v = band && u >= band && u < band + 420 ? bands[imin(l + 8, 63)] : L[l];
      *F = a >= 256 ? v : mix(*F, v, (uint32_t)a);
    }
  }
}

struct Dancer {
  int32_t x, y, sc, P[CH];
};
static Dancer D;
// where dancer i stands, and what the first one was doing when this one does it
static void place(int32_t i) {
  const int32_t wait = 2900 + ((k3 * (k3 < 0 ? 2300 : 2800)) >> 8), ago = imin(((wait * late) >> 8) * i, (HL - 3) * 256), f = ago & 255;
  const int32_t h0 = (int32_t)(t - 1u - (uint32_t)(ago >> 8)) & (HL - 1), h1 = (h0 - 1) & (HL - 1);
  const int16_t *A = hist + h0 * CH, *B = hist + h1 * CH;
  for (int32_t j = 0; j < CH; j++) D.P[j] = A[j] + (((int16_t)(B[j] - A[j]) * f) >> 8);
  const int32_t side = i & 1 ? 1 : -1, rank = (i + 1) >> 1, st = k4 > 18 ? k4 - 18 : k4 < -18 ? k4 + 18 : 0;
  D.sc = zoom * 256 / (256 + i * 5);
  int32_t x = 32 * 256 - 128 + shift + (D.P[SWAY] >> 1), y = 57 * 256 + (zoom - 196) * 20;
  if (i) x += side * D.P[PEEK] * (9 + rank);
  if (st > 0) {
    x += (side * rank * (st * 1900 / 238) * zoom) >> 8;
    y -= rank * (st * 700 / 238);
  } else if (st < 0) y += -st * (n > 1 ? 24 * 256 : 0) / 238 - i * (-st * (60 * 256 / imax(n - 1, 7)) / 238);
  D.x = x;
  D.y = y;
}
// how wide her dress is a row down, and what is dyed there
struct Row {
  int32_t v, cx, hw, deep, hem;
};
static inline bool cut(int32_t y, Row& r) {
  const int32_t v = (y * 256 - D.y) * 256 / D.sc;  // how far down her, 256ths of an LED
  int32_t hw, off = 0;
  r.v = v;
  r.deep = r.hem = 0;
  if (v < 0) hw = 1380 + ((v * 3) >> 1) - ((v * v) >> 11);
  else if (v < WAIST) hw = 1380 - v * 560 / WAIST;
  else {
    const int32_t d = (v - WAIST) >> 4;  // 16 to the LED
    hw = 820 + ((d * 64) >> 4) + d * d / 1000;
    off = (D.P[SKIRT] * d) >> 10;
    r.deep = imin(d >> 1, 256);
    r.hem = clip((d - 120) >> 1, 0, 256);
  }
  r.hw = (hw * D.sc) >> 8;
  r.cx = D.x + off;
  return r.hw >= 200;
}
static inline int32_t neckline() { return clip((D.y - 900) >> 8, 0, H); }
// everything of one dancer but her arms, from the neck down off the foot of the panel, where nearer ones do not hide it
static void dress(int32_t i) {
  const uint32_t *C = cloth + i * 64, *G = gold + i * 64, *E = hems + i * 64;
  const uint8_t *f0 = free0 + i * H, *f1 = free1 + i * H;
  const int32_t spin = D.P[SPIN] * 8;
  Row r;
  for (int32_t y = neckline(); y < H; y++) {
    if (!cut(y, r)) continue;
    const int32_t v = r.v, hw = r.hw, per = 4194304 / hw, xa = clip((r.cx - hw + 127) >> 8, 0, W), xb = clip(((r.cx + hw + 128) >> 8) + 1, 0, W), h0 = f0[y], h1 = f1[y];
    const bool belt = v >= WAIST - 380 && v < WAIST + 500;
    uint32_t* F = px + y * W;
    for (int32_t x = xa; x < xb; x++) {
      if (x >= h0 && x < h1) {
        x = h1 - 1;
        continue;
      }
      const int32_t u = x * 256 - r.cx, a = imin(hw + 128 - iabs(u), 256);
      if (a <= 0) continue;
      const int32_t e = clip(((u * per) >> 16) + 64, 0, 128), g = ARC[e] << 6;
      int32_t l = 8 + ((sine(g) * 34) >> 14) - ((e - 64) >> 3);
      if (r.deep) l += (sine(g * 8 + spin) * r.deep * 13) >> 22;
      uint32_t c;
      if (belt) c = G[clip(l + 6, 0, 63)];
      else {
        l = clip(l, 0, 63);
        c = C[l];
        if (r.hem) {
          const int32_t b = v + ((ROUND[(((e - 64) * (e - 64)) >> 4) & 255] * 5) >> 1);  // hems hang round
          c = (b > 13900 && b < 14500) || (b > 15100 && b < 15500) ? G[l] : mix(c, E[l], (uint32_t)r.hem);
        }
      }
      F[x] = a >= 256 ? c : mix(F[x], c, (uint32_t)a);
    }
  }
}
static void dancer(int32_t i) {
  const int32_t sc = D.sc, x = D.x, y = D.y;
  const uint32_t *C = cloth + i * 64, *K = skin + i * 64, *G = gold + i * 64;
  auto S = [sc](int32_t v) { return (v * sc) >> 8; };
  dress(i);
  // neck, hair, face and crown
  limb(x, y - S(900), 0, 16384, S(500), S(400), S(470), K, G, 0, false);
  limb(x, y - S(3250), 0, 16384, S(500), S(1380), S(1290), C, G, 0, false);
  limb(x, y - S(2500), 0, 16384, S(900), S(1090), S(700), K, G, 0, false);
  limb(x, y - S(4500), 0, -16384, S(1700), S(620), S(110), G, G, 0, false);
  if (sc > 170) {
    for (int32_t a = -1; a < 2; a += 2) limb(x + a * S(580) - S(170), (y - S(2300)) & -256, 16384, 0, S(340), 130, 130, dark, G, 0, false);  // on a row of LEDs, or two rows are half dark
    limb(x - S(100), (y - S(1450)) & -256, 16384, 0, S(200), 130, 130, lips, G, 0, false);
  }
  for (int32_t a = 0; a < 2; a++) {
    const int32_t sd = a ? -1 : 1;
    const int32_t* P = D.P + a * 3;
    int32_t ax = x + sd * S(1150), ay = y + S(260);
    auto leg = [&](int32_t g, int32_t len, int32_t r0, int32_t r1, const uint32_t* L, int32_t band, bool grown) {
      const int32_t c = cosine(P[g] & 65535) * sd, s = -sine(P[g] & 65535);
      limb(ax, ay, c, s, S(len), S(r0), S(r1), L, G, band, grown);
      ax += (c * S(len)) >> 14;
      ay += (s * S(len)) >> 14;
    };
    leg(UP, 4200, 720, 560, C, 0, false);
    leg(FORE, 4000, 560, 400, C, S(3300), true);
    leg(HAND, 1800, 430, 160, K, 0, true);
  }
}

void draw() {
  if (!px) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  dye();
  // the disc of light behind them is small round the one and opens as they do
  const int32_t rim = ((27 * 256 + late * 15 + (sine((int32_t)(t * 83u)) >> 7)) * zoom) >> 8;
  for (int32_t i = 0; i < 256; i++) {
    const int32_t d = i * 128 - rim, a = clip(d + 128, 0, 256);
    const int32_t v = 84 + imin(i * i * 128 / rim * 100 / (rim >> 7), 110) + clip((d + 900) * 90 / 900, 0, 90), u = clip(300 - (d >> 5), 90, 300);  // brightest just inside the rim
    int32_t c[3];
    for (int32_t j = 0; j < 3; j++) c[j] = clip((back[j] * v * (256 - a) + back[j + 3] * u * a) >> 16, 0, 255);
    glow[i] = rgb(c[0], c[1], c[2]);
  }
  for (int32_t p = 0; p < N; p++) px[p] = glow[RAD[p]];
  // from the first back: what of each row is already hidden by the time it is this one's turn
  uint8_t a0[H], a1[H];
  memset(a0, 0, H);
  memset(a1, 0, H);
  for (int32_t i = 0; i < n; i++) {
    memcpy(free0 + i * H, a0, H);
    memcpy(free1 + i * H, a1, H);
    if (i == n - 1) break;
    place(i);
    Row r;
    for (int32_t y = neckline(); y < H; y++) {
      if (!cut(y, r)) continue;
      const int32_t b0 = clip((r.cx - r.hw + 128 + 255) >> 8, 0, W), b1 = clip(((r.cx + r.hw - 128) >> 8) + 1, 0, W);
      if (b0 >= b1) continue;
      if (a0[y] >= a1[y]) a0[y] = (uint8_t)b0, a1[y] = (uint8_t)b1;
      else if (b0 <= a1[y] && b1 >= a0[y]) a0[y] = (uint8_t)imin(a0[y], b0), a1[y] = (uint8_t)imax(a1[y], b1);
    }
  }
  for (int32_t i = n - 1; i >= 0; i--) {
    place(i);
    dancer(i);
  }
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) PFCanvas::setPixel(x, y, (uint8_t)(px[p] >> 16), (uint8_t)(px[p] >> 8), (uint8_t)px[p]);
  PFCanvas::present();
}
}  // namespace SingleFile
