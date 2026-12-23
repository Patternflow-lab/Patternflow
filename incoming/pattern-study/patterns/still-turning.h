// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Still Turning
// Author:  patternflow-lab
// Lineage: the torsional wave machine of John Shive (Bell Labs, 1959), with a rolled translucent sheet in place of the rods; original, pattern round 679
// Twin:    incoming/pattern-study/patterns/still-turning.js (the JavaScript is the source of truth)
// Round:   679
//
// The device's copy of Still Turning, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, nothing is taken from the heap and no frame is kept. The physics is 128 angles and 128
// speeds, one pass over them 60 times a second. A frame is drawn a row at a time into two lines of 64 sums: 160 points
// of the sheet are turned by the row's one angle, six multiplies each, and each point's light is split between the two
// LEDs it falls between. So the work is the same whatever the sheet does, and the bright folds cost nothing: they are
// where the points land close together. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace StillTurning {
const char* NAME = "Still Turning";
const char* const KNOB_LABELS[4] = {"Wind", "Roll", "Threads", "Loose"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr uint32_t TICK = 16667;     // 60 ticks a second
constexpr int32_t NS = 160;          // samples across the sheet
constexpr int32_t TURN = 1 << 26;    // one turn of a row
constexpr int32_t REACH = 6400;      // the farthest a point of the cross-section may lie from the axis, 4096 to the body's half width
constexpr int32_t LEVELS = 256, KICKS = 4, PAIRN = 6, STAGES = 5;
constexpr int32_t DONE = (H + 24) * 256;  // the new colours have run off the other end
// two colours at a time, the side near you and the side away: where the sheet is thin, where it is seen through itself, where it folds
static const uint32_t PAIRS[PAIRN][6] = {
    {0x3c0c00, 0xff5a18, 0xffe2b4, 0x080a3c, 0x3040e6, 0xc4d0ff},
    {0x3c001c, 0xff2864, 0xffd8cc, 0x001c26, 0x0096a0, 0xbefff0},
    {0x460f00, 0xff9614, 0xfff0be, 0x1c0432, 0x7c28dc, 0xe6c8ff},
    {0x00202c, 0x50c8ff, 0xf0ffff, 0x26002a, 0xaa1eb4, 0xffc8f0},
    {0x002416, 0x28d28c, 0xe6ffdc, 0x0c0634, 0x4c32e0, 0xd0c8ff},
    {0x461408, 0xffb478, 0xfffaeb, 0x2e0006, 0xdc1428, 0xffbeaa},
};

float windK = 0.0f, rollK = 2.0f, threadsK = 0.0f, looseK = 0.06f;  // where the Lab opens them

static int16_t SINE[1025], ENV[257], WRING[257], TONE[LEVELS];
static uint32_t NEARC[STAGES][LEVELS], FARC[STAGES][LEVELS];  // the two sides' colours by how much sheet lies over an LED, packed in tens: the old pair, three between, the new pair
static int32_t TH[H], OM[H], SET[H];          // each row's angle, its speed, and where it would like to stand from the next
static int32_t X0[NS], Z0[NS], X1[NS], Z1[NS], WT[NS], PX[NS], LEAN[NS];
static uint32_t PP[NS], SIDE[192];
static int32_t KW[KICKS], KN[KICKS], KS[KICKS];
static int32_t k1 = 0, k2 = 0, k3 = 0, k4 = 0, windS = 0, rollS = 0, filmS = 0, looseS = 0, waitT = 0;
static int32_t from = 0, to = 0, front = DONE, side = -1, more = 0, shown = -1;  // the new colours come in from one side and are this far, Q8 rows
static uint32_t rs = 1, acc = 0, t = 0;
static bool init = false, ready = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t isqrt(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 1u << 15; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static inline int32_t sinA(int32_t a) {  // 65536 to the turn
  const int32_t i = (a >> 6) & 1023;
  return SINE[i] + (((SINE[i + 1] - SINE[i]) * (a & 63)) >> 6);
}
static inline int32_t cosA(int32_t a) { return sinA(a + 16384); }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 16) % (uint32_t)m);
}
static inline int32_t turnAt(uint32_t inc) { return (int32_t)((t * inc) >> 16); }
static inline int32_t slow(uint32_t inc, int32_t ph) { return sinA((turnAt(inc) + ph) & 65535); }  // inc is 71582788 over the period in seconds
static inline uint32_t lane(uint32_t a, uint32_t b, int sh, uint32_t k) { return (((a >> sh) & 255) * (256 - k) + ((b >> sh) & 255) * k) >> 8; }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) { return (lane(a, b, 16, k) << 16) | (lane(a, b, 8, k) << 8) | lane(a, b, 0, k); }
// three colours over 0..256, packed in tens so that two of them add without a carry
static uint32_t shade(uint32_t c0, uint32_t c1, uint32_t c2, int32_t g) {
  const int32_t h = (g - 150) * 256 / 106;  // it turns pale late, only in the folds
  const uint32_t c = g < 40 ? mix(0, c0, g * 256 / 40) : g < 150 ? mix(c0, c1, (g - 40) * 256 / 110) : mix(c1, c2, (uint32_t)(h * h) >> 8);
  return (((c >> 16) & 255) << 20) | (((c >> 8) & 255) << 10) | (c & 255);
}

static void kick(int32_t where, int32_t size) {
  for (int32_t i = 0; i < KICKS; i++)
    if (!KN[i]) {
      KW[i] = where;
      KN[i] = 24;
      KS[i] = size;
      return;
    }
}
// the next two colours come in with a turn, and run through the body as fast as the turn does
static void nextPair(int32_t where, int32_t size) {
  kick(where, size);
  if (front < DONE) {
    more = where;
    return;
  }
  from = to;
  to = (to + 1 + rnd(PAIRN - 1)) % PAIRN;
  side = where;
  front = 0;
}

static void tick() {
  t++;
  // the hand on a knob moves in steps, the sheet does not
  windS += (k1 * 256 - windS) >> 5;
  rollS += (k2 * 256 - rollS) >> 5;
  filmS += (k3 * 256 - filmS) >> 4;
  looseS += (k4 * 256 - looseS) >> 4;
  const int32_t lo = looseS >> 8, wind = windS >> 8;
  // a slow wandering of how far each row would like to stand from the next
  const int32_t base = 236000 + wind * 9200, amp = 70 + ((lo + 256) >> 2), p1 = turnAt(1936000u), p2 = turnAt((uint32_t)-1223000);
  for (int32_t y = 0; y < H - 1; y++) SET[y] = base + ((sinA((y * 620 + p1) & 65535) * 3 + sinA((y * 1130 + p2) & 65535) * 2) >> 4) * amp;
  const int32_t c2 = lo < 0 ? 60 + ((-lo * 90) >> 8) : 60 - ((lo * 52) >> 8);  // the speed of a turn, squared, in rows a tick
  const int32_t spin = (9000 + ((slow(737000u, 0) * 5 + slow(1170000u, 20000) * 4) >> 3)) * 4;  // the air turns it, and thinks better of it
  int32_t d0 = 0, o0 = OM[0];
  for (int32_t y = 0; y < H; y++) {
    const int32_t d1 = y < H - 1 ? TH[y + 1] - TH[y] - SET[y] : 0, o = OM[y], o1 = y < H - 1 ? OM[y + 1] : o;
    int32_t v = o + ((d1 - d0) >> 8) * c2 + ((o1 - o - o + o0) >> 4);
    v += (spin - v) >> 8;
    d0 = d1;
    o0 = o;
    OM[y] = v;
  }
  for (int32_t i = 0; i < KICKS; i++) {
    if (!KN[i]) continue;
    const int32_t n = KN[i]--, push = (KS[i] * (n > 12 ? 25 - n : n)) >> 3, w = KW[i], ya = w < 0 ? 0 : w > 0 ? H - 14 : 57;
    for (int32_t y = ya; y < ya + 14; y++) OM[y] += push;
  }
  for (int32_t y = 0; y < H; y++) TH[y] += OM[y];
  if (iabs(TH[64]) > TURN * 4) {
    const int32_t back = TH[64] > 0 ? TURN * 4 : -TURN * 4;
    for (int32_t y = 0; y < H; y++) TH[y] -= back;
  }
  if (--waitT <= 0) {
    waitT = 540 + rnd(900);
    const int32_t where = rnd(2) ? 1 : -1, way = rnd(4) ? 1 : -1, size = way * (12000 + rnd(18000));
    if (rnd(4)) kick(where, size);
    else nextPair(where, size);
  }
  if (front < DONE) front += isqrt((uint32_t)(c2 * 256));
  if (more && front >= DONE) {
    const int32_t where = more;
    more = 0;
    nextPair(where, 0);
  }
}

// one end of the sheet's cross-section, seen along its axis; returns how far it reaches
static int32_t section(int32_t* X, int32_t* Z, int32_t end) {
  const int32_t roll = rollS >> 8;  // Q8 of 0..4
  const int32_t w = 256 + ((slow(end ? 1301000u : 1789000u, end * 21000) * 90) >> 14);
  const int32_t base = roll < 512 ? 110 + ((roll * 460) >> 9) : 570 + (((roll - 512) * 980) >> 9);  // 1024 to the turn
  const int32_t arc = ((base * w) >> 8) * 64, half = arc >> 1, cap = half < 16384 ? sinA(half) : 16384;
  // the same sheet rolled tighter stands thinner
  const int32_t slim = arc < 36000 ? 4096 : 4096 * 256 / (256 + (((arc - 36000) * 3) >> 10)), gain = 16384 * slim / cap, inn = clip((arc - 36000) >> 5, 0, 1100);  // the inner edge comes in as the roll closes
  const int32_t q1 = turnAt(1025000u) + end * 9000, q2 = turnAt(3532000u) + end * 22000;
  int32_t mx = 0, mz = 0;
  for (int32_t i = 0; i < NS; i++) {
    const int32_t u = i * 2 - (NS - 1), a = half * u / (NS - 1);
    int32_t r = 1024 - ((inn * (u + NS)) >> 9);
    r += (sinA((u * 96 + q1) & 65535) * 260 + sinA((u * 294 + q2) & 65535) * 110) >> 14;
    const int32_t g = (r * gain) >> 10;
    X[i] = (sinA(a & 65535) * g) >> 14;
    Z[i] = (cosA(a & 65535) * g) >> 14;
    mx += X[i];
    mz += Z[i];
  }
  mx /= NS;
  mz /= NS;
  int32_t far = 0;
  for (int32_t i = 0; i < NS; i++) {
    X[i] -= mx;
    Z[i] -= mz;
    const int32_t d = X[i] * X[i] + Z[i] * Z[i];
    if (d > far) far = d;
  }
  far = isqrt((uint32_t)far) + 1;
  if (far <= REACH) return far;
  for (int32_t i = 0; i < NS; i++) {
    X[i] = X[i] * REACH / far;
    Z[i] = Z[i] * REACH / far;
  }
  return REACH;
}

void setup() {
  for (int32_t a = 0; a <= 1024; a++) {  // Bhaskara's sine, 1024 to the turn, Q14
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a == 1024 ? 0 : a < 512 ? v : -v);
  }
  for (int32_t i = 0; i <= 256; i++) {  // the half width along the body, from the middle to a tip, Q8
    const int32_t a = (i * i) >> 8, r = isqrt((uint32_t)(65536 - ((a * i * 3 + a * a) >> 2)));
    ENV[i] = (int16_t)((r + ((r * r) >> 8)) >> 1);
    // how much of its width a row keeps by how hard it is wrung: 256 is an eighth of a turn from one row to the next
    WRING[i] = (int16_t)(65536 / isqrt((uint32_t)(65536 + i * i * 26)));
  }
  for (int32_t i = 0, e = 65536; i < LEVELS; i++) {  // how full an LED is by how much sheet lies over it
    TONE[i] = (int16_t)(256 - (e >> 8));
    e -= e / 37;
  }
  for (int32_t i = 0; i < 192; i++) {  // how a point's light is shared by its depth: the side near you in the top half, the side away in the bottom one
    const int32_t d = clip((i - 64) * 4, 0, 256), n = (d * d * (768 - 2 * d)) >> 18;
    SIDE[i] = ((uint32_t)n << 16) | (uint32_t)(64 - n);
  }
  ready = true;
}

static inline int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }

void update(float dt, const InputFrame& input) {
  if (!ready) return;
  PFParams::apply(input, 0, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rollK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &threadsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &looseK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(windK, -256, 256);
  k2 = knob256(rollK, 0, 1024);
  k3 = knob256(threadsK, -256, 256);
  k4 = knob256(looseK, -256, 256);
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    t = (uint32_t)rnd(65536) * 16;
    windS = k1 * 256;
    rollS = k2 * 256;
    filmS = k3 * 256;
    looseS = k4 * 256;
    to = from = rnd(PAIRN);
    waitT = 300;
    for (int32_t y = 1; y < H; y++) TH[y] = TH[y - 1] + 236000 + k1 * 9200;
    for (int32_t i = 0; i < 240; i++) tick();
  }
  if (input.btnPressed[0]) kick(-1, 52000);
  if (input.btnPressed[1]) kick(1, 52000);
  if (input.btnPressed[2]) kick(0, 52000);
  if (input.btnPressed[3]) nextPair(-1, 40000);
  acc += (uint32_t)clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// setFrame() has cleared the panel, so an LED with no sheet over it is left alone
static inline void row(int32_t y, const uint32_t* L, uint32_t lit, int32_t xa, int32_t xb) {
  const int32_t stage = clip(((front >> 8) - (side < 0 ? y : H - 1 - y)) >> 2, 0, STAGES - 1);
  const uint32_t *nc = NEARC[stage], *fc = FARC[stage];
  for (int32_t x = xa; x < xb; x++) {
    const uint32_t v = L[x];
    if (!v) continue;
    const uint32_t a = ((v >> 16) * lit) >> 14, b = ((v & 65535) * lit) >> 14, c = nc[a > 255 ? 255 : a] + fc[b > 255 ? 255 : b], r = c >> 20, g = (c >> 10) & 1023, u = c & 1023;
    PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(u > 255 ? 255 : u));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    PFCanvas::present();
    return;
  }
  if (shown != from * PAIRN + to) {
    shown = from * PAIRN + to;
    for (int32_t k = 0; k < STAGES; k++) {
      uint32_t c[6];
      for (int32_t i = 0; i < 6; i++) c[i] = mix(PAIRS[from][i], PAIRS[to][i], (uint32_t)k * 64);
      for (int32_t i = 0; i < LEVELS; i++) {
        NEARC[k][i] = shade(c[0], c[1], c[2], TONE[i]);
        FARC[k][i] = shade(c[3], c[4], c[5], TONE[i]);
      }
    }
  }
  const int32_t e0 = section(X0, Z0, 0), e1 = section(X1, Z1, 1);
  for (int32_t i = 0; i < NS; i++) {
    X1[i] -= X0[i];
    Z1[i] -= Z0[i];
  }
  // light along the width: a film and threads in it, and the two edges fade out
  const int32_t film = filmS >> 8, k = film < 0 ? ((film + 256) * 150) >> 8 : 150 + ((film * 362) >> 8);  // 0..512
  const int32_t core = clip((rollS >> 8) - 512, 0, 512) * 3;  // rolled past half, its outside keeps to the near colour and its core to the far one
  for (int32_t i = 0; i < NS; i++) {
    LEAN[i] = 96 + ((core * (NS - 1 - i * 2)) >> 13);
    const int32_t m = i % 10, d = iabs(m * 2 - 9), th1 = d < 2 ? 256 : d < 4 ? 120 : 0;  // ten samples to a thread
    const int32_t e = i < NS - 1 - i ? i : NS - 1 - i, edge = e < 10 ? e * 24 + 24 : 256;
    WT[i] = (((125 * (512 - k) + ((th1 * 5) >> 1) * k) >> 9) * edge) >> 11;
  }
  const int32_t len = 14600 + ((slow(1590000u, 5000) * 900) >> 14), cy = 16384 + ((slow(1021000u, 40000) * 900) >> 14), perLen = 16777216 / len;
  const int32_t w1 = turnAt(1490000u), w2 = turnAt(2017000u), w3 = turnAt(1193000u), w4 = turnAt(811000u);
  int32_t last = 0, wasA = 0, wasB = 0;
  // every other row is worked out, and the row between lies halfway from the one before it
  for (int32_t y = 1; y < H; y += 2) {
    const int32_t v = (iabs(y * 256 + 128 - cy) * perLen) >> 16, was = last;
    int32_t R = 0;
    last = 0;
    if (v < 256) {
      const int32_t tw = iabs(TH[y < H - 1 ? y + 1 : y] - TH[y - 1]) >> 16, keep = WRING[tw > 256 ? 256 : tw];
      R = 5000 + ((sinA((y * 300 + w1) & 65535) * 1000 + sinA((y * 560 - w2) & 65535) * 560) >> 14);
      R = (((R * keep) >> 8) * ENV[v]) >> 8;
      last = 50 + R * 270 / 6200;
      if (v > 224) last = (last * (256 - v)) >> 5;  // the tips fade, so they can grow and shrink without a step
    }
    int32_t reach = ((e0 + (((e1 - e0) * y) >> 7)) * R) >> 12;
    if (reach > 7800) {
      R = R * 7800 / reach;
      reach = 7808;
    }
    if (!(was | last)) continue;
    // the body sways, by less where it is wide, so it never meets the panel's two sides
    const int32_t sway = (sinA((y * 210 + w3) & 65535) * 2100 + sinA((y * 430 - w4) & 65535) * 1100) >> 14, cx = 8064 + ((sway * (7900 - reach)) >> 12);
    const int32_t a = (TH[y] >> 10) & 65535, co = cosA(a), si = sinA(a), cR = (co * R) >> 14, sR = (si * R) >> 14, c8 = co >> 6, s8 = si >> 6;
    uint32_t A[W + 1], B[W + 1];
    for (int32_t x = 0; x <= W; x++) A[x] = B[x] = 0;
    for (int32_t i = 0; i < NS; i++) {
      const int32_t X = X0[i] + ((X1[i] * y) >> 7), Z = Z0[i] + ((Z1[i] * y) >> 7), x1 = cx + ((X * cR + Z * sR) >> 12);
      const uint32_t p1 = (((uint32_t)WT[i] * SIDE[((Z * c8 - X * s8) >> 15) + LEAN[i]]) >> 6) & 0xff00ffu;
      const int32_t x0 = (PX[i] + x1) >> 1;
      const uint32_t p0 = ((PP[i] + p1) >> 1) & 0xff00ffu;
      PX[i] = x1;
      PP[i] = p1;
      const uint32_t i0 = (uint32_t)(x0 >> 8), i1 = (uint32_t)(x1 >> 8);
      const uint32_t q0 = p0 * ((uint32_t)(x0 & 255) >> 4), q1 = p1 * ((uint32_t)(x1 & 255) >> 4);
      A[i0] += (p0 << 4) - q0;
      A[i0 + 1] += q0;
      B[i1] += (p1 << 4) - q1;
      B[i1 + 1] += q1;
    }
    // only the LEDs the sheet reaches
    const int32_t xa = (cx - reach - 8) >> 8, xb = ((cx + reach + 8) >> 8) + 2;
    if (was) row(y - 1, A, (uint32_t)(was + last) >> 1, wasA < xa ? wasA : xa, wasB > xb ? wasB : xb);
    row(y, B, (uint32_t)last, xa, xb);
    wasA = xa;
    wasB = xb;
  }
  PFCanvas::present();
}
}  // namespace StillTurning
