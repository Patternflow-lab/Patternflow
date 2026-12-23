// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Say When
// Author:  patternflow-lab
// Lineage: refraction through a cylinder of water (Snell's law), the arrow that turns round behind a glass
// Twin:    incoming/pattern-study/patterns/say-when.js (the JavaScript is the source of truth)
// Round:   677
//
// The device's copy of Say When, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer and no libm call runs. setup() takes 321 KB from the heap once: 256 columns of the picture,
// each as the sum of all that came before it, and the same columns as they hang on the wall. A column is painted when it
// comes in on the left, one every five or six ticks. Through water an LED sees a stretch of the picture, wide or narrow,
// and the sums at its two ends give the average of it in one step. Where each LED looks, one over how long the stretch
// is, the colour of the drink and the dark at the edge are worked out once for as long as the glass stays as wide to a
// quarter of an LED, which is most rows of a straight one. The wall is not drawn behind water. A row of a glass that has
// no water in it only touches the glass's two sides and the line of light.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SayWhen {
const char* NAME = "Say When";
const char* const KNOB_LABELS[4] = {"Behind", "Glasses", "When", "Belly"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, FLOOR_ = 118;  // the counter begins there
constexpr int32_t TICK = 16667;                   // 60 ticks a second
constexpr int32_t AHEAD = 96 * 256;               // how much of the picture is ready before it comes in on the left
constexpr int32_t COLS3 = 257 * 3;  // a row of the sums: 256 columns and the first again
constexpr int32_t MOTIFS = 10, BUBBLES = 24, MOST = 8, INKS_N = 12, DRINKS_N = 6, SLIDE = 54;
// a glass from its rim to its foot, 255 for as wide as it gets: pinched, straight, round on a stem; and where the water starts, 256 for the foot
static const uint8_t SHAPES[3][17] = {
    {238, 246, 240, 222, 194, 166, 146, 138, 142, 158, 182, 208, 230, 246, 255, 252, 246},
    {255, 254, 253, 252, 251, 249, 247, 245, 243, 241, 239, 237, 235, 233, 231, 229, 227},
    {186, 204, 222, 238, 250, 255, 252, 240, 218, 182, 130, 70, 34, 26, 26, 26, 26},
};
static const int32_t FOOT[5] = {900, 2100, 2900, 3200, 3300};
static const int32_t DEEP[3] = {246, 248, 180};
static const int32_t WIDE[6] = {0, 26 * 256, 3860, 2520, 1860, 1480};  // the widest a glass gets, by how many there are
static const int32_t BACK[6] = {0, 1000, 1000, 1120, 1300, 1480};
static const uint32_t DRINKS[DRINKS_N] = {0x8cdcff, 0x8cdcff, 0xff78a0, 0xbeff5a, 0xffb43c, 0xbe96ff};  // what is in it: mostly water
constexpr uint32_t COUNTER = 0x1c0c34, SHINE = 0xebf8ff, DARK = 0x141e46;
// what goes by: the ground, and three colours on it; the first and the last stand out from the ground, the middle one does not. Eight by night, four by day
static const uint32_t INKS[INKS_N][4] = {
    {0x080f36, 0xff6414, 0x0046aa, 0xfff0d2},
    {0x0c0616, 0xffd21e, 0x5a1e96, 0x28dcf0},
    {0x2d0736, 0xff468c, 0x6414a0, 0xffe650},
    {0x00362d, 0xbef01e, 0x007850, 0xffa0be},
    {0x360317, 0xffb41e, 0xa0143c, 0xb4ffeb},
    {0x001236, 0x32c8ff, 0x0a3c82, 0xff3c28},
    {0x002d36, 0xff7864, 0x00707a, 0xfff5c8},
    {0x1e0c00, 0xff5a00, 0x7a3200, 0x50f0a0},
    {0xffc814, 0x1e0a32, 0xfff8e6, 0xaa0f32},
    {0xff321e, 0x14081e, 0xffe6be, 0x281482},
    {0x32b4ff, 0x0a1e64, 0xffffff, 0xb4141e},
    {0xff8cb4, 0x500a28, 0xfff0dc, 0x00643c},
};
static const uint8_t REACH[MOTIFS] = {128, 128, 128, 128, 128, 144, 144, 144, 128, 144};  // how long a piece of each goes before it may change

struct Glass {
  int32_t x, x1, x2, from, to, p, wait, r, own, tall, shape, want, lev, tilt, tv, rip, top, bot, base, wy, straw, up, fall;
  uint32_t drink, body, tint[3];
  bool on, out, fizz;
  int16_t R[H];  // how wide it is on every row
  int8_t S[H];   // how far up or down water throws the picture there
};
struct Bubble {
  int32_t x, y, r, g;
  bool on;
};

float behindK = 0.0f, glassesK = 2.0f, whenK = 0.0f, bellyK = 0.06f;  // where the Lab opens them

static uint16_t* sums = nullptr;  // the picture, 256 columns of it, each as the sum of all that came before
static uint32_t* cols = nullptr;  // and as it hangs on the wall
static int16_t SINE[1024], NEAR_[2048], FAR_[2048], MID[129], SIDE[3][129], EASE[SLIDE + 1];
static uint16_t CIRC[129];
static Glass G[MOST];
static Bubble B[BUBBLES];
static uint32_t line[W], keep[W * 12], ink[4];
static int8_t was[MOTIFS];  // the ink each had last time, and one
static uint32_t rs = 1, kinds = 1u << 7, nights = 2, days = 0;
static int32_t t = 0, acc = 0, k1 = 0, k2 = 2, k3 = 0, k4 = 15;
static int32_t head = 0, ahead = 0, scroll = 0, left = 0, kind = 0, lastK = -1, lastJ = -1, nth = 0;
static int32_t n = 2, phase = 0, hold = 0, side = 1, pg = -1, y0 = 0, y1 = 0, v0 = 0, v1 = 0, nb = 0;
static bool init = false;

static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t a, int32_t lo, int32_t hi) { return a < lo ? lo : a > hi ? hi : a; }
static int32_t knob256(float a) { return clip(PFMath::ifloor(a * 256.0f), -256, 256); }
static int32_t rnd(int32_t m) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * (uint32_t)m) >> 16);
}
static int32_t isqrt(int32_t a) {
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= a) r += b;
  return r;
}
static inline uint32_t rgb(uint32_t r, uint32_t g, uint32_t b) { return (r << 16) | (g << 8) | b; }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t p = a & 0xff00ff, g = a & 0xff00;  // red and blue in one go
  return ((((p << 8) + ((b & 0xff00ff) - p) * k) >> 8) & 0xff00ff) | ((((g << 8) + ((b & 0xff00) - g) * k) >> 8) & 0xff00);
}

// ---- the picture that goes by ------------------------------------------------
static bool oval(int32_t u, int32_t v, int32_t a, int32_t b) {
  u = u * 128 / a, v = v * 128 / b;
  return u * u + v * v < 16384;
}
// which ink: u to the right, v down, eighths of an LED; every one of them faces right
static int32_t motif(int32_t u, int32_t v) {
  switch (kind) {
    case 0: return ((u + v) >> 7) & 3;                         // stripes
    case 1: return ((u + iabs((v & 511) - 256)) >> 7) & 3;     // chevrons, two rows
    case 2: return ((u + iabs((v & 1023) - 512)) >> 7) & 3;    // one row
    case 3: {                                                  // pennants
      const bool odd = ((u >> 8) + (v >> 8)) & 1;
      return iabs((v & 255) - 128) * 2 + (u & 255) < 250 ? (odd ? 1 : 3) : odd ? 0 : 2;
    }
    case 4: {  // quarter rounds
      const int32_t a = u & 255, b = 255 - (v & 255), r = a * a + b * b;
      return r < 7056 ? 3 : r < 27556 ? 2 : r < 61504 ? 1 : 0;
    }
    case 5: {  // trucks
      const int32_t row = v >> 8, a = (u + (row & 1) * 192) % 384 - 192, b = (v & 255) - 128, main = row & 1 ? 1 : 3;
      for (int32_t w = -94; w < 180; w += 188)
        if (oval(a - w, b - 66, 40, 40)) return oval(a - w, b - 66, 29, 29) ? 4 - main : 0;
      if (b > 98) return 2;
      if (a > -152 && a < 44 && b > -92 && b < 66) return main;
      if (a > 56 && b < 66 && b > -40 && a < 148 + (b < 6 ? (b - 6) >> 1 : 0)) return a > 88 && a < 126 + (b >> 1) && b > -24 && b < 8 ? 0 : 4 - main;
      return 0;
    }
    case 6: {  // fish
      const int32_t row = v >> 8, a = (u + (row & 1) * 192) % 384 - 212, b = (v & 255) - 128, main = row & 1 ? 1 : 3;
      if (oval(a, b, 124, 84)) {
        if (oval(a - 72, b + 18, 15, 15)) return 0;
        return iabs(a - 26 + ((b * b) >> 8)) < 13 ? 0 : main;
      }
      const int32_t q = -100 - a;  // tail
      return q > 0 && q < 88 && iabs(b) < 14 + ((q * 3) >> 2) && iabs(b) > (q - 56) * 2 ? 4 - main : 0;
    }
    case 7: {  // ducks
      const int32_t row = v / 144, a = (u + (row & 1) * 96) % 192 * 2 - 180, b = v % 144 * 2 - 126, main = row & 1 ? 1 : 3;
      if (oval(a - 66, b + 62, 14, 14)) return 0;
      if (oval(a - 52, b + 56, 62, 60)) return main;
      if (a > 96 && a < 164 && iabs(b + 46) < 26 - ((a - 96) >> 2)) return 4 - main;
      if (b > 0 && oval(a + 6, b - 58, 128, 82)) return oval(a + 26, b - 44, 66, 38) ? 4 - main : main;
      if (a < -60 && a > -140 && b <= 14 && b > -30 - ((a + 60) >> 1) - 60 && b > a + 96) return main;
      return b > 118 && b < 150 + (SINE[(a * 16 / 3) & 1023] >> 11) ? 2 : 0;
    }
    case 8: {  // half rounds
      const int32_t odd = ((u >> 8) + (v >> 8)) & 1, a = u & 255, b = (v & 255) - 128;
      return a * a + b * b < 14400 ? (odd ? 1 : 3) : odd ? 0 : 2;
    }
  }
  // sails
  const int32_t row = v / 200, a = (u + (row & 1) * 96) % 192 * 2 - 192, b = v % 200 * 2 - 200;
  if (a < -6 && b < 96 && b > -190 && a > -6 - (((b + 190) * 130) >> 8)) return 3;
  if (a > 8 && b < 96 && b > -120 && a < 8 + (((b + 120) * 100) >> 8)) return 1;
  if (b > 112 && b < 176 && a > -150 + (b - 112) && a < 160 - (b - 112) * 2) return 1;
  return b > 162 + (SINE[(a * 16 / 3) & 1023] >> 11) ? 2 : 0;
}
// one of m out of a bag, and none comes twice before the bag is empty
static int32_t pick(uint32_t& bag, int32_t m, int32_t last) {
  if (bag == (1u << m) - 1) bag = last < 0 ? 0 : 1u << last;
  int32_t k = rnd(m);
  while ((bag >> k) & 1) k = (k + 1) % m;
  bag |= 1u << k;
  return k;
}
static void nextPiece() {
  const int32_t k = nth ? pick(kinds, MOTIFS, lastK) : 7;  // yellow ducks first
  const int32_t last = lastJ < 8 ? lastJ : -1;
  int32_t j = (nth & 3) == 3 ? 8 + pick(days, 4, -1) : nth ? pick(nights, 8, last) : 1;  // every fourth by day
  if (j + 1 == was[k]) {  // not in what it wore last time
    const int32_t back = j;
    j = pick(nights, 8, last);
    nights &= ~(1u << back);
  }
  was[k] = (int8_t)(j + 1);
  kind = lastK = k;
  lastJ = j;
  left = REACH[k] + (rnd(2) || !nth ? REACH[k] - 80 : 0);
  nth++;
  const int32_t turn = rnd(2) * 2;  // the two that stand out may change places
  ink[0] = INKS[j][0], ink[1] = INKS[j][1 + turn], ink[2] = INKS[j][2], ink[3] = INKS[j][3 - turn];
}
// one more column of it on the left, as the sums of what is to its right
static void paintColumn() {
  if (!left) nextPiece();
  left--;
  const int32_t u = left * 8;
  const uint16_t* a = sums + head * 3;
  uint16_t* b = sums + ((head + 1) & 255) * 3;
  uint32_t* d = cols + head;
  for (int32_t y = 0; y < H; y++, a += COLS3, b += COLS3, d += 256) {
    uint32_t r = 0, g = 0, l = 0;
    for (int32_t i = 0; i < 8; i++) {
      const uint32_t c = ink[motif(u + ((i & 1) << 2) + 2, y * 8 + (i & 6) + 1)];
      r += c >> 16, g += (c >> 8) & 255, l += c & 255;
    }
    b[0] = (uint16_t)(a[0] + (r >> 3));
    b[1] = (uint16_t)(a[1] + (g >> 3));
    b[2] = (uint16_t)(a[2] + (l >> 3));
    if (head == 255) b[768] = b[0], b[769] = b[1], b[770] = b[2];
    *d = rgb((r * 23) >> 8, (g * 23) >> 8, (l * 23) >> 8);  // the wall itself is in the shade
  }
  head = (head + 1) & 255;
  ahead += 256;
}

// ---- the glasses ---------------------------------------------------------------
static int32_t place(int32_t m, int32_t i) { return (2 * i + 1) * 32 * 4096 / m; }  // Q12
static int32_t goal(const Glass& g) { return k3 < 0 ? (g.want * (256 + k3)) >> 8 : g.want + (((4096 - g.want) * k3) >> 8); }
static void setGlass(Glass& g) {
  g.on = true, g.out = false;
  g.own = 240 + rnd(17);
  g.tall = rnd(256);
  g.shape = rnd(120) - 60;
  g.drink = DRINKS[rnd(DRINKS_N)];
  g.body = 0;
  for (int32_t i = 0; i < 3; i++) {  // it takes some colour out of what comes through, and has a little light of its own
    const uint32_t c = (g.drink >> (16 - i * 8)) & 255, own = c > 150 ? ((c - 150) * 98) >> 8 : 0;
    g.tint[i] = ((256 - (((255 - c) * 90) >> 8)) * (256 - own)) >> 8;
    g.body = (g.body << 8) | own;
  }
  g.fizz = !rnd(3);
  g.straw = !rnd(3) ? 1 - 2 * rnd(2) : 0;
  g.up = 120 * 256, g.fall = 0;  // the straw waits above until the glass is poured
  g.want = 3100 + rnd(800);
  g.lev = g.tilt = g.tv = g.rip = 0;
  g.r = (WIDE[n] * g.own) >> 8;
}
static void send(Glass& g, int32_t to, int32_t wait) { g.from = g.x, g.to = to, g.p = 0, g.wait = wait; }
static int32_t spare() {
  for (int32_t i = 0; i < MOST; i++)
    if (!G[i].on) return i;
  return -1;
}
static int32_t row(Glass** R) {  // the ones that stay, from left to right
  int32_t m = 0;
  for (Glass& g : G) {
    if (!g.on || g.out) continue;
    int32_t i = m++;
    while (i > 0 && R[i - 1]->to > g.to) R[i] = R[i - 1], i--;
    R[i] = &g;
  }
  return m;
}
// everybody moves one place along, one goes and an empty one comes
static void along() {
  side = rnd(5) < 3 ? side : -side;  // which side the new one comes from
  Glass* R[MOST];
  const int32_t m = row(R), d = -side, k = spare();
  if (k < 0) return;
  for (int32_t i = 0; i < m; i++) {
    const int32_t to = i + d, near = side > 0 ? i : n - 1 - i;
    if (to < 0 || to >= n) R[i]->out = true, send(*R[i], (d < 0 ? -1 : 1) * 40 * 4096 + 32 * 4096, 0);
    else send(*R[i], place(n, to), near * 5);
  }
  Glass& g = G[k];
  setGlass(g);
  g.x = g.x1 = g.x2 = (32 + side * 62) * 4096;
  send(g, place(n, side > 0 ? n - 1 : 0), n * 5 + 6);
  pg = k;
  phase = 0;
}
// somebody turned the second knob
static void recount(int32_t m) {
  n = m;
  Glass* R[MOST + 1];
  int32_t c = row(R);
  while (c > n) {
    Glass* g = side > 0 ? R[c - 1] : R[0];
    c--;
    if (side <= 0)
      for (int32_t i = 0; i < c; i++) R[i] = R[i + 1];
    g->out = true;
    send(*g, (32 + side * 72) * 4096, 0);
  }
  while (c < n) {
    const int32_t k = spare();
    if (k < 0) break;
    Glass& g = G[k];
    setGlass(g);
    g.x = g.x1 = g.x2 = (32 + side * (60 + c * 8)) * 4096;
    g.lev = goal(g);
    if (side <= 0)
      for (int32_t i = c; i > 0; i--) R[i] = R[i - 1];
    R[side > 0 ? c : 0] = &g;
    c++;
  }
  for (int32_t i = 0; i < c; i++) send(*R[i], place(n, i), 0);
  pg = -1;
  phase = 0;
}
static void bubble(int32_t i, int32_t down) {
  const Glass& g = G[i];
  const int32_t deep = g.base - g.wy;
  if (deep < 1500) return;
  Bubble& b = B[nb];
  nb = (nb + 1) % BUBBLES;
  b.on = true;
  b.g = i;
  b.x = rnd(g.r) - (g.r >> 1);
  b.y = g.wy + 400 + rnd(imin(deep - 800, down));
  b.r = 130 + rnd(110);
}
static void tick() {
  t = (t + 1) & 0xffffff;
  scroll = (scroll + 47) & 0xffff;  // eleven LEDs a second
  ahead -= 47;
  while (ahead < AHEAD) paintColumn();
  bool still = true;
  for (int32_t i = 0; i < MOST; i++) {
    Glass& g = G[i];
    if (!g.on) continue;
    if (g.wait > 0) g.wait--, still = false;
    else if (g.p < SLIDE) {
      g.p++;
      g.x = g.from + (((g.to - g.from) >> 6) * EASE[g.p] >> 6);
      if (g.p == SLIDE) {
        g.x = g.to;
        if (g.out) {
          g.on = false;
          continue;
        }
      }
      still = false;
    }
    const int32_t a = g.x - 2 * g.x1 + g.x2;  // water leans back when the glass is pushed and forward when it stops
    g.x2 = g.x1, g.x1 = g.x;
    g.tv += (((-a * 100 - g.tilt) * 7) >> 8) - ((g.tv * 11) >> 8);
    g.tilt += g.tv;
    if (iabs(g.tilt) > 28000) g.tilt = clip(g.tilt, -28000, 28000), g.tv = 0;
    const int32_t r = (WIDE[n] * g.own) >> 8;
    if (!g.out) g.r += clip(r - g.r, -60, 60);
    if (i != pg || phase == 3) {  // the rest keep to what they said
      g.lev += clip(goal(g) - g.lev, -48, 48);
      if (g.straw && g.up > 0) {
        const bool above = g.base - g.up < g.wy;
        g.fall += 24, g.up = imax(g.up - g.fall, 0);
        if (above && g.base - g.up >= g.wy) g.rip = 200;
      }
    }
    g.rip -= (g.rip + 31) >> 5;
    if (g.fizz && !((t + i * 5) % 14)) bubble(i, 30000);
  }
  Glass* g = pg < 0 ? nullptr : &G[pg];
  if (phase == 0) {
    if (still) {
      phase = g && goal(*g) > g->lev + 40 ? 1 : 3;
      hold = 120 + rnd(140);
      y0 = y1 = 0, v0 = v1 = 300;
    }
  } else if (phase == 1) {  // pouring
    v1 += 26, y1 += v1;
    if (y1 >= g->wy) {
      y1 = g->wy;
      g->lev += 10;
      g->rip = imin(g->rip + 14, 200);
      if (!(t & 3)) bubble(pg, 9000);
      if (g->lev >= goal(*g)) phase = 2;
    }
  } else if (phase == 2) {  // when
    y1 = g->wy;
    v0 += 26, y0 += v0;
    if (y0 >= g->wy) phase = 3;
  } else if (--hold <= 0) along();
  for (Bubble& b : B) {
    if (!b.on) continue;
    b.y -= 40 + b.r;
    b.x += SINE[(b.y >> 2) & 1023] >> 10;
    if (!G[b.g].on || b.y < G[b.g].wy + 200) b.on = false;
  }
}
// how wide a glass is on every row, and how far up or down water throws the picture there
static void shapeUp(Glass& g, int32_t far) {
  const int32_t k = clip(k4 + (((256 - iabs(k4)) * g.shape) >> 8), -256, 256), q = iabs(k), other = k < 0 ? 0 : 2;
  const int16_t *A = SIDE[1], *C = SIDE[other];
  const int32_t tall = 86 + ((g.tall * 20) >> 8) + (n == 1 ? 4 : 0);
  g.bot = 117, g.top = 117 - tall;
  const int32_t step = 128 * 256 / tall;
  for (int32_t y = g.top, p = 0; y <= g.bot; y++, p += step) {
    const int32_t i = imin(p >> 8, 127), f = p & 255;
    const int32_t a = A[i] * (256 - f) + A[i + 1] * f, b = C[i] * (256 - f) + C[i + 1] * f;
    g.R[y] = (int16_t)((g.r * (((a >> 8) * (256 - q) + (b >> 8) * q) >> 8)) >> 12);
  }
  for (int32_t y = g.top; y <= g.bot; y++) {
    const int32_t d = g.R[imin(y + 2, g.bot)] - g.R[imax(y - 2, g.top)];  // four rows' worth
    g.S[y] = (int8_t)clip((((far >> 8) * d) * 24) >> 16, -40, 40);
  }
  const int32_t deep = DEEP[1] + (((DEEP[other] - DEEP[1]) * q * q) >> 16);
  g.base = (g.top << 8) + tall * deep;
  const int32_t brim = (g.top << 8) + ((g.r * 41) >> 8) + 300;
  g.wy = g.base - (((g.base - brim) >> 4) * g.lev >> 8);
}
// from the middle of a glass back to the picture, Q8: a little less than its own radius, four to six times, two and a half more
static int32_t distance() { return (WIDE[n] * (k1 < 0 ? BACK[n] + (((BACK[n] - 232) * k1) >> 8) : BACK[n] + ((k1 * 5) >> 1))) >> 8; }

void setup() {
  if (!cols) cols = (uint32_t*)PFMem::alloc(H * 256 * 4 + H * COLS3 * 2);
  if (!cols) return;
  sums = (uint16_t*)(cols + H * 256);
  for (int32_t a = 0; a < 1024; a++) {  // Bhaskara's sine, 1024 to the turn, Q14
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t i = 0, n0 = 0, f0 = 0; i <= 128; i++) {
    CIRC[i] = (uint16_t)isqrt(65536 - i * i * 4);  // half as wide as a circle is there, Q8
    // A ray that comes in u of the way out from the middle of a round glass of water leaves it turned by twice what each side
    // bends it: it meets a picture D behind the middle at R * NEAR - D * FAR. Both Q10, by 2048ths of the way out.
    const int32_t u = i * 128, ca = isqrt(268435456 - u * u), sb = (u * 3) >> 2, cb = isqrt(268435456 - sb * sb);  // water bends by 4/3
    const int32_t s = (u * cb - ca * sb) >> 14, c = (ca * cb + u * sb) >> 14, turn = 16384 - ((s * s) >> 13);
    const int32_t near = u * 1024 / turn, off = ((s * c) >> 13) * 1024 / turn;
    for (int32_t k = 0; i && k < 16; k++) {
      NEAR_[i * 16 - 16 + k] = (int16_t)((n0 * (16 - k) + near * k) >> 4);
      FAR_[i * 16 - 16 + k] = (int16_t)((f0 * (16 - k) + off * k) >> 4);
    }
    n0 = near, f0 = off;
    MID[i] = (int16_t)((u - ca * s / c) >> 4);  // and MID for a thing that stands in the water, in the middle
  }
  for (int32_t j = 0; j < 3; j++) {  // the sides in 129 steps, Q4, with the corners taken off
    int16_t was[129];
    for (int32_t i = 0; i < 129; i++) SIDE[j][i] = (int16_t)((SHAPES[j][i >> 3] * (8 - (i & 7)) + SHAPES[j][imin((i >> 3) + 1, 16)] * (i & 7)) * 2);
    for (int32_t k = 0; k < 3; k++) {
      memcpy(was, SIDE[j], sizeof(was));
      for (int32_t i = 0; i < 129; i++) SIDE[j][i] = (int16_t)((was[imax(i - 2, 0)] + was[imax(i - 1, 0)] + was[i] + was[imin(i + 1, 128)] + was[imin(i + 2, 128)]) / 5);
    }
  }
  for (int32_t i = 0; i < 5; i++) SIDE[2][124 + i] = (int16_t)FOOT[i];  // a foot under the stem
  int32_t at[SLIDE + 1], v = 0, x = 0;  // a quick push and a long glide, Q12
  at[0] = 0;
  for (int32_t i = 1; i <= SLIDE; i++) {
    v = i <= 10 ? v + 440 : v - 100;
    x += imax(v, 0);
    at[i] = x;
  }
  for (int32_t i = 0; i <= SLIDE; i++) EASE[i] = (int16_t)(at[i] * 4096 / x);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &behindK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &glassesK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &whenK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &bellyK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!sums) return;
  k1 = knob256(behindK);
  k2 = clip(PFMath::ifloor(glassesK + 0.5f), 1, 5);
  k3 = knob256(whenK);
  k4 = knob256(bellyK);
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    n = k2;
    while (ahead < 256 * 256) paintColumn();
    ahead = AHEAD;
    scroll = (head * 256 - AHEAD) & 0xffff;
    for (int32_t i = 0; i < n; i++) {
      Glass& g = G[i];
      setGlass(g);
      g.x = g.x1 = g.x2 = g.from = g.to = place(n, i);
      g.p = SLIDE;
      g.lev = goal(g);
      g.straw = 0;  // the first ones are for seeing through
    }
    pg = n - 1;
    G[pg].lev = (G[pg].lev * 11) >> 4;
    phase = goal(G[pg]) > 40 ? 1 : 3;
    hold = 160;
    y1 = 100 * 256;
  } else if (k2 != n) recount(k2);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
  const int32_t far = distance();
  for (Glass& g : G)
    if (g.on) shapeUp(g, far);
}

// ---- drawing ---------------------------------------------------------------------
// the picture itself
static void wall(int32_t y, int32_t x0, int32_t x1) {
  const uint32_t f = scroll & 255, *C = cols + y * 256;
  int32_t i = (scroll >> 8) - x0;
  uint32_t b = C[i & 255];
  for (int32_t x = x0; x <= x1; x++) {
    const uint32_t a = C[--i & 255];
    line[x] = mix(a, b, f);
    b = a;
  }
}
struct Sum {
  uint32_t r, g, b;
};
// everything between two places in the picture, added up
static inline Sum upTo(const uint16_t* S, int32_t m) {
  const uint16_t *i = S + ((m >> 8) & 255) * 3, *j = i + 3;
  const uint32_t f = m & 255;
  return {((uint32_t)i[0] << 8) + ((uint32_t)(j[0] - i[0]) & 65535) * f, ((uint32_t)i[1] << 8) + ((uint32_t)(j[1] - i[1]) & 65535) * f,
          ((uint32_t)i[2] << 8) + ((uint32_t)(j[2] - i[2]) & 65535) * f};
}
// where in the picture you look when you look through the water dx from the middle
static inline int32_t through(int32_t gx, int32_t dx, int32_t Rw, int32_t inv, int32_t far) {
  const int32_t q = imin((iabs(dx) * inv) >> 12, 2047), off = (Rw * NEAR_[q] - far * FAR_[q]) >> 10;
  return scroll + 65536 - clip(gx + (dx < 0 ? -off : off), -92 * 256, 156 * 256);
}
// how far from the middle a straw is on that row
static int32_t strawAt(const Glass& g, int32_t Y) {
  return g.straw * (((g.r * 140) >> 8) - ((g.r * 265) >> 8) * ((Y - (g.top << 8)) >> 4) / ((g.base - (g.top << 8)) >> 4));
}
static inline uint32_t strawInk(int32_t at) { return (at >> 10) & 1 ? 0xfff5f0 : 0xff1e46; }
static void strawTop(const Glass& g, int32_t y) {
  const int32_t Y = y * 256 + 128, sx = strawAt(g, Y) + (g.x >> 4), sw = g.r > 5000 ? 420 : 300;
  for (int32_t x = imax((sx - sw) >> 8, 0); x <= imin((sx + sw) >> 8, W - 1); x++)
    line[x] = mix(line[x], strawInk(Y + g.up + x * 256 + 128 - (g.x >> 4)), clip(sw + 128 - iabs(x * 256 + 128 - sx), 0, 256));
}
// what a glass does to a row: how wide it is there, how wide the water, and whether the water fills it from side to side
struct Cut {
  int32_t R, Rw, xa, xb, ry, lean;
  bool wet, sure;
};
static Cut cuts[MOST];
static void cut(const Glass& g, int32_t y, int32_t R) {
  Cut& k = cuts[&g - G];
  const int32_t cx = g.x >> 4, Y = y * 256 + 128;
  k.R = R, k.Rw = imax(R - 300, 64), k.ry = (k.Rw * 41) >> 8;
  k.xa = imax(((cx - k.Rw - 128) >> 8) + 1, 0), k.xb = imin((cx + k.Rw - 129) >> 8, W - 1);
  k.lean = iabs(g.tilt >> 8) * (k.Rw >> 4) >> 4;
  const bool in = Y < g.base && g.lev > 0;
  k.wet = in && Y > g.wy - k.ry - k.lean - 300, k.sure = in && Y > g.wy + k.ry + k.lean + 500;
}
// where every LED of the water looks, and how much of each colour comes through: the light spreads the thinner the more
// of the picture falls on one LED, the drink takes some out, and it gets dark near the edge. Kept from row to row for as
// long as the glass stays as wide, to a quarter of an LED.
struct Look {
  int32_t R, xa, xb, m[W + 1];
  uint32_t down[W], dark[W];  // down: all ones where the picture runs the other way there
  uint16_t f[W][3];
};
static Look looks[MOST];
static const Look& look(const Glass& g, int32_t far) {
  Look& o = looks[&g - G];
  const Cut& k = cuts[&g - G];
  const int32_t R = (k.Rw + 32) & -64, cx = g.x >> 4;
  if (o.R == R && o.xa == k.xa && o.xb == k.xb) return o;
  o.R = R, o.xa = k.xa, o.xb = k.xb;
  const int32_t inv = 8388608 / R;
  int32_t dx = k.xa * 256 + 128 - cx, m = o.m[k.xa] = through(cx, dx - 128, R, inv, far);
  for (int32_t x = k.xa; x <= k.xb; x++, dx += 256) {
    int32_t len = through(cx, dx + 128, R, inv, far) - m;
    if (iabs(len) < 64) len = len < 0 ? -64 : 64;
    o.m[x + 1] = m += len;
    o.down[x] = len < 0 ? ~0u : 0u;
    const uint32_t rec = 4194304u / (uint32_t)iabs(len), s = clip((((iabs(dx) * inv) >> 12) - 1500) >> 2, 0, 136);
    for (int32_t i = 0; i < 3; i++) o.f[x][i] = (uint16_t)imin((((rec * g.tint[i]) >> 8) * (256 - s)) >> 8, 65535);
    o.dark[x] = mix(g.body, DARK, s);
  }
  return o;
}
// the picture through the water on one LED: all of it between two places, a and b
static inline uint32_t light(const Look& o, int32_t x, const Sum& a, const Sum& b) {
  const uint32_t d = o.down[x];
  const uint16_t* f = o.f[x];
  const uint32_t r = ((((b.r - a.r) ^ d) - d) & 0xffffff) >> 6, g = ((((b.g - a.g) ^ d) - d) & 0xffffff) >> 6, l = ((((b.b - a.b) ^ d) - d) & 0xffffff) >> 6;
  return ((r * f[0]) & 0xff0000) + (((g * f[1]) >> 8) & 0xff00) + ((l * f[2]) >> 16) + o.dark[x];
}
// a row that is water from side to side
static void water(const Glass& g, int32_t y, int32_t far) {
  const Cut& k = cuts[&g - G];
  if (k.xb < k.xa) return;
  const Look& o = look(g, far);
  const uint16_t* S = sums + clip(y + g.S[y], 0, H - 1) * COLS3;
  Sum a = upTo(S, o.m[k.xa]);
  for (int32_t x = k.xa; x <= k.xb; x++) {
    const Sum b = upTo(S, o.m[x + 1]);
    line[x] = light(o, x, a, b);
    a = b;
  }
  const int32_t Y = y * 256 + 128;
  if (!g.straw || n > 2 || Y >= g.base - g.up) return;
  const int32_t sx = strawAt(g, Y), sw = g.r > 5000 ? 420 : 300, inv = 8388608 / k.Rw;
  int32_t dx = k.xa * 256 + 128 - (g.x >> 4);
  for (int32_t x = k.xa; x <= k.xb; x++, dx += 256) {
    const int32_t z = (k.Rw * MID[imin((iabs(dx) * inv) >> 12, 2047) >> 4]) >> 10, s = clip(sw + 128 - iabs((dx < 0 ? -z : z) - sx), 0, 256);
    if (s) line[x] = mix(line[x], strawInk(Y + g.up + dx), s);
  }
}
// the glass itself, on a row between its rim and its foot
static void sides(const Glass& g, int32_t y) {
  const Cut k = cuts[&g - G];
  const int32_t cx = g.x >> 4, Y = y * 256 + 128;
  const int32_t lit = (cx - ((k.Rw * 163) >> 8)) >> 8;  // a long light down the left of it
  if (n < 4 && lit >= 0 && lit < W && k.R - iabs(lit * 256 + 128 - cx) >= 540 && Y > (g.top << 8) + 2000 && Y < g.base - 1200) line[lit] = mix(line[lit], SHINE, 170);
  const int32_t xl = imax((cx - k.R - 128 + 255) >> 8, 0), xr = imin((cx + k.R - 128) >> 8, W - 1);
  const int32_t thick = n > 3 ? 256 : 540;
  int32_t x = xl, e;
  for (; x <= xr && (e = k.R - iabs(x * 256 + 128 - cx)) < thick; x++) line[x] = e < 256 ? mix(line[x], SHINE, clip(e + 128, 0, 256) * 200 >> 8) : mix(line[x], DARK, 120);
  for (int32_t z = xr; z > x && (e = k.R - iabs(z * 256 + 128 - cx)) < thick; z--) line[z] = e < 256 ? mix(line[z], SHINE, clip(e + 128, 0, 256) * 200 >> 8) : mix(line[z], DARK, 120);
}
static void glass(const Glass& g, int32_t y, int32_t far) {
  const int32_t cx = g.x >> 4, Y = y * 256 + 128, ryT = (g.r * 41) >> 8, top = g.top << 8;
  int32_t R;
  bool foot = false;
  if (y < g.top) {  // the far side of the rim
    const int32_t up = top - Y;
    if (up > ryT) return;
    R = (g.R[g.top] * CIRC[up * 128 / imax(ryT, 1)]) >> 8;
  } else if (y > g.bot) {
    const int32_t ryB = (g.R[g.bot] * 36) >> 8, dn = Y - (g.bot << 8) - 256;
    if (dn > ryB) return;
    R = (g.R[g.bot] * CIRC[dn * 128 / imax(ryB, 1)]) >> 8;
    foot = true;
  } else R = g.R[y];
  const Cut& k = cuts[&g - G];
  const bool rim = Y - top < ryT + 260;
  if (y < g.top || y > g.bot) cut(g, y, R);
  else if (!rim) {
    if (k.sure) return water(g, y, far), sides(g, y);
    if (Y >= g.base) {  // thick glass at the bottom
      for (int32_t x = imax((cx - R + 127) >> 8, 0), to = imin((cx + R - 128) >> 8, W - 1), z = clip(230 - ((Y - g.base) >> 1), 90, 200); x <= to; x++) line[x] = mix(line[x], g.lev > 0 ? g.drink : 0xb4dcff, z);
      return sides(g, y);
    }
    if (!k.wet && !(g.straw && n < 3)) return sides(g, y);
  }
  const int32_t xl = imax((cx - R - 128 + 255) >> 8, 0), xr = imin((cx + R - 128) >> 8, W - 1);
  if (y < g.top) {  // only an outline
    const int32_t up = top - Y;
    for (int32_t x = xl; x <= xr; x++) {
      const int32_t ax = iabs(x * 256 + 128 - cx), arc = (ryT * CIRC[imin(ax * 128 / g.R[g.top], 128)]) >> 8, d = imin(R - ax, iabs(arc - up));
      if (d < 260) line[x] = mix(line[x], SHINE, clip(300 - d, 0, 200));
    }
    return;
  }
  const int32_t Rw = k.Rw, inv = 8388608 / Rw, ry = k.ry, thick = n > 3 ? 256 : 540, lit = n > 3 ? -1 : (cx - ((Rw * 163) >> 8)) >> 8;
  const uint16_t* S = sums + clip(y + g.S[clip(y, g.top, g.bot)], 0, H - 1) * COLS3;
  const bool straw = g.straw && n < 3 && Y < g.base - g.up;
  const int32_t sx = strawAt(g, Y), sw = g.r > 5000 ? 420 : 300;
  const Look& o = k.wet && k.xa <= k.xb ? look(g, far) : looks[0];
  for (int32_t x = xl; x <= xr; x++) {
    const int32_t dx = x * 256 + 128 - cx, ax = iabs(dx), e = R - ax;
    uint32_t c = line[x];
    const int32_t q = imin((ax * inv) >> 12, 2047), u = q >> 4;
    if (k.wet && ax < Rw) {
      const int32_t arc = (ry * CIRC[u]) >> 8, face = g.wy + ((dx * (g.tilt >> 8)) >> 8) + ((g.rip * SINE[((dx >> 1) - t * 24) & 1023]) >> 14), d = Y - face - arc;
      if (k.sure || d > -128) {
        c = light(o, x, upTo(S, o.m[x]), upTo(S, o.m[x + 1]));
        if (straw) {  // it stands in the middle, so the water moves it out by a third and makes it as much thicker
          const int32_t k = (Rw * MID[u]) >> 10, s = clip(sw + 128 - iabs((dx < 0 ? -k : k) - sx), 0, 256);
          if (s) c = mix(c, strawInk(Y + g.up + dx), s);
        }
        if (!k.sure && d < 300) c = mix(c, SHINE, clip(330 - d, 0, 210));
      } else {
        if (Y - face + arc > 0) c = mix(c, mix(g.drink, SHINE, 70), 170);  // the top of the water
        if (straw) c = mix(c, strawInk(Y + g.up + dx), clip(sw + 128 - iabs(dx - sx), 0, 256));
      }
    } else if (Y >= g.base) c = mix(c, g.lev > 0 ? g.drink : 0xb4dcff, clip(230 - ((Y - g.base) >> 1), 90, 200));  // thick glass at the bottom
    else if (straw && Y < g.wy + 300) c = mix(c, strawInk(Y + g.up + dx), clip(sw + 128 - iabs(dx - sx), 0, 256));
    // the glass itself
    if (e < 256) c = mix(c, SHINE, clip(e + 128, 0, 256) * 200 >> 8);
    else if (e < thick) c = mix(c, DARK, 120);
    else if (x == lit && Y > top + 2000 && Y < g.base - 1200) c = mix(c, SHINE, 170);
    if (rim) {  // the near side of the rim
      const int32_t arc = (ryT * CIRC[imin(ax * 128 / R, 128)]) >> 8, d = iabs(arc - (Y - top));
      if (d < 260) c = mix(c, SHINE, clip(300 - d, 0, 200));
    }
    if (foot && Y - (g.bot << 8) > 500) c = mix(c, SHINE, 90);
    line[x] = c;
  }
}

// the counter: what stands on it upside down, and the light that comes through each drink
static void counter(int32_t y) {
  const int32_t dn = y - FLOOR_;
  const uint32_t* p = keep + ((FLOOR_ - 1 - dn) % 12) * W;
  for (int32_t x = 0; x < W; x++) line[x] = mix(COUNTER, p[x], 110 - dn * 8);
  for (const Glass& g : G) {
    if (!g.on || g.lev <= 0) continue;
    const int32_t cx = g.x >> 4, R = g.r + dn * 60, most = (g.lev * (236 - dn * 14)) >> 12, inv = 65536 / R;
    for (int32_t x = imax((cx - R) >> 8, 0), to = imin((cx + R) >> 8, W - 1); x <= to; x++) {
      const int32_t e = (imax(R - iabs(x * 256 + 128 - cx), 0) * inv) >> 8;
      line[x] = mix(line[x], g.drink, (((e * e) >> 8) * most) >> 8);
    }
  }
}

void draw() {
  if (!sums || !init) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t far = distance();
  for (Look& o : looks) o.R = 0;
  const Glass* here[MOST];
  int32_t many = 0;
  for (const Glass& g : G)
    if (g.on) here[many++] = &g;
  uint32_t up[H] = {};  // which bubbles are on a row
  for (int32_t i = 0; i < BUBBLES; i++)
    if (B[i].on)
      for (int32_t y = imax((B[i].y - B[i].r - 256) >> 8, 0), to = imin((B[i].y + B[i].r) >> 8, H - 1); y <= to; y++) up[y] |= 1u << i;
  const Glass* pour = pg >= 0 && (phase == 1 || phase == 2) ? &G[pg] : nullptr;
  for (int32_t y = 0; y < H; y++) {
    const int32_t Y = y * 256 + 128;
    if (y < FLOOR_) {  // the wall, but not behind water
      uint64_t hid = 0;
      for (int32_t i = 0; i < many; i++) {
        const Glass& g = *here[i];
        if (y < g.top || y > g.bot) continue;
        cut(g, y, g.R[y]);
        const Cut& k = cuts[&g - G];
        if (k.sure && k.xb >= k.xa) hid |= (~0ull >> (W - 1 - k.xb + k.xa)) << k.xa;
      }
      for (int32_t x = 0; x < W;) {
        const uint64_t rest = hid >> x;
        if (rest & 1) {
          x += rest == ~0ull ? W : __builtin_ctzll(~rest);
          continue;
        }
        const int32_t to = rest ? x + __builtin_ctzll(rest) : W;
        wall(y, x, to - 1);
        x = to;
      }
    }
    else counter(y);
    if (y < FLOOR_ + 3) {
      if (pour && Y > y0 && Y < y1) {  // what is poured
        const int32_t w = clip((pour->r * 44) >> 8, 330, 720) - ((y * imin(pour->r, 4000)) >> 12), cx = (pour->x >> 4) + (SINE[(y * 14 - t * 40) & 1023] >> 8);
        for (int32_t x = imax((cx - w) >> 8, 0); x <= imin((cx + w) >> 8, W - 1); x++) {
          const int32_t dx = x * 256 + 128 - cx, k = clip(w - iabs(dx) + 128, 0, 256);
          line[x] = mix(line[x], dx < -(w >> 2) ? SHINE : dx > w >> 1 ? mix(pour->drink, DARK, 90) : pour->drink, (k * 220) >> 8);
        }
      }
      for (int32_t i = 0; i < many; i++) {
        const Glass& g = *here[i];
        if (g.straw && n < 3 && y >= g.top - 14 - (g.up >> 8) && y < g.top && Y < g.base - g.up) strawTop(g, y);
        if (y >= g.top - 6 && y <= g.bot + 3) glass(g, y, far);
      }
      for (uint32_t rest = up[y]; rest; rest &= rest - 1) {
        const Bubble& b = B[__builtin_ctz(rest)];
        if (iabs(b.y - Y) >= b.r + 128) continue;
        const int32_t cx = (G[b.g].x >> 4) + b.x;
        for (int32_t x = imax((cx - 400) >> 8, 0); x <= imin((cx + 400) >> 8, W - 1); x++) {
          const int32_t k = clip(b.r + 100 - iabs(x * 256 + 128 - cx) - (iabs(b.y - Y) >> 1), 0, 200);
          if (k) line[x] = mix(line[x], SHINE, k);
        }
      }
      if (y >= FLOOR_ - 12 && y < FLOOR_) memcpy(keep + (y % 12) * W, line, sizeof(line));
    }
    for (int32_t x = 0; x < W; x++) {
      const uint32_t c = line[x];
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace SayWhen
