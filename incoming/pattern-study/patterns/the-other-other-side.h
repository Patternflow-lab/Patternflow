// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: The Other Other Side
// Author:  patternflow-lab
// Lineage: the trihexaflexagon (Arthur H. Stone, 1939), as Martin Gardner told it in Scientific American, December 1956
// Twin:    incoming/pattern-study/patterns/the-other-other-side.js (the JavaScript is the source of truth)
// Round:   678
//
// The device's copy of The Other Other Side, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The paper is kept from frame to frame in a layer of its own, with how much still shows through it in the top
// byte, and only the rows a hexagon has moved on are drawn again, from the first LED of it to the last. What is behind
// the wall changes all the time and is put under it at the very end. Every pixel is integer; three float divisions an
// edge say where on a row to start and stop, and err to the side of looking.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace TheOtherOtherSide {
const char* NAME = "The Other Other Side";
const char* const KNOB_LABELS[4] = {"Pinch", "Hexagons", "Brush", "Askew"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t ONE = 65536;   // one whole flex
constexpr int32_t MOST = 80;
constexpr int32_t SHEETS = 12, POTS_N = 6;
// What can be painted on a sheet: strokes from one place on its triangle to another, across the sheet and up it in 1024ths,
// how wide, and which of the two pots it comes out of. The three corners are (0,0), (1024,0) and (512,887).
static const int16_t PAINTS[SHEETS][31] = {
    {3, 0, 0, 0, 0, 470, -1, 1024, 0, 1024, 0, 400, 1, 512, 887, 512, 887, 330, 1},
    {3, 0, 0, 700, 404, 210, -1, 1024, 0, 1024, 0, 330, 1, 512, 887, 512, 887, 330, 1},
    {2, 0, 0, 1024, 0, 230, -1, 512, 887, 512, 887, 480, 1},
    {2, 1024, 0, 512, 887, 270, 1, 0, 0, 0, 0, 430, -1},
    {3, 512, 296, 512, 296, 300, -1, 0, 0, 0, 0, 250, 1, 1024, 0, 1024, 0, 200, 1},
    {4, 512, 0, 256, 443, 190, 1, 1024, 0, 1024, 0, 330, -1, 512, 887, 512, 887, 200, -1, 0, 0, 0, 0, 180, -1},
    {2, 0, 0, 512, 887, 200, 1, 1024, 0, 512, 296, 230, -1},
    {5, 512, 0, 512, 296, 180, -1, 768, 443, 512, 296, 180, -1, 256, 443, 512, 296, 180, -1, 0, 0, 0, 0, 300, 1, 1024, 0, 1024, 0, 200, 1},
    {2, 0, 0, 0, 0, 760, -1, 768, 443, 768, 443, 260, 1},
    {3, 768, 0, 768, 443, 190, -1, 0, 0, 256, 148, 230, 1, 512, 887, 512, 887, 260, 1},
    {3, 512, 0, 512, 0, 300, -1, 256, 443, 256, 443, 300, 1, 768, 443, 768, 443, 220, -1},
    {3, 1024, 0, 256, 443, 170, -1, 512, 887, 512, 887, 420, 1, 0, 0, 0, 0, 240, 1},
};
// six pots of colour go together: a dark, a light, and four that shout; and what shines through where the wall is open
static const uint32_t POTS[POTS_N][6] = {
    {0x10124a, 0xf6ecd6, 0xff4028, 0xffc81e, 0x1e50dc, 0x0a8055},
    {0x2e0a48, 0xffdce0, 0xff3278, 0xff8c14, 0x28d2c8, 0x6e28c8},
    {0x053828, 0xe6ffdc, 0xaae61e, 0xffb400, 0xff5a46, 0x00968c},
    {0x081a38, 0xe6f5ff, 0x32b4ff, 0xffe632, 0xff461e, 0x1e46e6},
    {0x2c0814, 0xfff0d2, 0xd2143c, 0xffa014, 0xff5a14, 0xb41478},
    {0x281450, 0xf0e6ff, 0xa078ff, 0xffaa6e, 0x3ce6dc, 0xff4696},
};
static const uint32_t GLOW[POTS_N][2] = {{0xfff0d2, 0xff6eb4}, {0xfffcb4, 0xbef032}, {0xffebff, 0xb978ff}, {0xf5ffbe, 0x78eb82}, {0xdcffff, 0x32c3f5}, {0xfffcd2, 0xffdc1e}};  // near the lamp and far from it
// how the pots are used: the bare paper, three rings of the one, three rings of the other, inmost first
static const uint8_t USES[6][7] = {{0, 2, 1, 3, 3, 0, 4}, {1, 2, 0, 3, 4, 1, 0}, {2, 1, 0, 3, 0, 3, 1}, {3, 0, 2, 1, 4, 1, 0}, {4, 1, 3, 0, 2, 1, 0}, {5, 3, 0, 1, 1, 0, 2}};
static const int16_t RINGS[8] = {0, 44, 72, 100, 156, 182, 210, 256};  // where one colour stops
static const int32_t RSIZE[6] = {0, 9472, 6298, 4736, 3789, 3149};

struct Hex {
  int32_t x, y, s, v, goal, face, wait, own, ox, oy, as;  // as: how it stood when it was last drawn
  int16_t l, t, r, b;                                    // and where
  int8_t row, col;
  uint8_t odd, paint[3], use[3], era[3], seen[3];
};

static int32_t SIN[1280];
static int32_t FOLD[257][4];
static Hex A[MOST];
static uint8_t* TEX = nullptr;
static uint32_t *lut = nullptr, *pix = nullptr;
static int32_t* sums = nullptr;
static uint32_t ramp[256];
static int16_t from[H], upto[H];  // what is drawn again of each row
static uint32_t rs = 1;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, wide = 0, per = 0, rows = 0, lampx = 0, lampy = 0, many = 0, era = 0, pots[2] = {0, 0}, shine = 256, next_ = 0, sweep = 0, grand = 0, lit_ = -1;
static bool init = false, made = false, all = true;

float pinchK = 0.0f, hexagonsK = 2.0f, brushK = 0.0f, askewK = 0.06f;  // where the Lab opens them

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static int32_t isqrt(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 1u << 15; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static inline uint32_t rgb(int32_t r, int32_t g, int32_t b) { return (uint32_t)((r << 16) | (g << 8) | b); }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >> 8) & 0xff00);
}
static inline uint32_t dim(uint32_t a, uint32_t k) { return ((((a & 0xff00ff) * k) >> 8) & 0xff00ff) | ((((a & 0xff00) * k) >> 8) & 0xff00); }
// paper laid over what is there, which is let through less
static inline uint32_t over(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >> 8) & 0xff00ff) | ((((a >> 8) & 0xff00ff) * z + ((b >> 8) & 255) * k) & 0xff00ff00);
}
static int32_t rnd(int32_t n) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * (uint32_t)n) >> 16);
}

void setup() {
  if (!TEX) TEX = (uint8_t*)PFMem::alloc(SHEETS * 4096 + 65);
  if (!lut) lut = (uint32_t*)PFMem::alloc(36 * 256 * sizeof(uint32_t));
  if (!sums) sums = (int32_t*)PFMem::alloc(513 * 3 * sizeof(int32_t));
  if (!pix) pix = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
  if (!TEX || !lut || !sums || !pix) return;
  for (int32_t a = 0; a < 1280; a++) {  // Bhaskara's sine, 1024 to the turn and a quarter more, Q14
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SIN[a] = a & 512 ? -v : v;
  }
  // Every triangle keeps its shape while the hexagon folds. Three corners go down (or up) by b until they meet under the
  // middle; the other three are carried e down by the paper between. Across and down for both, Q14, for b from 0 to 90 degrees.
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t c = SIN[256 + i], s = SIN[i], a = c >> 1, n = (a * a + s * s) >> 14, r = isqrt((uint32_t)imax((n << 14) - 67108864, 0));
    FOLD[i][0] = c, FOLD[i][1] = s, FOLD[i][2] = (a * 8192 + s * r) / n, FOLD[i][3] = (s * 8192 - a * r) / n;
  }
  // each sheet on 64 x 64, the triangle 32 to a side and 16 in from the edges; 128 is bare paper
  for (int32_t k = 0; k < SHEETS; k++) {
    for (int32_t j = 0; j < 64; j++) {
      for (int32_t i = 0; i < 64; i++) {
        int32_t u = imax(i - 16, 0), v = imax(j - 16, 0);
        const int32_t over = u + v - 32;  // off the sheet it is as it is at the edge
        if (over > 0) u = clip(u - (over >> 1), 0, 32), v = 32 - u;
        const int32_t x = u * 32 + v * 16, y = v * 887 / 32;
        int32_t up = 0, dn = 0;
        for (int32_t q = 0; q < PAINTS[k][0]; q++) {
          const int16_t* S = PAINTS[k] + 1 + q * 6;
          const int32_t dx = S[2] - S[0], dy = S[3] - S[1], l = dx * dx + dy * dy, px = x - S[0], py = y - S[1];
          const int32_t t = l ? clip((px * dx + py * dy) * 64 / l, 0, 64) : 0, ex = px - dx * t / 64, ey = py - dy * t / 64;
          const int32_t d = (S[4] - isqrt((uint32_t)(ex * ex + ey * ey))) * 128 / S[4];
          if (S[5] > 0) up = imax(up, d);
          else dn = imax(dn, d);
        }
        TEX[k * 4096 + j * 64 + i] = (uint8_t)clip(128 + up - dn, 0, 255);
      }
    }
  }
}

// ---- the wall ------------------------------------------------------------------
static inline int32_t at(int32_t r, int32_t c) { return r < 0 || r >= rows || c < 0 || c >= per ? -1 : r * per + c; }
static int32_t beside(int32_t i, int32_t k) {  // the six next to it
  const Hex& h = A[i];
  const int32_t o = h.row & 1;
  return k < 2 ? at(h.row, h.col + (k ? 1 : -1)) : at(h.row + (k & 1 ? 1 : -1), h.col + (k < 4 ? o : o - 1));
}
static void repaint(int32_t i, int32_t q) {
  Hex& h = A[i];
  int32_t u = 0;
  for (int32_t go = 0; go < 8; go++) {  // not on the same ground as anybody beside it
    u = rnd(6);
    bool ok = u != h.use[(q + 2) % 3];
    for (int32_t k = 0; k < 6 && ok; k++) {
      const int32_t j = beside(i, k);
      if (j >= 0 && A[j].use[A[j].face % 3] == u) ok = false;
    }
    if (ok) break;
  }
  h.use[q] = (uint8_t)u;
  h.paint[q] = (uint8_t)rnd(SHEETS);
  h.era[q] = (uint8_t)era;
  h.seen[q] = (uint8_t)rnd(3);
}
static void hang(int32_t n) {
  wide = n;
  const int32_t R = RSIZE[n], dx = (R * 7094) >> 12, dy = (R * 3) >> 1;  // 1.732
  const int32_t half = 32 * 256 / dx + 2, up = 64 * 256 / dy + 2;
  per = half * 2 + 1, rows = up * 2 + 1, many = 0;
  for (int32_t r = 0; r < rows; r++) {
    for (int32_t c = 0; c < per; c++) {
      if (many >= MOST) continue;
      Hex& h = A[many++];
      h.row = (int8_t)r, h.col = (int8_t)c;
      h.y = 64 * 256 + (r - up) * dy;
      h.x = 32 * 256 + (c - half) * dx + (r & 1 ? dx >> 1 : 0) - (up & 1 ? dx >> 1 : 0);
      h.own = rnd(512) - 256;
      h.ox = rnd(512) - 256;
      h.oy = rnd(512) - 256;
      h.odd = (uint8_t)rnd(2);
      h.goal = h.face = 9, h.s = 9 * ONE, h.v = 0, h.wait = 0;
      h.use[0] = h.use[1] = h.use[2] = 9;
      h.as = -1, h.l = h.t = 0, h.r = h.b = -1;
    }
  }
  for (int32_t i = 0; i < many; i++)
    for (int32_t q = 0; q < 3; q++) repaint(i, q);
}
static void open() {  // begin with the middle one coming open, and one beside it about to
  const int32_t m = (rows >> 1) * per + (per >> 1);
  A[m].s -= 25000;
  A[beside(m, 2)].wait = 50;
}
static inline bool seenAt(const Hex& h) { return h.x > -4000 && h.x < 20400 && h.y > -4000 && h.y < 36800; }
// who turns next, and after how many ticks
static void stir() {
  sweep++;
  if (sweep % 5 == 4) {  // across the wall, whichever way
    const int32_t a = rnd(1024), cx = SIN[a + 256] >> 6, cy = SIN[a] >> 6;
    for (int32_t i = 0; i < many; i++) {
      Hex& h = A[i];
      if (!h.wait) h.wait = imax(100 + ((((h.x - 8192) >> 6) * cx + ((h.y - 16384) >> 6) * cy) >> 10), 1);
    }
    next_ = 330;
    return;
  }
  for (int32_t k = 0, go = 0; k < 1 + (many >> 4) && go < 40; go++) {
    Hex& h = A[rnd(many)];
    if (h.wait || !seenAt(h) || h.goal * ONE - h.s > 20000) continue;
    h.wait = 1 + rnd(40);
    k++;
  }
  next_ = 80 + rnd(60);
}
static void tick() {
  lampx = (lampx + 8) & 16383, lampy = (lampy + 5) & 16383;
  if (shine < 256) shine++;
  if (--next_ <= 0) stir();
  if (--grand <= 0) {  // once in a while everything is painted afresh from other pots, from the top down
    grand = 2700 + rnd(900);
    const int32_t was = pots[era & 1];
    era = (era + 1) & 255;
    pots[era & 1] = (was + 1 + rnd(POTS_N - 1)) % POTS_N;
    made = false;
    shine = 0;
    for (int32_t i = 0; i < many; i++) A[i].wait = imax(20 + ((A[i].y + 6000) >> 7), 1) + rnd(20);
    next_ = 460;
  }
  const int32_t rest = k1 * 72;  // of ONE
  for (int32_t i = 0; i < many; i++) {
    Hex& h = A[i];
    if (h.wait && !--h.wait) h.goal++;
    const int32_t d = h.goal * ONE + rest - h.s;
    h.v += ((d * 5) >> 10) - ((h.v * 34) >> 8);
    h.v = clip(h.v, -400, 400);
    h.s += h.v;
    if (h.goal > 900) h.goal -= 900, h.face -= 900, h.s -= 900 * ONE;
    const int32_t n = (h.s + 32768) >> 16;
    if (n > h.face) {  // through the middle: here comes the other other side
      h.face = n;
      const int32_t q = n % 3;
      if (h.era[q] != era || ++h.seen[q] > 3) repaint(i, q);
      for (int32_t k = 0; k < 6; k++) {  // and the rest of them feel it
        const int32_t j = beside(i, k);
        if (j >= 0) A[j].v += rnd(2) ? 260 : -260;
      }
    }
  }
}

// ---- colours -------------------------------------------------------------------
// how fast the paint changes across a sheet, Q8
static inline int32_t fine() { return k3 < 0 ? 256 + ((k3 * 175) >> 8) : 256 + ((k3 * 330) >> 8); }
// every pot used every way, as the paint goes from the one middle to the other, with the edges as soft as an LED is wide,
// and twice and four times as soft for when the sheet is seen from the side
static void mixPots() {
  made = all = true;
  const int32_t lev = 128 * 256 * fine() / (RSIZE[wide] * 100) + 1;  // levels to the LED, about
  for (int32_t e = 0; e < 2; e++) {
    for (int32_t u = 0; u < 6; u++) {
      const uint8_t* U = USES[u];
      const uint32_t* P = POTS[pots[e]];
      for (int32_t i = 0, k = 3; i < 512; i++) {  // added up from 128 before to 128 after
        const int32_t l = (i + 128) & 255;
        if (l == 0) k = 0;
        while (l >= RINGS[k + 1]) k++;
        const uint32_t c = P[U[k < 3 ? k + 1 : k == 3 ? 0 : 10 - k]];
        int32_t* q = sums + i * 3;
        q[3] = q[0] + (int32_t)(c >> 16), q[4] = q[1] + (int32_t)((c >> 8) & 255), q[5] = q[2] + (int32_t)(c & 255);
      }
      for (int32_t b = 0; b < 3; b++) {
        const int32_t w = clip(lev << b, 2, 100);
        uint32_t* o = lut + (e * 18 + u * 3 + b) * 256;
        for (int32_t i = 0; i < 256; i++) {
          const int32_t *a = sums + (i + 128 - (w >> 1)) * 3, *z = a + w * 3;
          o[i] = rgb((z[0] - a[0]) / w, (z[1] - a[1]) / w, (z[2] - a[2]) / w);
        }
      }
    }
  }
}
// what comes through from behind, by how far the lamp is; when the pots change it changes with them
static void mixGlow() {
  const uint32_t *a = GLOW[pots[(era + 1) & 1]], *b = GLOW[pots[era & 1]], near = mix(a[0], b[0], (uint32_t)shine), far = mix(a[1], b[1], (uint32_t)shine);
  for (int32_t i = 0; i < 256; i++) ramp[i] = dim(mix(far, near, (uint32_t)(65536 / (256 + i * 14))), (uint32_t)(256 - (i >> 1)));
  lit_ = shine;
}

static inline int32_t knob256(float v) { return clip(PFMath::ifloor(v * 256.0f), -256, 256); }
void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pinchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &hexagonsK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &brushK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &askewK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!pix) return;
  k1 = knob256(pinchK);
  const int32_t n = clip(PFMath::ifloor(hexagonsK + 0.5f), 1, 5), b3 = knob256(brushK), b4 = knob256(askewK);
  const int32_t n4 = b4 > 24 ? b4 - 24 : b4 < -24 ? b4 + 24 : 0;
  if (n4 != k4) all = true;
  k4 = n4;
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    pots[0] = rnd(POTS_N);
    next_ = 150, grand = 2400;
  }
  if (n != wide || b3 != k3) made = false;
  k3 = b3;
  if (n != wide) {
    const bool first = !wide;
    hang(n);
    if (first) open();
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
  if (!made) mixPots();
  if (lit_ != shine) mixGlow();
}

// ---- drawing ---------------------------------------------------------------------
constexpr int32_t LEAN = 5734, SLANT = 2200;                 // how far up and to the left on the panel a thing goes that stands one out from the wall, Q14
constexpr int32_t LX = -7400, LY = -8600, LZ = 11700;        // where the lamp is, Q14
static const int32_t TU[3] = {4096, 12288, 4096}, TV[3] = {4096, 4096, 12288};  // the corners of a sheet, 256ths of a 32nd
static int32_t X[7], Y[7], PX[7], PY[7], PZ[7];

struct Edge {
  int32_t dx, dy, e;
};
static inline Edge edge(int32_t xa, int32_t ya, int32_t xb, int32_t yb, int32_t sx, int32_t sy, int32_t sg, int32_t more) {
  const int32_t dx = xb - xa, dy = yb - ya, l = imax(isqrt((uint32_t)(dx * dx + dy * dy)), 1);
  Edge o;
  o.dx = -dy * 65536 / l * sg, o.dy = dx * 65536 / l * sg;
  o.e = (((sx - xa) * (o.dx >> 4) + (sy - ya) * (o.dy >> 4)) >> 4) + more;
  return o;
}
// what is painted there, Q8, from the four nearest
static inline int32_t paint(const uint8_t* tex, uint32_t u, uint32_t v) {
  const uint8_t* t = tex + (((v >> 10) & 0xfc0) | ((u >> 16) & 63));
  const uint32_t fu = (u >> 8) & 255, fv = (v >> 8) & 255;
  const uint32_t f = (t[0] | ((uint32_t)t[64] << 16)) * (256 - fu) + (t[1] | ((uint32_t)t[65] << 16)) * fu;  // two at a time
  return (int32_t)((((f & 0xffff) >> 4) * (256 - fv) + (f >> 20) * fv) >> 4);
}
static void triangle(int32_t b, int32_t c, int32_t ta, int32_t tb, int32_t tc, const uint8_t* tex, const uint32_t* L, int32_t shade, int32_t rim, int32_t gain, int32_t soft) {
  const int32_t x0 = X[0], y0 = Y[0], x1 = X[b], y1 = Y[b], x2 = X[c], y2 = Y[c];
  const int32_t D = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0), sg = D < 0 ? -1 : 1;
  const int32_t top = imax((imin(imin(y0, y1), y2) - 128) >> 8, 0), bot = imin((imax(imax(y0, y1), y2) + 128) >> 8, H - 1);
  const int32_t lft = imax((imin(imin(x0, x1), x2) - 128) >> 8, 0), rgt = imin((imax(imax(x0, x1), x2) + 128) >> 8, W - 1);
  if (top > bot || lft > rgt) return;
  // how far inside each edge, Q16 of an LED: from a to b, b to c, c to a
  const int32_t sx = lft * 256 + 128, sy = top * 256 + 128;
  Edge E0 = edge(x0, y0, x1, y1, sx, sy, sg, (soft & 1) * 65536), E1 = edge(x1, y1, x2, y2, sx, sy, sg, 0), E2 = edge(x2, y2, x0, y0, sx, sy, sg, (soft >> 1) * 65536);
  int32_t ux = 0, uy = 0, vx = 0, vy = 0;
  uint32_t u0 = 6826 * 256, v0 = 6826 * 256;
  if (iabs(D) > 40000) {
    const int32_t du1 = TU[tb] - TU[ta], du2 = TU[tc] - TU[ta], dv1 = TV[tb] - TV[ta], dv2 = TV[tc] - TV[ta];
    ux = (int32_t)((int64_t)(du1 * (y2 - y0) - du2 * (y1 - y0)) * 65536 / D), uy = (int32_t)((int64_t)(du2 * (x1 - x0) - du1 * (x2 - x0)) * 65536 / D);
    vx = (int32_t)((int64_t)(dv1 * (y2 - y0) - dv2 * (y1 - y0)) * 65536 / D), vy = (int32_t)((int64_t)(dv2 * (x1 - x0) - dv1 * (x2 - x0)) * 65536 / D);
    u0 = (uint32_t)(TU[ta] * 256 + ((int32_t)(uint32_t)((int64_t)(sx - x0) * (ux >> 4) + (int64_t)(sy - y0) * (uy >> 4)) >> 4));
    v0 = (uint32_t)(TV[ta] * 256 + ((int32_t)(uint32_t)((int64_t)(sx - x0) * (vx >> 4) + (int64_t)(sy - y0) * (vy >> 4)) >> 4));
  }
  // Where each edge crosses the row, Q16, how much further the paper is all paper with no edge to see to, and how far the
  // crossing moves to the next row. It need only be near, and errs to the safe side by 256: the LEDs at the ends are looked at.
  const Edge* const E[3] = {&E0, &E1, &E2};
  int32_t at[3], solid[3], move[3], way[3];
  for (int32_t k = 0; k < 3; k++) {
    const int32_t d = E[k]->dx, hard = k == 1 ? 65536 : 32768;
    way[k] = d > 1024 ? 1 : d < -1024 ? -1 : 0;
    if (!way[k]) continue;
    const float per1 = 65536.0f / (float)d;
    at[k] = (int32_t)((float)(-32768 - E[k]->e) * per1), move[k] = (int32_t)((float)-E[k]->dy * per1), solid[k] = (int32_t)((float)(hard + 32768) * per1);
    if (way[k] > 0) at[k] -= 256, solid[k] += 512;
    else at[k] += 256, solid[k] -= 512;
  }
  const int32_t wide1 = rgt - lft;
  for (int32_t y = top; y <= bot; y++, E0.e += E0.dy, E1.e += E1.dy, E2.e += E2.dy, u0 += (uint32_t)uy, v0 += (uint32_t)vy) {
    int32_t in = imax(from[y] - lft, 0), out = imin(wide1, upto[y] - lft), a = in, z = out;
    for (int32_t k = 0; k < 3; k++) {
      if (way[k] > 0) in = imax(in, (at[k] >> 16) + 1), a = imax(a, ((at[k] + solid[k]) >> 16) + 1), at[k] += move[k];
      else if (way[k]) out = imin(out, at[k] >> 16), z = imin(z, (at[k] + solid[k]) >> 16), at[k] += move[k];
      else if (imin(E[k]->e, E[k]->e + wide1 * E[k]->dx) < (k == 1 ? 65536 : 32768)) z = -1;
    }
    if (in > out) continue;
    if (a > z) a = out + 1;
    uint32_t u = u0 + (uint32_t)in * (uint32_t)ux, v = v0 + (uint32_t)in * (uint32_t)vx, *p = pix + y * W + lft + in;
    for (int32_t x = in;; a = W) {
      int32_t e0 = E0.e + x * E0.dx, e1 = E1.e + x * E1.dx, e2 = E2.e + x * E2.dx;
      for (const int32_t to = imin(a - 1, out); x <= to; x++, p++) {
        const int32_t cov = (imin(imin(e0, e2), e1) + 32768) >> 8;
        if (cov > 0) {
          const int32_t k = e1 < 65536 ? (shade * (rim + (((imax(e1, 0) >> 8) * (250 - rim)) >> 8))) >> 8 : shade;
          const uint32_t q = dim(L[((((paint(tex, u, v) - 32768) * gain) >> 16) + 128) & 255], (uint32_t)k);
          *p = cov >= 256 ? q : over(*p, q, (uint32_t)cov);
        }
        e0 += E0.dx, e1 += E1.dx, e2 += E2.dx, u += (uint32_t)ux, v += (uint32_t)vx;
      }
      if (x > out) break;
      for (; x <= z; x++, u += (uint32_t)ux, v += (uint32_t)vx) *p++ = dim(L[((((paint(tex, u, v) - 32768) * gain) >> 16) + 128) & 255], (uint32_t)shade);
      if (x > out) break;
    }
  }
}

// where its seven corners are
static bool place(const Hex& h, int32_t n, int32_t bent, bool cup) {
  const int32_t *F = FOLD[bent], odd = (n + h.odd + (cup ? 1 : 0)) & 1;
  int32_t R = RSIZE[wide], x = h.x, y = h.y, th = 768;
  if (k4 < 0) th += (-k4 * 94) >> 8, R -= (R * -k4 * 34) >> 16;
  else if (k4) th += (h.own * k4) >> 9, x += (((h.ox * k4) >> 8) * R) >> 9, y += (((h.oy * k4) >> 8) * R) >> 9;
  if (x + R < -2000 || x - R > W * 256 + 2000 || y + R * 2 < 0 || y - R * 2 > H * 256) return false;
  const int32_t cb = F[0], sb = F[1], ce = F[2], se = F[3], sign = cup ? 1 : -1;
  const int32_t z0 = cup ? -(sb >> 3) : (sb * 7) >> 3;
  PX[0] = PY[0] = 0, PZ[0] = z0;
  for (int32_t k = 0; k < 6; k++) {
    const int32_t a = (th + ((k * 2731) >> 4)) & 1023, fin = (k + odd) & 1, r = fin ? ce : cb;
    PX[k + 1] = (SIN[a + 256] * r) >> 14, PY[k + 1] = (SIN[a] * r) >> 14, PZ[k + 1] = z0 + sign * (fin ? se : sb);
  }
  for (int32_t k = 0; k < 7; k++) {
    X[k] = x + (((PX[k] - ((PZ[k] * SLANT) >> 14)) * R) >> 14);
    Y[k] = y + (((PY[k] - ((PZ[k] * LEAN) >> 14)) * R) >> 14);
  }
  return true;
}
static inline void again(int32_t l, int32_t t, int32_t r, int32_t b) {
  for (int32_t y = t; y <= b; y++) from[y] = (int16_t)imin(from[y], l), upto[y] = (int16_t)imax(upto[y], r);
}
// what has moved since it was drawn is drawn again, and whatever else is in those rows from the first of it to the last
static void look() {
  for (int32_t y = 0; y < H; y++) from[y] = all ? 0 : W, upto[y] = all ? W - 1 : -1;
  for (int32_t i = 0; i < many; i++) {
    Hex& h = A[i];
    const int32_t n = (h.s + 32768) >> 16, d = h.s - n * ONE, bent = (iabs(d) >> 8) << 1, as = (n << 10) | (d < 0 ? 512 : 0) | bent;
    if (as == h.as && !all) continue;
    h.as = as;
    again(h.l, h.t, h.r, h.b);
    h.l = h.t = 0, h.r = h.b = -1;
    if (!place(h, n, bent, d < 0)) continue;
    int32_t l = X[0], r = X[0], t = Y[0], b = Y[0];
    for (int32_t k = 1; k < 7; k++) l = imin(l, X[k]), r = imax(r, X[k]), t = imin(t, Y[k]), b = imax(b, Y[k]);
    h.l = (int16_t)imax((l - 128) >> 8, 0), h.r = (int16_t)imin((r + 128) >> 8, W - 1), h.t = (int16_t)imax((t - 128) >> 8, 0), h.b = (int16_t)imin((b + 128) >> 8, H - 1);
    again(h.l, h.t, h.r, h.b);
  }
  all = false;
}
static void hexagon(const Hex& h) {
  bool any = false;
  for (int32_t y = h.t; y <= h.b && !any; y++) any = from[y] <= h.r && upto[y] >= h.l;
  if (!any) return;
  const int32_t n = h.as >> 10, bent = h.as & 511, q = n % 3, turn = n / 3 % 3;
  if (!place(h, n, bent, h.as & 512)) return;
  const int32_t cb = FOLD[bent][0];
  int32_t order[6], key[6], rank[6];
  bool facing[6];
  for (int32_t k = 0; k < 6; k++) {
    const int32_t b = k + 1, c = (k + 1) % 6 + 1;
    facing[k] = (X[b] - X[0]) * (Y[c] - Y[0]) - (Y[b] - Y[0]) * (X[c] - X[0]) >= 0;
    key[k] = PY[b] + PY[c];
    int32_t j = k;
    for (; j > 0 && key[order[j - 1]] > key[k]; j--) order[j] = order[j - 1];
    order[j] = k;
  }
  for (int32_t j = 0; j < 6; j++) rank[order[j]] = j;
  const uint8_t* tex = TEX + h.paint[q] * 4096;
  const int32_t gain = fine(), blur = cb > 11000 ? 0 : cb > 3000 ? 1 : 2;
  const uint32_t* L = lut + ((h.era[q] & 1) * 18 + h.use[q] * 3 + blur) * 256;
  for (int32_t j = 0; j < 6; j++) {
    const int32_t k = order[j], b = k + 1, c = (k + 1) % 6 + 1, before = (k + 5) % 6, after = (k + 1) % 6;
    // The light on it: its normal always comes out as long as the triangle is big, 0.866. Paper that has once been folded
    // never lies quite flat again, so each leans out a little from the middle, for the light alone.
    const int32_t ax = (PX[b] - PX[0]) >> 4, ay = (PY[b] - PY[0]) >> 4, az = (PZ[b] - PZ[0]) >> 4, bx = (PX[c] - PX[0]) >> 4, by = (PY[c] - PY[0]) >> 4, bz = (PZ[c] - PZ[0]) >> 4;
    const int32_t nx = ((ay * bz - az * by) >> 10) + ((PX[b] + PX[c]) >> 7), ny = ((az * bx - ax * bz) >> 10) + ((PY[b] + PY[c]) >> 7), nz = (ax * by - ay * bx) >> 10;
    int32_t lit = (nx * LX + ny * LY + nz * LZ) >> 14;
    const bool seen = facing[k];
    if (!seen) lit = -lit;
    const int32_t lamp = (imax(lit, 0) * 178) >> 10, shade = imin(lamp < 72 ? 164 + (lamp >> 1) : 128 + lamp, 256);  // the shadows are half as deep as they would be
    const int32_t soft = (facing[before] == seen && rank[before] > j ? 1 : 0) | (facing[after] == seen && rank[after] > j ? 2 : 0);
    triangle(b, c, turn, (turn + 1 + (k & 1)) % 3, (turn + 2 - (k & 1)) % 3, tex, L, shade, 180 - ((16384 - cb) >> 7), seen ? gain : 0, soft);
  }
}
void draw() {
  if (!pix || !wide) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  // a lamp wanders about behind the wall
  const int32_t cx = 32 + ((SIN[lampx >> 4] * 26) >> 14), cy = 64 + ((SIN[lampy >> 4] * 52) >> 14);
  look();
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = from[y]; x <= upto[y]; x++) pix[y * W + x] = 0xff000000;  // the top byte is how much still shows from behind
  for (int32_t i = 0; i < many; i++) hexagon(A[i]);
  const uint32_t* p = pix;
  for (int32_t y = 0; y < H; y++) {
    const int32_t dy = ((y - cy) * (y - cy)) >> 1;
    for (int32_t x = 0; x < W; x++) {
      uint32_t c = *p++;
      const uint32_t t = c >> 24;
      if (t) c = (c & 0xffffff) + dim(ramp[((x - cx) * (x - cx) + dy) >> 6], t);
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace TheOtherOtherSide
