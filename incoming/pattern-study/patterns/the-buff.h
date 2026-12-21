// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: The Buff
// Author:  patternflow-lab
// Lineage: original, pattern round 646; after The Subconscious Art of Graffiti Removal (Matt McCormick, 2001)
// Twin:    incoming/pattern-study/patterns/the-buff.js (the JavaScript is the source of truth)
// Round:   646
//
// The device's copy of The Buff, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine, four spray caps by the
// square of the distance, and the lamp's two profiles, and takes 32 KB from
// the heap: which coat of house paint each LED shows, its shade, how much
// spray paint lies on it, and that paint's colour with how many coats are
// over it. Between frames only the LEDs under a can, a roller or a run are
// written, a few hundred a tick. A frame costs each LED six table reads and
// three multiplications, and four more where spray paint shows. The first
// update() plays 70 seconds of the wall's history and up to 100 more until some
// bubbles stand whole, a second or so on the board. No libm call runs after
// setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace TheBuff {
const char* NAME = "The Buff";
const char* const KNOB_LABELS[4] = {"Cover", "Writers", "Mismatch", "Thinner"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t NC = 64;       // coats of house paint the wall remembers
constexpr int32_t NT = 10;       // tags on the wall
constexpr int32_t NR = 3;        // rollers
constexpr int32_t ND = 40;       // runs of paint
constexpr int32_t MC = 11;       // most strokes side by side in a patch
constexpr int32_t WARM = 4200;   // ticks of history before the panel opens
constexpr int32_t NB = 4, BL = 512;

static const int32_t CAP[NB] = {210, 330, 450, 590};  // how far the solid part reaches, LEDs Q8

// the wall as the landlord wants it
static const uint8_t WALLS[10][3] = {
    {216, 170, 138}, {134, 172, 210}, {230, 200, 112}, {208, 126, 116}, {140, 190, 140}, {232, 224, 210},
    {172, 146, 208}, {98, 170, 176}, {218, 146, 70}, {230, 150, 180},
};
// what is in the van
static const uint8_t PAINTS[16][3] = {
    {240, 122, 96},  {242, 184, 74},  {128, 200, 160}, {44, 146, 162},  {92, 124, 214},  {244, 146, 166},
    {252, 230, 190}, {168, 192, 104}, {172, 104, 172}, {128, 196, 236}, {250, 170, 122}, {150, 142, 152},
    {204, 64, 60},   {190, 222, 204}, {252, 214, 134}, {84, 80, 150},
};
// what is in the cans: the first nine are for scrawls, the last three for outlines
static const uint8_t CANS[12][3] = {
    {255, 24, 136}, {0, 224, 255}, {206, 255, 0}, {255, 104, 0}, {255, 255, 255}, {156, 60, 255},
    {255, 16, 28},  {0, 255, 116}, {255, 226, 0}, {18, 14, 34},  {24, 30, 170},   {96, 8, 60},
};
static const uint8_t PAIR[8][2] = {{1, 10}, {0, 4}, {8, 6}, {4, 10}, {3, 11}, {7, 9}, {2, 5}, {4, 6}};  // a bubble's fill and its line

// how much of a tag shows through one, two and three coats, of 256, with Thinner at -1, 0 and 1
static const int32_t THRU[3][3] = {{0, 0, 0}, {30, 8, 0}, {150, 92, 56}};

struct Tag {
  int32_t x0, y0, w, sl, rx, ry, ph, px, py;
  int16_t i, n, df, m0, dm, wait, sk;
  uint8_t st, kind, c, c2, cap, nb, b, part;
  int16_t cx[4], cy[4], bx[4], by[4], wo[4];
  uint8_t mn[32], mx[32];
};
struct Coat {
  int32_t pr;
  int16_t x0, top, bot, y, age, r, g, b;
  uint8_t on, big, done, nc, pw, j;
  int16_t ct[MC], cb[MC];
  int8_t ra[MC], rb[MC], xs[MC], sl[MC], tn[MC];
};
struct Man {
  int16_t c, tag, hold;
};
struct Drip {
  int32_t y, e, v;
  uint8_t on, x, c, w;  // c is a can under 16, and 16 more than a coat's slot when it is house paint
};

static bool tablesBuilt = false, dirty = true;
static int32_t init = 0;
static uint8_t *PID = nullptr, *SH = nullptr, *TA = nullptr, *TC = nullptr;
static int16_t SIN[1024];
static uint8_t BR[NB * BL];
static int16_t GX[W], GY[H];
static uint32_t CANP[12];
static uint32_t COL[NC];
static uint8_t TONE[256];                             // how light a stroke lies, as Mismatch has it
static Tag T[NT];
static Coat C[NC];
static Man R[NR];
static Drip D[ND];
static int16_t cnt[NC];
static uint8_t ord[NC];
static int32_t no, wall, lastp, lastc, nextIn, idle, bigIn, redoAt;
static int32_t lw[4];                                 // the walls' last colours
static int32_t qx, qy, qn, qh, qw;                    // where the next touch-up goes
static uint32_t rs = 1;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 0, g1 = 0, g3 = 999;

float coverK = 0.0f, writersK = 2.0f, mismatchK = 0.0f, thinnerK = 0.06f;  // where the Lab opens them

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static void tables() {
  if (tablesBuilt) return;
  if (!PID) {
    PID = (uint8_t*)PFMem::alloc((size_t)N * 4);
    if (!PID) return;
    SH = PID + N;
    TA = SH + N;
    TC = TA + N;
  }
  // Bhaskara's sine, 1024 to the turn, Q8
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p);
    const int32_t v = (int32_t)((int64_t)4096 * q / (1310720 - 4 * q));
    SIN[a] = (int16_t)(a < 512 ? v : -v);
  }
  // the can's mark by the square of the distance from its middle, for four caps: solid paint, a soft
  // edge, and a breath of overspray
  for (int32_t b = 0; b < NB; b++)
    for (int32_t i = 0; i < BL; i++) {
      const int32_t d = isqrt(((i << 4) + 8) << 8) - CAP[b];
      BR[b * BL + i] = (uint8_t)(d <= 0 ? 255 : d < 256 ? 255 - d * 215 / 256 : d < 640 ? (640 - d) * 40 / 384 : 0);
    }
  // the lamp: a pool of light up on the right
  for (int32_t x = 0; x < W; x++) GX[x] = (int16_t)(256 * 900 / (900 + (x - 38) * (x - 38)));
  for (int32_t y = 0; y < H; y++) GY[y] = (int16_t)(256 * 3600 / (3600 + (y - 40) * (y - 40)));
  for (int32_t c = 0; c < 12; c++) CANP[c] = ((uint32_t)CANS[c][0] << 16) | ((uint32_t)CANS[c][1] << 8) | CANS[c][2];
  tablesBuilt = true;
}

static uint32_t rnd32() { return (uint32_t)esp_random(); }
static int32_t rndi(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(((rs >> 16) * (uint32_t)n) >> 16);
}

// ---- the cans

static inline void ink(int32_t p, int32_t a, int32_t c) {
  const int32_t t = TC[p], e = TA[p];
  if (t < 16) {
    if (t == c) {
      if (a > e) TA[p] = (uint8_t)a;
      return;
    }
    if (a < 140 && a <= e) return;
  } else if (a < 48 && e > a) {
    return;
  }
  TA[p] = (uint8_t)a;
  TC[p] = (uint8_t)c;
}

// a tag remembers how high and how low it goes in every pair of columns
static void reach(Tag& t, int32_t xa, int32_t xb, int32_t ya, int32_t yb) {
  if (xb < 0 || xa >= W || yb < 0 || ya >= H) return;
  xa = xa < 0 ? 0 : xa;
  xb = xb >= W ? W - 1 : xb;
  ya = ya < 0 ? 0 : ya;
  yb = yb >= H ? H - 1 : yb;
  for (int32_t c = xa >> 1; c <= xb >> 1; c++) {
    if (ya < t.mn[c]) t.mn[c] = (uint8_t)ya;
    if (yb > t.mx[c]) t.mx[c] = (uint8_t)yb;
  }
}

// one puff at x, y (LEDs Q8)
static void puff(Tag& t, int32_t x, int32_t y, int32_t c, int32_t cap) {
  const int32_t r = cap + 3, X = x >> 8, Y = y >> 8;
  const uint8_t* br = BR + cap * BL;
  for (int32_t j = Y - r; j <= Y + r; j++) {
    if (j < 0 || j >= H) continue;
    const int32_t dy = j * 256 + 128 - y, d2 = dy * dy;
    for (int32_t i = X - r; i <= X + r; i++) {
      if (i < 0 || i >= W) continue;
      const int32_t dx = i * 256 + 128 - x, q = (d2 + dx * dx) >> 12;
      if (q >= BL) continue;
      const int32_t a = br[q];
      if (a > 0) ink((j << 6) + i, a, c);
    }
  }
  reach(t, X - cap, X + cap, Y - cap, Y + cap);
}

// the can moves to x, y, leaving no gap
static void sweep(Tag& t, int32_t x, int32_t y, int32_t c, int32_t cap) {
  const int32_t dx = x - t.px, dy = y - t.py, m = iabs(dx) > iabs(dy) ? iabs(dx) : iabs(dy);
  int32_t n = (m + 255) >> 8;
  if (n < 1) n = 1;
  if (n > 24) n = 24;
  for (int32_t k = 1; k <= n; k++) puff(t, t.px + dx * k / n, t.py + dy * k / n, c, cap);
  t.px = x;
  t.py = y;
}

// how much fresh paint already lies about a place
static int32_t crowd(int32_t x, int32_t y, int32_t w, int32_t h) {
  int32_t q = 0;
  for (int32_t j = 0; j < 5; j++)
    for (int32_t i = 0; i < 4; i++) {
      const int32_t X = x + w * (2 * i + 1) / 8, Y = y + h * (2 * j + 1) / 10;
      if (X < 0 || X >= W || Y < 0 || Y >= H) {
        q += 1;
        continue;
      }
      const int32_t p = (Y << 6) + X;
      if (TC[p] < 16 && TA[p] > 90) q += 4;
    }
  return q;
}

static void scrawl(Tag& t) {
  t.st = 1;
  t.i = 0;
  t.part = 0;
  t.b = 0;
  memset(t.mn, 255, sizeof t.mn);
  memset(t.mx, 0, sizeof t.mx);
  t.kind = rndi(100) < 38 ? 1 : 0;
  int32_t w, h;
  if (t.kind == 0) {
    w = 26 + rndi(22);
    t.ry = 1900 + rndi(2200);
    t.rx = t.ry * (90 + rndi(120)) / 256;
    if (rndi(2)) t.rx = -t.rx;
    h = (t.ry >> 7) + 8;
    t.cap = (uint8_t)rndi(3);
    t.df = (int16_t)(26 + rndi(16));
    t.n = (int16_t)(110 + rndi(60));
    t.ph = rndi(1024);
    t.m0 = (int16_t)rndi(1024);
    t.dm = (int16_t)(4 + rndi(14));
    t.sl = rndi(160) - 80;
    // the loops stand far enough apart for the cap, or the letters clog
    const int32_t room = (7 + 2 * t.cap) << 8;
    int32_t pitch = w * 262144 / (t.n * t.df);
    if (pitch < room) {
      pitch = room;
      t.df = (int16_t)(w * 262144 / (t.n * room));
    }
    const int32_t wide = (pitch * 5) >> 2;
    if (t.rx > wide) t.rx = wide;
    if (t.rx < -wide) t.rx = -wide;
  } else {
    t.nb = (uint8_t)(2 + rndi(3));
    w = 0;
    h = 0;
    for (int32_t b = 0; b < t.nb; b++) {
      t.bx[b] = (int16_t)(7 + rndi(5));
      t.by[b] = (int16_t)(9 + rndi(10));
      t.wo[b] = (int16_t)rndi(1024);
      if (b > 0) w += t.bx[b - 1] + t.bx[b] - 5 - rndi(3);
      t.cx[b] = (int16_t)w;
      t.cy[b] = (int16_t)(rndi(9) - 4);
      h = h > t.by[b] ? h : t.by[b];
    }
    w += t.bx[0] + t.bx[t.nb - 1];
    h = 2 * h + 8;
    t.sk = (int16_t)(rndi(200) - 60);
  }
  // the emptiest of six places
  int32_t bx = 0, by = 0, bq = 9999;
  for (int32_t k = 0; k < 6; k++) {
    const int32_t x = rndi(W + 9 - w > 1 ? W + 9 - w : 1) - 4;
    const int32_t y = rndi(H + 5 - h) - 2;
    const int32_t q = crowd(x, y, w, h);
    if (q < bq) {
      bq = q;
      bx = x;
      by = y;
    }
  }
  // of three cans, the one that stands out most from the wall there
  int32_t bd = -1;
  for (int32_t k = 0; k < 3; k++) {
    const int32_t q = rndi(t.kind ? 8 : 9), c = t.kind ? PAIR[q][0] : q;
    int32_t d = 0;
    for (int32_t j = 1; j < 4; j++) {
      const int32_t X = bx + ((w * j) >> 2), Y = by + (h >> 1);
      if (X < 0 || X >= W || Y < 0 || Y >= H) continue;
      const Coat& o = C[PID[(Y << 6) + X]];
      const uint8_t* n = CANS[c];
      d += iabs(n[0] - o.r) + iabs(n[1] - o.g) + iabs(n[2] - o.b);
    }
    if (c == lastc) d >>= 2;
    if (d > bd) {
      bd = d;
      t.c = (uint8_t)c;
      if (t.kind) t.c2 = PAIR[q][1];
    }
  }
  lastc = t.c;
  if (t.kind == 0) {
    t.x0 = bx * 256;
    t.w = w << 8;
    t.y0 = (by + (h >> 1)) * 256;
    const int32_t r = t.ry * (172 + ((84 * sinq(t.m0)) >> 8)) / 256;
    t.px = t.x0 + ((t.rx * cosq(t.ph)) >> 8);
    t.py = t.y0 + ((r * sinq(t.ph)) >> 8);
  } else {
    const int32_t b0 = t.bx[0];
    for (int32_t b = 0; b < t.nb; b++) {
      t.cx[b] = (int16_t)(t.cx[b] + bx + b0);
      t.cy[b] = (int16_t)(t.cy[b] + by + (h >> 1));
    }
  }
}

// where the skin of bubble b is on row dy, right or left of its middle, LEDs Q8
static int32_t side(const Tag& t, int32_t b, int32_t dy, bool right) {
  const int32_t ry = t.by[b], q = dy * 256 / ry, e = isqrt(65536 - q * q > 0 ? 65536 - q * q : 0);
  const int32_t wob = (e * sinq(dy * 26 + t.wo[b] + (right ? 0 : 390))) >> 8;
  const int32_t r = t.bx[b] * e + ((wob * 480) >> 8);
  return t.cx[b] * 256 - dy * t.sk + (right ? r : -r);
}

static void write(Tag& t) {
  if (t.kind == 0) {
    const int32_t i = ++t.i;
    if (i <= t.n) {
      const int32_t u = t.w * i / t.n;
      t.ph += t.df + ((t.df * sinq(t.m0 + i * 9)) >> 10);
      const int32_t r = t.ry * (172 + ((84 * sinq(t.m0 + i * t.dm)) >> 8)) / 256;
      sweep(t, t.x0 + u + ((t.rx * cosq(t.ph)) >> 8), t.y0 + ((u * t.sl) >> 8) + ((r * sinq(t.ph)) >> 8), t.c, t.cap);
      return;
    }
    // and a line under it
    const int32_t j = i - t.n;
    if (j > 34 || (t.m0 & 3) == 0) {
      t.st = 2;
      return;
    }
    const int32_t u = t.w + 1024 - (t.w + 2048) * j / 34;
    const int32_t y = t.y0 + ((u * t.sl) >> 8) + ((t.ry * 5) >> 2) + sinq(j * 14) * 2;
    if (j == 1) {
      t.px = t.x0 + u;
      t.py = y;
    }
    sweep(t, t.x0 + u, y, t.c, t.cap);
    return;
  }
  const int32_t b = t.b, ry = t.by[b];
  if (t.part == 0) {
    // fill the bubble row by row, its shadow two rows ahead
    const int32_t dy = t.i - ry;
    t.i++;
    if (dy > ry) {
      t.part = 1;
      t.i = 0;
      t.px = side(t, b, -ry, true);
      t.py = (t.cy[b] - ry) * 256;
      return;
    }
    const int32_t xa = side(t, b, dy, false), xb = side(t, b, dy, true), y = t.cy[b] + dy;
    for (int32_t k = 0; k < 2; k++) {
      const int32_t Y = k ? y : y + 3, o = k ? 0 : 2;
      if (Y < 0 || Y >= H) continue;
      for (int32_t x = ((xa + 128) >> 8) + o; x < ((xb + 128) >> 8) + o; x++)
        if (x >= 0 && x < W) ink((Y << 6) + x, 255, k ? t.c : t.c2);
    }
    t.px = t.i & 1 ? xa : xb;
    t.py = y * 256;
    return;
  }
  // the line round it, down the right and up the left, two rows a tick
  for (int32_t k = 0; k < 2; k++) {
    const int32_t i = ++t.i;
    const int32_t dy = i <= 2 * ry ? i - ry : 3 * ry - i;
    sweep(t, side(t, b, dy, i <= 2 * ry), (t.cy[b] + dy) * 256, t.c2, 0);
    if (i >= 4 * ry) {
      // a glint high on the left
      const int32_t gx = t.cx[b] - (t.bx[b] >> 1) + ((ry * t.sk) >> 9), gy = t.cy[b] - (ry >> 1);
      const int32_t gc = t.c == 4 ? t.c2 : 4;
      for (int32_t g = 0; g < 4; g++) {
        const int32_t X = gx + (g < 2 ? 1 : 0), Y = gy + g;
        if (X >= 0 && X < W - 1 && Y >= 0 && Y < H) {
          ink((Y << 6) + X, 255, gc);
          if (g < 3) ink((Y << 6) + X + 1, 255, gc);
        }
      }
      t.part = 0;
      t.i = 0;
      if (++t.b >= t.nb) t.st = 2;
      return;
    }
  }
}

// ---- the crew

// a stroke's top, bottom, sideways step, lean and width, as Cover has it
struct Geo {
  int32_t a, b, x, s, w;
};
static Geo stroke(const Coat& c, int32_t j, int32_t k) {
  int32_t a = c.top + (c.ra[j] >> 4), b = c.bot + (c.rb[j] >> 4), x = 0, s = 0, w = c.pw + 1;
  if (!c.big) {
    if (k < 0) {
      a += ((c.ct[j] - 2 - a) * -k) >> 8;
      b += ((c.cb[j] + 2 - b) * -k) >> 8;
    } else {
      a += (c.ra[j] * k) >> 8;
      b += (c.rb[j] * k) >> 8;
      const int32_t more = (k * 3) >> 8;  // a wilder hand takes a wider roller
      w += more;
      x = ((c.xs[j] * k) >> 8) - (more >> 1);
      s = (c.sl[j] * k) >> 8;
    }
    if (b < a + 3) b = a + 3;
  }
  return {a, b, x, s, w};
}

// one row of one stroke
static void roll(const Geo& G, int32_t i, const Coat& c, int32_t j, int32_t y, bool bury) {
  if (y < 0 || y >= H) return;
  const bool down = c.big || (j & 1) == 0;
  const int32_t len = G.b - G.a, u = (down ? y - G.a : G.b - y) * 256 / (len > 0 ? len : 1);
  const int32_t xl = c.x0 + j * c.pw + G.x + (((y - ((G.a + G.b) >> 1)) * G.s) >> 8);
  const int32_t xa = xl < 0 ? 0 : xl, xb = xl + G.w > W ? W : xl + G.w;
  const int32_t v = 204 + c.tn[j] - ((u * 20) >> 8);
  for (int32_t x = xa, p = (y << 6) + xa; x < xb; x++, p++) {
    const int32_t o = PID[p];
    if (o != i) {
      cnt[o]--;
      cnt[i]++;
      PID[p] = (uint8_t)i;
    }
    SH[p] = (uint8_t)(v - (x == xl ? 20 : 0) + (sinq(x * 311 + i * 77) >> 6));
    if (bury && TA[p] > 0 && TC[p] < 48) TC[p] = (uint8_t)(TC[p] + 16);
  }
}

// the runs of coat i stop
static void dry(int32_t i) {
  for (int32_t k = 0; k < ND; k++)
    if (D[k].c == 16 + i) D[k].on = 0;
}

static int32_t newSlot() {
  // coats nobody can see any more go first
  int32_t m = 0;
  for (int32_t k = 0; k < no; k++) {
    const int32_t i = ord[k];
    if (C[i].done && cnt[i] == 0 && i != wall) {
      C[i].on = 0;
      dry(i);
    } else {
      ord[m++] = (uint8_t)i;
    }
  }
  no = m;
  for (int32_t i = 0; i < NC; i++)
    if (!C[i].on) return i;
  // no room: the smallest patch goes to whatever is beside it
  int32_t v = -1;
  for (int32_t k = 0; k < no; k++) {
    const int32_t i = ord[k];
    if (C[i].done && i != wall && (v < 0 || cnt[i] < cnt[v])) v = i;
  }
  if (v < 0) return -1;
  for (int32_t p = 0, q = wall; p < N; p++) {
    if (PID[p] == v) {
      PID[p] = (uint8_t)q;
      cnt[q]++;
    } else {
      q = PID[p];
    }
  }
  cnt[v] = 0;
  C[v].on = 0;
  dry(v);
  m = 0;
  for (int32_t k = 0; k < no; k++)
    if (ord[k] != v) ord[m++] = ord[k];
  no = m;
  return v;
}

// mix a tin and set the strokes out; t is the tag it is for, or null
static int32_t mix(const Tag* t, bool big) {
  const int32_t i = newSlot();
  if (i < 0) return -1;
  Coat& c = C[i];
  c.on = 1;
  c.big = big;
  c.done = 0;
  c.age = 0;
  c.j = 0;
  c.y = 0;
  c.pr = 0;
  const uint8_t* P;
  if (big) {
    // not one of the last four
    int32_t k = rndi(10);
    while (k == lw[0] || k == lw[1] || k == lw[2] || k == lw[3]) k = (k + 1) % 10;
    for (int32_t q = 3; q > 0; q--) lw[q] = lw[q - 1];
    lw[0] = k;
    P = WALLS[k];
  } else {
    int32_t k = rndi(16);
    if (k == lastp) k = (k + 1 + rndi(14)) & 15;
    lastp = k;
    P = PAINTS[k];
  }
  const int32_t v = rndi(28) - 14;
  c.r = (int16_t)(P[0] + v + rndi(15) - 7);
  c.g = (int16_t)(P[1] + v + rndi(15) - 7);
  c.b = (int16_t)(P[2] + v + rndi(15) - 7);
  if (big) {
    c.pw = 6;
    c.nc = MC;
    c.x0 = -1;
    // now and then all of it; mostly the tin runs out first
    c.top = (int16_t)(rndi(5) ? rndi(52) : -2);
    c.bot = (int16_t)(c.top + (c.top < 0 ? H + 4 : 44 + rndi(66)));
    if (c.bot > H + 2) c.bot = H + 2;
  } else if (t) {
    int32_t xa = 99, xb = 0, top = 999, bot = 0;
    for (int32_t k = 0; k < 32; k++)
      if (t->mn[k] <= t->mx[k]) {
        if (xa > 90) xa = k * 2;
        xb = k * 2 + 1;
        if (t->mn[k] < top) top = t->mn[k];
        if (t->mx[k] > bot) bot = t->mx[k];
      }
    if (xa > 90) xa = 20;
    c.top = (int16_t)(top - 3);
    c.bot = (int16_t)(bot + 4);
    xa -= 3;
    xb += 3;
    c.pw = (uint8_t)(5 + rndi(3));
    const int32_t n = (xb - xa + c.pw - 1) / c.pw;
    c.nc = (uint8_t)(n > MC ? MC : n);
    c.x0 = (int16_t)xa;
  } else {
    c.pw = (uint8_t)qw;
    c.nc = (uint8_t)qn;
    c.x0 = (int16_t)qx;
    c.top = (int16_t)qy;
    c.bot = (int16_t)(qy + qh);
  }
  for (int32_t j = 0; j < MC; j++) {
    c.ra[j] = (int8_t)(rndi(53) - 26);
    c.rb[j] = (int8_t)(rndi(53) - 26);
    c.xs[j] = (int8_t)(rndi(9) - 4);
    c.sl[j] = (int8_t)(rndi(121) - 60);
    c.tn[j] = (int8_t)(rndi(17) - 8);
    c.ct[j] = (int16_t)(c.top + 3 + rndi(6));
    c.cb[j] = (int16_t)(c.bot - 3 - rndi(6));
    if (t) {
      c.ct[j] = (int16_t)((c.top + c.bot) >> 1);
      c.cb[j] = c.ct[j];
      int32_t lo = 255, hi = 0;
      for (int32_t k = (c.x0 + j * c.pw) >> 1; k <= (c.x0 + (j + 1) * c.pw) >> 1; k++)
        if (k >= 0 && k < 32 && t->mn[k] <= t->mx[k]) {
          if (t->mn[k] < lo) lo = t->mn[k];
          if (t->mx[k] > hi) hi = t->mx[k];
        }
      if (lo <= hi) {
        c.ct[j] = (int16_t)lo;
        c.cb[j] = (int16_t)hi;
      }
    }
  }
  ord[no++] = (uint8_t)i;
  dirty = true;
  return i;
}

// whether another roller is at work where tag t is
static bool clash(const Tag& t) {
  for (int32_t k = 0; k < NR; k++) {
    if (R[k].c < 0) continue;
    const Coat& c = C[R[k].c];
    for (int32_t q = 0; q < 32; q++)
      if (t.mn[q] <= t.mx[q] && q * 2 >= c.x0 - 4 && q * 2 < c.x0 + c.nc * c.pw + 4 && t.mn[q] < c.bot + 6 && t.mx[q] > c.top - 6) return true;
  }
  return false;
}

// a place with no tag on it that still wants paint: the one of eight with the most scraps left lying
static bool scraps(int32_t least) {
  int32_t bq = least - 1;
  for (int32_t k = 0; k < 8; k++) {
    const int32_t w = 5 + rndi(3);
    const int32_t n = 3 + rndi(5);
    const int32_t h = 14 + rndi(28);
    const int32_t x = rndi(W + 6 - n * w) - 3;
    const int32_t y = rndi(H + 4 - h) - 2;
    const int32_t q = crowd(x, y, n * w, h);
    if (q <= bq) continue;
    bool open = true;
    for (int32_t i = 0; i < NT && open; i++) {
      const Tag& t = T[i];
      if (t.st == 0 || t.st == 4) continue;
      for (int32_t c = 0; c < 32; c++)
        if (t.mn[c] <= t.mx[c] && c * 2 >= x && c * 2 < x + n * w && t.mn[c] < y + h && t.mx[c] > y) open = false;
    }
    if (!open) continue;
    bq = q;
    qx = x;
    qy = y;
    qn = n;
    qh = h;
    qw = w;
  }
  return bq >= least;
}

// the row the j-th of the big rollers has come to
static inline int32_t pace(const Geo& G, const Coat& c, int32_t j, int32_t pr) { return G.a + ((pr * (236 + c.tn[j] * 5)) >> 16); }

static void weep(int32_t i, int32_t x, int32_t w, int32_t y);

static void crew(Man& r) {
  if (r.hold > 0) {
    r.hold--;
    return;
  }
  Coat& c = C[r.c];
  if (c.big) {
    // the whole crew abreast, each man at his own pace
    bool left = false;
    for (int32_t j = 0; j < c.nc; j++) {
      const Geo G = stroke(c, j, 0);
      int32_t y1 = pace(G, c, j, c.pr + 128);
      if (y1 > G.b) y1 = G.b;
      for (int32_t y = pace(G, c, j, c.pr); y < y1; y++) roll(G, r.c, c, j, y, true);
      if (y1 < G.b && y1 < H) left = true;
    }
    c.pr += 128;
    if (!left) {
      c.done = 1;
      wall = r.c;
      dirty = true;
      for (int32_t j = 0; j < c.nc; j++) weep(r.c, c.x0 + j * c.pw, c.pw, stroke(c, j, 0).b - 1);
      r.c = -1;
      for (int32_t k = 0; k < NT; k++)
        if (T[k].st == 4) T[k].st = 0;
    }
    return;
  }
  const Geo G = stroke(c, c.j, k1);
  c.pr += 420;
  const int32_t len = G.b - G.a + 1;
  const bool down = (c.j & 1) == 0;
  while (c.y < len && c.y << 8 < c.pr) {
    roll(G, r.c, c, c.j, down ? G.a + c.y : G.b - c.y, true);
    c.y++;
  }
  if (c.y < len) return;
  weep(r.c, c.x0 + c.j * c.pw + G.x + (((G.b - ((G.a + G.b) >> 1)) * G.s) >> 8), c.pw, G.b);
  c.y = 0;
  c.pr = 0;
  r.hold = 2;
  if (++c.j >= c.nc) {
    c.done = 1;
    r.c = -1;
    if (r.tag >= 0) T[r.tag].st = 0;
    r.tag = -1;
    r.hold = (int16_t)(20 + rndi(50));
  }
}

// the crew goes back over rows y0 to y1 with every coat the wall still shows, oldest first
static void redo(int32_t y0, int32_t y1) {
  for (int32_t k = 0; k < no; k++) {
    const int32_t i = ord[k];
    const Coat& c = C[i];
    for (int32_t j = 0; j < c.nc; j++) {
      const Geo G = stroke(c, j, k1);
      int32_t a = G.a, b = G.b;
      if (!c.done) {
        if (c.big) {
          b = pace(G, c, j, c.pr) - 1;
        } else if (j > c.j) {
          break;
        } else if (j == c.j) {
          if ((j & 1) == 0) b = a + c.y - 1;
          else a = b - c.y + 1;
        }
      }
      a = a > y0 ? a : y0;
      b = b < y1 - 1 ? b : y1 - 1;
      for (int32_t y = a; y <= b; y++) roll(G, i, c, j, y, false);
    }
  }
}

// ---- runs of paint

static void run(int32_t x, int32_t y, int32_t len, int32_t v, int32_t c, int32_t w) {
  for (int32_t k = 0; k < ND; k++) {
    Drip& d = D[k];
    if (d.on) continue;
    d.on = 1;
    d.x = (uint8_t)x;
    d.y = y << 8;
    d.e = (y + len) << 8;
    d.v = v;
    d.c = (uint8_t)c;
    d.w = (uint8_t)w;
    return;
  }
}

// a stroke of coat i that ends on row y may run from its foot
static void weep(int32_t i, int32_t x, int32_t w, int32_t y) {
  const int32_t q = k4 > 0 ? k4 : 0;
  if (rndi(256) >= (k4 < 0 ? (40 * (k4 + 256)) >> 8 : 40 + k4)) return;
  const int32_t X = x + 1 + rndi(w - 2);
  const int32_t len = 4 + rndi(8 + (q >> 3));
  const int32_t v = 26 + rndi(40 + (q >> 3));
  if (X < 0 || X >= W || y < 0 || y >= H - 1) return;
  run(X, y, len, v, 16 + i, 1 + (rndi(256) < 60 + q ? 1 : 0));
}

static void runs() {
  const int32_t q = k4 > 0 ? k4 : 0;
  int32_t n = k4 < 0 ? (2 * (k4 + 256)) >> 8 : 2 + ((4 * k4) >> 8);
  for (; n > 0; n--) {
    const int32_t p = rndi(N - 4 * W), x = p & 63;
    if (TA[p] < 170 || TC[p] > 15) continue;
    // only from a lower edge, and not beside another run
    bool clear = true;
    for (int32_t i = x < 2 ? 0 : x - 2; i <= x + 2 && i < W; i++) {
      const int32_t o = p - x + i + 3 * W;
      if (TA[o] > 60 && TC[o] < 16) clear = false;
    }
    if (!clear) continue;
    const int32_t len = 5 + rndi(12 + (q >> 3)) + (q >> 5);
    const int32_t v = 40 + rndi(50 + (q >> 2));
    run(x, p >> 6, len, v, TC[p], 1 + (rndi(256) < q ? 1 : 0));
  }
  for (int32_t k = 0; k < ND; k++) {
    Drip& d = D[k];
    if (!d.on) continue;
    int32_t v = ((d.e - d.y) >> 5) + 14;
    v = v > d.v ? d.v : v;
    const int32_t y0 = d.y >> 8, o = (y0 << 6) + d.x, coat = d.c - 16;
    if (coat >= 0 ? PID[o] != coat : TC[o] > 15 && TA[o] > 0) {
      d.on = 0;  // rolled over
      continue;
    }
    d.y += v;
    const int32_t y1 = d.y >> 8;
    for (int32_t y = y0 + 1; y <= y1 && y < H; y++)
      for (int32_t x = d.x; x < d.x + d.w && x < W; x++) {
        const int32_t p = (y << 6) + x;
        if (coat < 0) {
          if (TC[p] < 16 && TA[p] > 200 && TC[p] != d.c) d.y = d.e;  // into another tag
          else ink(p, 225, d.c);
          continue;
        }
        if (PID[p] != coat) {
          cnt[PID[p]]--;
          cnt[coat]++;
          PID[p] = (uint8_t)coat;
        }
        SH[p] = x == d.x ? 200 : 188;
        if (TA[p] > 0 && TC[p] < 48) TC[p] = (uint8_t)(TC[p] + 16);
      }
    if (d.y >= d.e || y1 >= H - 1) d.on = 0;
  }
}

static void tick() {
  int32_t wr = 0, sit = 0, spare = -1;
  for (int32_t k = 0; k < NT; k++) {
    Tag& t = T[k];
    if (t.st == 1) {
      write(t);
      wr++;
      if (t.st == 2) t.wait = (int16_t)(90 + rndi(260));
    } else if (t.st == 2) {
      sit++;
      t.wait--;
    } else if (t.st == 0) {
      spare = k;
    }
  }
  int32_t busy = 0;
  bool big = false;
  for (int32_t k = 0; k < NR; k++)
    if (R[k].c >= 0) {
      busy++;
      if (C[R[k].c].big) big = true;
    }
  // a can comes up
  if (nextIn > 0) {
    nextIn--;
  } else if (!big && spare >= 0 && k2 >= 64 && wr < (k2 + 255) >> 8 && bigIn > 0) {
    scrawl(T[spare]);
    nextIn = 20 + rndi(46000 / k2);
  }
  // once in a while the whole wall
  if (bigIn > 0) {
    bigIn--;
  } else if (!big && busy == 0) {
    const int32_t i = mix(nullptr, true);
    if (i >= 0) {
      R[0].c = (int16_t)i;
      R[0].tag = -1;
      R[0].hold = 30;
      for (int32_t k = 0; k < NT; k++)
        if (T[k].st) T[k].st = 4;
      bigIn = 60 * (70 + rndi(60));
      big = true;
    }
  }
  const int32_t men = k2 > 640 ? 3 : 2;
  for (int32_t k = 0; k < NR; k++) {
    Man& r = R[k];
    if (r.c >= 0) {
      crew(r);
      continue;
    }
    if (r.hold > 0) {
      r.hold--;
      continue;
    }
    if (big || k >= men || bigIn == 0) continue;
    int32_t b = -1;
    for (int32_t q = 0; q < NT; q++)
      if (T[q].st == 2 && T[q].wait <= 0 && (b < 0 || T[q].wait < T[b].wait) && !clash(T[q])) b = q;
    if (b >= 0) {
      const int32_t i = mix(&T[b], false);
      if (i < 0) continue;
      T[b].st = 3;
      r.c = (int16_t)i;
      r.tag = (int16_t)b;
      idle = 0;
    } else if (++idle > 60) {
      idle = 0;
      if (!scraps(sit + wr > 0 ? 10 : 0)) continue;
      const int32_t i = mix(nullptr, false);
      if (i < 0) continue;
      r.c = (int16_t)i;
      r.tag = -1;
    }
  }
  for (int32_t k = 0; k < no; k++) {
    Coat& c = C[ord[k]];
    if (c.done && c.age < 240) {
      c.age++;
      dirty = true;
    }
  }
  runs();
}

// whether nothing has gone over the bubbles of tag t
static bool whole(const Tag& t) {
  if (t.kind == 0) return false;
  for (int32_t b = 0; b < t.nb; b++) {
    if (t.cx[b] < 4 || t.cx[b] >= W - 4 || t.cy[b] < 4 || t.cy[b] >= H - 4) return false;
    for (int32_t k = -1; k < 2; k++) {
      const int32_t p = (t.cy[b] + ((k * t.by[b]) >> 1)) * 64 + t.cx[b] - ((k * t.by[b] * t.sk) >> 9);
      if (p < 0 || p >= N || TA[p] < 200 || TC[p] > 15 || (TC[p] != t.c && TC[p] != t.c2)) return false;
    }
  }
  return true;
}

// a good moment to open on: bubbles that no roller has reached, and a can at work
static bool fair() {
  int32_t up = 0, fat = -1;
  for (int32_t k = 0; k < NT; k++) {
    if (T[k].st == 1) up++;
    if (T[k].st == 2 && whole(T[k]) && !clash(T[k])) fat = k;
  }
  if (k2 < 64) return true;
  if (bigIn < 900 || up < 1 || fat < 0) return false;
  T[fat].wait = 400;  // and the crew lets it stand a while
  return true;
}

void setup() { tables(); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &coverK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &writersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &mismatchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &thinnerK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(coverK, -256, 256);
  k2 = knob256(writersK, 0, 1024);
  k3 = knob256(mismatchK, -256, 256);
  k4 = knob256(thinnerK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    no = wall = lastp = lastc = nextIn = idle = 0;
    redoAt = H;
    lw[0] = lw[1] = lw[2] = lw[3] = -1;
    for (int32_t k = 0; k < NR; k++) R[k].c = R[k].tag = -1;
    bigIn = 60 * 185;
    g1 = k1;
    cnt[0] = N;
    const int32_t i = mix(nullptr, true);
    Coat& c = C[i];
    c.top = -2;
    c.bot = H + 2;
    for (int32_t j = 0; j < c.nc; j++) {
      const Geo G = stroke(c, j, 0);
      for (int32_t y = 0; y < H; y++) roll(G, i, c, j, y, false);
    }
    c.done = 1;
    c.age = 240;
    wall = i;
    for (int32_t k = 0; k < WARM; k++) tick();
    for (int32_t k = 0; k < 6000 && !fair(); k++) tick();
    bigIn = 60 * (25 + rndi(40));
    init = 1;
  }
  // a turn of Cover sends the crew back over the wall from the top, eight rows a frame
  if (k1 != g1) {
    g1 = k1;
    redoAt = 0;
  }
  if (redoAt < H) {
    redo(redoAt, redoAt + 8);
    redoAt += 8;
  }
  if (k3 != g3) {
    g3 = k3;
    dirty = true;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline int32_t byteOf(int32_t v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

static const int32_t DARK[4] = {0, 112, 40, 144};
static void tins() {
  dirty = false;
  const Coat& w = C[wall];
  const int32_t m = k3 < 0 ? 200 + ((184 * k3) >> 8) : 200 + ((260 * k3) >> 8);
  const int32_t gn = k3 < 0 ? 256 + ((180 * k3) >> 8) : 256 + ((520 * k3) >> 8);
  for (int32_t v = 0; v < 256; v++) TONE[v] = (uint8_t)byteOf(196 + (((v - 196) * gn) >> 8));
  for (int32_t k = 0; k < no; k++) {
    const int32_t i = ord[k];
    const Coat& c = C[i];
    // the further from the wall the more a tin is dark or light, slot by slot
    const int32_t dk = c.big || k3 < 0 ? 256 : 256 - ((DARK[i & 3] * k3) >> 8);
    const int32_t q = c.big ? 256 : m, wet = ((c.done ? 208 + ((48 * c.age) >> 8) + 3 : 208) * dk) >> 8;
    const int32_t r = byteOf(w.r + (((c.r - w.r) * q) >> 8)), g = byteOf(w.g + (((c.g - w.g) * q) >> 8)), b = byteOf(w.b + (((c.b - w.b) * q) >> 8));
    COL[i] = (uint32_t)((((r * wet) >> 8) << 16) | (((g * wet) >> 8) << 8) | ((b * wet) >> 8));
  }
}

// a dot of a tool: 0 steel, 1 its shade, 2 the grip
static const uint8_t TOOL[3][3] = {{226, 230, 236}, {26, 20, 30}, {236, 70, 40}};
static void dot(int32_t x, int32_t y, int32_t k) {
  if (x >= 0 && x < W && y >= 0 && y < H) PFCanvas::setPixel(x, y, TOOL[k][0], TOOL[k][1], TOOL[k][2]);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  if (dirty) tins();
  int32_t TH[4] = {256, 0, 0, 0};
  for (int32_t d = 0; d < 3; d++)
    TH[d + 1] = k4 < 0 ? THRU[1][d] + (((THRU[1][d] - THRU[0][d]) * k4) >> 8) : THRU[1][d] + (((THRU[2][d] - THRU[1][d]) * k4) >> 8);
  const uint8_t *pid = PID, *sh = SH, *ta = TA, *tc = TC;
  for (int32_t y = 0; y < H; y++) {
    const int32_t gy = GY[y];
    for (int32_t x = 0; x < W; x++, pid++, sh++, ta++, tc++) {
      const uint32_t c = COL[*pid];
      uint32_t m = (uint32_t)(TONE[*sh] * (208 + ((GX[x] * gy) >> 9))) >> 8;
      m = m > 256 ? 256 : m;
      uint32_t rb = (((c & 0xff00ffu) * m) >> 8) & 0xff00ffu, g = (((c & 0xff00u) * m) >> 8) & 0xff00u;
      const int32_t a = *ta;
      if (a > 0) {
        const int32_t t = *tc;
        const uint32_t e = (uint32_t)(a * TH[t >> 4]) >> 8;
        if (e > 3) {
          const uint32_t n = CANP[t & 15], f = 256 - e;
          rb = (((rb * f) >> 8) & 0xff00ffu) + ((((n & 0xff00ffu) * e) >> 8) & 0xff00ffu);
          g = (((g * f) >> 8) & 0xff00u) + ((((n & 0xff00u) * e) >> 8) & 0xff00u);
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(rb >> 16), (uint8_t)(g >> 8), (uint8_t)rb);
    }
  }
  // the cans, held just off the wall: a nozzle, a cap in the paint's own colour and a steel can with a band
  for (int32_t k = 0; k < NT; k++) {
    const Tag& t = T[k];
    if (t.st != 1) continue;
    const int32_t X = t.kind == 1 && t.part == 0 ? t.cx[t.b] + (sinq(t.i * 60) >> 6) : (t.px >> 8) + 1, Y = (t.py >> 8) + 1;
    const uint8_t* n = CANS[t.c];
    dot(X, Y, 0);
    dot(X + 1, Y, 0);
    for (int32_t q = 1; q < 9; q++) {
      for (int32_t x = X - 1; x < X + 3; x++) {
        if (q > 2 && q != 5) dot(x, Y + q, 0);
        else if (x >= 0 && x < W && Y + q >= 0 && Y + q < H) PFCanvas::setPixel(x, Y + q, n[0], n[1], n[2]);
      }
      dot(X + 3, Y + q, 1);
    }
  }
  // the rollers, each on its wire arm and its pole
  for (int32_t k = 0; k < NR; k++) {
    if (R[k].c < 0) continue;
    const Coat& c = C[R[k].c];
    const int32_t col = (int32_t)COL[R[k].c];
    for (int32_t j = c.big ? 0 : c.j; j < (c.big ? c.nc : c.j + 1); j++) {
      const Geo G = stroke(c, j, k1);
      const int32_t y = c.big ? pace(G, c, j, c.pr) : (c.j & 1) == 0 ? G.a + c.y : G.b - c.y;
      const int32_t xa = c.x0 + j * c.pw + G.x + (((y - ((G.a + G.b) >> 1)) * G.s) >> 8);
      for (int32_t q = -1; q <= 1; q++) {
        const int32_t Y = y + q;
        if (Y < 0 || Y >= H) continue;
        const int32_t f = q < 0 ? 380 : q == 0 ? 300 : 150, ad = q < 0 ? 40 : q == 0 ? 14 : 0;
        const int32_t r = byteOf(((col >> 16) * f >> 8) + ad), g = byteOf((((col >> 8) & 255) * f >> 8) + ad), b = byteOf(((col & 255) * f >> 8) + ad);
        for (int32_t x = xa < 0 ? 0 : xa; x < xa + G.w && x < W; x++) PFCanvas::setPixel(x, Y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
      const int32_t cx = xa + ((G.w - 1) >> 1), ex = xa + G.w;
      if (!c.big) {
        for (int32_t q = 0; q < 4; q++) dot(ex, y + q, 0);
        for (int32_t x = cx; x < ex; x++) dot(x, y + 4, 0);
      }
      for (int32_t q = c.big ? 2 : 5; q < 17; q++) {
        dot(cx, y + q, q < 11 ? 0 : 2);
        dot(cx + 1, y + q, q < 11 ? 1 : 2);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace TheBuff
