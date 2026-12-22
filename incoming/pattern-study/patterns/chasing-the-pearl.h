// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Chasing the Pearl
// Author:  patternflow-lab
// Lineage: original, pattern round 648
// Twin:    incoming/pattern-study/patterns/chasing-the-pearl.js (the JavaScript is the source of truth)
// Round:   648
//
// The device's copy of Chasing the Pearl, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine, 96 shades of 34 cloths and
// stones, and takes 94 KB from the heap: 28 KB for the last 512 steps of five
// paths, 32 KB for the square with and without the pearls' glow, 33 KB for the
// shadows of a frame. A frame is painted from the top of the pile down, and 64
// bits a row say which LEDs are taken, so one that is covered costs nothing. A
// body is cut every six LEDs along its path. Such a slice costs two divisions for
// its sides and one for its width, a row of it a few additions, and an LED two
// multiplications and a look at what the cloth has there. What the cloth has
// there is worked out again when Ruffle turns. Shadows are the same 64 bits,
// moved down and to the right. A pearl's next figure is picked from eighteen
// tries, once every few seconds. No libm call runs after setup().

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

namespace ChasingThePearl {
const char* NAME = "Chasing the Pearl";
const char* const KNOB_LABELS[4] = {"Knot", "Dragons", "Ruffle", "Lift"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;         // 60 ticks a second
constexpr int32_t ND = 5;               // most dragons
constexpr int32_t NS = 512, NM = NS - 1;  // steps of its path a dragon remembers
constexpr int32_t DS = 192;             // a step, LEDs Q8
constexpr int32_t KQ = 7823;            // the turn a step makes on a circle of radius 1 LED, 65536ths of a turn
constexpr int32_t SL = 90;              // how fast that may change from step to step

// by how many dance: half a body's width, LEDs Q6, and its length in steps
static const int32_t WD[ND] = {608, 500, 410, 346, 294};
static const int32_t LN[ND] = {440, 350, 244, 232, 204};

// the cloth: main, trim, fin and ruffle, each in shade, in plain light and in full light
constexpr int32_t NC = 7;
static const uint8_t LV[NC][36] = {
    {132, 56, 0, 255, 186, 0, 255, 234, 110, 110, 8, 0, 240, 44, 8, 255, 130, 60, 110, 0, 24, 238, 14, 44, 255, 104, 100, 0, 34, 110, 16, 124, 255, 130, 206, 255},  // gold
    {84, 0, 14, 230, 10, 24, 255, 84, 60, 130, 56, 0, 255, 176, 0, 255, 226, 110, 124, 62, 0, 255, 196, 14, 255, 236, 140, 0, 62, 40, 14, 178, 96, 120, 240, 160},  // red
    {0, 56, 44, 0, 172, 88, 84, 236, 130, 90, 90, 0, 226, 226, 24, 250, 252, 140, 120, 36, 0, 255, 100, 0, 255, 178, 80, 150, 116, 70, 255, 236, 190, 255, 255, 255},  // jade
    {0, 16, 100, 8, 84, 244, 80, 176, 255, 0, 80, 120, 40, 214, 255, 190, 250, 255, 120, 0, 70, 255, 36, 146, 255, 140, 200, 110, 120, 150, 232, 244, 255, 255, 255, 255},  // azure
    {54, 0, 96, 144, 30, 234, 204, 116, 255, 110, 0, 80, 255, 84, 186, 255, 180, 230, 120, 80, 0, 255, 206, 20, 255, 240, 140, 0, 76, 92, 40, 220, 214, 170, 255, 246},  // violet
    {110, 96, 116, 238, 228, 236, 255, 255, 255, 130, 16, 46, 255, 70, 112, 255, 170, 190, 0, 60, 130, 0, 148, 255, 120, 212, 255, 90, 0, 10, 236, 20, 30, 255, 104, 92},  // white
    {54, 0, 36, 250, 74, 150, 255, 176, 206, 0, 70, 70, 20, 226, 200, 180, 255, 244, 96, 90, 0, 226, 250, 40, 250, 255, 170, 120, 90, 100, 255, 236, 244, 255, 255, 255},  // rose
};
static const uint8_t KIN[NC] = {0, 0, 1, 2, 3, 4, 3};  // two of a kin do not dance together while there is a choice
// after the cloth: 28 the square, 29 its joints, 30 gold, 31 black, 32 white, 33 red
static const uint8_t XV[6][9] = {
    {12, 8, 62, 44, 24, 128, 196, 84, 120},
    {5, 3, 30, 22, 12, 80, 120, 50, 80},
    {120, 56, 0, 255, 206, 60, 255, 255, 210},
    {6, 0, 6, 26, 10, 22, 90, 60, 80},
    {110, 110, 130, 250, 250, 255, 255, 255, 255},
    {110, 0, 0, 255, 26, 18, 255, 140, 96},
};
// the right half of a dragon's head from above, nose first, from the middle out: m main, e trim,
// f fin, w ruffle, g gold, k black, W white, r red
constexpr int32_t HW = 14, HH = 27;
static const char HEAD[] =
    "eee..........."
    "mmmee........."
    "mmkkme........"
    "emmmmme..g...."
    "emmmmmegg.g..."
    "mefmmme...gg.."
    "meefmmme....gg"
    "mmeffmmm.....g"
    "mffWWWWff....."
    "mfWWkkWWff...."
    "mfWWkkWWfff..."
    "mffWWWWffwww.."
    "mmffffffwwwww."
    "mmmggfffwwwwww"
    "rrmggmwwwwfww."
    "rrrgggwwwffwww"
    "rrrmgggwwwffww"
    "rrmmmgggwwwff."
    "mmfwwwggggwww."
    "mffwwwwggggggw"
    "mfwwfwwwggwwgg"
    "mfwwffwwwgg.wg"
    "mmfwwffwwwgg.."
    "mmffwwffww.gg."
    "mm.ffwwff...g."
    "mm..f.ww.f...."
    "m....f.w......";

float knotK = 0.0f, dragonsK = 2.0f, ruffleK = 0.0f, liftK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];        // Bhaskara's sine, 1024 to the turn, Q14
constexpr int32_t RW = 96;
static int32_t RAMP[34 * RW];    // 0xRRGGBB by material and by shade + 8, the same past either end
static uint8_t HM[HW * HH];      // the head: material + 1, 0 nothing
// a row of LEDs that throws a shadow
struct Cast {
  int32_t t;
  int16_t y, n, h;
};
constexpr int32_t GR = 13;
static uint8_t *GL = nullptr, GW[GR * 2 + 1];  // a pearl's glow, and half its width by row
static int16_t TX[32 * 64];  // what a body wears, by quarters of an LED along it and 64ths across: material * RW and shade, -1 nothing
static int16_t TN[512];
static int8_t LT[64 * 64];        // and how the light falls across it, by the way it lies
static uint8_t HT[32 * 32];  // and a head
static uint64_t CV[H], SH[H + 5];  // by row, an LED a bit: what is covered, and what lies in shadow
constexpr int32_t CN = 256, MN = 3600;
static Cast* CQ = nullptr;      // shadows waiting to be thrown,
static uint64_t* MQ = nullptr;  // and their rows
static int32_t cr = 0, cw = 0, mr = 0, mw = 0;
static uint8_t* mem = nullptr;
static uint16_t *CB, *GB;  // the square with the glow on it, and bare: material << 6 and shade
static bool tablesBuilt = false;

struct Dragon {
  int16_t *X, *Y;  // the path: where, LEDs Q6,
  uint16_t* A;     // which way,
  int32_t* T;      // the tick a step was laid,
  uint8_t* F;      // and whether it runs under
  int32_t on, out, n, acc, sp, x, y, a, k;
  int32_t P[32], pn, pi, pl;  // the figure being danced: turn a step, steps
  int32_t w, len, lv, life, gone, ov, z;
  int32_t gx, gy;  // where it is bound
  int32_t ih;      // 1 / the way between two hoops, Q20
};
static Dragon D[ND];
// a rib of a body: how far behind the head, how high, where, half its width, its normal and its reach along that
struct Rib {
  int32_t bl, h, x, y, w, a, nx, ny, ex, ey;
};
static int32_t Q[32];        // the figure being tried
static int16_t V[ND * 64];   // where the others will be, x and y in LEDs every eighth step
static int32_t G[128];       // how much body lies on each 8 x 8 block
static int32_t init = 0, t = 0, acc = 0, nd = 3, k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static uint32_t rs = 1;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sn(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 256) & 1023]; }

// the dance's own dice
static int32_t rnd(uint32_t n) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * n) >> 16);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

static inline int32_t leadOf(const Dragon& d) { return (((d.w * 5) >> 7) * 256 + 2048) / DS; }  // steps from the head to the pearl

static void ramp(int32_t m, const uint8_t* K) {
  for (int32_t i = 0; i < RW; i++) {
    const int32_t v = i < 13 ? 5 : i > 71 ? 63 : i - 8;
    int32_t rgb = 0;
    for (int32_t c = 0; c < 3; c++) {
      const int32_t a = K[c], b = K[3 + c], d = K[6 + c];
      int32_t q;
      if (v < 14) q = a * (v + 3) / 17;
      else if (v < 38) q = a + (b - a) * (v - 14) / 24;
      else q = b + (d - b) * (v - 38) / 25;
      rgb = (rgb << 8) | q;
    }
    RAMP[m * RW + i] = rgb;
  }
}
// an index into it in shadow
static inline int32_t dim(int32_t e) { return e - (((e % RW - 8) * 42) >> 6); }

static void tables() {
  if (tablesBuilt) return;
  if (!mem) mem = (uint8_t*)PFMem::alloc((size_t)((MN + H) * 8 + CN * sizeof(Cast) + N * 4 + (GR * 2 + 1) * (GR * 2 + 1) + ND * NS * 11));
  if (!mem) return;
  uint8_t* p = mem;
  MQ = (uint64_t*)p;
  p += (MN + H) * 8;
  CQ = (Cast*)p;
  p += CN * sizeof(Cast);
  CB = (uint16_t*)p;
  p += N * 2;
  GB = (uint16_t*)p;
  p += N * 2;
  for (int32_t j = 0; j < ND; j++) {
    D[j].T = (int32_t*)p;
    p += NS * 4;
  }
  for (int32_t j = 0; j < ND; j++) {
    D[j].X = (int16_t*)p;
    p += NS * 2;
    D[j].Y = (int16_t*)p;
    p += NS * 2;
    D[j].A = (uint16_t*)p;
    p += NS * 2;
  }
  for (int32_t j = 0; j < ND; j++) {
    D[j].F = p;
    p += NS;
    D[j].gx = 32;
    D[j].gy = 64;
  }
  GL = p;
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t h = a & 511, q = h * (512 - h), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SIN[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t l = 0; l < NC; l++)
    for (int32_t m = 0; m < 4; m++) ramp(l * 4 + m, LV[l] + m * 9);
  for (int32_t m = 0; m < 6; m++) ramp(28 + m, XV[m]);
  for (int32_t y = -GR; y <= GR; y++)
    for (int32_t x = -GR; x <= GR; x++) {
      const int32_t q = GR * GR - x * x - y * y;
      GL[(y + GR) * (GR * 2 + 1) + x + GR] = (uint8_t)(q > 0 ? (q * 48) >> 8 : 0);
      if (q > 0) GW[y + GR] = (uint8_t)iabs(x);
    }
  // the tangent that takes a rib from row to row
  for (int32_t a = 0; a < 512; a++) {
    const int32_t c = cs(a), v = c == 0 ? -32767 : -sn(a) * 256 / c;
    TN[a] = (int16_t)(v > 32767 ? 32767 : v < -32767 ? -32767 : v);
  }
  static const char MAT[] = "mefw..........................gkWr";
  for (int32_t i = 0; i < HW * HH; i++) {
    HM[i] = 0;
    if (HEAD[i] != '.')
      for (int32_t c = 0; c < 34; c++)
        if (MAT[c] == HEAD[i]) HM[i] = (uint8_t)(c + 1);
  }
  tablesBuilt = true;
}

// a figure of the dance written into Q: pairs of turn a step and steps
static int32_t qn = 0, sg = 1;
static void leg(int32_t k, int32_t l) {
  Q[qn++] = k;
  Q[qn++] = l < 1 ? 1 : l;
}
// an arc of a radius in LEDs and a turn in 1024ths
static void arc(int32_t r, int32_t u) {
  const int32_t k = KQ / r;
  leg(sg * k, u * 64 / k);
}
static int32_t figure(const Dragon& d) {
  const int32_t kn = k1, rm = (d.w >> 6) + 3;
  qn = 0;
  sg = rnd(2) ? 1 : -1;
  const int32_t roll = rnd(256);
  const int32_t pl = kn < 0 ? 12 + (kn + 256) * 78 / 256 : 90 + kn * 160 / 256;  // loops
  const int32_t pr = kn < 0 ? 130 - (kn + 256) * 60 / 256 : 70 - kn * 70 / 256;  // runs
  if (roll < pl) {
    const int32_t f = rnd(3);
    const int32_t r = rm + rnd(6);
    if (f == 0) {
      arc(r, 1000 + rnd(420));
      leg(0, 10 + rnd(24));
    } else if (f == 1) {
      arc(r, 860 + rnd(260));
      sg = -sg;
      const int32_t r2 = rm + rnd(6);
      arc(r2, 860 + rnd(260));
    } else {
      arc(r + 11, 660);
      arc(r + 5, 760);
      arc(rm, 800);
      sg = -sg;
      arc(rm + 2, 380 + rnd(300));
      leg(0, 18);
    }
  } else if (roll < pl + pr) {
    const int32_t r = rm + 5 + rnd(16);
    arc(r, 40 + rnd(380));
    leg(0, 14 + rnd(44));
  } else {
    const int32_t m = 2 + rnd(3);
    const int32_t r = rm + 3 + rnd(9);
    arc(r, 150 + rnd(130));
    for (int32_t j = 0; j < m; j++) {
      sg = -sg;
      arc(r, 320 + rnd(170));
    }
  }
  return qn;
}

// a point that walks a figure
struct Walk {
  int32_t x, y, a, k;
};
static inline void walk(Walk& w, int32_t to) {
  const int32_t dk = to - w.k;
  w.k += dk > SL ? SL : dk < -SL ? -SL : dk;
  w.a = (w.a + w.k) & 65535;
  w.x += (cs(w.a >> 6) * DS) >> 14;
  w.y += (sn(w.a >> 6) * DS) >> 14;
}

// where a dragon's pearl will be at every eighth step from now, as far as its figure goes
static void ahead(const Dragon& d, int16_t* o) {
  Walk p = {d.x, d.y, d.a, d.k};
  int32_t i = d.pi, l = d.pl;
  for (int32_t m = 0; m < 256; m++) {
    if ((m & 7) == 0) {
      o[m >> 2] = (int16_t)(p.x >> 8);
      o[(m >> 2) + 1] = (int16_t)(p.y >> 8);
    }
    walk(p, i < d.pn ? d.P[i] : 0);
    if (--l <= 0) {
      i += 2;
      l = i < d.pn ? d.P[i + 1] : 1000;
    }
  }
}

// tries eighteen figures from where the pearl is and keeps the one that stays on the square, goes where
// the least body lies, meets no other pearl on the way and ends nearest the emptiest quarter; a
// dragon that is leaving takes the quickest way out
static void plan(Dragon& d) {
  memset(G, 0, sizeof G);
  for (int32_t j = 0; j < ND; j++) {
    const Dragon& e = D[j];
    if (!e.on) continue;
    for (int32_t i = e.n - 1, l = e.n - e.len; i >= l && i >= 0; i -= 5) {
      const int32_t x = e.X[i & NM] >> 9, y = e.Y[i & NM] >> 9;
      if (x >= 0 && x < 8 && y >= 0 && y < 16) G[y * 8 + x]++;
    }
  }
  // the emptiest place, two blocks in from the edges and well away from where the others are bound
  int32_t gx = 0, gy = 0, ge = 1000000;
  for (int32_t y = 1; y < 14; y++)
    for (int32_t x = 1; x < 6; x++) {
      int32_t g = rnd(4);
      for (int32_t i = -1; i < 3; i++)
        for (int32_t j = -1; j < 3; j++) g += G[(y + i) * 8 + x + j] * 4;
      for (int32_t j = 0; j < ND; j++) {
        const Dragon& e = D[j];
        const int32_t q = iabs(e.gx - x * 8 - 8) + iabs(e.gy - y * 8 - 8);
        if (&e != &d && e.on && q < 72) g += 72 - q;
      }
      if (g < ge) {
        ge = g;
        gx = x * 8 + 8;
        gy = y * 8 + 8;
      }
    }
  for (int32_t j = 0; j < ND; j++)
    if (&D[j] != &d && D[j].on) ahead(D[j], V + j * 64);
  // which way that is and how far
  const int32_t hx = gx - (d.x >> 8), hy = gy - (d.y >> 8);
  int32_t to = 0, way = 0;
  for (int32_t b = 0; b < 1024; b += 16) {
    const int32_t q = hx * cs(b) + hy * sn(b);
    if (q > way) {
      way = q;
      to = b;
    }
  }
  int32_t best = -1000000000, bn = 0;
  for (int32_t c = 0; c < 18; c++) {
    int32_t n;
    if (d.out) {
      const int32_t r = (d.w >> 6) + 4 + rnd(12), k = KQ / r;
      Q[0] = rnd(2) ? k : -k;
      Q[1] = 1 + rnd(640) * 64 / k;
      Q[2] = 0;
      Q[3] = 260;
      n = 4;
    } else if (c < 4 - k1 * 3 / 256) {
      // round until it faces there, and straight on
      const int32_t k = KQ / ((d.w >> 6) + 5 + rnd(8)), g = c & 1 ? 1 : -1;
      Q[0] = g * k;
      Q[1] = 1 + ((g * (to - (d.a >> 6))) & 1023) * 64 / k;
      Q[2] = 0;
      Q[3] = 1 + (way >> 14);
      n = 4;
    } else {
      n = figure(d);
    }
    Walk p = {d.x, d.y, d.a, d.k};
    int32_t sc = 0, m = 0, hit = 0;
    for (int32_t i = 0; i < n; i += 2)
      for (int32_t l = Q[i + 1]; l > 0; l--) {
        walk(p, Q[i]);
        if ((m & 7) == 0 && m < 256)
          for (int32_t j = 0; j < ND; j++) {
            const Dragon& e = D[j];
            if (&e == &d || !e.on) continue;
            const int16_t* o = V + j * 64 + (m >> 2);
            const int32_t dx = (p.x >> 8) - o[0], dy = (p.y >> 8) - o[1], q = dx * dx + dy * dy;
            if (q < 1296) hit += 1296 - q;
          }
        if ((m++ & 3) != 0) continue;
        const int32_t cx = p.x >> 11, cy = p.y >> 11;
        if (cx >= 0 && cx < 8 && cy >= 0 && cy < 16) {
          const int32_t g = G[cy * 8 + cx];
          sc += d.out ? -8 : 9 - (g > 4 ? 4 : g) * 4;
        } else if (!d.out) {
          const int32_t ox = p.x < 0 ? -p.x : p.x > W * 256 ? p.x - W * 256 : 0;
          const int32_t oy = p.y < 0 ? -p.y : p.y > H * 256 ? p.y - H * 256 : 0;
          sc -= 12 + ((ox + oy) >> 8) * 5;
        }
      }
    int32_t v = (d.out ? sc : sc * 64 / m) - (hit >> 2);
    if (!d.out) {
      // it should not end up facing off the square
      const int32_t ex = p.x + ((cs(p.a >> 6) * 5120) >> 14), ey = p.y + ((sn(p.a >> 6) * 5120) >> 14);
      if (ex < 0 || ex > W * 256) v -= 220;
      if (ey < 0 || ey > H * 256) v -= 220;
      v -= (iabs((p.x >> 8) - gx) + iabs((p.y >> 8) - gy)) * 5;
    }
    if (v > best) {
      best = v;
      bn = n;
      for (int32_t i = 0; i < n; i++) d.P[i] = Q[i];
    }
  }
  d.pn = bn;
  d.pi = 0;
  d.pl = d.P[1];
  d.gx = gx;
  d.gy = gy;
}

// whether a body lies within reach of a place, LEDs Q6; the dragon's own last steps do not count
static bool nearBody(const Dragon& d, int32_t x, int32_t y, int32_t own) {
  for (int32_t j = 0; j < ND; j++) {
    const Dragon& e = D[j];
    if (!e.on) continue;
    const int32_t r = d.w + e.w + 220, rr = r * r;
    int32_t i0 = e.n - e.len - leadOf(e);
    if (i0 < 0) i0 = 0;
    for (int32_t i = &e == &d ? own - d.w * 14 / DS : e.n - 1; i >= i0; i -= 5) {
      const int32_t dx = e.X[i & NM] - x, dy = e.Y[i & NM] - y;
      if (dx < r && dx > -r && dy < r && dy > -r && dx * dx + dy * dy < rr) return true;
    }
  }
  return false;
}

// whether the way ahead comes clear again soon enough to go under what lies there
static bool clears(const Dragon& d) {
  Walk p = {d.x, d.y, d.a, d.k};
  int32_t i = d.pi, l = d.pl;
  for (int32_t m = 1; m < 100; m++) {
    walk(p, i < d.pn ? d.P[i] : 0);
    if (--l <= 0) {
      i += 2;
      if (i >= d.pn) return false;
      l = d.P[i + 1];
    }
    if ((m & 7) == 0 && !nearBody(d, p.x >> 2, p.y >> 2, d.n - 1)) return true;
  }
  return false;
}

// one step of the pearl
static void step(Dragon& d) {
  if (d.pi >= d.pn) plan(d);
  Walk p = {d.x, d.y, d.a, d.k};
  walk(p, d.P[d.pi]);
  d.x = p.x;
  d.y = p.y;
  d.a = p.a;
  d.k = p.k;
  if (--d.pl <= 0) {
    d.pi += 2;
    if (d.pi < d.pn) d.pl = d.P[d.pi + 1];
  }
  // where it comes to a body it goes over it, or ducks under it, and keeps to that until it is clear
  const bool ov = nearBody(d, d.x >> 2, d.y >> 2, d.n - 1);
  if (ov && !d.ov) d.z = rnd(256) < 130 ? clears(d) : 0;
  if (!ov) d.z = 0;
  d.ov = ov;
  const int32_t i = d.n & NM;
  d.X[i] = (int16_t)(d.x >> 2);
  d.Y[i] = (int16_t)(d.y >> 2);
  d.A[i] = (uint16_t)d.a;
  d.F[i] = (uint8_t)d.z;
  d.T[i] = t;
  d.n++;
  const bool off = d.x < -4096 || d.x > (W + 16) * 256 || d.y < -4096 || d.y > (H + 16) * 256;
  if (!off) d.gone = 0;
  else if (d.out && ++d.gone > d.len + leadOf(d) + 30) d.on = 0;
}

// a dragon runs in from beyond an edge in a cloth no other wears
static void enter(Dragon& d) {
  const int32_t e = rnd(6);
  const int32_t u = rnd(256);
  d.on = 1;
  d.out = d.n = d.k = d.acc = d.gone = d.ov = d.z = 0;
  if (e < 2) {
    d.x = 8 * 256 + u * 48;
    d.y = e ? (H + 24) * 256 : -24 * 256;
    d.a = e ? 49152 : 16384;
  } else {
    d.x = e & 1 ? (W + 24) * 256 : -24 * 256;
    d.y = 12 * 256 + u * 104;
    d.a = e & 1 ? 32768 : 0;
  }
  d.a = (d.a + rnd(8000) - 4000) & 65535;
  d.P[0] = 0;
  d.P[1] = d.pl = 44;
  d.pn = 2;
  d.pi = 0;
  int32_t c = rnd(NC), bc = 0, bv = 100;
  for (int32_t i = 0; i < NC; i++, c = (c + 1) % NC) {
    int32_t v = c == d.lv ? 4 : 0;
    for (int32_t j = 0; j < ND; j++) {
      const Dragon& o = D[j];
      if (&o != &d && o.on) v += o.lv == c ? 9 : KIN[o.lv] == KIN[c] ? 2 : 0;
    }
    if (v < bv) {
      bv = v;
      bc = c;
    }
  }
  d.lv = bc;
  d.life = 2000 + rnd(2600);
  d.sp = 128 + rnd(40);
}

static void tick() {
  t++;
  const int32_t c = nd - 1;
  // the next one runs in when the head of the one that is leaving is off the square
  int32_t heads = 0, stay = 0;
  for (int32_t j = 0; j < ND; j++) {
    if (D[j].on && !D[j].out) stay++;
    if (D[j].on && !(D[j].out && D[j].gone)) heads++;
  }
  for (int32_t j = 0; j < ND; j++) {
    Dragon& d = D[j];
    if (!d.on) {
      if (heads >= nd) continue;
      heads++;
      stay++;
      d.w = WD[c];
      d.len = LN[c];
      enter(d);
    }
    // a turn of Dragons lets the bodies out or takes them in
    if (d.w != WD[c]) d.w += d.w < WD[c] ? 1 : -1;
    if (d.len != LN[c]) d.len += d.len < LN[c] ? 1 : -1;
    if (d.life > 0) d.life--;
    if (!d.out && (d.life == 0 || stay > nd)) {
      // one at a time, while another is on its way in or out the dance goes on; but those a turn of
      // Dragons sends off go at once, and faster
      bool busy = false;
      if (stay <= nd)
        for (int32_t i = 0; i < ND; i++)
          if (i != j && D[i].on && (D[i].out || D[i].n < D[i].len)) busy = true;
      if (!busy) {
        d.out = stay > nd ? 2 : 1;
        stay--;
        d.pi = d.pn;
      }
    }
    d.acc += (d.out == 2 ? 300 : d.sp) + ((sn(t * 3 + j * 300) * 40) >> 14);
    while (d.acc >= 256) {
      d.acc -= 256;
      step(d);
    }
  }
}

// the square: slabs under three lanterns, and the red paper of the firecrackers that opened the dance
static const uint8_t LAMP[6] = {12, 20, 54, 66, 16, 112};  // where the lanterns hang
static void square() {
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) {
      const int32_t u = (x + 8) >> 4;
      const bool joint = (x & 15) == 7 || ((y + u * 8) & 15) == 3;
      int32_t v = 11 + ((u * 5 + ((y + u * 8 + 12) >> 4) * 3) & 7);
      for (int32_t i = 0; i < 6; i += 2) {
        const int32_t q = 900 - (x - LAMP[i]) * (x - LAMP[i]) - (y - LAMP[i + 1]) * (y - LAMP[i + 1]);
        if (q > 0) v += (q * 20) >> 10;
      }
      // the paper lies in drifts, as the wind has left it
      uint32_t f = (uint32_t)(p + 1) * 1664525u;
      f = (f ^ (f >> 15)) * 1013904223u;
      f = (f ^ (f >> 13)) & 1023;
      const bool red = (int32_t)f < ((sn(x * 13 + y * 7) + sn(y * 11 - x * 9 + 200)) >> 8) - 24;
      GB[p] = (uint16_t)(red ? 33 * RW + 12 + (int32_t)(f & 3) * 6 + (v >> 1) : (joint ? 29 : 28) * RW + 8 + v);
    }
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &knotK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dragonsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &ruffleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &liftK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(knotK, -256, 256);
  k2 = knob256(dragonsK, 0, 1024);
  k3 = knob256(ruffleK, -256, 256);
  k4 = knob256(liftK, -256, 256);
  nd = ((k2 + 128) >> 8) + 1;
  if (!init) {
    rs = (uint32_t)esp_random();
    square();
    for (int32_t i = 0; i < 1080; i++) tick();  // the dance is eighteen seconds in when the panel opens
    init = 1;
  }
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// what a frame has in common: how high the poles hold the bodies and how far that wave goes, LEDs Q4;
// how much ruffle, 0..512, and the parts of a body that follow from it
static int32_t hb0 = 0, hb1 = 0, rf = -1, wf = 0, pf = 0, rk = 0;
// how high a body is at a place behind its head: a wave runs down it from the head
static inline int32_t high(int32_t bl) { return hb0 + ((sn(((bl * 11) >> 8) - t * 9) * hb1) >> 14); }
// and how far that moves it outward, for an eye above the middle of the square
static inline int32_t outX(int32_t x, int32_t h) { return x + (((x - 2048) * h) >> 10); }
static inline int32_t outY(int32_t y, int32_t h) { return y + (((y - 4096) * h) >> 10); }

// what a body and a head wear at this much ruffle
static void dress(int32_t r) {
  rf = r;
  wf = 156 + ((r * 108) >> 9);
  pf = (r * r) >> 11;
  rk = (r * r * 11) >> 14;
  const int32_t u0 = 8192 / (256 + rk);  // where the ruffle starts
  for (int32_t a = 0; a < 32; a++)
    for (int32_t c = 0; c < 64; c++) {
      const int32_t u = c < 32 ? c : 63 - c, z = (a * 8 + 4) & 127;
      int32_t m = 0, sh = 0;
      if (u >= u0) {
        // the ruffle runs out in points
        const int32_t o = (u - u0) * 64 / (32 - u0);
        m = o > 24 + ((z < 64 ? z : 128 - z) >> 1) + (z & 7) ? -1 : 3;
        sh = (o >> 2) - 3;
      } else if (u * wf * 512 < u0 * r * (z < 20 ? z * 5 : 128 - z)) {
        m = 2;  // the fin, a row of teeth leaning back
        sh = 5 + (z >> 4);
      } else if (r > 100 && u * 8 > u0 * 7) {
        m = 1;
      } else {
        const int32_t f = (a >> 2) & 3, q = (u * 16 / (u0 * 3) + (a >> 4) * 2) & 3;  // scales
        if (f == 3 ? q == 1 || q == 2 : f == 2 && (q == 0 || q == 3)) sh = -13;
      }
      TX[a * 64 + c] = (int16_t)(m < 0 ? -1 : m * RW + 35 + sh);
    }
  // the light, from up and to the left, by the way a body lies and by how far across it
  for (int32_t a = 0; a < 64; a++) {
    const int32_t lx = (sn(a * 16 + 8) * 3 - cs(a * 16 + 8) * 4) >> 8;
    for (int32_t c = 0; c < 64; c++) {
      const int32_t l = ((c < 32 ? c * 2 + 1 : c * 2 - 127) * lx * (256 + rk)) >> 17;
      LT[a * 64 + c] = (int8_t)(l < -40 ? -20 : l < 0 ? l >> 1 : l > 32 ? 32 : l);  // the far side less dark than the near side is bright
    }
  }
  // the mane is ruffle too: on a bare dragon only a crest of it is left
  const int32_t mane = (r + 190) / 48;
  for (int32_t y = 0; y < HH; y++)
    for (int32_t x = 0; x < HW; x++) {
      const uint8_t c = HM[y * HW + x];
      HT[y * 32 + 16 + x] = HT[y * 32 + 15 - x] = c == 4 && x > mane ? 0 : c;
    }
}

// a four-sided shape as the lines its rows of LEDs run between: where each crosses its next row and how
// far it moves by the row, LEDs Q14, for up to three on the left and three on the right
struct Shape {
  int32_t top, bot, l[3], r[3], ls[3], rs[3], nl, nr;
};
static inline bool open(Shape& o, int32_t y0, int32_t y1) {
  o.top = (y0 + 31) >> 6;
  o.bot = (y1 + 31) >> 6;
  o.top = o.top < 0 ? 0 : o.top;
  o.bot = o.bot > H ? H : o.bot;
  if (o.top >= o.bot) return false;
  o.nl = o.nr = 0;
  for (int32_t i = 0; i < 3; i++) {
    o.l[i] = 0;
    o.r[i] = W << 14;
    o.ls[i] = o.rs[i] = 0;
  }
  return true;
}
// a line through a place, s LEDs Q8 across to a row
static inline void side(Shape& o, int32_t x, int32_t y, int32_t s, bool left) {
  const int32_t q = (x + 31) * 256 + (o.top * 64 + 32 - y) * s;
  if (left) {
    if (o.nl < 3) {
      o.l[o.nl] = q;
      o.ls[o.nl++] = s * 64;
    }
  } else if (o.nr < 3) {
    o.r[o.nr] = q;
    o.rs[o.nr++] = s * 64;
  }
}
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
// the LEDs of its next row that nothing covers yet
static inline uint64_t next(Shape& o, int32_t y) {
  const int32_t a = most(most(o.l[0], o.l[1]), most(o.l[2], 0)) >> 14, b = least(least(o.r[0], o.r[1]), least(o.r[2], W << 14)) >> 14;
  for (int32_t i = 0; i < 3; i++) {
    o.l[i] += o.ls[i];
    o.r[i] += o.rs[i];
  }
  return a >= b ? 0 : (~0ull << a) & (~0ull >> (64 - b)) & ~CV[y];
}

// c is a material * RW and a shade + 8
static inline void put(int32_t x, int32_t y, int32_t c) {
  const int32_t v = RAMP[c];
  PFCanvas::setPixel(x, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
}

// what is painted covers what comes after it, and throws its shadow down and to the right on what was
// laid a second before it or more. lay() opens a stretch of rows from y on, hq high, laid at a tick, and
// says where they go
static uint64_t* lay(int32_t y, int32_t n, int32_t hq, int32_t when) {
  if (cw == CN || mw + n > MN) return MQ + MN;  // never seen
  Cast& c = CQ[cw++];
  c.t = when;
  c.y = (int16_t)y;
  c.n = (int16_t)n;
  c.h = (int16_t)hq;
  mw += n;
  return MQ + mw - n;
}
static void cast(int32_t when) {
  for (; cr < cw && CQ[cr].t > when; cr++) {
    const Cast& c = CQ[cr];
    const uint64_t* m = MQ + mr;
    uint64_t* s = SH + c.y;
    mr += c.n;
    const int32_t a = c.h < 40 ? 1 : 3, b = c.h < 72 ? a : 5;
    for (int32_t i = 0; i < c.n; i++) {
      s[i + 1] |= m[i] << 1;
      s[i + a] |= m[i] << a;
      s[i + b] |= m[i] << b;
    }
  }
}

// the brush at the end of a tail: full a third of the way in, and drawn together where it is tied
static inline int32_t brush(int32_t tl) { return tl < 3600 ? 20 + tl / 16 : 245 - (tl - 3600) * 169 / 2600; }

// a rib of a body: q is how far along its path it stands, steps Q8, and hs where the head is
static void rib(const Dragon& d, int32_t q, int32_t hs, Rib& o) {
  const int32_t i = q >> 8, f = q & 255, j = i & NM, k = (i + 1) & NM;
  const int32_t bl = ((hs - q) * 3) >> 2, h = high(bl), tl = d.len * 256 - hs + q;
  o.bl = bl;
  o.h = h;
  o.x = outX(d.X[j] + (((d.X[k] - d.X[j]) * f) >> 8), h);
  o.y = outY(d.Y[j] + (((d.Y[k] - d.Y[j]) * f) >> 8), h);
  // the cloth puffs out between its hoops
  const int32_t hr = bl - (((bl >> 4) * d.ih) >> 16) * d.w * 9;
  int32_t w = (d.w * wf) >> 8;
  w = (w * (256 - (((cs((hr * d.ih) >> 10) + 16384) * pf) >> 15))) >> 8;
  w = (w * (214 + h)) >> 8;  // nearer the eye, larger
  if (tl < 14000) w = tl > 6200 ? w * (tl - 2900) / 11100 : (w * brush(tl)) >> 8;  // the tail
  w = w < 50 ? 50 : w;
  // and the ruffle flutters
  w += (w * (rk + ((sn((bl >> 2) + t * 14) * rk) >> 16))) >> 8;
  const int32_t a = d.A[j] >> 6;
  o.w = w;
  o.a = a;
  o.nx = -sn(a);
  o.ny = cs(a);
  o.ex = (o.nx * w) >> 14;
  o.ey = (o.ny * w) >> 14;
}

// a row of a slice, m the LEDs of it: V and B are how far across the body its first LED is, 65536 to a 32nd,
// and how far behind the head, LEDs Q20, and VX and BX how that goes by the LED. PART: whether
// a hoop or the brush of the tail may lie in it, and ho where. DIM: some of it lies in the shadow s. It
// returns the LEDs it covers
enum : int32_t { CLOTH, HOOP, BRUSH };
template <int32_t PART, bool DIM>
static inline uint64_t row(uint64_t m, uint64_t s, int32_t y, int32_t V, int32_t VX, int32_t B, int32_t BX, const int8_t* lt, int32_t base, int32_t ho) {
  uint64_t got = m;
  do {
    const int32_t x = __builtin_ctzll(m), c = ((V + x * VX) >> 16) & 63, bq = (B + x * BX) >> 12;
    int32_t e = TX[(bq & 1984) + c];
    if (e < 0) {
      got ^= m & (0 - m);
    } else {
      if (PART == BRUSH && bq > ho) e = 3 * RW + (c & 4 ? 48 : 30);
      if (PART == HOOP && (uint32_t)(bq - ho) < 300u && e < RW) e = RW + 43;
      e += lt[c];
      e += base;
      put(x, y, DIM && ((s >> x) & 1) ? dim(e) : e);
    }
    m &= m - 1;
  } while (m);
  return got;
}
// and all its rows, q where they are kept for its shadow
template <int32_t PART>
static void fill(Shape& o, uint64_t* q, int32_t V, int32_t VX, int32_t VY, int32_t B, int32_t BX, int32_t BY, const int8_t* lt, int32_t base, int32_t ho) {
  V += o.top * VY;
  B += o.top * BY;
  for (int32_t y = o.top; y < o.bot; y++, V += VY, B += BY) {
    uint64_t m = next(o, y);
    if (m) {
      m = m & SH[y] ? row<PART, true>(m, SH[y], y, V, VX, B, BX, lt, base, ho) : row<PART, false>(m, 0, y, V, VX, B, BX, lt, base, ho);
      CV[y] |= m;
    }
    *q++ = m;
  }
}

// the slice of a body between two ribs, b nearer the head. A rib two slices share is the same line for
// both, so no LED between them is lost or done twice
static void slice(const Dragon& d, const Rib& a, const Rib& b, int32_t mx, int32_t my, int32_t when) {
  const int32_t hq = (a.h + b.h) >> 1;
  const int32_t cx = (a.x + b.x) >> 1, cy = (a.y + b.y) >> 1;
  const int32_t ux = (outX(mx, hq) - cx) >> 1, uy = (outY(my, hq) - cy) >> 1;  // half of how far its path bulges between them
  const int32_t ax = a.x - a.ex + ux, ay = a.y - a.ey + uy, bx = a.x + a.ex + ux, by = a.y + a.ey + uy;
  const int32_t dx = b.x - b.ex + ux, dy = b.y - b.ey + uy, ex = b.x + b.ex + ux, ey = b.y + b.ey + uy;
  Shape o;
  if (!open(o, least(least(ay, by), least(dy, ey)), most(most(ay, by), most(dy, ey)))) return;
  side(o, a.x, a.y, TN[a.a & 511], a.ny >= 0);
  side(o, b.x, b.y, TN[b.a & 511], b.ny < 0);
  if (dy != ay) side(o, ax, ay, (dx - ax) * 256 / (dy - ay), dy < ay);
  if (ey != by) side(o, bx, by, (ex - bx) * 256 / (ey - by), ey > by);
  if (!o.nl || !o.nr) return;  // folded over on itself
  const int32_t Nx = (a.nx + b.nx) >> 1, Ny = (a.ny + b.ny) >> 1;
  const int32_t px = 32 - cx - ux, py = 32 - cy - uy;
  const int32_t iw = 30 * 65536 / most(a.w, b.w);
  const int32_t V = ((px * Nx + py * Ny) >> 14) * iw, B = ((a.bl + b.bl) >> 1) * 4096 - px * Ny + py * Nx;
  const int32_t VX = (Nx * iw) >> 8, VY = (Ny * iw) >> 8;
  const int8_t* lt = LT + (((a.a + ((((b.a - a.a + 512) & 1023) - 512) >> 1)) & 1023) >> 4) * 64;
  const int32_t base = d.lv * 4 * RW + (hq >> 4);
  const int32_t ho = (((a.bl >> 4) * d.ih) >> 16) * d.w * 9;  // the last hoop before the far rib
  uint64_t* q = lay(o.top, o.bot - o.top, hq, when);
  const int32_t tuft = d.len * 192 - 4500;
  if (a.bl + 1000 > tuft) fill<BRUSH>(o, q, V, VX, VY, B, -64 * Ny, 64 * Nx, lt, base, tuft);
  else if (rf > 100 && ho + 400 > b.bl) fill<HOOP>(o, q, V, VX, VY, B, -64 * Ny, 64 * Nx, lt, base, ho);
  else fill<CLOTH>(o, q, V, VX, VY, B, -64 * Ny, 64 * Nx, lt, base, 0);
}

// a head, turned the way it goes and shaken a little
static void head(const Dragon& d, int32_t hs, int32_t when) {
  const int32_t i = hs >> 8, f = hs & 255, j = i & NM, k = (i + 1) & NM;
  const int32_t h = high(0);
  const int32_t px = outX(d.X[j] + (((d.X[k] - d.X[j]) * f) >> 8), h), py = outY(d.Y[j] + (((d.Y[k] - d.Y[j]) * f) >> 8), h);
  const int32_t a = (d.A[j] >> 6) + (sn(t * 17) >> 10);
  const int32_t sc = 104960 * 236 / (206 + h) / d.w;  // squares of the picture to an LED, Q8
  const int32_t ca = cs(a), sa = sn(a), Tx = (ca * sc) >> 10, Ty = (sa * sc) >> 10;  // and along its nose, Q12
  const int32_t u0 = -13 * 16384 / sc, u1 = 15 * 16384 / sc, vv = 14 * 16384 / sc;
  const int32_t ax = px + ((u0 * ca) >> 14), ay = py + ((u0 * sa) >> 14), bx = px + ((u1 * ca) >> 14), by = py + ((u1 * sa) >> 14);
  const int32_t ex = (-vv * sa) >> 14, ey = (vv * ca) >> 14;
  Shape o;
  if (!open(o, least(ay, by) - iabs(ey), most(ay, by) + iabs(ey))) return;
  side(o, ax, ay, TN[a & 511], ca >= 0);
  side(o, bx, by, TN[a & 511], ca < 0);
  side(o, ax - ex, ay - ey, TN[(a + 256) & 511], sa < 0);
  side(o, ax + ex, ay + ey, TN[(a + 256) & 511], sa >= 0);
  const int32_t LX = -((((ca * 3 + sa * 4) >> 8) * Tx - ((ca * 4 - sa * 3) >> 8) * Ty) >> 8), LY = -((((ca * 3 + sa * 4) >> 8) * Ty + ((ca * 4 - sa * 3) >> 8) * Tx) >> 8);
  int32_t mt[35];
  for (int32_t c = 1; c < 35; c++) mt[c] = ((c < 5 ? d.lv * 4 : 0) + c - 1) * RW;
  const uint32_t b = (uint32_t)(t + d.lv * 33) % 230;
  if (b < 10 || (b > 20 && b < 30)) mt[33] = mt[1];  // it blinks twice, as the lion of the lion dance does
  uint64_t* q = lay(o.top, o.bot - o.top, 80, when);
  for (int32_t y = o.top; y < o.bot; y++) {
    uint64_t m = next(o, y), got = m;
    const uint64_t s = SH[y];
    const int32_t qx = 32 - px, qy = y * 64 + 32 - py;
    // how far along the picture and across it, squares Q12, and the light
    const int32_t f0 = 14 * 4096 + 4095 - ((qx * Tx + qy * Ty) >> 6), s0 = 16 * 4096 + ((qy * Tx - qx * Ty) >> 6), l0 = 44 * 4096 + ((qx * LX + qy * LY) >> 6);
    for (; m; m &= m - 1) {
      const int32_t x = __builtin_ctzll(m);
      const int32_t c = HT[(((f0 - x * Tx) >> 7) & 992) + (((s0 - x * Ty) >> 12) & 31)];
      if (c == 0) {
        got ^= m & (0 - m);
        continue;
      }
      int32_t e = mt[c] + ((l0 + x * LX) >> 12);
      if ((s >> x) & 1) e = dim(e);
      put(x, y, e);
    }
    CV[y] |= got;
    *q++ = got;
  }
}

// the pearl on its pole, in a flicker of red
static void pearl(const Dragon& d) {
  const int32_t j = (d.n - 1) & NM, px = d.X[j], py = d.Y[j], r = 150 + (d.w >> 3), g = r + 60 + (sn(t * 40) >> 9);
  const int32_t rr = r * r, gg = g * g, ir = 20 * 65536 / (rr >> 4);
  int32_t x0 = (px - g) >> 6, x1 = (px + g) >> 6, y0 = (py - g) >> 6, y1 = (py + g) >> 6;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  if (y0 > y1) return;
  uint64_t* m = lay(y0, y1 - y0 + 1, 80, 1 << 30);
  for (int32_t y = y0; y <= y1; y++) {
    uint64_t got = 0;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t ex = x * 64 + 32 - px, ey = y * 64 + 32 - py, q = ex * ex + ey * ey;
      if (q > gg || ((CV[y] >> x) & 1)) continue;
      int32_t sh = q > rr ? 40 : 56 - (((q >> 4) * ir) >> 16) - ((ex + ey) >> 4);
      sh = sh < 24 ? 24 : sh > 63 ? 63 : sh;
      put(x, y, (q > rr ? 33 : 30) * RW + 8 + sh);
      got |= 1ull << x;
    }
    CV[y] |= got;
    *m++ = got;
  }
}

// the brightest a stone, a joint or a scrap of paper gets, for where the light of two pearls falls
static inline int32_t brim(int32_t c) { return (c < 29 * RW ? 29 : c < 30 * RW ? 30 : 34) * RW - 1; }
// the glow a pearl throws on the ground
static void glow(const Dragon& d) {
  const int32_t j = (d.n - 1) & NM, cx = d.X[j] >> 6, cy = d.Y[j] >> 6;
  for (int32_t i = -GR; i <= GR; i++) {
    const int32_t y = cy + i, r = GW[i + GR];
    if (y < 0 || y >= H) continue;
    const int32_t x0 = cx - r < 0 ? 0 : cx - r, x1 = cx + r > W - 1 ? W - 1 : cx + r;
    const uint8_t* g = GL + (i + GR) * (GR * 2 + 1) + GR - cx;
    uint16_t* c = CB + y * W;
    for (int32_t x = x0; x <= x1; x++) c[x] = (uint16_t)least(c[x] + g[x], brim(c[x]));
  }
}

// the far rib of a slice whose near rib is at step e: eight steps on, or the first four where that brings
// it to a multiple of eight, so that a rib stays where it was put
static inline int32_t far(int32_t e) { return e & 4 ? e - 4 : e - 8; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  if (rf != k3 + 256) dress(k3 + 256);
  hb0 = 14 + (((k4 + 256) * 62) >> 9);
  hb1 = ((k4 + 256) * 84) >> 9;
  memcpy(CB, GB, (size_t)N * 2);
  memset(CV, 0, sizeof CV);
  memset(SH, 0, sizeof SH);
  cr = cw = mr = mw = 0;
  int32_t I[ND], J[ND], E[ND], B[ND];  // the next slice's far rib and near rib; where a tail ends and a head is
  Rib R[ND];
  for (int32_t j = 0; j < ND; j++) {
    Dragon& d = D[j];
    if (!d.on) continue;
    d.ih = 1048576 / (d.w * 9);
    B[j] = (d.n - 1 - leadOf(d)) * 256 + d.acc;
    E[j] = B[j] > d.len * 256 ? B[j] - d.len * 256 : 0;
    if (d.n > 1) glow(d);
  }
  // from the top of the pile down, so that nothing is painted that will be covered: the pearls, then all
  // the bodies together from the steps laid last to the steps laid first, then so again what ducked under
  for (int32_t j = 0; j < ND; j++)
    if (D[j].on && D[j].n > 0) pearl(D[j]);
  for (uint8_t under = 0; under < 2; under++) {
    cast(-1);
    int32_t key[ND], rib0[ND];
    bool first[ND];
    for (int32_t j = 0; j < ND; j++) {
      const Dragon& d = D[j];
      J[j] = d.on && B[j] > 0 ? (B[j] >> 8) & ~3 : 0;
      I[j] = J[j] ? far(J[j]) : 0;
      key[j] = J[j] ? d.T[I[j] & NM] * 8 + j : -1;
      first[j] = true;
      rib0[j] = -1;
    }
    for (;;) {
      const int32_t b = most(most(most(key[0], key[1]), most(key[2], key[3])), key[4]);
      if (b < 0) break;
      const int32_t j = b & 7, when = b >> 3, i = I[j], e = J[j];
      const Dragon& d = D[j];
      if (d.F[i & NM] == under) {
        cast(when + 60);
        if (first[j]) head(d, B[j], when);
        Rib a;
        if (rib0[j] != e) rib(d, e * 256, B[j], R[j]);
        rib(d, i * 256 < E[j] ? E[j] : i * 256, B[j], a);
        slice(d, a, R[j], d.X[((i + e) >> 1) & NM], d.Y[((i + e) >> 1) & NM], when);
        R[j] = a;
        rib0[j] = i;
      }
      first[j] = false;
      J[j] = i;
      if (i * 256 > E[j]) {
        I[j] = far(i);
        key[j] = d.T[I[j] & NM] * 8 + j;
      } else {
        key[j] = -1;
      }
    }
  }
  cast(-1);
  for (int32_t y = 0; y < H; y++) {
    const uint16_t* c = CB + y * W;
    const uint64_t s = SH[y];
    for (uint64_t m = ~CV[y]; m; m &= m - 1) {
      const int32_t x = __builtin_ctzll(m);
      put(x, y, (s >> x) & 1 ? dim(c[x]) : c[x]);
    }
  }
  PFCanvas::present();
}
}  // namespace ChasingThePearl
