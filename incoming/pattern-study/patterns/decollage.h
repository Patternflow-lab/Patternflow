// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Decollage
// Author:  patternflow-lab
// Lineage: decollage, the torn-poster pictures of Mimmo Rotella (from 1953) and of Raymond Hains and Jacques Villegle; original, pattern round 529
// Twin:    incoming/pattern-study/patterns/decollage.js (the JavaScript is the source of truth)
//
// The device's copy of Decollage, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it
// with firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. An LED keeps the ids of up to five sheets in
// a word and a byte. A sheet keeps a design of a dozen numbers, and which of
// its three inks covers an LED is worked out once, when the sheet comes to
// the top there; an LED's shadow is worked out again only when its stack or
// a neighbour's changes. A 20 ms step brushes at most two rows of a sheet
// down, tears a slice one or two LEDs long out of at most two strips, each
// LED of the slice hashing its ragged edge from a few lattice values, and
// looks over four rows for scraps left with nothing to hold them. A frame
// bleaches the inks of the live sheets once, shades the curl at each tear's
// front into a byte buffer and then reads one ink an LED, working out the
// design of the sheet underneath only while the top one is still wet.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Decollage {
const char* NAME = "Decollage";
const char* const KNOB_LABELS[4] = {"Rip", "Sheets", "Paste", "Ink"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int32_t STEP = 20;
constexpr int MAXT = 2;
constexpr int32_t CURL = 1024;
constexpr int32_t DRY = 160;
constexpr int NSQ = 20480;

// knobs, opening where the Lab opens them
float ripK = 0.0f;
float sheetsK = 2.0f;
float pasteK = 0.0f;
float inkK = 0.06f;

static const int32_t PR[12] = {238, 244, 26, 226, 255, 255, 255, 0, 34, 0, 122, 186};
static const int32_t PG[12] = {228, 244, 26, 38, 70, 132, 214, 172, 66, 164, 62, 150};
static const int32_t PB[12] = {204, 238, 30, 34, 150, 26, 16, 226, 206, 104, 196, 104};
static const int32_t LIGHT[7] = {0, 1, 6, 4, 7, 5, 11};
static const int32_t DARK[5] = {2, 8, 3, 10, 9};
static const int32_t STRONG[8] = {2, 3, 8, 10, 9, 4, 5, 7};
static const int32_t BRIGHT[6] = {0, 1, 6, 4, 7, 5};
constexpr int32_t SUNR = 240;
constexpr int32_t SUNG = 230;
constexpr int32_t SUNB = 206;
constexpr int32_t BKR = 232;
constexpr int32_t BKG = 226;
constexpr int32_t BKB = 210;
static const int32_t CURLS[16] = {176, 222, 250, 255, 246, 232, 218, 204, 192, 182, 172, 164, 156, 150, 144, 138};

static int16_t SIN[1024];
static int8_t* TX = nullptr;
static uint8_t* SQ = nullptr;
static bool tabled = false;

static inline uint32_t h32(uint32_t a) {
  a = (a ^ (a >> 16)) * 0x45d9f3bu;
  a = (a ^ (a >> 16)) * 0x45d9f3bu;
  return a ^ (a >> 16);
}

// value noise along a line: s in Q8 LEDs, a lattice of 2^ls LEDs, 0..255
static inline int32_t noise1(uint32_t seed, int32_t s, int ls) {
  const int32_t i = s >> (8 + ls);
  const int32_t f = (s >> ls) & 255;
  const int32_t a = (int32_t)(h32(seed + (uint32_t)i) & 255u);
  const int32_t b = (int32_t)(h32(seed + (uint32_t)i + 1u) & 255u);
  const int32_t u = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  return a + (((b - a) * u) >> 8);
}

// value noise over the wall: x, y in LEDs, a lattice of 2^ls LEDs, 0..255
static inline int32_t noise2(uint32_t seed, int32_t x, int32_t y, int ls) {
  const int32_t ix = x >> ls;
  const int32_t iy = y >> ls;
  const int32_t m = (1 << ls) - 1;
  const int32_t fx = (x & m) << (8 - ls);
  const int32_t fy = (y & m) << (8 - ls);
  const uint32_t hx0 = (uint32_t)ix * 0x9e3779b1u;
  const uint32_t hx1 = (uint32_t)(ix + 1) * 0x9e3779b1u;
  const uint32_t hy0 = (uint32_t)iy * 0x85ebca77u;
  const uint32_t hy1 = (uint32_t)(iy + 1) * 0x85ebca77u;
  const int32_t a = (int32_t)(h32(seed ^ hx0 ^ hy0) & 255u);
  const int32_t b = (int32_t)(h32(seed ^ hx1 ^ hy0) & 255u);
  const int32_t c = (int32_t)(h32(seed ^ hx0 ^ hy1) & 255u);
  const int32_t d = (int32_t)(h32(seed ^ hx1 ^ hy1) & 255u);
  const int32_t top = a + (((b - a) * fx) >> 8);
  const int32_t bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  int32_t r = 0;
  for (int i = 0; i < NSQ; i++) {
    while ((r + 1) * (r + 1) <= i) r++;
    SQ[i] = (uint8_t)r;
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t g = (int32_t)(h32((uint32_t)(i + 7919)) % 17u) - 8;
      const int32_t s = (noise2(0x5a17u, x, y, 4) - 128) >> 4;
      TX[i] = (int8_t)(g + s);
    }
  tabled = true;
}

static uint32_t rs = 1;
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t n) { return (int32_t)(rnd() % (uint32_t)n); }

// the state
static bool built = false;
static bool filled = false;
static bool first = true;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t now = 0;
static int32_t k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int32_t cap = 3;
static int32_t total = 0;
static uint32_t* stk = nullptr;  // up to four sheet ids an LED, the top one in the low byte
static uint8_t* stk5 = nullptr;  // and a fifth under them
static uint8_t* cnt = nullptr;   // how many sheets an LED holds
static uint8_t* bk = nullptr;    // white backing left stuck over the top sheet
static uint8_t* rm = nullptr;    // the white torn rim along the top sheet's edge
static uint8_t* cb = nullptr;    // this frame's curls: 1 a curl's shadow, 2..255 the curl's shade
static uint8_t* pk = nullptr;    // which of its top sheet's inks covers an LED
static uint8_t* sh = nullptr;    // the shadow a neighbour's sheet standing over it casts on an LED
// the sheets, by id 1..255
static int32_t ref[256];
static int16_t sx0[256], sy0[256], sx1[256], sy1[256];
static uint8_t sg[256], sc2[256], sc3[256], sm[256];
static int16_t sby0[256], sby1[256], scx[256], scy[256];
static int16_t sr2[256], sr2b[256];
static int16_t sux[256], suy[256], svx[256], svy[256];
static int32_t soff[256], sinv[256], sborn[256];
static int32_t lastId = 0;
static uint8_t fr[768], fg[768], fb[768];
// the tears under way
static uint8_t ta[MAXT];
static int32_t tox[MAXT], toy[MAXT], tux[MAXT], tuy[MAXT], tlen[MAXT], tw[MAXT], trag[MAXT];
static int32_t tdeep[MAXT], tshr[MAXT], tbk[MAXT], trw[MAXT], tfront[MAXT], tspd[MAXT];
static uint32_t tseed[MAXT];
// the sheet being brushed on
static int32_t pa = 0, pid = 0, pfront = 0;
// the poster crew's rows still to paste
static int32_t qn = 0, qi = 0;
static int32_t qy0[6], qh[6];
static int32_t tearT = 0, pasteT = 0, bigT = 0, crewT = 0;

static inline bool ready() { return built && stk && stk5 && cnt && bk && rm && cb && pk && sh && TX && SQ; }

static inline int32_t part(int32_t id, int32_t x, int32_t y);

static inline bool inRect(int32_t id, int32_t x, int32_t y) {
  return x >= sx0[id] && x < sx1[id] && y >= sy0[id] && y < sy1[id];
}

// the shadow over an LED where its left, right or upper neighbour holds more sheets
// and a different top: lighter if that sheet's rectangle reaches over the LED
static void reshade(int i) {
  const int32_t c = cnt[i];
  int32_t s = 0;
  if (c) {
    const int32_t x = i & 63;
    const int32_t y = i >> 6;
    const uint32_t id = stk[i] & 255u;
    if (x > 0 && cnt[i - 1] > c && (stk[i - 1] & 255u) != id) s = inRect((int32_t)(stk[i - 1] & 255u), x, y) ? 36 : 72;
    if (x < W - 1 && cnt[i + 1] > c && (stk[i + 1] & 255u) != id) s = inRect((int32_t)(stk[i + 1] & 255u), x, y) ? 36 : 72;
    if (y > 0 && cnt[i - W] > c && (stk[i - W] & 255u) != id) s = inRect((int32_t)(stk[i - W] & 255u), x, y) ? 36 : 72;
  }
  sh[i] = (uint8_t)s;
}

// an LED's stack changed: its shadow and those of the three LEDs it can shade
static void touched(int i) {
  const int32_t x = i & 63;
  reshade(i);
  if (x > 0) reshade(i - 1);
  if (x < W - 1) reshade(i + 1);
  if (i + W < N) reshade(i + W);
}

// ---- the stack an LED holds ---------------------------------------------------

static inline int32_t idAt(int i, int k) { return k < 4 ? (int32_t)((stk[i] >> (8 * k)) & 255u) : (int32_t)stk5[i]; }

static void push(int i, int32_t id) {
  const uint32_t s = stk[i];
  const int32_t s5 = stk5[i];
  stk5[i] = (uint8_t)(s >> 24);
  stk[i] = (s << 8) | (uint32_t)id;
  ref[id]++;
  int32_t c = cnt[i] + 1;
  total++;
  while (c > cap) {
    c--;
    ref[c == 5 ? s5 : idAt(i, c)]--;
    total--;
  }
  cnt[i] = (uint8_t)c;
  bk[i] = 0;
  rm[i] = 0;
  pk[i] = (uint8_t)part(id, i & 63, i >> 6);
  touched(i);
}

static void pop(int i) {
  const uint32_t s = stk[i];
  ref[s & 255u]--;
  stk[i] = (s >> 8) | ((uint32_t)stk5[i] << 24);
  stk5[i] = 0;
  const int32_t c = --cnt[i];
  total--;
  rm[i] = 0;
  if (c) pk[i] = (uint8_t)part((int32_t)(stk[i] & 255u), i & 63, i >> 6);
  touched(i);
}

// ---- sheets -----------------------------------------------------------------

static int32_t pick(const int32_t* list, int32_t len, int32_t not1, int32_t not2) {
  int32_t k = list[rndi(len)];
  for (int n = 0; n < 4 && (k == not1 || k == not2); n++) k = list[rndi(len)];
  if (k == not1 || k == not2)
    for (int j = 0; j < len; j++)
      if (list[j] != not1 && list[j] != not2) return list[j];
  return k;
}

// a fresh design for a sheet over x0..x1, y0..y1
static void design(int32_t id, int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  sx0[id] = (int16_t)x0;
  sy0[id] = (int16_t)y0;
  sx1[id] = (int16_t)x1;
  sy1[id] = (int16_t)y1;
  const bool dark = rndi(100) < 34;
  const int32_t g = dark ? pick(DARK, 5, -1, -1) : pick(LIGHT, 7, -1, -1);
  const int32_t c2 = dark ? pick(BRIGHT, 6, g, -1) : pick(STRONG, 8, g, -1);
  const int32_t c3 = dark ? pick(BRIGHT, 6, g, c2) : pick(STRONG, 8, g, c2);
  sg[id] = (uint8_t)g;
  sc2[id] = (uint8_t)c2;
  sc3[id] = (uint8_t)c3;
  const int32_t w = x1 - x0;
  const int32_t h = y1 - y0;
  const int32_t m = rndi(6);
  sm[id] = (uint8_t)m;
  sby0[id] = 0;
  sby1[id] = 0;
  if (rndi(100) < 70) {
    const int32_t bh = 6 + rndi(9);
    const bool top = rndi(2) == 0;
    const int32_t inset = 4 + rndi(6);
    sby0[id] = (int16_t)(top ? y0 + inset : y1 - inset - bh);
    sby1[id] = (int16_t)(sby0[id] + bh);
  }
  int32_t cx = x0 + 6 + rndi(w > 12 ? w - 12 : 1);
  int32_t cy = y0 + 8 + rndi(h > 16 ? h - 16 : 1);
  cx = cx < 0 ? 0 : cx > W - 1 ? W - 1 : cx;
  cy = cy < 0 ? 0 : cy > H - 1 ? H - 1 : cy;
  scx[id] = (int16_t)cx;
  scy[id] = (int16_t)cy;
  const int32_t a8 = rndi(8);
  const int32_t a = a8 * 64 + 32 * rndi(2);
  sux[id] = (int16_t)(SIN[(a + 256) & 1023] >> 6);
  suy[id] = (int16_t)(SIN[a & 1023] >> 6);
  const int32_t b = (a + 256 + 128 + rndi(256)) & 1023;
  svx[id] = (int16_t)(SIN[(b + 256) & 1023] >> 6);
  svy[id] = (int16_t)(SIN[b & 1023] >> 6);
  const int32_t sh = w < h ? w : h;
  if (m == 0) {
    const int32_t r = 10 + rndi((sh >> 1) > 12 ? (sh >> 1) - 2 : 11);
    sr2[id] = (int16_t)(r * r);
    const int32_t rb = rndi(3) == 0 ? r >> 1 : 0;
    sr2b[id] = (int16_t)(rb * rb);
  } else if (m == 1) {
    const int32_t p = 3 + rndi(4);
    sinv[id] = 65536 / p;
    soff[id] = 65536 + rndi(4096);
  } else if (m == 2) {
    const int32_t p = 4 + rndi(4);
    sinv[id] = 65536 / p;
  } else if (m == 3) {
    const int32_t lo = rndi(8);
    soff[id] = lo | (rndi(8) << 3);
    const int32_t ax = sux[id] < 0 ? -sux[id] : sux[id];
    const int32_t ay = suy[id] < 0 ? -suy[id] : suy[id];
    const int32_t span = (w * ax + h * ay) >> 8;
    sinv[id] = 65536 / (span > 8 ? span : 8);
  }
  sborn[id] = now;
}

// which of a sheet's three inks covers (x, y): 0 its ground, 1 its figure, 2 its band
static inline int32_t part(int32_t id, int32_t x, int32_t y) {
  if (y >= sby0[id] && y < sby1[id]) return 2;
  const int32_t m = sm[id];
  const int32_t dx = x - scx[id];
  const int32_t dy = y - scy[id];
  if (m == 0) {
    const int32_t d2 = dx * dx + dy * dy;
    if (d2 < sr2b[id]) return 2;
    return d2 < sr2[id] ? 1 : 0;
  }
  if (m == 1) {
    const int32_t u = x * sux[id] + y * suy[id] + soff[id];
    return (((u >> 4) * sinv[id]) >> 20) & 1;
  }
  if (m == 2) {
    int32_t d2 = dx * dx + dy * dy;
    if (d2 > NSQ - 1) d2 = NSQ - 1;
    return ((SQ[d2] * sinv[id]) >> 16) & 1;
  }
  if (m == 3) {
    const int32_t o = soff[id];
    const int32_t lx = ((x + (o & 7)) & 7) * 2 - 7;
    const int32_t ly = ((y + (o >> 3)) & 7) * 2 - 7;
    int32_t t = (((dx * sux[id] + dy * suy[id]) * sinv[id]) >> 16) + 128;
    t = t < 0 ? 0 : t > 255 ? 255 : t;
    return lx * lx + ly * ly < ((t * 132) >> 8) ? 1 : 0;
  }
  const int32_t v = dx * sux[id] + dy * suy[id];
  if (m == 4) return v > 0 ? 1 : 0;
  return v > 0 && dx * svx[id] + dy * svy[id] > 0 ? 1 : 0;
}

static int32_t freeId() {
  int32_t id = lastId;
  for (int n = 0; n < 255; n++) {
    id = id >= 255 ? 1 : id + 1;
    if (ref[id] == 0) {
      lastId = id;
      return id;
    }
  }
  return 0;
}

// how many of the panel's LEDs hold their full stack, Q8
static inline int32_t coverage() { return (total * 256) / (N * cap); }

// ---- pasting ------------------------------------------------------------------

static void beginPaste(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  const int32_t id = freeId();
  if (!id) return;
  design(id, x0, y0, x1, y1);
  ref[id]++;
  pa = 1;
  pid = id;
  pfront = (y0 < 0 ? 0 : y0) << 8;
}

// the bill poster's choice: of six sheets, the one over the worst-torn wall
static void choosePaste() {
  int32_t best = -1;
  int32_t bx0 = 0, by0 = 0, bw = 64, bh = 64;
  for (int c = 0; c < 6; c++) {
    const int32_t r = rndi(8);
    const int32_t w = r < 3 ? 64 : r < 6 ? 32 : 48;
    const int32_t x0 = w == 64 ? (rndi(3) - 1) * 8 : rndi(10) * 8 - 16;
    const int32_t h = 40 + 8 * rndi(12);
    const int32_t y0 = rndi(18) * 8 - 16;
    const int32_t ax0 = x0 < 0 ? 0 : x0;
    const int32_t ax1 = x0 + w > W ? W : x0 + w;
    const int32_t ay0 = y0 < 0 ? 0 : y0;
    const int32_t ay1 = y0 + h > H ? H : y0 + h;
    if (ax1 - ax0 < 24 || ay1 - ay0 < 24) continue;
    int32_t sum = 0;
    int32_t n = 0;
    for (int32_t y = ay0 + 3; y < ay1; y += 8)
      for (int32_t x = ax0 + 3; x < ax1; x += 8) {
        const int i = y * W + x;
        sum += (cap - cnt[i]) * 4 + (bk[i] ? 2 : 0);
        n++;
      }
    const int32_t score = (sum * 256) / n + (n >> 2) + rndi(40);
    if (score > best) {
      best = score;
      bx0 = x0;
      by0 = y0;
      bw = w;
      bh = h;
    }
  }
  if (best >= 0) beginPaste(bx0, by0, bx0 + bw, by0 + bh);
}

static void stepPaste() {
  if (!pa) return;
  const int32_t id = pid;
  const int32_t f0 = pfront;
  const int32_t f1 = f0 + 384;
  pfront = f1;
  const int32_t x0 = sx0[id] < 0 ? 0 : sx0[id];
  const int32_t x1 = sx1[id] > W ? W : sx1[id];
  const int32_t yEnd = sy1[id] > H ? H : sy1[id];
  const int32_t ya = (f0 + 255) >> 8;
  int32_t yb = (f1 + 255) >> 8;
  if (yb > yEnd) yb = yEnd;
  for (int32_t y = ya; y < yb; y++)
    for (int32_t x = x0; x < x1; x++) push(y * W + x, id);
  if (yb >= yEnd) {
    pa = 0;
    ref[id]--;
  }
}

// ---- tearing ------------------------------------------------------------------

// the strip's half width at s along it, Q8
static inline int32_t widthAt(int t, int32_t s) {
  const int32_t si = s >> 8;
  int32_t e = 256;
  if (si < 10) e = 96 + (s * 160) / 2560;
  const int32_t rem = tlen[t] - si;
  if (rem < 16) e = rem <= 0 ? 0 : (e * rem) >> 4;
  const int32_t n = noise1(tseed[t], s, 3);
  return (((tw[t] * e) >> 8) * (160 + ((n * trag[t]) >> 8))) >> 8;
}

static void launch(int t, int32_t x, int32_t y, int32_t a, int32_t len, int32_t w, int32_t rag, int32_t deep,
                   int32_t shr, int32_t bkv, int32_t spd) {
  ta[t] = 1;
  tox[t] = (x << 8) + 128;
  toy[t] = (y << 8) + 128;
  tux[t] = SIN[(a + 256) & 1023];
  tuy[t] = SIN[a & 1023];
  tlen[t] = len;
  tw[t] = w;
  trag[t] = rag;
  tdeep[t] = deep;
  tshr[t] = shr;
  tbk[t] = bkv;
  trw[t] = w < 1536 ? 320 + ((w * 400) >> 11) : 620;
  tfront[t] = 0;
  tspd[t] = spd;
  tseed[t] = rnd();
}

// the paste's hold, from the knob: how deep a tear goes, how much narrower each
// sheet under the top tears, and how much white backing stays behind
static void hold(int32_t* deepOut, int32_t* shrOut, int32_t* bkOut) {
  const int32_t p = k3s;
  const int32_t dmax = ((4096 - p) * (cap - 1)) >> 13;
  const int32_t deep = 1 + rndi(dmax + 1) + (p < -2048 && cap > 1 ? 1 : 0);
  *shrOut = 30 + (((p + 4096) * 80) >> 13);
  *bkOut = p < -1024 ? 0 : ((p + 1024) * 150) / 5120;
  *deepOut = deep > cap ? cap : deep;
}

// a hand comes by: of four grips, the one with the most paper ahead of it
static void chooseTear(int t) {
  const int32_t r = k1s;
  const int32_t wq = r < 0 ? 1536 + ((r * 896) >> 12) : 1536 + ((r * 2304) >> 12);
  const int32_t lenLo = r < 0 ? 30 - ((r * 20) >> 12) : 30 - ((r * 12) >> 12);
  const int32_t lenSpan = r < 0 ? 60 - ((r * 10) >> 12) : 60 - ((r * 28) >> 12);
  const int32_t rag = 110 + ((r * (r < 0 ? 70 : 80)) >> 12);
  const int32_t spd = r < 0 ? 320 + ((r * 120) >> 12) : 320 + ((r * 320) >> 12);
  // a patient hand pulls straight down, a hurried one any which way
  const int32_t spread = r < 0 ? 400 + ((r * 300) >> 12) : 400;
  const int32_t sideP = r < 0 ? 20 + ((r * 20) >> 12) : 20;
  int32_t best = -1;
  int32_t bx = 0, by = 0, ba = 256, blen = 40;
  for (int c = 0; c < 4; c++) {
    const int32_t x = rndi(W);
    const int32_t y = rndi(H - 24);
    const bool side = rndi(100) < sideP;
    int32_t a;
    if (side) {
      const int32_t lr = rndi(2) ? 0 : 512;
      a = lr + rndi(200) - 100;
    } else {
      a = 256 + rndi(spread) - (spread >> 1);
    }
    const int32_t len = lenLo + rndi(lenSpan);
    const int32_t ux = SIN[(a + 256) & 1023];
    const int32_t uy = SIN[a & 1023];
    int32_t sum = 0;
    for (int32_t s = 0; s < len; s += 4) {
      const int32_t px = x + ((s * ux) >> 14);
      const int32_t py = y + ((s * uy) >> 14);
      if (px < 0 || px >= W || py < 0 || py >= H) break;
      sum += cnt[py * W + px];
    }
    const int32_t score = sum * 8 + rndi(16);
    if (score > best) {
      best = score;
      bx = x;
      by = y;
      ba = a & 1023;
      blen = len;
    }
  }
  int32_t deep, shr, bkv;
  hold(&deep, &shr, &bkv);
  const int32_t w = (wq * (180 + rndi(152))) >> 8;
  const int32_t extra = k3s > 0 ? (k3s * 40) >> 12 : 0;
  launch(t, bx, by, ba, blen, w, rag + extra, deep, shr, bkv, spd);
}

// someone rips a long strip from the top of the wall to the bottom
static void bigRip(int t) {
  const int32_t x = 8 + rndi(W - 16);
  const int32_t a = 256 + rndi(120) - 60;
  int32_t deep, shr, bkv;
  hold(&deep, &shr, &bkv);
  const int32_t y = rndi(6);
  const int32_t len = 124 + rndi(16);
  const int32_t w = 2560 + rndi(1536);
  launch(t, x, y, a, len, w, 170, cap, shr >> 1, bkv, 560);
}

static void stepTear(int t) {
  const int32_t f0 = tfront[t];
  const int32_t f1 = f0 + tspd[t];
  tfront[t] = f1;
  const int32_t lenq = tlen[t] << 8;
  const int32_t ox = tox[t];
  const int32_t oy = toy[t];
  const int32_t ux = tux[t];
  const int32_t uy = tuy[t];
  const int32_t sb = f1 > lenq ? lenq : f1;
  if (sb > f0) {
    const int32_t dm = ((tw[t] * (160 + trag[t])) >> 8) + 1280;
    int32_t xa = 9999, xb = -9999, ya = 9999, yb = -9999;
    for (int c = 0; c < 4; c++) {
      const int32_t s = (c & 1) ? sb : f0;
      const int32_t d = (c & 2) ? dm : -dm;
      const int32_t px = (ox + ((s * ux - d * uy) >> 14)) >> 8;
      const int32_t py = (oy + ((s * uy + d * ux) >> 14)) >> 8;
      if (px < xa) xa = px;
      if (px > xb) xb = px;
      if (py < ya) ya = py;
      if (py > yb) yb = py;
    }
    xa = xa < 0 ? 0 : xa;
    ya = ya < 0 ? 0 : ya;
    xb = xb > W - 1 ? W - 1 : xb;
    yb = yb > H - 1 ? H - 1 : yb;
    const uint32_t seed = tseed[t];
    const int32_t deep = tdeep[t];
    const int32_t shr = tshr[t];
    const int32_t bkp = tbk[t];
    const int32_t sw = (tw[t] * shr) >> 8;
    const int32_t stp = sw > 700 ? sw : 700;
    for (int32_t y = ya; y <= yb; y++) {
      const int32_t dy = (y << 8) + 128 - oy;
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t dx = (x << 8) + 128 - ox;
        const int32_t s = (dx * ux + dy * uy) >> 14;
        if (s < f0 || s >= sb) continue;
        int32_t d = (dy * ux - dx * uy) >> 14;
        if (d < 0) d = -d;
        const int32_t w = widthAt(t, s) + (((noise2(seed, x, y, 2) - 128) * 3) >> 1);
        const int32_t rw = 96 + ((noise1(seed ^ 0x1d3fu, s, 3) * trw[t]) >> 8);
        if (d >= w + rw) continue;
        const int i = y * W + x;
        int32_t pops = 0;
        int32_t edge = w;
        for (int32_t j = 0; j < deep; j++) {
          const int32_t wj = j == 0 ? w : w - j * stp - (noise1(seed + 977u * (uint32_t)j, s, 2) << 1);
          if (d < wj) pops++;
          else {
            edge = wj;
            break;
          }
        }
        int32_t gone = 0;
        while (gone < pops && cnt[i] > 0) {
          pop(i);
          gone++;
        }
        if (gone) bk[i] = noise2(seed ^ 0x2c1bu, x, y, 2) < bkp ? 216 : 0;
        if (pops < deep && cnt[i] > 0 && d < edge + (pops ? rw >> 1 : rw) && !bk[i]) rm[i] = (uint8_t)(184 + (noise2(seed ^ 0x51e7u, x, y, 1) >> 2));
      }
    }
  }
  if (f1 >= lenq + CURL) ta[t] = 0;
}

// a scrap of paper standing over three or four lower neighbours has nothing left to
// hold it and comes away; four rows a step, the whole wall every 32 steps
static void scraps() {
  const int32_t y0 = (now * 4) & (H - 1);
  for (int32_t y = y0; y < y0 + 4; y++)
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t c = cnt[i];
      if (!c) continue;
      int32_t low = 0;
      if (x > 0 && cnt[i - 1] < c) low++;
      if (x < W - 1 && cnt[i + 1] < c) low++;
      if (y > 0 && cnt[i - W] < c) low++;
      if (y < H - 1 && cnt[i + W] < c) low++;
      if (low >= 3) {
        pop(i);
        bk[i] = 0;
      }
    }
}

// ---- the street's rhythm ------------------------------------------------------

static void crewRows(bool all) {
  const int32_t rows = all ? 6 : 2 + rndi(2);
  int32_t y = all ? 0 : rndi(8) * 8;
  int32_t n = 0;
  while (y < H && n < rows) {
    int32_t h = 32 + 8 * rndi(4);
    if (H - y < 40) h = H - y;
    qy0[n] = y;
    qh[n] = h;
    y += h;
    n++;
  }
  qn = n;
  qi = 0;
}

static void step() {
  now++;
  cap = 1 + ((k2s + 512) >> 10);
  if (pa) stepPaste();
  else if (qi < qn) {
    const int32_t k = qi++;
    beginPaste(0, qy0[k], W, qy0[k] + qh[k]);
  } else if (--pasteT <= 0) {
    choosePaste();
    const int32_t c = coverage();
    pasteT = 150 + ((c * c) >> 6) + rndi(120);
  }
  if (--crewT <= 0) {
    crewRows(false);
    crewT = 7000 + rndi(7000);
  }
  int32_t busy = 0;
  for (int t = 0; t < MAXT; t++)
    if (ta[t]) busy++;
  if (--bigT <= 0 && busy < MAXT) {
    for (int t = 0; t < MAXT; t++)
      if (!ta[t]) {
        bigRip(t);
        break;
      }
    bigT = 2500 + rndi(3500);
  } else if (--tearT <= 0 && busy < MAXT) {
    for (int t = 0; t < MAXT; t++)
      if (!ta[t]) {
        chooseTear(t);
        break;
      }
    const int32_t r = k1s;
    const int32_t c = coverage();
    const int32_t kf = r < 0 ? 256 + ((r * 100) >> 12) : 256 + ((r * 200) >> 12);
    const int32_t gap = 25 + (((((256 - c) * (256 - c)) >> 7) * kf) >> 8);
    tearT = gap + rndi(gap >> 1);
  }
  for (int t = 0; t < MAXT; t++)
    if (ta[t]) stepTear(t);
  scraps();
}

void setup() {
  if (!stk) stk = (uint32_t*)PFMem::alloc(N * sizeof(uint32_t));
  if (!stk5) stk5 = (uint8_t*)PFMem::alloc(N);
  if (!cnt) cnt = (uint8_t*)PFMem::alloc(N);
  if (!bk) bk = (uint8_t*)PFMem::alloc(N);
  if (!rm) rm = (uint8_t*)PFMem::alloc(N);
  if (!cb) cb = (uint8_t*)PFMem::alloc(N);
  if (!pk) pk = (uint8_t*)PFMem::alloc(N);
  if (!sh) sh = (uint8_t*)PFMem::alloc(N);
  if (!TX) TX = (int8_t*)PFMem::alloc(N);
  if (!SQ) SQ = (uint8_t*)PFMem::alloc(NSQ);
  if (!stk || !stk5 || !cnt || !bk || !rm || !cb || !pk || !sh || !TX || !SQ) return;
  if (!tabled) tables();
  first = true;
  filled = false;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = k2s = k3s = k4s = 0;
  cap = 3;
  total = 0;
  for (int i = 0; i < N; i++) {
    stk[i] = 0;
    stk5[i] = cnt[i] = bk[i] = rm[i] = cb[i] = pk[i] = sh[i] = 0;
  }
  for (int id = 0; id < 256; id++) {
    ref[id] = 0;
    sx0[id] = sy0[id] = sx1[id] = sy1[id] = 0;
    sg[id] = sc2[id] = sc3[id] = sm[id] = 0;
    sby0[id] = sby1[id] = scx[id] = scy[id] = 0;
    sr2[id] = sr2b[id] = 0;
    sux[id] = suy[id] = svx[id] = svy[id] = 0;
    soff[id] = sinv[id] = sborn[id] = 0;
  }
  for (int j = 0; j < 768; j++) fr[j] = fg[j] = fb[j] = 0;
  lastId = 0;
  for (int t = 0; t < MAXT; t++) {
    ta[t] = 0;
    tox[t] = toy[t] = tux[t] = tuy[t] = tlen[t] = tw[t] = trag[t] = 0;
    tdeep[t] = tshr[t] = tbk[t] = trw[t] = tfront[t] = tspd[t] = 0;
    tseed[t] = 0;
  }
  pa = pid = pfront = 0;
  qn = qi = 0;
  for (int k = 0; k < 6; k++) qy0[k] = qh[k] = 0;
  tearT = pasteT = bigT = crewT = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  built = true;
}

// the wall as it is a couple of minutes into a day's posting and tearing
static void prefill() {
  cap = 1 + ((k2s + 512) >> 10);
  for (int k = 0; k < 3; k++) {
    crewRows(true);
    while (qi < qn) {
      const int32_t q = qi++;
      beginPaste(0, qy0[q], W, qy0[q] + qh[q]);
      while (pa) stepPaste();
    }
    now += 400;
  }
  qn = 0;
  qi = 0;
  tearT = 20;
  pasteT = 300;
  bigT = 1500 + rndi(3000);
  crewT = 6000 + rndi(6000);
  for (int i = 0; i < 6000; i++) step();
  for (int i = 0; i < 3000; i++) {
    bool mid = false;
    for (int t = 0; t < MAXT; t++)
      if (ta[t] && tfront[t] * 5 > (tlen[t] << 9) && tfront[t] < (tlen[t] << 8)) mid = true;
    if (mid) break;
    step();
  }
  filled = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = ripK < -1.0f ? -1.0f : ripK > 1.0f ? 1.0f : ripK;
  const float k2 = sheetsK < 0.0f ? 0.0f : sheetsK > 4.0f ? 4.0f : sheetsK;
  const float k3 = pasteK < -1.0f ? -1.0f : pasteK > 1.0f ? 1.0f : pasteK;
  const float k4 = inkK < -1.0f ? -1.0f : inkK > 1.0f ? 1.0f : inkK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s = t2;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ripK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sheetsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &pasteK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &inkK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// ---- drawing ----------------------------------------------------------------

// each live sheet's inks, bleached by how long the sun has had them
static void inks() {
  const int32_t k4 = k4s;
  const int32_t rate = k4 < 0 ? ((k4 + 4096) * 961) >> 12 : 961 + ((k4 * 7000) >> 12);
  for (int id = 1; id < 256; id++) {
    if (ref[id] <= 0) continue;
    int32_t age = now - sborn[id];
    if (age > 200000) age = 200000;
    int32_t f = (age * rate) >> 16;
    if (f > 208) f = 208;
    for (int k = 0; k < 3; k++) {
      const int32_t p = k == 0 ? sg[id] : k == 1 ? sc2[id] : sc3[id];
      const int j = id * 3 + k;
      fr[j] = (uint8_t)(PR[p] + (((SUNR - PR[p]) * f) >> 8));
      fg[j] = (uint8_t)(PG[p] + (((SUNG - PG[p]) * f) >> 8));
      fb[j] = (uint8_t)(PB[p] + (((SUNB - PB[p]) * f) >> 8));
    }
  }
}

// the curl of paper rolling back at a tear's front, and its shadow on the paper ahead
static void curl(int t) {
  const int32_t front = tfront[t];
  const int32_t lenq = tlen[t] << 8;
  const int32_t ox = tox[t];
  const int32_t oy = toy[t];
  const int32_t ux = tux[t];
  const int32_t uy = tuy[t];
  const int32_t s0 = front - CURL < 0 ? 0 : front - CURL;
  const int32_t s1 = front + 512 > lenq ? lenq : front + 512;
  if (s1 <= s0) return;
  const int32_t dm = ((tw[t] * (160 + trag[t])) >> 8) + 512;
  int32_t xa = 9999, xb = -9999, ya = 9999, yb = -9999;
  for (int c = 0; c < 4; c++) {
    const int32_t s = (c & 1) ? s1 : s0;
    const int32_t d = (c & 2) ? dm : -dm;
    const int32_t px = (ox + ((s * ux - d * uy) >> 14)) >> 8;
    const int32_t py = (oy + ((s * uy + d * ux) >> 14)) >> 8;
    if (px < xa) xa = px;
    if (px > xb) xb = px;
    if (py < ya) ya = py;
    if (py > yb) yb = py;
  }
  xa = xa < 0 ? 0 : xa;
  ya = ya < 0 ? 0 : ya;
  xb = xb > W - 1 ? W - 1 : xb;
  yb = yb > H - 1 ? H - 1 : yb;
  const uint32_t seed = tseed[t];
  for (int32_t y = ya; y <= yb; y++) {
    const int32_t dy = (y << 8) + 128 - oy;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t dx = (x << 8) + 128 - ox;
      const int32_t s = (dx * ux + dy * uy) >> 14;
      if (s < s0 || s >= s1) continue;
      int32_t d = (dy * ux - dx * uy) >> 14;
      if (d < 0) d = -d;
      const int32_t w = widthAt(t, s) + (((noise2(seed, x, y, 2) - 128) * 3) >> 1);
      if (d >= w) continue;
      const int i = y * W + x;
      if (s >= front) {
        if (!cb[i]) cb[i] = 1;
        continue;
      }
      const int32_t q = (front - s) >> 6;
      int32_t sh = CURLS[q > 15 ? 15 : q];
      if (d > w - 256) sh = (sh * 200) >> 8;
      cb[i] = (uint8_t)sh;
    }
  }
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  inks();
  for (int i = 0; i < N; i++) cb[i] = 0;
  for (int t = 0; t < MAXT; t++)
    if (ta[t]) curl(t);
  const int32_t pf = pfront >> 8;
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t c = cnt[i];
      int32_t r, g, b;
      if (c == 0) {
        const int32_t tx = TX[i];
        r = 118 + tx;
        g = 113 + tx;
        b = 104 + tx;
      } else {
        const int32_t id = (int32_t)(stk[i] & 255u);
        const int k = id * 3 + pk[i];
        r = fr[k];
        g = fg[k];
        b = fb[k];
        const int32_t age = now - sborn[id];
        if (age < DRY + 120) {
          // wet: darker, and the sheet under it shows through
          const int32_t del = (noise2(0x77d1u, x, y, 3) * 120) >> 8;
          int32_t wv = 256 - (((age - del) * 102) >> 6);
          if (wv > 256) wv = 256;
          if (wv > 0) {
            int32_t ur, ug, ub;
            if (c > 1) {
              const int32_t u = (int32_t)((stk[i] >> 8) & 255u);
              const int ku = u * 3 + part(u, x, y);
              ur = fr[ku];
              ug = fg[ku];
              ub = fb[ku];
            } else {
              ur = 118 + TX[i];
              ug = 113 + TX[i];
              ub = 104 + TX[i];
            }
            const int32_t dk = 256 - ((wv * 56) >> 8);
            const int32_t m = (wv * 60) >> 8;
            r = (r * dk) >> 8;
            g = (g * dk) >> 8;
            b = (b * dk) >> 8;
            r += ((ur - r) * m) >> 8;
            g += ((ug - g) * m) >> 8;
            b += ((ub - b) * m) >> 8;
          }
        }
        // a shadow where a neighbour's sheet stands over this one
        const int32_t shade = sh[i];
        const int32_t e = rm[i];
        if (e) {
          r += ((BKR - r) * e) >> 8;
          g += ((BKG - g) * e) >> 8;
          b += ((BKB - b) * e) >> 8;
        } else if (shade) {
          r = (r * (256 - shade)) >> 8;
          g = (g * (256 - shade)) >> 8;
          b = (b * (256 - shade)) >> 8;
        }
        if (pa && id == pid && y < pf && y >= pf - 3) {
          r += ((255 - r) * 70) >> 8;
          g += ((255 - g) * 70) >> 8;
          b += ((255 - b) * 70) >> 8;
        }
      }
      const int32_t a = bk[i];
      if (a) {
        r += ((BKR - r) * a) >> 8;
        g += ((BKG - g) * a) >> 8;
        b += ((BKB - b) * a) >> 8;
      }
      const int32_t q = cb[i];
      if (q == 1) {
        r = (r * 150) >> 8;
        g = (g * 150) >> 8;
        b = (b * 150) >> 8;
      } else if (q) {
        r = (BKR * q) >> 8;
        g = (BKG * q) >> 8;
        b = (BKB * q) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace Decollage
