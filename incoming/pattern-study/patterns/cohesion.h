// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cohesion
// Author:  patternflow-lab
// Lineage: original, pattern round 681; the liquid is 96 particles under double density relaxation (Clavet, Beaudoin and Poulin 2005), whose near pressure stands in for surface tension, and its roundness is a Poisson equation solved over its outline
// Twin:    incoming/pattern-study/patterns/cohesion.js (the JavaScript is the source of truth)
//
// The device's copy of Cohesion, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 22 a second, moves 96 particles: two
// rotations and some twenty multiplies each, then every pair of them near in
// height once, a subtraction and a test, and the thousand or so pairs nearer
// than 11 LEDs four additions from two tables, then again four multiplies and
// eight additions to move them. A frame draws the outline on a grid of 32 x 64,
// each particle some 110 cells from a table, and sweeps the thickness three
// times, an average and a multiply a cell, only over cells inside the outline.
// Then the panel: only LEDs inside the outline are visited, some 2300 of the
// 8192. Each takes three values from the grid in fixed quarters, one table for
// its length, one for the way it faces the front, two dot products and three
// colours packed ten bits a channel. setup() builds the tables and runs the
// first nine seconds of the liquid. PFMem gives 56 KB, 24 for the grid, 21 for
// the pairs and 11 for the lights. No libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Cohesion {
const char* NAME = "Cohesion";
const char* const KNOB_LABELS[4] = {"Part", "Sway", "Waist", "Edge"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t N = 96;           // particles
constexpr int32_t X = 32, Y = 64;   // the grid the outline and the thickness are kept on, a cell two LEDs
constexpr int32_t TICK = 45000;     // microseconds, 22 ticks a second, drawn as a straight line from one to the next
constexpr int32_t NEAR_ = 484;      // squared distances told apart, to 11 LEDs, in quarters of an LED squared
constexpr int32_t PAIRS = 2600;
constexpr int32_t LUMPS = 604;

struct Pair {
  uint8_t i, j;
  int16_t k, dx, dy;
};

float partK = 0.0f, swayK = 2.0f, waistK = 0.0f, edgeK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
// What two particles are to one another at a distance: how much each adds to the other's density and near density, Q12, and
// how far a unit of each pressure moves them along the line between them, Q12 over the distance in 256ths.
static int16_t D2[NEAR_], D3[NEAR_], M1[NEAR_], M2[NEAR_];
static int16_t LUMP[LUMPS];  // what a particle adds to the outline, Q10, by the square of the distance to it, to 6 cells; nothing past 576
static int16_t HALF[48];     // how far to either side it reaches, in 256ths of a cell, by how far above or below, in 32nds
static int32_t RS[2048];     // one over a root, Q20: 1024 fine steps, then 1024 coarse
static int16_t UP[1025];     // how far a face turns to the front, Q12, from the square of how far it turns away
// The lights, ten bits a channel so that three add without a carry, by the cosine in 512ths: the rim, and from -GLOW to GLOW
// the lamp, which reaches a little past square on, and the liquid's own colour, brightest beside the lamp's edge.
static uint32_t RIM[513];
constexpr int32_t GLOW = 700;
static uint32_t *LAMP = nullptr, *WINE = nullptr;
static int32_t x[N], y[N], vx[N], vy[N], rho[N], near_[N];
static uint8_t who[N];
static int32_t tx[6], ty[6];
static Pair* pairs = nullptr;
static int16_t *f = nullptr, *m = nullptr;
static int32_t *h = nullptr, *g = nullptr;  // the thickness, and its two slopes in one word, across in the high half
static int16_t lo_[Y], hi_[Y];  // where the liquid begins and ends on each row of the grid
static uint32_t ph[8], rs = 1;
static int32_t acc = 0, apart = 0, parts = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 0, lit_ = -999;
static bool idle = false, neck = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
// the root of n, bit by bit
static int32_t root(int32_t n) {
  int32_t r = 0;
  for (int32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return r;
}
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}
static int32_t pw(int32_t c, int32_t n) {
  int32_t v = 65536;
  for (int32_t i = 0; i < n; i++) v = (v * c) >> 9;
  return v;
}
static uint32_t lit(int32_t v, int32_t r, int32_t g, int32_t b) { return (uint32_t)((v * r) >> 16) << 20 | (uint32_t)((v * g) >> 16) << 10 | (uint32_t)((v * b) >> 16); }
// a near light can pass full strength, so its curve rounds over instead of being cut off flat
static int32_t curve(int32_t c, int32_t n) {
  const int32_t v = pw(c, n);
  return v * 768 / (65536 + 2 * v) * 256;
}
static void paint(int32_t edge) {
  const int32_t g = edge < 0 ? 256 - edge : 256, own = edge < 0 ? 256 + (edge >> 1) : 256;
  for (int32_t i = 0; i < 2 * GLOW; i++) {
    const int32_t c = i - GLOW, front = imax(0, c), wrap = imax(0, (c + 512) >> 1);
    LAMP[i] = lit((curve(front, 3) * g) >> 8, 212, 152, 112);
    WINE[i] = lit((((curve(wrap, 2) * (512 - ((front * 110) >> 8))) >> 9) * own) >> 8, 150, 46, 116);
  }
}

static int32_t apart2(int32_t i, int32_t j) {
  const int32_t dx = (x[i] - x[j]) >> 8, dy = (y[i] - y[j]) >> 8;
  return dx * dx + dy * dy;
}
// The liquid is shared out into n: the particles nearest each of n far apart places go together, the highest to the highest perch.
static void part(int32_t n) {
  int32_t seat[6] = {rnd(N), 0, 0, 0, 0, 0};
  for (int32_t have = 1; have < n; have++) {
    int32_t best = 0, far = -1;
    for (int32_t i = 0; i < N; i++) {
      int32_t d = 0x7fffffff;
      for (int32_t k = 0; k < have; k++) d = imin(d, apart2(i, seat[k]));
      if (d > far) far = d, best = i;
    }
    seat[have] = best;
  }
  for (int32_t a = 1; a < n; a++)
    for (int32_t b = a; b > 0 && y[seat[b]] < y[seat[b - 1]]; b--) {
      const int32_t t = seat[b];
      seat[b] = seat[b - 1], seat[b - 1] = t;
    }
  for (int32_t i = 0; i < N; i++) {
    int32_t d = 0x7fffffff;
    for (int32_t k = 0; k < n; k++) {
      const int32_t e = apart2(i, seat[k]);
      if (e < d) d = e, who[i] = (uint8_t)k;
    }
  }
  const int32_t side = rnd(2), far = 8192 + n * 768, step = 2 * far / (n - 1);
  for (int32_t k = 0; k < n; k++) {
    tx[k] = 8192 + ((k + side) & 1 ? 1 : -1) * (1280 + n * 384) + rnd(1537) - 768;
    ty[k] = 16384 - far + k * step + rnd(2049) - 1024;
  }
  parts = n;
}

static void step() {
  ph[0] += idle ? 11200000u : 4200000u, ph[1] += idle ? 6200000u : 2420000u, ph[2] += 14600000u, ph[3] += 1820000u, ph[4] += 1340000u, ph[5] += 2380000u, ph[6] += 2020000u, ph[7] += 706000u;
  const auto at = [](int32_t k) { return sin16((int32_t)(ph[k] >> 16)); };
  // out when it is over nothing, in when under
  const int32_t pull = at(0) + ((at(1) * 9011) >> 14) + ((at(2) * 5000) >> 14) + 3300 + (k1 < 0 ? k1 * 72 : 0), sway = k2;
  const int32_t gain = pull > 0 ? (imin(16384, (pull * 23) >> 4) * (neck ? 4200 : 2560)) >> 14 : ((imax(pull, -9000) - 2600) * 3200) >> 14;
  // K1 past the middle: each time it is pulled out it is shared into more than two
  const int32_t more = k1 > 24 ? 3 + ((k1 - 25) >> 6) : 0;
  if (!apart) {
    if (!more || pull < 0) parts = 0;
    else if (parts != more) part(more);
  }
  const int32_t held = apart ? imin(256, apart * 8) : parts ? imin(256, pull >> 4) : 0;
  const int32_t angle = (at(4) * sway * 3) >> 14, waist = k3 * 32 + ((at(6) * 2300) >> 14);  // the place it thins at, in 256ths of an LED up or down the pull
  const int32_t ax = sin16(angle), ay = sin16(angle + 16384);
  const int32_t cx = 8192 + ((at(3) * sway * 3) >> 15), cy = 16384 + ((at(5) * clip(5000 - pull, 600, 4200)) >> 14), bend = sway * 2, wave = (int32_t)((ph[2] >> 18) + (ph[3] >> 16));
  int32_t perchX[6], perchY[6];
  if (held)
    for (int32_t k = 0; k < parts; k++) perchX[k] = tx[k] + ((sin16(wave + k * 17000) * 900) >> 14), perchY[k] = ty[k] + ((sin16(wave + k * 23000) * 700) >> 14);
  int32_t far = 0, thin = 0;
  for (int32_t i = 0; i < N; i++) {
    const int32_t rx = (x[i] >> 8) - cx, ry = (y[i] >> 8) - cy;
    const int32_t u = (rx * ax + ry * ay) >> 14, v = (rx * ay - ry * ax) >> 14, off = u < 0 ? -u : u, w = u - waist;
    if (off > 6400) far++;
    if (w < 1280 && w > -1280) thin++;
    const int32_t du = gain > 0 ? ((((w + clip(w, -3072, 3072)) * gain) >> 8) * clip((9984 - off) >> 5, -256, 256)) >> 14 : (clip(u, -3072, 3072) * gain) >> 14;
    const int32_t lean = (((bend * sin16(((u * 91) >> 6) + wave)) >> 14) * imin(256, 76 + (off >> 5))) >> 8;
    const int32_t dv = ((lean - v) * 2720) >> 14;
    int32_t fx = (du * ax + dv * ay) >> 14, fy = (du * ay - dv * ax) >> 14;
    if (held) {
      const int32_t k = who[i], hx = ((perchX[k] - (x[i] >> 8)) * 320 - vx[i] * 32) >> 8, hy = ((perchY[k] - (y[i] >> 8)) * 320 - vy[i] * 32) >> 8;
      fx += ((hx - fx) * held) >> 8, fy += ((hy - fy) * held) >> 8;
    }
    const int32_t ex = rx + cx - 8192, ey = ry + cy - 16384;  // and nothing leaves the panel
    if (ex > 5632 || ex < -5632) fx += (ex < 0 ? -5632 : 5632) - ex;
    if (ey > 13824 || ey < -13824) fy += (ey < 0 ? -13824 : 13824) - ey;
    vx[i] += fx - ((vx[i] * 457) >> 14), vy[i] += fy - ((vy[i] * 457) >> 14);
    x[i] += vx[i], y[i] += vy[i];
    rho[i] = 0, near_[i] = 0;
  }
  neck = pull > 0 && thin > 0 && thin < 7;  // a thread is pulled harder, or it would hang there
  idle = pull > 0 ? (parts ? held == 256 : !thin) : !far;  // come apart, or whole and round: the pull turns sooner
  if (apart) apart--;
  // kept in order of height, so that a particle need only look as far down the list as it can feel
  for (int32_t i = 1; i < N; i++) {
    const int32_t b = y[i];
    if (y[i - 1] <= b) continue;
    const int32_t a = x[i], c = vx[i], d = vy[i];
    const uint8_t e = who[i];
    int32_t j = i;
    for (; j > 0 && y[j - 1] > b; j--) x[j] = x[j - 1], y[j] = y[j - 1], vx[j] = vx[j - 1], vy[j] = vy[j - 1], who[j] = who[j - 1];
    x[j] = a, y[j] = b, vx[j] = c, vy[j] = d, who[j] = e;
  }
  // every pair near enough to feel one another, and how crowded each particle is
  Pair* p = pairs;
  Pair* const full = pairs + PAIRS;
  for (int32_t i = 0; i < N; i++) {
    const int32_t xi = x[i], yi = y[i];
    int32_t r = rho[i], q = near_[i];
    for (int32_t j = i + 1; j < N; j++) {
      const int32_t dy = (y[j] - yi) >> 8;
      if (dy > 2815) break;
      const int32_t dx = (x[j] - xi) >> 8;
      if ((uint32_t)(dx + 2815) > 5630u) continue;
      const int32_t k = (dx * dx + dy * dy) >> 14;
      if (k >= NEAR_ || p == full) continue;
      const int32_t a = D2[k], b = D3[k];
      r += a, q += b, rho[j] += a, near_[j] += b;
      p->i = (uint8_t)i, p->j = (uint8_t)j, p->k = (int16_t)k, p->dx = (int16_t)dx, p->dy = (int16_t)dy;
      p++;
    }
    rho[i] = r, near_[i] = q;
  }
  for (int32_t i = 0; i < N; i++) rho[i] = ((rho[i] - 11059) * 704) >> 10, near_[i] = (near_[i] * 840) >> 10;
  // too crowded pushes them apart, too few draws them together, and the near pressure keeps them from closing
  for (const Pair* e = pairs; e < p; e++) {
    const int32_t i = e->i, j = e->j, k = e->k, d = ((rho[i] + rho[j]) * M1[k] + (near_[i] + near_[j]) * M2[k]) >> 6;
    const int32_t a = (d * e->dx) >> 14, b = (d * e->dy) >> 14;
    x[i] -= a, vx[i] -= a, y[i] -= b, vy[i] -= b;
    x[j] += a, vx[j] += a, y[j] += b, vy[j] += b;
  }
}

// The outline, and how thick the liquid stands behind it: a Poisson equation, sagging nowhere, zero at the edge. It starts from
// the thickness it had a frame ago, and does every other cell and then the rest, so three sweeps a frame are enough.
static void fill(int32_t sweeps) {
  const int32_t ago = (TICK - acc) * 256 / TICK;
  memset(f, 0, X * Y * sizeof(int16_t));
  for (int32_t i = 0; i < N; i++) {
    const int32_t a = ((x[i] - (vx[i] >> 8) * ago) >> 9) - 64, b = ((y[i] - (vy[i] >> 8) * ago) >> 9) - 64;  // the place in 256ths of a cell
    const int32_t v0 = imax(0, (b - 1280) >> 8), v1 = imin(Y - 1, (b + 1535) >> 8);
    for (int32_t v = v0; v <= v1; v++) {
      const int32_t dv = v * 256 - b, half = HALF[(dv < 0 ? -dv : dv) >> 5];
      const int32_t u0 = imax(0, (a - half + 255) >> 8), u1 = imin(X - 1, (a + half) >> 8);
      int16_t* to = f + v * X;
      // the square goes up by a difference that goes up by two cells squared
      int32_t du = u0 * 256 - a, q = du * du + dv * dv;
      for (int32_t u = u0; u <= u1; u++) {
        to[u] += LUMP[q >> 12];
        q += du * 512 + 65536, du += 256;
      }
    }
  }
  for (int32_t v = 0; v < Y; v++) {
    int32_t lo = X, hi = -1;
    for (int32_t u = 0, c = v * X; u < X; u++, c++) {
      const int32_t e = f[c] <= 768 ? 0 : imin(256, ((f[c] - 768) * 563) >> 10);
      m[c] = e;
      if (!e) {
        h[c] = 0;
        continue;
      }
      if (lo > u) lo = u;
      hi = u;
    }
    lo_[v] = lo, hi_[v] = hi;
  }
  for (int32_t k = 0; k < 2 * sweeps; k++)
    for (int32_t v = 1; v < Y - 1; v++) {
      const int32_t from = imax(1, lo_[v]), to = imin(X - 2, hi_[v]);
      int32_t* p = h + v * X;
      const int16_t* e = m + v * X;
      for (int32_t u = from + ((from + v + k + 1) & 1); u <= to; u += 2) {
        if (!e[u]) continue;
        const int32_t t = ((((p[u - 1] + p[u + 1] + p[u - X] + p[u + X]) >> 2) + 1024) * e[u]) >> 8;
        p[u] = imax(0, p[u] + (((t - p[u]) * 7) >> 2));
      }
    }
}

static bool ready() { return pairs && f && m && g && h && LAMP && WINE; }

void setup() {
  if (!pairs) pairs = (Pair*)PFMem::alloc(PAIRS * sizeof(Pair));
  if (!f) f = (int16_t*)PFMem::alloc(X * Y * sizeof(int16_t));
  if (!m) m = (int16_t*)PFMem::alloc(X * Y * sizeof(int16_t));
  if (!g) g = (int32_t*)PFMem::alloc(X * Y * sizeof(int32_t));
  if (!h) h = (int32_t*)PFMem::alloc(X * Y * sizeof(int32_t));
  if (!LAMP) LAMP = (uint32_t*)PFMem::alloc(2 * GLOW * sizeof(uint32_t));
  if (!WINE) WINE = (uint32_t*)PFMem::alloc(2 * GLOW * sizeof(uint32_t));
  if (!ready()) return;
  memset(g, 0, X * Y * sizeof(int32_t));
  memset(h, 0, X * Y * sizeof(int32_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i < NEAR_; i++) {
    const int32_t l = root((2 * i + 1) * 8192), w = 4096 - l * 4096 / 2816, w2 = (w * w) >> 12;
    D2[i] = w2;
    D3[i] = (w2 * w) >> 12;
    M1[i] = w * 256 / l;
    M2[i] = w2 * 256 / l;
  }
  for (int32_t i = 0; i < 48; i++) HALF[i] = root(2359296 - i * i * 1024);
  for (int32_t i = 0; i < 576; i++) {
    const int32_t q = 1024 - (2 * i + 1) * 1024 / 1152;
    LUMP[i] = (((q * q) >> 10) * q * 5) >> 13;
  }
  for (int32_t i = 0; i < 1024; i++) {
    RS[i] = 2097152 / root(i * 512 + 256);
    RS[i + 1024] = 2097152 / root(i * 16384 + 8192);
  }
  for (int32_t i = 0; i <= 1024; i++) UP[i] = root((1024 - i) * 16384);
  for (int32_t c = 0; c <= 512; c++) RIM[c] = lit(pw(512 - c, 3), 44, 40, 116);
  rs = esp_random();
  if (!rs) rs = 1;
  for (int32_t i = 0; i < 8; i++) ph[i] = (uint32_t)rnd(65536) << 16;
  for (int32_t i = 0; i < N; i++) {
    x[i] = (20 * 256 + rnd(6144)) * 256;
    y[i] = (40 * 256 + rnd(12288)) * 256;
  }
  for (int32_t i = 0; i < 200; i++) step();
  fill(40);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &partK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &swayK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &waistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &edgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = clip(PFMath::ifloor(partK * 256.0f), -256, 256);
  k2 = clip(PFMath::ifloor(swayK * 256.0f), 0, 1024);
  k3 = clip(PFMath::ifloor(waistK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(edgeK * 256.0f), -256, 256);
  if (input.btnPressed[0]) {
    part(6);
    apart = 135;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
  fill(3);
}

struct Aim {
  int32_t x, y, z;
};
static Aim aim(int32_t a, int32_t e) {
  const int32_t c = sin16(e + 16384);
  return {(sin16(a) * c) >> 16, (sin16(a + 16384) * c) >> 16, sin16(e) >> 2};
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  for (int32_t v = 1; v < Y - 1; v++) {
    // one cell farther than the liquid either way, on its own row and its neighbours'
    const int32_t from = imax(1, imin(lo_[v], imin(lo_[v - 1], lo_[v + 1])) - 1), to = imin(X - 2, imax(hi_[v], imax(hi_[v - 1], hi_[v + 1])) + 1);
    const int32_t* p = h + v * X;
    int32_t* a = g + v * X;
    for (int32_t u = from; u <= to; u++) a[u] = clip((p[u - 1] - p[u + 1]) >> 5, -2047, 2047) * 65536 + clip((p[u - X] - p[u + X]) >> 5, -2047, 2047);
  }
  if (k4 != lit_) paint(lit_ = k4);
  // the two lights, as directions in Q12 from the middle of the panel. They stand near, so each drop is lit from its own side, and go round once in four and a half minutes
  const int32_t roll = (int32_t)(ph[7] >> 16), up = k4 < 0 ? k4 * 34 : k4 * 18;
  const Aim L = aim(roll + 32768, 5200 + up), M = aim(roll + 1400, 4000 + imax(0, up));
  const uint32_t *lamp = LAMP + GLOW, *wine = WINE + GLOW;
  for (int32_t j = 1; j < H - 1; j++) {
    const int32_t v = (j - 1) >> 1, q0 = j & 1 ? 3 : 1, q1 = 4 - q0, b = v * X, over = (j - 64) * 12;
    const int32_t from = imax(0, imin(lo_[v], lo_[v + 1]) - 1), to = imin(X - 2, imax(hi_[v], hi_[v + 1]));
    const int16_t *fa = f + b, *fb = fa + X;
    const int32_t *ha = h + b, *hb = ha + X, *ga = g + b, *gb = ga + X;
    if (from > to) continue;
    int32_t f1 = fa[from] * q0 + fb[from] * q1, g1 = ga[from] * q0 + gb[from] * q1, h1 = ha[from] * q0 + hb[from] * q1;
    for (int32_t a = from; a <= to; a++) {
      const int32_t f0 = f1, g0 = g1, h0 = h1;
      f1 = fa[a + 1] * q0 + fb[a + 1] * q1, g1 = ga[a + 1] * q0 + gb[a + 1] * q1, h1 = ha[a + 1] * q0 + hb[a + 1] * q1;
      // two LEDs lie between two cells, a quarter of the way in from either
      const auto led = [&](int32_t i, int32_t fv, int32_t both, int32_t hv) {
        const int32_t e = ((fv >> 4) - 900) >> 1;
        if (e <= 0) return;
        const int32_t down = (int16_t)both, gu = (both - down) >> 20, gv = down >> 4;
        const int32_t l = imax(2048, gu * gu + gv * gv + (hv >> 6) * 16), r = l < 131072 ? RS[l >> 7] : RS[1024 + imin(1023, l >> 12)];
        const int32_t nx = (gu * r) >> 8, ny = (gv * r) >> 8, nz = UP[imin(1024, (nx * nx + ny * ny) >> 14)];
        const int32_t o = nx * (i - 32) * 22 + ny * over;  // how far this LED is from the middle, the same for both lights
        const uint32_t c = lamp[(nx * L.x + ny * L.y + nz * L.z - o) >> 15] + wine[(nx * M.x + ny * M.y + nz * M.z - o) >> 15] + RIM[nz >> 3];
        int32_t cr = imin(255, c >> 20), cg = imin(255, (c >> 10) & 1023), cb = imin(255, c & 1023);
        if (e < 256) cr = (cr * e) >> 8, cg = (cg * e) >> 8, cb = (cb * e) >> 8;
        PFCanvas::setPixel(i, j, cr, cg, cb);
      };
      led(2 * a + 1, f0 * 3 + f1, g0 * 3 + g1, h0 * 3 + h1);
      led(2 * a + 2, f0 + f1 * 3, g0 + g1 * 3, h0 + h1 * 3);
    }
  }
  PFCanvas::present();
}
}  // namespace Cohesion
