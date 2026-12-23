// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Kept Under Tape
// Author:  patternflow-lab
// Lineage: original, pattern round 669
// Twin:    incoming/pattern-study/patterns/kept-under-tape.js (the JavaScript is the source of truth)
// Round:   669
//
// The device's copy of Kept Under Tape, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 88 KB from the heap: the wall, a frame, the tape over each LED and how wet
// it is. An LED costs a look at the tape over it and one of 256 paints, then the lamp. Tape in the air costs the box it
// is in. The wall is worked out from its last twelve coats only while a knob turns, and once when it opens; a new coat
// maps its tape once. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace KeptUnderTape {
const char* NAME = "Kept Under Tape";
const char* const KNOB_LABELS[4] = {"Fan", "Strips", "Keep", "Cross"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;                   // 60 ticks a second
constexpr int32_t OLD = 12;                       // coats that are remembered
constexpr int32_t IDX = 24, PIECES = IDX * 2;     // strips a coat can have, each in two halves where it folds
constexpr int32_t LW = 22;                        // the roller, LEDs
static const int8_t PITCH[5] = {46, 32, 23, 16, 11};  // LEDs from one strip to the next
static const int8_t DOTS[5] = {1, 2, 3, 4, 6}, ROUND[5] = {28, 22, 18, 15, 12};  // round ones: how many, and how big
constexpr int32_t PALETTES = 8;
static const uint32_t PAINTS[PALETTES][6] = {
    {0xff5a32, 0xf5f0e6, 0x0096a0, 0x14288c, 0xffa00a, 0xff82aa},
    {0xf03282, 0x1e1450, 0xffc814, 0x3cb4c8, 0xf0f0e6, 0x7828b4},
    {0x0a6e50, 0xffb4c8, 0xe6461e, 0x78d2aa, 0x3c1446, 0xff8c1e},
    {0x1446dc, 0xffe614, 0xf5f0f0, 0xe62832, 0x0a1446, 0x50b4f0},
    {0xffaab4, 0x82143c, 0x5ac8b4, 0xff5a3c, 0x142850, 0xf5f0e6},
    {0x28b464, 0x1e285a, 0xffd21e, 0xf06ea0, 0x0a828c, 0xf0f5f0},
    {0x7850f0, 0xffa51e, 0x141e3c, 0xb4f0dc, 0xf04650, 0x2896dc},
    {0xc83c1e, 0x96dcf0, 0x280a32, 0xffb400, 0x1e78a0, 0xf5f0eb},
};
constexpr uint32_t TAPE = 0xf0dca0, CREPE = 0xc8a864, STICKY = 0xfff0cd;

float fanK = 0.0f, stripsK = 2.0f, keepK = 0.0f, crossK = 0.06f;  // where the Lab opens them

struct Coat {
  int32_t m, tilt, jit, off, seed, ax, co, si, P, rec, end, shift, fold, kk;
  uint32_t col;
  bool dots;
  int16_t ctr[IDX], hw[IDX], cs[IDX];
};
struct Piece {
  bool on;
  int32_t dx, dy, bc, lo, hi, len, hb, hs, at, down, g, v;
};
static uint32_t *A = nullptr, *B = nullptr;
static uint16_t* M = nullptr;
static uint8_t* wet = nullptr;
static uint32_t tab[256];
static uint8_t NAP[4096];
static int16_t SINE[1024], CIRC[65];
static int32_t RW[512], LX[W];
static Coat coats[OLD + 1];
static uint8_t oldAt[OLD], curAt = OLD;  // which of them each is
static Piece piece[PIECES];
static uint32_t rs = 1, t = 0, last = 0;
static int32_t acc = 0, k1 = 0, k2 = 2, k3 = 0, k4 = 0, coatsLeft = 0, pal = 0, ink = 0, tilt = 0, lean = 0, top = 0;
static int32_t px = 0, py = 1, rest = 0, q0 = 0, roll = 0, nextPull = 0, gap = 0, along = 0, lane0 = 0;
static bool init = false, dotted = false, live = false, rolling = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t knob256(float v) { return clip(PFMath::ifloor(v * 256.0f), -256, 256); }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static inline int32_t luma(uint32_t c) { return (int32_t)(((c >> 16) * 77 + ((c >> 8) & 255) * 150 + (c & 255) * 29) >> 8); }
static int32_t isqrt(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= v) r += b;
  return r;
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline uint32_t dim(uint32_t c, uint32_t k) { return ((((c & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((c & 0xff00u) * k) >> 8) & 0xff00u); }

void setup() {
  if (A) return;
  uint8_t* m = (uint8_t*)PFMem::alloc(N * 11);
  if (!m) return;
  A = (uint32_t*)m;
  B = A + N;
  M = (uint16_t*)(B + N);
  wet = (uint8_t*)(M + N);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t w = 1; w < 512; w++) RW[w] = 65536 / w;
  for (int32_t i = 0; i <= 64; i++) CIRC[i] = (int16_t)isqrt(65536 - i * i * 16);
  // what a roller leaves
  uint8_t* raw = wet;
  uint32_t r = 12345;
  for (int32_t i = 0; i < 4096; i++) {
    r = r * 1103515245u + 12345u;
    raw[i] = (uint8_t)(r >> 24);
  }
  for (int32_t y = 0; y < 64; y++)
    for (int32_t x = 0; x < 64; x++) {
      const int32_t x1 = (x + 1) & 63, y1 = (y + 1) & 63;
      NAP[y * 64 + x] = (uint8_t)((raw[y * 64 + x] + raw[y * 64 + x1] + raw[y1 * 64 + x] + raw[y1 * 64 + x1]) >> 2);
    }
  for (int32_t i = 0; i < OLD; i++) oldAt[i] = (uint8_t)i;
}

// what the next coat is: its colour, and how its tape will lie
static void mixCoat(Coat& c) {
  if (coatsLeft-- <= 0) {
    coatsLeft = 4 + rnd(4);
    pal = (pal + 1 + rnd(PALETTES - 1)) % PALETTES;
    tilt = rnd(120) - 60;
  }
  ink = (ink + 1 + rnd(2)) % 6;
  lean = (lean + 1 + rnd(2)) % 3;
  c.m = lean - 1;
  c.tilt = tilt;
  c.jit = rnd(48) - 24;
  c.off = rnd(256);
  c.seed = rnd(4096);
  for (int32_t i = 0; i < 5 && iabs(luma(PAINTS[pal][ink]) - luma(last)) < 52; i++) ink = (ink + 1) % 6;  // told from the last coat by how bright it is
  c.col = last = PAINTS[pal][ink];
  c.ax = rnd(6144) - 3072;
  c.dots = !dotted && rnd(5) == 0;
  dotted = c.dots;
}
// where a coat's tape lies, at these knobs
static void lay(Coat& c) {
  const int32_t r = 128 + ((k3 * (k3 < 0 ? 84 : 72)) >> 8);
  if (c.dots) {
    const int32_t n = DOTS[k2];
    for (int32_t i = 0; i < n; i++) {
      const int32_t h = (int32_t)(((uint32_t)(c.seed + 1) * (uint32_t)(40503 + i * 7919)) >> 4);
      c.hw[i] = (int16_t)((ROUND[k2] * (r + 150) * (72 + ((h >> 12) & 63))) >> 7);
      c.ctr[i] = (int16_t)(H * 256 * (2 * i + 1) / (2 * n) + ((h & 63) - 32) * (200 / n) - 16384);
      c.cs[i] = (int16_t)(((i + c.seed) & 1 ? 1 : -1) * (1200 + ((h >> 6) & 63) * 80));
    }
    c.P = n;
    return;
  }
  const int32_t turn = (k4 + 256) >> 1, g = (c.tilt + c.m * turn + ((c.jit * turn) >> 8)) & 1023;
  c.co = SINE[(g + 256) & 1023];
  c.si = SINE[g];
  c.fold = k1 < 0 ? -k1 : 0;
  c.kk = k1 > 0 ? k1 * 245 / ((32 * iabs(c.si) + 64 * iabs(c.co)) >> 14) : 0;
  const int32_t P = c.P = PITCH[k2] * (256 + ((c.fold * 106) >> 8));
  c.rec = 67108864 / P;
  c.end = 220000 / P;  // rays stop where they would crowd, at a little over three LEDs
  c.shift = IDX / 2 * P + ((c.off * P) >> 8);
  for (int32_t i = 0; i < IDX; i++) {
    const int32_t h = (int32_t)(((uint32_t)(c.seed + 1) * (uint32_t)(40503 + i * 7919)) >> 4);
    const int32_t hw = clip((((P * r) >> 9) * (184 + (((h & 63) * 9) >> 2))) >> 8, 280, (P >> 1) - 290);
    c.hw[i] = (int16_t)hw;
    c.ctr[i] = (int16_t)((P >> 1) + ((P >> 1) - hw) * (((h >> 6) & 63) - 32) / 60);
    const int32_t sl = c.fold ? c.fold : clip((((i * P + c.ctr[i] - c.shift) >> 4) * c.kk) >> 12, -8000, 8000);  // how far it leans, 256ths
    c.cs[i] = (int16_t)(65536 / isqrt(65536 + sl * sl));
  }
}
// what coat c has over a point: how much of it is under tape (9 bits), which piece (6), and whether the light catches that edge
static inline int32_t under(const Coat& c, int32_t X, int32_t Y) {
  if (c.dots) {
    for (int32_t i = 0; i < c.P; i++) {
      const int32_t x = (X - c.cs[i]) >> 4, y = (Y - c.ctr[i]) >> 4, R = c.hw[i] >> 4, e = R * R - x * x - y * y;
      if (e * 8 <= -128 * R) continue;
      const int32_t cov = imin(e * 8 / R + 128, 256);
      if (cov) return cov | (i << 10) | (x + y < 0 ? 32768 : 0);
    }
    return 0;
  }
  int32_t u = (X * c.co + Y * c.si) >> 14, w = 256, half = 0;
  if (c.fold) {
    int32_t q = ((Y * c.co - X * c.si) >> 14) - c.ax;
    if (q < 0) {
      half = 512;
      q = -q;
    }
    u += (q * c.fold) >> 8;
  } else if (c.kk) {
    w = 256 + ((((Y * c.co - X * c.si) >> 14) * c.kk) >> 16);
    if (w < c.end) return 0;
    u = (u * RW[w]) >> 8;
  }
  u += c.shift;
  if (u < 0 || u >= IDX * c.P) return 0;
  const int32_t i = (u * c.rec) >> 26, d = u - i * c.P - c.ctr[i];
  if (c.kk && (w * c.cs[i]) >> 8 < c.end) return 0;
  const int32_t cov = imin(((((((c.hw[i] - iabs(d)) * w) >> 8) * c.cs[i]) >> 8) + 128), 256);
  return cov > 0 ? cov | half | (i << 10) | ((d < 0) == (c.co + c.si > 0) ? 32768 : 0) : 0;
}
static inline int32_t nap(const Coat& c, int32_t p) { return NAP[(p + c.seed) & 4095] >> 4; }  // how thick the paint is there, 16 steps
static inline uint32_t paint(const Coat& c, int32_t p) { return dim(c.col, (uint32_t)(240 + nap(c, p))); }
static inline uint32_t up(uint32_t v) { return v + ((v * 5) >> 3) + 10 > 255 ? 255 : v + ((v * 5) >> 3) + 10; }
// the coat being put on: its colour in every thickness, dry and at 15 stages of wet
static void pour() {
  const uint32_t col = coats[curAt].col, gloss = (up(col >> 16) << 16) | (up((col >> 8) & 255) << 8) | up(col & 255);
  for (int32_t w = 0; w < 16; w++)
    for (int32_t n = 0; n < 16; n++) tab[w * 16 + n] = mix(dim(col, (uint32_t)(240 + n)), gloss, (uint32_t)(w * 14));
}
// the wall as every coat before this one left it
static void wall() {
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) {
      const int32_t X = x * 256 - 8064, Y = y * 256 - 16256;
      int32_t left = 256;
      uint32_t v = 0;
      for (int32_t k = 0; left > 4; k++) {
        const Coat& c = coats[oldAt[(top + k) % OLD]];
        const int32_t cov = k < OLD - 1 ? under(c, X, Y) & 511 : 0;
        if (cov < 256) {
          const int32_t part = left - ((left * cov) >> 8);
          v += dim(paint(c, p), (uint32_t)part);
          left -= part;
        }
      }
      A[p] = v;
    }
}
// where each piece of this coat's tape is, and which way it will be pulled
static void pieces() {
  const Coat& c = coats[curAt];
  for (int32_t i = 0; i < PIECES; i++) {
    Piece& q = piece[i];
    const int32_t j = i >> 1, half = i & 1;
    q.on = false;
    q.lo = 1 << 30;
    q.hi = -(1 << 30);
    int32_t x, y;
    if (c.dots) {
      if (half || j >= c.P) continue;
      const int32_t g = (px ? (px > 0 ? 0 : 512) : py > 0 ? 256 : 768) + ((c.seed + j * 300) & 255) - 128;  // roughly the way the paint went
      q.dx = SINE[(g + 256) & 1023];
      q.dy = SINE[g & 1023];
      x = c.cs[j];
      y = c.ctr[j];
      q.hb = c.hw[j];
      q.hs = 0;
    } else {
      const int32_t u = j * c.P + c.ctr[j] - c.shift, sl = c.fold ? -c.fold : clip(((u >> 4) * c.kk) >> 12, -8000, 8000), cs = c.cs[j], s = half && c.fold ? -256 : 256;
      // along the strip, in the wall's own x and y
      q.dx = clip(((((sl * c.co) >> 8) - ((s * c.si) >> 8)) * cs) >> 8, -16384, 16384);
      q.dy = clip(((((sl * c.si) >> 8) + ((s * c.co) >> 8)) * cs) >> 8, -16384, 16384);
      const int32_t t0 = c.fold ? c.ax : 0;
      x = (int32_t)(((int64_t)u * c.co - (int64_t)t0 * c.si) >> 14);
      y = (int32_t)(((int64_t)u * c.si + (int64_t)t0 * c.co) >> 14);
      const int32_t hw = (c.hw[j] * cs) >> 8;
      q.hs = (hw * ((cs * c.kk) >> 8)) >> 8;
      const int32_t way = q.dx * px + q.dy * py;
      if (!c.fold && (iabs(way) < 5000 ? ((c.seed >> 3) & 1) != 0 : way < 0)) {  // folded ones come off from the fold out
        q.dx = -q.dx;
        q.dy = -q.dy;
        q.hs = -q.hs;
      }
      q.hb = hw - (int32_t)((((((int64_t)x * q.dx + (int64_t)y * q.dy) >> 14)) * q.hs) >> 16);
    }
    q.bc = (int32_t)(((int64_t)y * q.dx - (int64_t)x * q.dy) >> 14);
  }
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) {
      const int32_t X = x * 256 - 8064, Y = y * 256 - 16256, m = under(c, X, Y);
      M[p] = (uint16_t)m;
      if (!m) continue;
      Piece& q = piece[(m >> 9) & 63];
      const int32_t a = (X * q.dx + Y * q.dy) >> 14;
      q.on = true;
      if (a < q.lo) q.lo = a;
      if (a > q.hi) q.hi = a;
    }
  for (Piece& q : piece)
    if (q.on) {
      q.lo -= 128;
      q.len = q.hi + 128 - q.lo;
    }
}
static void begin() {
  Coat& c = coats[curAt];
  mixCoat(c);
  lay(c);
  // the roller goes down the wall in six lanes, or across it in three
  const int32_t d = rnd(2) ? 1 : -1;
  px = rnd(5) < 2 ? d : 0;
  py = px ? 0 : d;
  pieces();
  pour();
  memset(wet, 0, N);
  int32_t n = 0, at = 0;
  for (const Piece& q : piece) n += q.on ? 1 : 0;
  const int32_t step = imax(40 / (n + 1), 2);
  gap = clip(130 / (n + 1), 5, 34);
  for (Piece& q : piece) {
    q.at = at;
    if (q.on) at += step + rnd(3);
    q.down = 0;
    q.g = -1;
    q.v = 0;
  }
  q0 = 0;
  roll = -at - 34;
  nextPull = 0;
  live = true;
}
// is a piece's middle line painted this far along? Off the wall counts
static bool painted(const Piece& q, int32_t a) {
  const int32_t x = (((a * q.dx - q.bc * q.dy) >> 14) + 8192) >> 8, y = (((a * q.dy + q.bc * q.dx) >> 14) + 16384) >> 8;
  return x < 0 || x >= W || y < 0 || y >= H || wet[y * W + x] > 0;
}
static void tick() {
  t++;
  if (!(t & 3u))
    for (uint8_t *w = wet, *e = wet + N; w < e; w++)
      if (*w > 1) *w = (uint8_t)(*w > 15 ? *w - 14 : 1);
  if (!live) {
    if (--rest <= 0) begin();
    return;
  }
  q0++;
  for (Piece& q : piece)
    if (q0 > q.at && q.down < 65536) q.down += coats[curAt].dots ? 800 : 1280;
  // the roller
  rolling = false;
  const bool across = px != 0;
  if (++roll > 0) {
    const int32_t run = across ? 40 : 30, lanes = across ? 3 : 6, lane = roll / run, k = roll - lane * run;
    if (lane < lanes) {
      const int32_t o = px + py > 0 ? lane : lanes - 1 - lane, size = across ? H : W, v = across ? 4 : 3;
      rolling = true;
      along = (lane & 1) == 0 ? k * v - 12 : size + 12 - k * v;
      lane0 = across ? o * 21 : o * 106 / 5;
      for (int32_t i = imax(along - v, 0); i < imin(along + v, size); i++)
        for (int32_t j = lane0; j < lane0 + LW; j++) {
          uint8_t& w = wet[across ? i * W + j : j * W + i];
          if (!w) w = 255;
        }
    }
  }
  // and the tape comes off behind it
  const int32_t out = coats[curAt].dots ? 30000 : 800;
  bool busy = roll < (across ? 120 : 180) + 76;  // and it has to dry
  nextPull--;
  for (Piece& q : piece) {
    if (!q.on) continue;
    if (q.g < 0) {
      busy = true;
      if (roll < 0 || nextPull > 0 || !painted(q, q.lo + 512) || !painted(q, q.lo + 2560) || !painted(q, q.lo + 5120)) continue;
      q.g = 0;
      q.v = 90;
      nextPull = gap;
    }
    if (q.g >= q.len + out) continue;
    busy = true;
    const bool off = q.g > q.len;
    q.v = painted(q, q.lo + q.g + 4096) ? imin(q.v + (off ? 40 : 13), off ? 1600 : 660) : imax(q.v - 60, 60);
    q.g += q.v;
  }
  if (!busy) {
    const Coat& c = coats[curAt];
    for (int32_t p = 0; p < N; p++) A[p] = mix(paint(c, p), A[p], M[p] & 511u);
    top = (top + OLD - 1) % OLD;
    const uint8_t was = curAt;
    curAt = oldAt[top];
    oldAt[top] = was;
    live = false;
    rest = 24 + rnd(40);
  }
}

void update(float dt, const InputFrame& input) {
  if (!A) return;
  PFParams::apply(input, 0, &fanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stripsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &keepK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &crossK, -1.0f, 1.0f, 2.0f / 48.0f);
  const int32_t n1 = knob256(fanK), n2 = clip(PFMath::ifloor(stripsK + 0.5f), 0, 4), n3 = knob256(keepK), n4 = knob256(crossK);
  const bool moved = n1 != k1 || n2 != k2 || n3 != k3 || n4 != k4;
  k1 = n1;
  k2 = n2;
  k3 = n3;
  k4 = n4;
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    pal = rnd(PALETTES);
    for (int32_t k = OLD - 1; k >= 0; k--) mixCoat(coats[oldAt[k]]);
  }
  if (moved || !t) {
    // every coat is taped again the new way
    for (int32_t k = 0; k < OLD; k++) lay(coats[oldAt[k]]);
    wall();
    if (live) {
      lay(coats[curAt]);
      pieces();
    }
  }
  if (!t) {
    begin();
    while (roll < 60) tick();
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline int32_t bell(int32_t d, int32_t w) { return 256 * w / (w + d * d); }
static const int16_t BARREL[9] = {120, 176, 226, 256, 250, 222, 184, 140, 96};  // light round a cylinder
static inline int32_t width(const Piece& q, int32_t a) { return q.hs ? q.hb + (((a >> 4) * q.hs) >> 12) : q.hb; }

// tape that is off the wall: folded back over what is still stuck, and its shadow under it
struct Flap {
  const Piece* q;
  bool dots;
  int32_t g, len, sw;
};
static inline int32_t cover(const Flap& f, int32_t a, int32_t b) {
  if (a <= -128 || a >= f.len + 128) return 0;
  const int32_t z = imax(a, 0) >> 8, k = imax(f.g - a, 0);
  const int32_t wide = f.dots ? (f.q->hb * CIRC[imin(iabs(k - f.q->hb) * 64 / f.q->hb, 64)]) >> 8 : width(*f.q, f.q->lo + k);
  const int32_t e = wide - iabs(b + ((z * z * f.sw) >> 8)) + 128;
  if (e <= 0) return 0;
  return (imin(e, 256) * imin(imin(a + 128, f.len + 128 - a), 256)) >> 8;
}
static void flap(const Piece& q, int32_t i) {
  const Coat& c = coats[curAt];
  const int32_t F = q.lo + q.g, g = imin(q.g, q.len), lift = imax(q.g - q.len, 0) >> 4;
  const Flap f = {&q, c.dots, g, c.dots ? g : imin(g, 64 * 256), (SINE[(t * 6u + (uint32_t)i * 200u) & 1023u] * 190) >> 14};
  const int32_t ka = q.dx + ((q.dy * 333) >> 8), kb = ((q.dx * 333) >> 8) - q.dy;
  const int32_t w0 = imax(width(q, F), width(q, F - f.len)) + 1500 + lift;
  // the box it can reach
  int32_t xa = 1 << 30, xb = -xa, ya = xa, yb = -xa;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t a = k & 1 ? F + f.len + 1800 + lift : F - 256, b = k & 2 ? q.bc + w0 : q.bc - w0;
    const int32_t x = (a * q.dx - b * q.dy) >> 14, y = (a * q.dy + b * q.dx) >> 14;
    xa = imin(xa, x);
    xb = imax(xb, x);
    ya = imin(ya, y);
    yb = imax(yb, y);
  }
  const int32_t x0 = clip((xa + 8192) >> 8, 0, W), x1 = clip(((xb + 8192) >> 8) + 1, 0, W), y0 = clip((ya + 16384) >> 8, 0, H), y1 = clip(((yb + 16384) >> 8) + 1, 0, H);
  const uint32_t bend = mix(c.col, 0xffffffu, 70);
  for (int32_t y = y0; y < y1; y++) {
    uint32_t* p = B + y * W + x0;
    const int32_t X = x0 * 256 - 8064, Y = y * 256 - 16256;
    int32_t ra = X * q.dx + Y * q.dy, rb = Y * q.dx - X * q.dy;
    for (int32_t x = x0; x < x1; x++, p++, ra += q.dx * 256, rb -= q.dy * 256) {
      const int32_t a = (ra >> 14) - F, b = (rb >> 14) - q.bc;
      const int32_t h = 380 + ((imax(a, 0) * 23) >> 8) + lift, shade = cover(f, a - ((h * ka) >> 14), b - ((h * kb) >> 14));
      uint32_t v = *p;
      if (shade) v = dim(v, (uint32_t)(256 - ((shade * clip(150 - (a >> 8) - (lift >> 4), 40, 150)) >> 8)));
      const int32_t cov = cover(f, a, b);
      if (cov) {
        const uint32_t k = a < 600 ? dim(bend, (uint32_t)clip(96 + ((a * 70) >> 8), 0, 256))  // the bend, painted side out
                                   : dim(STICKY, (uint32_t)clip(268 - ((a - 600) >> 8) - (iabs(b) >> 6), 150, 256));
        v = mix(v, k, (uint32_t)cov);
      }
      *p = v;
    }
  }
}
// the roll a strip is coming off
static void reel(const Piece& q) {
  const int32_t F = q.lo + q.down, hw = width(q, F) + 100;
  const int32_t cx = ((F * q.dx - q.bc * q.dy) >> 14) + 8192, cy = ((F * q.dy + q.bc * q.dx) >> 14) + 16384, r = hw + 1500;
  const int32_t x0 = clip((cx - r) >> 8, 0, W), x1 = clip((cx + r) >> 8, 0, W), y1 = clip((cy + r) >> 8, 0, H);
  for (int32_t y = clip((cy - r) >> 8, 0, H); y < y1; y++) {
    uint32_t* p = B + y * W + x0;
    for (int32_t x = x0; x < x1; x++, p++) {
      const int32_t X = x * 256 - 8064, Y = y * 256 - 16256, a = ((X * q.dx + Y * q.dy) >> 14) - F + 1152, b = iabs(((Y * q.dx - X * q.dy) >> 14) - q.bc);
      if (a < 0 || a >= 2304 || b >= hw) continue;
      *p = dim(a >> 8 == 3 ? STICKY : 0xe6be78u, (uint32_t)BARREL[a >> 8]);
    }
  }
}
// a round one on its way down to the wall, and its shadow
static void drop(const Piece& q, int32_t i) {
  const Coat& c = coats[curAt];
  const int32_t z = (q.len - q.down) >> 8, R = (c.hw[i] + z * 34) >> 4, cx = c.cs[i] - z * 12, cy = c.ctr[i] - z * 30, d = z * 60;
  const int32_t x0 = clip((cx - R * 16 + 8064) >> 8, 0, W), x1 = clip((cx + d + R * 16 + 8448) >> 8, 0, W), y1 = clip((cy + d + R * 16 + 16640) >> 8, 0, H);
  for (int32_t y = clip((cy - R * 16 + 16256) >> 8, 0, H); y < y1; y++)
    for (int32_t x = x0, p = y * W + x0; x < x1; x++, p++) {
      const int32_t X = (x * 256 - 8064 - cx) >> 4, Y = (y * 256 - 16256 - cy) >> 4, u = X - (d >> 4), v = Y - (d >> 4);
      if (X * X + Y * Y < R * R)
        B[p] = dim(mix(TAPE, CREPE, NAP[(p * 7) & 4095] >> 2), (uint32_t)clip(256 - ((X + Y) >> 5), 200, 256));
      else if (u * u + v * v < R * R)
        B[p] = dim(B[p], (uint32_t)(256 - clip(130 - z, 60, 130)));
    }
}
struct Bar {
  int16_t j0, j1, i0, i1;
  uint32_t c;
};
static const Bar ROD[4] = {{22, 24, -1, 9, 0xd2dce6}, {10, 24, 8, 10, 0xaab4c8}, {10, 12, 9, 20, 0xc8d2e6}, {8, 14, 19, 38, 0xe63c28}};
template <typename F>
static inline void put(int32_t j0, int32_t j1, int32_t i0, int32_t i1, F f) {
  const bool across = px != 0;
  const int32_t ie = imin(i1, across ? H : W), je = imin(j1, across ? W : H);
  for (int32_t i = imax(i0, 0); i < ie; i++)
    for (int32_t j = imax(j0, 0); j < je; j++) {
      uint32_t& v = B[across ? i * W + j : j * W + i];
      v = f(v, i, j);
    }
}
static void roller() {
  const int32_t L = lane0, K = along;
  put(L + 2, L + LW + 2, K + 1, K + 9, [](uint32_t v, int32_t, int32_t) { return dim(v, 166); });
  for (const Bar& b : ROD) put(L + b.j0 + 3, L + b.j1 + 3, K + b.i0 + 4, K + b.i1 + 4, [](uint32_t v, int32_t, int32_t) { return dim(v, 186); });
  for (const Bar& b : ROD) put(L + b.j0, L + b.j1, K + b.i0, K + b.i1, [&](uint32_t, int32_t i, int32_t j) { return dim(b.c, j == L + b.j0 || i == K + b.i0 ? 256u : 196u); });
  const uint32_t col = coats[curAt].col;
  put(L, L + LW, K - 4, K + 5, [&](uint32_t, int32_t i, int32_t j) { return dim(mix(col, 0xffffffu, (uint32_t)(NAP[(((i + K) & 63) * 64 + j) & 4095] >> 2)), (uint32_t)BARREL[i - K + 4]); });
}

void draw() {
  if (!A) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  memcpy(B, A, N * 4);
  const Coat& c = coats[curAt];
  if (live) {
    for (int32_t y = 0, p = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++, p++) {
        const int32_t m = M[p], w = wet[p];
        if (!m) {
          if (w) B[p] = tab[(w & 240) + nap(c, p)];
          continue;
        }
        const Piece& q = piece[(m >> 9) & 63];
        const int32_t cov = m & 511, down = c.dots && q.down < q.len ? 0 : q.down, a = (((x * 256 - 8064) * q.dx + (y * 256 - 16256) * q.dy) >> 14) - q.lo;
        const bool kept = a < q.g || a >= down;  // its tape is off again, or not on yet
        if (w) {
          const uint32_t v = tab[(w & 240) + nap(c, p)];
          B[p] = kept ? mix(v, B[p], (uint32_t)cov) : cov < 256 ? mix(v, m & 32768 ? 0xffffffu : 0u, 56) : v;
        } else if (!kept) B[p] = mix(B[p], mix(TAPE, CREPE, NAP[(p * 7) & 4095] >> 2), (uint32_t)cov);
      }
    for (int32_t i = 0; i < PIECES; i++) {
      const Piece& q = piece[i];
      if (!q.on || q0 <= q.at) continue;
      if (c.dots) {
        if (q.down < q.len) drop(q, i >> 1);
      } else if (q.down < q.len + 1200) reel(q);
    }
    for (int32_t i = 0; i < PIECES; i++) {
      const Piece& q = piece[i];
      if (q.on && q.g > 0 && q.g < q.len + (c.dots ? 30000 : 800)) flap(q, i);
    }
    if (rolling) roller();
  }
  // one lamp, wandering
  const int32_t gx = 32 + ((26 * SINE[(t >> 2) & 1023u]) >> 14), gy = 60 + ((46 * SINE[((t * 5u) >> 5) & 1023u]) >> 14);
  for (int32_t x = 0; x < W; x++) LX[x] = bell(x - gx, 2600);
  const uint32_t* p = B;
  for (int32_t y = 0; y < H; y++) {
    const int32_t ly = bell(y - gy, 5200) * 60;
    for (int32_t x = 0; x < W; x++, p++) {
      const uint32_t v = dim(*p, (uint32_t)(196 + ((LX[x] * ly) >> 16)));
      PFCanvas::setPixel(x, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
    }
  }
  PFCanvas::present();
}
}  // namespace KeptUnderTape
