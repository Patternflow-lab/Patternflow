// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Losing Ground
// Author:  patternflow-lab
// Lineage: motion without movement (William Freeman, Edward Adelson and David Heeger, 1991), reversed phi (Stuart Anstis, 1970)
// Twin:    incoming/pattern-study/patterns/losing-ground.js (the JavaScript is the source of truth)
// Round:   674
//
// The device's copy of Losing Ground, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. The bed moves all in one piece, so it is kept as eight films an eighth of an LED apart, and
// a frame shows the film that is nearest, rolled to its place. What each LED of a film holds is whose it is, how much of it
// is rim and how far along in its round the light is there; a frame adds the time, reads two colours and mixes them. Only
// the rows that come in, the rows of a bloom that opens or folds and six rows a tick by turns are worked out again. That
// is two table reads for the angle, three for each line near enough, and one for the way the light goes. setup() takes
// 290 KB from the heap, 256 of it for the films. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LosingGround {
const char* NAME = "Losing Ground";
const char* const KNOB_LABELS[4] = {"Going", "Blooms", "Quarrel", "Truth"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t MOST = 80;     // blooms
constexpr int32_t BINS = 128;    // steps round one petal
constexpr int32_t FILMS = 8;     // pictures of the bed kept, an eighth of an LED apart
constexpr int32_t KINDS_N = 17, PETALS = 12, LIGHTS_N = 6, PLACES_N = 6, GROUND = MOST * 48;
// how a bloom's outline runs: 0 soft, 1 round petals, 2 points, 3 square teeth; how many of them; how deep, 256 for not at all
static const uint8_t KINDS[KINDS_N][3] = {
    {1, 5, 150}, {1, 6, 165}, {1, 8, 185}, {2, 5, 130}, {0, 5, 160}, {0, 7, 180}, {3, 8, 195}, {1, 11, 205}, {0, 3, 190}, {0, 4, 185}, {2, 8, 170}, {3, 6, 180},
    {0, 3, 214}, {0, 4, 222}, {0, 5, 224}, {1, 5, 205},  // these four are for hearts, and with the last for the smallest
    {0, 5, 180},
};
// the light in a rim, a quarter of its round apart: brightest, falling, darkest, rising
static const uint32_t LIGHTS[LIGHTS_N][4] = {
    {0xfffae1, 0xff2878, 0x0a0228, 0x00aaff},
    {0xfff0a0, 0xff6a10, 0x18021c, 0x8a3cff},
    {0xe6fff0, 0x00c896, 0x04102c, 0xff3c96},
    {0xffe6fa, 0xb43cff, 0x0c0420, 0xff8c1e},
    {0xf0ffff, 0x1e8cff, 0x140018, 0xff3246},
    {0xfffff0, 0xffb400, 0x061418, 0x00c8c8},
};
// what the garden passes through: the ground, four colours of petals, two for a heart, and two lights
static const uint32_t PLACES[PLACES_N][9] = {
    {0x1a0a5a, 0xff9600, 0xff4632, 0x7a3cff, 0x00be82, 0xffebbe, 0xffc828, 0, 1},
    {0x00405e, 0xffc832, 0xff5a96, 0x00a0dc, 0xf0f0d2, 0xff3c50, 0x6e28be, 0, 4},
    {0x5a0a46, 0x00b4b4, 0xffaa1e, 0xff3c78, 0x5a50ff, 0xfff0c8, 0x28e6b4, 2, 5},
    {0x0a4632, 0xff6e96, 0xffdc46, 0xe63228, 0x3cb4ff, 0x46145a, 0xfff5dc, 1, 3},
    {0x6e1e0a, 0x1ec8dc, 0xffd250, 0xff5082, 0x2850c8, 0xfff0d2, 0x500a3c, 5, 0},
    {0x0a1e6e, 0xff5a28, 0xb4e632, 0xff82c8, 0x00c8b4, 0xffe67a, 0xf03c5a, 4, 2},
};
constexpr int32_t HIGH_ = 110 * 256;  // from one place to the next
static const int32_t LEAST[5] = {7800, 5600, 3700, 2300, 1500}, WIDEST[5] = {9200, 7400, 6000, 3900, 2500};  // how big they grow, 256ths of an LED

struct Bloom {
  int32_t x, y, full, open, rot, ph, pace, turn;
  uint8_t a, b, c, own, light, old;
  int8_t spin;
  bool on;
};
struct Rim {  // one step round one petal: how far out it is, Q12 of the bloom, how squarely it faces out, Q8, and how far it is turned from that, 1024 to the turn
  int16_t out, square, turned;
};

float goingK = 0.0f, bloomsK = 2.0f, quarrelK = 0.0f, truthK = 0.06f;  // where the Lab opens them

static uint32_t *map = nullptr, *tint = nullptr, *RIM = nullptr;  // each LED: whose, how much rim, how far along in its round, which colour; the colours; the lights
static Rim* RIMS = nullptr;
static int16_t SINE[1024], SIN8[1024], ATAN[513], SEC[513];
static int32_t REC[704];
static uint16_t CIRC[65];
static int16_t TURN[256];
static uint8_t ENV[96], good[H];  // which of the films are right on each row, a bit for each
static Bloom B[MOST];
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, kb = 512, alt = 0, all = 0, slip = 0, beat = 0, fill = 0, next = 900, turn = 240, one = -1, fold = 0;
static int32_t wc = 256, wp = 0, ws = 0, pos = 0, film = -1, scan = 0, roll = 0, d1 = 0, d3 = 0;
static bool init = false, stirred = false;

static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t a, int32_t lo, int32_t hi) { return a < lo ? lo : a > hi ? hi : a; }
static int32_t knob256(float a) { return clip(PFMath::ifloor(a * 256.0f), -256, 256); }
static int32_t rnd(int32_t n) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * (uint32_t)n) >> 16);
}
static int32_t isqrt(int32_t a) {
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= a) r += b;
  return r;
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >> 8) & 0xff00);
}
static inline int32_t ease(int32_t k) { return (k * k * (768 - 2 * k)) >> 16; }  // 0 to 256
static int32_t wrap(int32_t v) {
  constexpr int32_t m = HIGH_ * PLACES_N;
  v %= m;
  return v < 0 ? v + m : v;
}
static int32_t place(int32_t y) { return clip(wrap(alt - y) / HIGH_, 0, PLACES_N - 1); }
static int32_t apart(uint32_t a, uint32_t b) {
  return iabs((int32_t)(a >> 16) - (int32_t)(b >> 16)) + iabs((int32_t)((a >> 8) & 255) - (int32_t)((b >> 8) & 255)) + iabs((int32_t)(a & 255) - (int32_t)(b & 255));
}

void setup() {
  if (map) return;
  uint8_t* m = (uint8_t*)PFMem::alloc((N * FILMS + GROUND + H + LIGHTS_N * 256) * 4 + KINDS_N * BINS * sizeof(Rim));
  if (!m) return;
  tint = (uint32_t*)m + N * FILMS;
  RIM = tint + GROUND + H;
  RIMS = (Rim*)(RIM + LIGHTS_N * 256);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
    SIN8[a] = SINE[a] >> 6;
  }
  // by the short side over the long, 512 for as long: the angle, 4096 to the turn, and how much longer the slant is, Q14
  for (int32_t i = 0, a = 0; i <= 512; i++) {
    while (a < 512 && SINE[(a >> 2) & 1023] * 512 < SINE[((a >> 2) + 256) & 1023] * i) a++;
    ATAN[i] = (int16_t)a;
    SEC[i] = (int16_t)isqrt((262144 + i * i) * 1024);
  }
  for (int32_t k = 0; k < KINDS_N; k++) {
    const int32_t type = KINDS[k][0], petals = KINDS[k][1], deep = KINDS[k][2];
    int32_t V[BINS];
    for (int32_t i = 0; i < BINS; i++) {
      const int32_t c = SINE[(i * 8 + 256) & 1023], h = iabs(SINE[(i * 4 + 256) & 1023]);  // one at the tip of a petal
      const int32_t f = type == 0 ? (c + 16384) >> 3 : type == 1 ? isqrt(h * 1024) : type == 2 ? iabs(i - 64) * 64 : clip(2048 + (c >> 2), 0, 4096);
      V[i] = deep * 16 + ((f * (256 - deep)) >> 8);
    }
    auto at = [&V](int32_t j) { return (V[(j - 2) & 127] + V[(j - 1) & 127] + V[j & 127] * 2 + V[(j + 1) & 127] + V[(j + 2) & 127]) / 6; };
    for (int32_t i = 0; i < BINS; i++) {
      const int32_t v = at(i), slope = clip(petals * (at(i + 3) - at(i - 3)) * 870 / v, -900, 900), g = imax(65536 / isqrt(65536 + slope * slope), 200);  // or a rim would leak along the valley between two petals
      const int32_t s = iabs(slope), off = (s <= 256 ? ATAN[s * 2] : 1024 - ATAN[131072 / s]) >> 2;
      RIMS[k * BINS + i] = {(int16_t)v, (int16_t)g, (int16_t)(slope < 0 ? off : -off)};
    }
  }
  for (int32_t i = 0; i < 704; i++) REC[i] = 2097152 / (i * 16 + 15);
  for (int32_t i = 0; i <= 64; i++) CIRC[i] = (uint16_t)isqrt(65536 - i * i * 16);
  // how much of an LED is rim, by how far it is from the line, 32 to a rim's width
  for (int32_t i = 0; i < 84; i++) {
    const int32_t q = 256 - i * i * 256 / (84 * 84);
    ENV[i] = (uint8_t)(imin((((q * q * q) >> 16) * 345) >> 8, 255) >> 3);
  }
  for (int32_t j = 0; j < LIGHTS_N; j++)
    for (int32_t i = 0; i < 256; i++) RIM[j * 256 + i] = mix(LIGHTS[j][i >> 6], LIGHTS[j][((i >> 6) + 1) & 3], ease((i & 63) * 4));
  map = (uint32_t*)m;
}

// a bloom's colours, sixteen steps from its middle out
static void paint(int32_t i) {
  Bloom& b = B[i];
  const uint32_t* P = PLACES[place(b.y)];
  const int32_t u = rnd(4), v = (u + 1 + rnd(3)) & 3;
  const uint32_t T[3] = {P[1 + u], P[1 + v], P[5 + rnd(2)]};
  auto off = [&T](uint32_t l) { return apart(T[0], LIGHTS[l][1]) + apart(T[0], LIGHTS[l][3]); };
  const int32_t o1 = off(P[7]) + rnd(200), o2 = off(P[8]) + rnd(200);
  b.light = (uint8_t)(o1 > o2 ? P[7] : P[8]);
  uint32_t* C = tint + i * 48;
  for (int32_t p = 0; p < 2; p++) {
    const uint32_t lo = mix(P[0], T[p], 130), hi = mix(T[p], 0xffffff, 30);
    for (int32_t j = 0; j < 16; j++) C[p * 16 + j] = mix(lo, hi, j * 17);
  }
  const uint32_t mid = mix(T[2], 0xffffff, 120);
  for (int32_t j = 0; j < 16; j++) C[32 + j] = mix(mid, T[2], imin(j * 40, 256));  // a heart is lightest in its middle
}
static void dress(int32_t i) {
  Bloom& b = B[i];
  b.a = (uint8_t)(b.full > 2350 ? rnd(PETALS) : PETALS + rnd(5));
  b.b = (uint8_t)(b.full > 6400 ? rnd(PETALS) : PETALS + rnd(4));
  b.c = (uint8_t)(PETALS + rnd(4));
  b.rot = rnd(4096);
  b.ph = rnd(65536);
  b.pace = 232 + rnd(48);
  paint(i);
}
static int32_t size(const int32_t* T) {
  const int32_t j = imin(kb >> 8, 3), f = kb - j * 256;
  return (T[j] * (256 - f) + T[j + 1] * f) >> 8;
}
static void put(int32_t x, int32_t y, int32_t r) {
  for (int32_t i = 0; i < MOST; i++) {
    Bloom& b = B[i];
    if (b.on) continue;
    b.on = true, b.old = 0, b.x = x, b.y = y, b.full = r, b.open = 0;
    int32_t near = 1 << 30, own = 0;
    for (int32_t j = 0; j < MOST; j++) {
      Bloom& q = B[j];
      if (!q.on || j == i) continue;
      if (q.old) {  // one of the last bed makes room
        const int32_t dx = (q.x - x) >> 4, dy = (q.y - y) >> 4, m = (q.full + r) >> 4;
        if (iabs(dx) < m && iabs(dy) < m && dx * dx + dy * dy < m * m) q.old = 2;
        continue;
      }
      const int32_t d = iabs(q.x - x) + iabs(q.y - y) - q.full;
      if (d < near) near = d, own = q.own ^ 1;
    }
    b.own = (uint8_t)own;
    b.turn = ((wrap(alt - y) & 16383) / 64) ^ 255;  // when the light would get to it, if they passed it on
    dress(i);
    return;
  }
  for (Bloom& b : B)
    if (b.old) b.old = 2;  // no more can be kept: what is left of the last bed folds
}
// the next one off the top (up is 1) or off the foot (-1) of the panel, let down on the ones there until it touches
static bool sow(int32_t up, int32_t tries) {
  const int32_t lo = size(LEAST), hi = size(WIDEST);
  int32_t by = -(1 << 30), bx = 0, br = 0;
  for (int32_t k = 0; k < tries; k++) {
    const int32_t r = lo + rnd(hi - lo), x = rnd(72 * 256) - 4 * 256;
    int32_t y = (H + 20) * 256;  // measured in from the side they come from
    for (const Bloom& q : B) {
      if (!q.on || q.old) continue;
      const int32_t d = iabs(q.x - x) >> 4, m = (r + q.full + 60) >> 4;
      if (d < m) y = imin(y, (up > 0 ? q.y : H * 256 - q.y) - isqrt(m * m - d * d) * 16);
    }
    if (y + (r >> 2) > by) by = y + (r >> 2), bx = x, br = r;
  }
  by -= br >> 2;
  if (by < -(hi + 5000)) return false;
  put(bx, up > 0 ? by : H * 256 - by, br);
  return true;
}
// and a small one where there is room between
static bool seed(int32_t y0, int32_t y1) {
  const int32_t x = rnd(W * 256), y = y0 + rnd(y1 - y0);
  int32_t room = imax(size(LEAST) >> 1, 1900);
  for (const Bloom& q : B) {
    if (!q.on || q.old) continue;
    const int32_t dx = (q.x - x) >> 4, dy = (q.y - y) >> 4, m = (q.full + 1150) >> 4;
    if (iabs(dx) > 420 || iabs(dy) > 420) {
      if (iabs(dx) - (q.full >> 4) < 130 && iabs(dy) - (q.full >> 4) < 130) return false;
      continue;
    }
    if (dx * dx + dy * dy < m * m) return false;
    room = imin(room, isqrt(dx * dx + dy * dy) * 16 - q.full);
  }
  put(x, y, room);
  return true;
}
static void pip(int32_t y0, int32_t y1) {
  for (int32_t k = 0; k < 3; k++)
    if (seed(y0, y1)) return;
}
static void plant() {
  kb = k2;
  for (int32_t k = 0; k < MOST - 8 && sow(1, 24); k++) {}
  for (int32_t k = 0; k < 160; k++) pip(-20 * 256, (H + 10) * 256);
}
static inline int32_t odd(const Bloom& b) { return b.own && k3 > 0 ? k3 * 2 : 0; }  // those who disagree have turned off the way the others go
// where a bloom opens or folds no film is right any more
static void stir(Bloom& b, int32_t open) {
  const int32_t r = ((b.full * imax(open, b.open)) >> 8) + 2200, y1 = imin((b.y + r) >> 8, H - 1);
  b.open = open;
  for (int32_t y = imax((b.y - r) >> 8, 0); y <= y1; y++) good[(y - (pos >> 8)) & 127] = 0, stirred = true;
}
static void tick() {
  // now and then the light stands still in every rim, and then it shows that they are slipping
  beat++;
  if (beat > next) beat = 0, next = 1500 + rnd(1500);
  const int32_t hold = beat < 150 ? 256 - ease(clip(iabs(beat - 75) * 8 - 340, 0, 256)) : 0;
  const int32_t truth = k4 < 0 ? -256 + k4 * 8 : -256 + k4 * 9;  // 256ths of an LED a second
  const int32_t v = truth + clip(truth, -256, 256) * hold / 90;
  slip += v;
  const int32_t step = slip / 60;
  slip -= step * 60;
  alt = wrap(alt - step);
  // the films roll with the bed, and the row that comes in is new to all of them
  const int32_t was = pos >> 8;
  pos = (pos - step) & (H * 256 - 1);
  const bool rolled = pos >> 8 != was;
  if (rolled) good[(step < 0 ? -(pos >> 8) : H - 1 - (pos >> 8)) & 127] = 0;
  for (int32_t i = 0; i < 6 && film >= 0; i++) good[roll] &= ~(1 << film), roll = (roll + 1) & 127;  // and in time each row is looked at again
  // where they seem to be going
  const int32_t g = clip(k1 + ((SINE[(t >> 2) & 1023] * 13) >> 14) + ((SINE[((t * 5) >> 5) & 1023] * 13) >> 14), -256, 256) * 2, a = iabs(g), sg = g < 0 ? -1 : 1;
  wc = imax(256 - a, 0);
  wp = sg * (a < 256 ? a : 512 - a);
  ws = sg * imax(a - 256, 0);
  const int32_t run = (1420 * (256 - hold)) >> 8;
  all = (all + run) & 65535;
  for (int32_t i = 0; i < MOST; i++) {
    Bloom& b = B[i];
    if (!b.on) continue;
    b.y -= step;
    if (b.y - b.full > (truth < 0 ? H + 8 : H + 40) * 256 || b.y + b.full < (truth < 0 ? -40 : -8) * 256) {
      b.on = false;
      if (one == i) one = -1;
      continue;
    }
    if (b.old > 1) {
      stir(b, imax(b.open - 24, 0));
      if (!b.open) {
        b.on = false;
        continue;
      }
    } else if (one != i && b.open < 256) {
      stir(b, imin(b.open + 8, 256));
    }
    b.ph = (b.ph + ((run * b.pace) >> 8)) & 65535;
    // those who go round enough have the light run round them: one after another as the knob turns
    const int32_t o = odd(b), round = (wp * SIN8[(o + 256) & 1023] + ws * SIN8[o]) >> 8, spin = iabs(round) > 96 + (b.pace - 232) * 2 ? (round < 0 ? -1 : 1) : 0;
    if (spin != b.spin) b.spin = (int8_t)spin, stir(b, b.open);
  }
  // one of them folds and opens as another
  if (one >= 0) {
    fold++;
    if (fold == 40) dress(one);
    stir(B[one], fold < 40 ? 256 - ease(fold * 256 / 40) : ease((fold - 40) * 256 / 50));
    if (fold >= 90) one = -1;
  } else if (--turn <= 0 && beat > 150 && beat < next - 90) {  // but not while the light stands still
    turn = 100 + rnd(160);
    const int32_t i = rnd(MOST);
    if (B[i].on && B[i].open == 256) one = i, fold = 0;
  }
  const int32_t up = truth < 0 ? 1 : -1;
  if (kb != k2) {  // the bed is dug over from the far side on: these fold as others open
    kb = k2;
    one = -1;
    fill = 1;
    for (Bloom& b : B)
      if (!b.old) b.old = 1;
  }
  if (fill == 1) {
    if (!sow(up, 10)) {
      fill = 2;
      for (Bloom& b : B)
        if (b.old) b.old = 2;
    }
  } else if (fill) {
    pip(0, H * 256);
    fill = fill < 50 ? fill + 1 : 0;
  } else {
    if ((t & 7) == 0) sow(up, 10);
    if (rolled) {  // where no more of the big ones will come
      if (truth < 0) pip(-16 * 256, -8 * 256);
      else pip((H + 8) * 256, (H + 16) * 256);
    }
  }
  t++;
}
// some of the rows again: whose each LED is, how much of it is rim, and how far along in its round the light is there
struct Look {  // a bloom as it looks now
  int32_t i, x, y, r, wide, halo, hh, ih, rr, iw, ir, parts, rb, rc, odd, ma, mb, mc, ra, spin, inner, middle, outer;
  const Rim *RA, *RB, *RC;
};
// how one of them looks along a row, from x to x1, all of it left of its middle or all of it right
template <int32_t LINES>
static void look(uint32_t* M, const Look& k, int32_t x, int32_t x1, int32_t dy, int32_t bare) {
  const int32_t ay = iabs(dy), base = k.i * 48, tag = (int32_t)((uint32_t)k.i << 25);
  const int32_t r = k.r, ma = k.ma, ra = k.ra, iw = k.iw, ir = k.ir, odd = k.odd, spin = k.spin, c = wc;
  const int32_t inner = k.inner, middle = k.middle, outer = k.outer;
  const Rim* RA = k.RA;
  int32_t dx = x * 256 + 128 - k.x;
  // the angle, 4096 to the turn, from what it is in the first quarter
  const int32_t way = (dx < 0) == (dy < 0) ? 1 : -1, turn0 = dx < 0 ? 2048 : dy < 0 ? 4096 : 0;
  for (; x < x1; x++, dx += 256) {
    // how far from its middle, and round it
    const int32_t ax = iabs(dx);
    int32_t far, a;
    if (ax < ay) {
      const int32_t e = (ax * REC[ay >> 4]) >> 12;
      far = (ay * SEC[e]) >> 14, a = 1024 - ATAN[e];
    } else {
      const int32_t e = (ay * REC[ax >> 4]) >> 12;
      far = (ax * SEC[e]) >> 14, a = ATAN[e];
    }
    a = a * way + turn0;
    // the nearest of its lines, of those that can be near
    const Rim* u;
    int32_t d, shade = base;
    if (LINES == 1 || far > inner) {
      u = RA + (((a * ma + ra) >> 5) & 127);
      d = ((far - ((r * u->out) >> 12)) * u->square) >> 8;
      if (d >= 0) shade = bare;
    } else {
      u = RA, d = -(1 << 20);
    }
    if (LINES > 1 && far < middle) {
      const Rim* v = k.RB + (((a * k.mb + ra * 3) >> 5) & 127);
      const int32_t e = ((far - ((k.rb * v->out) >> 12)) * v->square) >> 8;
      if (e < 0) shade = base + (LINES > 2 ? 16 : 32);
      if (iabs(e) < iabs(d)) d = e, u = v;
      if (LINES > 2 && far < outer) {
        const Rim* w = k.RC + (((a * k.mc + ra * 5) >> 5) & 127);
        const int32_t g = ((far - ((k.rc * w->out) >> 12)) * w->square) >> 8;
        if (g < 0) shade = base + 32;
        if (iabs(g) < iabs(d)) d = g, u = w;
      }
    }
    if (shade != bare) shade += imin((far * ir) >> 16, 15);
    const int32_t e = (d * iw) >> 8, n = ENV[imin(iabs(e) >> 3, 95)];
    if (n) {
      const int32_t face = u->turned - odd, go = spin ? 120 : clip(TURN[(face >> 2) & 255] - ((c * SIN8[((a >> 2) + face) & 1023]) >> 8), -170, 170);  // how far it goes the way it faces; round and round it is a spiral
      shade |= tag | (n << 20) | ((e * go * -6 - a * spin) & 0xff000);
    }
    M[x] = (uint32_t)shade;
  }
}
static Look K[MOST];
static int32_t looks = 0;
// up to `most` rows of a film that are not right, looked at again; how many are left of `most`
static int32_t survey(int32_t f, int32_t most) {
  static int32_t pow[W];
  static uint8_t who[W + 1], near[MOST];  // whose each LED is, and one more for the end
  who[W] = 254;
  const int32_t top = pos >> 8, lag = (pos & 255) - f * 32;
  int32_t m = 0, band = -1;
  for (int32_t j = 0; j < H && most > 0; j++) {
    const int32_t y = scan;
    scan = (scan + 1) & 127;
    const int32_t row = (y - top) & 127;
    if (good[row] >> f & 1) continue;
    good[row] |= 1 << f;
    most--;
    const int32_t yy = y * 256 + 128 + lag, bare = GROUND + row;
    uint32_t* M = map + f * N + row * W;
    // the ground
    const int32_t up = wrap(alt + 128 - yy), at = up / HIGH_;
    tint[bare] = mix(PLACES[at][0], PLACES[(at + 1) % PLACES_N][0], ease(((up - at * HIGH_) >> 3) / 14));
    // whose
    for (int32_t x = 0; x < W; x++) pow[x] = 1 << 30, who[x] = 255;
    if ((y >> 4) != band) {  // the ones that reach into these sixteen rows
      band = y >> 4, m = 0;
      for (int32_t i = 0; i < looks; i++)
        if (K[i].y + K[i].halo > band * 4096 - 256 && K[i].y - K[i].halo < band * 4096 + 4352) near[m++] = (uint8_t)i;
    }
    for (int32_t q0 = 0; q0 < m; q0++) {
      const int32_t i = near[q0];
      const Look& k = K[i];
      const int32_t dy = yy - k.y;
      if (iabs(dy) >= k.halo) continue;
      const int32_t dd = dy >> 4, half = (k.hh * CIRC[imin((iabs(dd) * k.ih) >> 12, 64)]) >> 4;
      const int32_t x0 = imax((k.x - half + 127) >> 8, 0), x1 = imin((k.x + half + 128) >> 8, W), dx = (x0 * 256 + 128 - k.x) >> 4;
      int32_t q = dx * dx + dd * dd - k.rr, dq = dx * 32 + 256;
      for (int32_t x = x0; x < x1; x++, q += dq, dq += 512)
        if (q < pow[x]) pow[x] = q, who[x] = (uint8_t)i;
    }
    // and how it looks there
    for (int32_t x = 0; x < W;) {
      const int32_t own = who[x];
      if (own == 255) {
        M[x++] = (uint32_t)bare;
        continue;
      }
      const Look& k = K[own];
      while (who[x] == own) {
        const int32_t x0 = x, side = x * 256 + 128 < k.x ? imin((k.x + 127) >> 8, W) : W;
        while (x < side && who[x] == own) x++;
        if (k.parts > 2) look<3>(M, k, x0, x, yy - k.y, bare);
        else if (k.parts > 1) look<2>(M, k, x0, x, yy - k.y, bare);
        else look<1>(M, k, x0, x, yy - k.y, bare);
      }
    }
  }
  return most;
}
// which film to show, and what of the films there is time to put right
static void develop() {
  for (int32_t i = 0; i < 256; i++) TURN[i] = (int16_t)((ws * SIN8[(i * 4 + 256) & 1023] + wp * SIN8[i * 4]) >> 8);
  looks = 0;
  for (int32_t i = 0; i < MOST; i++) {
    const Bloom& b = B[i];
    const int32_t r = (b.full * b.open) >> 8;
    if (!b.on || r < 200) continue;
    Look& k = K[looks];
    k.wide = clip(r / 11, 300, 720), k.halo = r + ((k.wide * 5) >> 1);
    if (b.y + k.halo < -256 || b.y - k.halo > H * 256 + 256) continue;
    looks++;
    k.i = i, k.x = b.x, k.y = b.y, k.r = r, k.hh = k.halo >> 4, k.ih = 262144 / k.hh, k.rr = (r >> 4) * (r >> 4), k.iw = 65536 / k.wide, k.ir = 1048576 / r;
    k.parts = r > 6400 ? 3 : r > 2350 ? 2 : 1, k.rb = (r * (k.parts > 2 ? 160 : 116)) >> 8, k.rc = (r * 76) >> 8;
    k.odd = odd(b), k.spin = b.spin * k.parts * 256;  // the wider, the more often the light is met on the way round
    k.RA = RIMS + b.a * BINS, k.RB = RIMS + b.b * BINS, k.RC = RIMS + b.c * BINS, k.ma = KINDS[b.a][1], k.mb = KINDS[b.b][1], k.mc = KINDS[b.c][1], k.ra = b.rot;
    // the outer line is looked for out from here, and the other two in from there
    k.inner = ((r * KINDS[b.a][2]) >> 8) - ((k.wide * 5) >> 1), k.middle = k.rb + ((k.wide * 5) >> 1), k.outer = k.rc + ((k.wide * 5) >> 1);
  }
  int32_t bad[FILMS] = {0};
  for (int32_t y = 0; y < H; y++)
    for (int32_t f = 0, g = good[y] ^ 255; g; f++, g >>= 1) bad[f] += g & 1;
  const int32_t want = (pos >> 5) & 7;
  int32_t most = 56;
  if (film < 0 || bad[want] <= 88) film = want, most = H;  // it can be right in one go; or else the last one stays, and is put right as far as there is time
  most = survey(film, most);
  if (stirred || most <= 0) return;
  // there is time for some of another: the one that wants the least, or the next
  int32_t next = -1;
  for (int32_t i = 1; i < FILMS; i++) {
    const int32_t f = (want + i) & 7;
    if (f != film && bad[f] && (next < 0 || bad[f] < bad[next])) next = f;
  }
  if (next >= 0) survey(next, 20);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &goingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bloomsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &quarrelK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &truthK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!map) return;
  k1 = knob256(goingK);
  k2 = clip(PFMath::ifloor(bloomsK * 256.0f), 0, 1024);
  k3 = knob256(quarrelK);
  k4 = knob256(truthK);
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    t = (uint32_t)rnd(65536);
    beat = 200;
    alt = rnd(PLACES_N) * HIGH_ + 60 * 256;
    plant();
    for (Bloom& b : B) b.open = 256;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  stirred = false;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
  if (d1 != k1 || d3 != imax(k3, 0)) d1 = k1, d3 = imax(k3, 0), memset(good, 0, H);
  develop();
}

void draw() {
  if (!map || film < 0) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  // when it is whose turn: each in its own time, or one after another up the garden
  static const uint32_t* L[128];
  static uint8_t at[128];
  const int32_t pass = imax(-k3, 0);
  for (int32_t i = 0; i < MOST; i++) {
    const Bloom& b = B[i];
    const int32_t own = b.ph >> 8, together = (all >> 8) + b.turn;
    at[i] = (uint8_t)(own + (((int8_t)(uint8_t)(together - own) * pass) >> 8));
    L[i] = RIM + b.light * 256;
  }
  for (int32_t y = 0; y < H; y++) {
    const uint32_t* M = map + film * N + ((y - (pos >> 8)) & 127) * W;
    for (int32_t x = 0; x < W; x++) {
      const uint32_t q = *M++, n = (q >> 20) & 31;
      uint32_t c = tint[q & 4095];
      if (n) {
        const uint32_t i = q >> 25, l = L[i][(uint8_t)((q >> 12) + at[i])];
        c = n < 31 ? mix(c, l, n * 8 + (n >> 2)) : l;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace LosingGround
