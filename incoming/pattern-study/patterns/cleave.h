// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cleave
// Author:  patternflow-lab
// Lineage: original, pattern round 693; a convex solid as an intersection of half-spaces, each face clipped by all the others, and a lamp seen in a flat mirror as a soft disc at its mirror image, so a pane is a window on to a glow standing behind it
// Twin:    incoming/pattern-study/patterns/cleave.js (the JavaScript is the source of truth)
//
// The device's copy of Cleave, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. Each of the ten faces is a square cut by the
// nine others, some five hundred corners tried and a few dozen 64-bit
// divisions, and twice that and more while the solid is in two. An edge is
// then walked down the panel at eight lines to an LED, an add for each line
// and four more to say how much of an LED it covers. Any LED inside the solid
// is under two faces, the near one and the far one. For each, and for each of
// the three lamps that reaches the row, it costs two multiplies to know how
// far the LED is from the lamp's mirror image and two looks into a table.
// Black LEDs outside the solid are never visited. The light is 48 KB from
// PFMem, taken once in setup().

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

namespace Cleave {
const char* NAME = "Cleave";
const char* const KNOB_LABELS[4] = {"Part", "Cuts", "Draw", "Spill"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t FACES = 16, LAMPS = 3, SUB = 8;  // SUB lines to an LED for the edges
constexpr int32_t TICK = 16667;                    // microseconds, 60 ticks a second
constexpr int32_t LN = 448;                        // steps of the light, 128 to one breadth of a lamp
constexpr int32_t KEEP = 380000;                   // how much light it likes to have, and by how much the lamps are turned up for it
constexpr int32_t CLOCKS = 4;
constexpr int32_t PLANES = FACES + 1, ALL = 2 * PLANES, CORNERS = PLANES + 4;
// the way each face looks, Q14, the first four round a solid and each after it where there is most room left
static const int16_t LOOK[FACES * 3] = {0, 0, 16384, 15401, 0, -5407, -7700, 13435, -5407, -7700, -13435, -5407, -15241, -928, 5939, -955, 654, -16343, 7728, -12896, 6513, 6286, 14147, 5366, -13919, 32, -8643, 6271, 12007, -9216, 6543, -12669, -8069, 12668, 2368, 10117, -6851, -12231, 8479, -7650, 9779, 10691, 9086, 2069, -13476, 14840, -6508, 2417};
// where the lamps hang, 64ths of an LED, and their light: none, a quarter, all of it
static const int16_t LAMP[LAMPS * 3] = {-1152, 704, 4352, 3904, 1152, 4480, -640, -4032, 1856};
static const uint32_t LIGHT[LAMPS][3] = {{0x000000, 0x4c2440, 0xffe6be}, {0x000000, 0x381a40, 0xb080d0}, {0x000000, 0x122a40, 0x6ea6dc}};
// each is a tube: the way it lies, Q14, and how much longer than broad, squared and less one, Q8
static const int16_t TUBE[LAMPS * 3] = {6000, 14200, -5500, -7200, 13800, 5000, 14500, 4600, 6100};
constexpr int32_t LONG = 3600;
static const int32_t SPIN[CLOCKS] = {97, 163, 127, 257};  // seconds to a turn of the clocks it tumbles by

float partK = 0.0f, cutsK = 2.0f, drawK = 0.0f, spillK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];                          // Q14, Bhaskara's rational sine
static uint16_t ROOT[256];                         // the roots of what has only its first eight bits
static int16_t FALL[LN];                           // how a lamp falls off from its middle, Q12: e to the minus the square of the way out
static uint32_t LRB[LAMPS][LN];                    // each lamp's light as it is turned up now, 8ths: red and blue in one word
static uint16_t LGR[LAMPS][LN];                    // and green
static uint32_t* rb = nullptr;                     // the light on every LED, 8ths, the same way
static uint16_t* gr = nullptr;
static uint8_t from_[FRAME_H], to_[FRAME_H];       // the LEDs of each row that light has been put on, from to to, none if to is less

struct Plane { int32_t x, y, z, d, show; };        // the way it looks, Q14, how far out, 64ths of an LED, and how brightly it is let show
struct Dir { int32_t x, y, z; };
static Dir nrm[FACES], cut;
static int32_t far_[FACES], k_[4], want[4];
static uint32_t ph[CLOCKS], bp[FACES];
static int32_t acc = 0, open_ = 0, pull = 0, hold = 0, gain = 65536, rate = 65536, got = KEEP, litWas = 0;
static bool fresh = true;
static Plane plane[2][PLANES];
static int32_t planes[2], pieces = 0;
static int16_t corner[ALL][CORNERS][2];            // the corners of every face there is, 256ths of an LED
static uint8_t corners[ALL], owner[ALL];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
// division that rounds down, as Math.floor does
static inline int32_t fdiv(int32_t a, int32_t b) {
  const int32_t q = a / b;
  return q - ((a % b != 0) && ((a < 0) != (b < 0)));
}
static inline int32_t fdiv64(int64_t a, int32_t b) {
  if (a >= INT32_MIN && a <= INT32_MAX && b != -1) return fdiv((int32_t)a, b);
  const int64_t q = a / b;
  return (int32_t)(q - ((q * b != a) && ((a < 0) != (b < 0))));
}
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
// the root of anything, a little under, from the root of its first eight bits
static inline int32_t near_(int32_t v) {
  const int32_t s = __builtin_clz((uint32_t)v) & 30;
  return ROOT[((uint32_t)v << s) >> 24] >> (s >> 1);
}
static inline int32_t mul(int32_t a, int32_t b) { return (a * b) >> 14; }
// a direction made one long, Q14, and how long it was
static Dir unit(int32_t x, int32_t y, int32_t z, int32_t* len = nullptr) {
  int32_t l = root((uint32_t)(x * x) + (uint32_t)(y * y) + (uint32_t)(z * z));
  if (!l) l = 1;
  if (len) *len = l;
  return {fdiv(x * 16384, l), fdiv(y * 16384, l), fdiv(z * 16384, l)};
}

// a new split, across the axis it spins on, so it stays across the panel while it is held open
static void split() {
  const int32_t side = (int32_t)(esp_random() >> 17) - 16384, front = (int32_t)(esp_random() >> 17) - 16384;
  cut = unit(side >> 1, 16384, front >> 1);
}

static bool ready() { return rb && gr; }
void setup() {
  if (!rb) rb = (uint32_t*)PFMem::alloc(FRAME_W * FRAME_H * sizeof(uint32_t));
  if (!gr) gr = (uint16_t*)PFMem::alloc(FRAME_W * FRAME_H * sizeof(uint16_t));
  if (!ready()) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q, SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i < 256; i++) ROOT[i] = root((uint32_t)i << 24);
  for (int32_t i = 0, v = 1 << 28; i < LN; i++) FALL[i] = v >> 16, v = (int32_t)(((int64_t)v * 65026) >> 16);
  memset(rb, 0, FRAME_W * FRAME_H * sizeof(uint32_t)), memset(gr, 0, FRAME_W * FRAME_H * sizeof(uint16_t));
  for (int32_t y = 0; y < FRAME_H; y++) from_[y] = FRAME_W, to_[y] = 0;
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] = esp_random();
  for (int32_t i = 0; i < FACES; i++) {
    int32_t j[3];
    for (int32_t c = 0; c < 3; c++) j[c] = LOOK[i * 3 + c] + ((int32_t)(esp_random() >> 19) - 4096);
    nrm[i] = unit(j[0], j[1], j[2]);
    far_[i] = 1400 + (int32_t)(esp_random() >> 24);
    bp[i] = esp_random();
  }
  acc = open_ = pull = hold = 0;
  gain = rate = 65536, got = KEEP, litWas = 0;
  split();
  fresh = true;
}

static int32_t aim() { return clip((KEEP * 256) / got, 144, 640) * 256; }
static void step() {
  // it hurries through the poses that catch little light and lingers in those that catch much
  rate += (clip((KEEP * 256) / got, 176, 512) * 256 - rate) >> 6;
  const int32_t r = rate >> 8;
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] += (uint32_t)((279620 / SPIN[i]) * r);
  for (int32_t i = 0; i < FACES; i++) bp[i] += (uint32_t)(71582788 / (61 + i * 5));
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  if (hold) hold--;
  // open quickly and close slowly, neither swinging past
  pull += hold ? (((65536 - open_) * 22) >> 14) - ((pull * 1200) >> 14) : ((-open_ * 5) >> 14) - ((pull * 580) >> 14);
  open_ += pull;
  gain += (aim() - gain) >> 6;
}

// how the solid is turned about the upright, tipped and rolled
struct Pose { int32_t ca, sa, cb, sb, cc, sc; };
static int32_t wave(int32_t i, int32_t by) { return (sin16((int32_t)(ph[i] >> 16)) * by) >> 14; }
static Pose pose() {
  const int32_t a = (int32_t)(ph[0] >> 16), b = 3600 + wave(1, 5600), c = wave(2, 2600) + wave(3, 1500);
  return {cos16(a), sin16(a), cos16(b), sin16(b), cos16(c), sin16(c)};
}
static Dir turn(const Pose& R, const Dir& v) {
  const int32_t x = mul(R.ca, v.x) + mul(R.sa, v.z), z = mul(R.ca, v.z) - mul(R.sa, v.x), y = mul(R.cb, v.y) - mul(R.sb, z);
  return {mul(R.cc, x) - mul(R.sc, y), mul(R.sc, x) + mul(R.cc, y), mul(R.sb, v.y) + mul(R.cb, z)};
}

// The solid as it stands now, whole or in two: each piece a list of the planes that bound it
static void solid() {
  int32_t k[4];
  for (int32_t i = 0; i < 4; i++) k[i] = (k_[i] + 128) >> 8;
  const Pose R = pose();
  const int32_t tall = 436 + ((k[2] * (k[2] < 0 ? 160 : 250)) >> 8), thin = 256 - (k[2] > 0 ? (k[2] * 56) >> 8 : 0);  // how much taller than wide
  const int32_t cuts = 1536 + 2 * k[1] + imax(0, k[1] - 512);
  const auto face = [&](const Dir& v, int32_t* len) {
    const Dir t = turn(R, v);
    return unit(t.x, fdiv(t.y * 256, tall), t.z, len);
  };
  int32_t n = 0;
  Plane* P = plane[0];
  for (; n < FACES; n++) {
    const int32_t u = clip(cuts - n * 256, 0, 256);  // the last of them slides in from outside
    if (!u) break;
    int32_t len = 1;
    // each face wanders and comes and goes in its own time, so no turn finds the solid as the last one left it
    const Dir& v = nrm[n];
    const int32_t w = (int32_t)(bp[(n * 7 + 3) & 15] >> 16);
    const Dir q = face(unit(v.x + (cos16(w) >> 1), v.y + (sin16(w) >> 1), v.z + (sin16(w + 21845) >> 1)), &len);
    const int32_t d = far_[n] + ((sin16((int32_t)(bp[n] >> 16)) * 280) >> 14) + (256 - u) * 10;
    P[n] = {q.x, q.y, q.z, fdiv(((d * thin) >> 8) * 16384, len), 256};
  }
  pieces = 1, planes[0] = n;
  const int32_t apart = imax(imax(0, open_ >> 8), k[0]), slid = k[0] < 0 ? -k[0] : 0, gap = imax(apart, slid);
  if (!gap) return;
  // two pieces: each is all of it on one side of the split, moved off and tipped
  const Dir c = face(cut, nullptr), way = turn(R, cut);
  const int32_t W3[3] = {way.x, way.y, way.z}, O3[3] = {way.y, -way.x, 0};
  int32_t o[3];
  for (int32_t i = 0; i < 3; i++) {
    const int32_t y = i == 1 ? tall : 256;
    o[i] = ((((W3[i] * y) >> 8) * apart * 4) >> 14) + ((((O3[i] * y) >> 8) * slid * 3) >> 14);
  }
  pieces = 2, planes[0] = planes[1] = n + 1;
  for (int32_t j = 0; j <= n; j++) {  // the second first, since the first is where the whole one stands
    const Plane whole = P[j];
    for (int32_t w = 1; w >= 0; w--) {
      const int32_t m = w ? -1 : 1, ct = cos16(m * apart * 7), st = sin16(m * apart * 7);
      const Plane p = j < n ? whole : Plane{-m * c.x, -m * c.y, -m * c.z, 0, imin(256, gap * 4)};
      const int32_t x = mul(ct, p.x) - mul(st, p.y), y = mul(st, p.x) + mul(ct, p.y);
      plane[w][j] = {x, y, p.z, p.d + ((m * ((x * o[0] + y * o[1] + p.z * o[2]) >> 7)) >> 7), p.show};
    }
  }
}

// One face of a piece, cut out of a square by all the others: its corners, and how many
static int32_t cutOut(const Plane* P, int32_t n, int32_t i, int16_t (*out)[2]) {
  struct At { int32_t x, y; };
  At one[CORNERS + 2] = {{-25600, -25600}, {25600, -25600}, {25600, 25600}, {-25600, 25600}}, two[CORNERS + 2];
  At *V = one, *N = two;
  const Plane& p = P[i];
  const int32_t sg = p.z > 0 ? 1 : -1;
  int32_t v = 4;
  for (int32_t j = 0; j < n && v; j++) {
    if (j == i) continue;
    const Plane& q = P[j];
    const int32_t A = sg * (p.z * q.x - q.z * p.x), B = sg * (p.z * q.y - q.z * p.y);
    const int64_t C = (int64_t)(sg * (p.z * q.d - q.z * p.d)) * 65536;
    const auto at = [&](const At& c) { return (int32_t)((C - (int64_t)A * c.x - (int64_t)B * c.y) >> 16); };
    int32_t f[CORNERS + 2], in = 0;
    for (int32_t c = 0; c < v; c++) f[c] = at(V[c]), in += f[c] >= 0;
    if (in == v) continue;
    int32_t m = 0;
    if (in)
      for (int32_t c = 0, l = v - 1; c < v; l = c++) {
        const At &a = V[l], &b = V[c];
        const int32_t fa = f[l], fb = f[c];
        if ((fa >= 0) != (fb >= 0)) N[m++] = {a.x + fdiv64((int64_t)(b.x - a.x) * fa, fa - fb), a.y + fdiv64((int64_t)(b.y - a.y) * fa, fa - fb)};
        if (fb >= 0) N[m++] = b;
      }
    At* t = V;
    V = N, N = t, v = m;
  }
  for (int32_t c = 0; c < v; c++) out[c][0] = V[c].x, out[c][1] = V[c].y;
  return v;
}

struct Edge { int32_t n, end, up, x, by; };
// A lamp in a mirror: a x x + 2 b x y + c y y is how far out in its light an LED is. Its middle leans as it goes down, and it
// reaches less far to the sides the further down it is
struct Mirror { int32_t x, y, a, b, c, lean, reach, less, lo, hi; const uint32_t* rb; const uint16_t* gr; };

// One face, with the lamps it holds
static void pane(const Plane& p, int16_t (*V)[2], int32_t v, int32_t mx, int32_t my, int32_t fit, int32_t KQ) {
  for (int32_t c = 0; c < v; c++) V[c][0] = ((V[c][0] - mx) * fit) >> 12, V[c][1] = ((V[c][1] - my) * fit) >> 12;
  const int32_t d = ((p.d - ((p.x * mx + p.y * my) >> 16)) * fit) >> 12;
  // where each lamp stands in this mirror and how it lies there
  Mirror M[LAMPS];
  int32_t lamps = 0;
  for (int32_t l = 0; l < LAMPS; l++) {
    const int32_t x = LAMP[l * 3], y = LAMP[l * 3 + 1], z = LAMP[l * 3 + 2], e = ((p.x * x + p.y * y + p.z * z) >> 14) - d;
    if (p.z > 0 ? e <= 0 : e >= 0) continue;
    const int32_t u = TUBE[l * 3], w = TUBE[l * 3 + 1], lie = (p.x * u + p.y * w + p.z * TUBE[l * 3 + 2]) >> 14;
    const int32_t tx = u - ((lie * p.x) >> 13), ty = w - ((lie * p.y) >> 13), xx = (tx * tx) >> 14, xy = (tx * ty) >> 14, yy = (ty * ty) >> 14;
    const int32_t s = (LONG * 16384) / (256 + ((LONG * (xx + yy)) >> 14));  // Q14
    Mirror& m = M[lamps++];
    m.x = x - ((e * p.x) >> 13), m.y = y - ((e * p.y) >> 13);
    m.a = imax(1, (int32_t)(((int64_t)KQ * (16384 - ((s * xx) >> 14))) >> 14));
    m.b = -(int32_t)(((int64_t)KQ * ((s * xy) >> 14)) >> 14);
    m.c = (int32_t)(((int64_t)KQ * (16384 - ((s * yy) >> 14))) >> 14);
    m.lean = fdiv(-m.b * 4096, m.a), m.reach = fdiv64((int64_t)LN * 268435456, m.a), m.less = fdiv64((int64_t)(m.c - fdiv64((int64_t)m.b * m.b, m.a)) * 4096, m.a);
    m.rb = LRB[l], m.gr = LGR[l];
  }
  if (!lamps) return;
  Edge E[CORNERS];
  int32_t edges = 0, top = FRAME_H, low = -1;
  for (int32_t j = 0, a = v - 1; j < v; a = j++) {
    int32_t xa = V[a][0], ya = V[a][1], xb = V[j][0], yb = V[j][1], up = 1;
    if (ya > yb) {
      const int32_t x = xa, y = ya;
      xa = xb, ya = yb, xb = x, yb = y, up = -1;
    }
    const int32_t n = imax(0, (ya + 16399) >> 5), end = imin(FRAME_H * SUB, (yb + 16399) >> 5);  // the lines at 16 and every 32 on
    if (n >= end) continue;
    const int32_t dy = yb - ya, dx = (xb - xa) * 256;
    E[edges++] = {n, end, up, (xa + 8192) * 256 + fdiv64((int64_t)(n * 32 - 16368 - ya) * dx, dy), fdiv(32 * dx, dy)};
    top = imin(top, n >> 3), low = imax(low, (end - 1) >> 3);
  }
  // the columns it spans, so a row where no light falls inside it is stepped over
  int32_t left = V[0][0], right = left;
  for (int32_t c = 1; c < v; c++) left = imin(left, V[c][0]), right = imax(right, V[c][0]);
  left = imax(0, (left + 8192) >> 8), right = imin(FRAME_W - 1, (right + 8192) >> 8);
  int32_t cover[FRAME_W + 2];
  memset(cover, 0, sizeof(cover));
  for (int32_t y = top; y <= low; y++) {
    // from where to where along this row each lamp's light comes
    const int32_t Y = y * 64 - 4064, below = (y + 1) * SUB;
    int32_t far = -1;
    for (Mirror* m = M; m != M + lamps; m++) {
      m->hi = -1;
      const int32_t dy = Y - m->y;
      const int64_t in = m->reach - (((int64_t)m->less * (dy * dy)) >> 12);
      if (in <= 0) continue;
      const int32_t h = near_((int32_t)in), mid = m->x + ((m->lean * dy) >> 12) + 2016, lo = imax(left, (mid - h + 63) >> 6), hi = imin(right, (mid + h) >> 6);
      if (lo <= hi) m->lo = lo, m->hi = hi, far = imax(far, hi);
    }
    if (far < 0) {
      for (Edge* e = E; e != E + edges; e++)
        if (e->n < below && e->n < e->end) {
          const int32_t to = imin(e->end, below);
          e->x += e->by * (to - e->n), e->n = to;
        }
      continue;
    }
    int32_t from = FRAME_W, to = -1;
    for (Edge* e = E; e != E + edges; e++) {
      const int32_t lines = imin(e->end, below) - e->n;
      if (lines <= 0) continue;
      const int32_t by = e->by, a = e->x >> 16, b = (e->x + by * (lines - 1)) >> 16;
      int32_t x = e->x;
      if (a == b && (uint32_t)a < (uint32_t)FRAME_W) {  // it stays in one LED all the way down the row
        int32_t f = 0;
        for (int32_t i = lines; i; i--, x += by) f += (x >> 8) & 255;
        cover[a] += e->up * (lines * 256 - f), cover[a + 1] += e->up * f;
        from = imin(from, a), to = imax(to, a);
      } else {
        for (int32_t i = lines; i; i--, x += by) {
          const int32_t p8 = clip(x >> 8, 0, FRAME_W * 256), c = p8 >> 8, f = p8 & 255;
          cover[c] += e->up * (256 - f), cover[c + 1] += e->up * f;
        }
        from = imin(from, clip(imin(a, b), 0, FRAME_W)), to = imax(to, clip(imax(a, b), 0, FRAME_W));
      }
      e->n += lines, e->x = x;
    }
    if (to < from) continue;
    const int32_t last = imin(to, FRAME_W - 1), stop = imin(last, far);
    for (int32_t x = from, sum = 0; x <= stop; x++) sum += cover[x], cover[x] = ((iabs(sum) >> 3) * p.show) >> 8;
    uint32_t* prb = rb + y * FRAME_W;
    uint16_t* pgr = gr + y * FRAME_W;
    for (const Mirror* m = M; m != M + lamps; m++) {
      const int32_t lo = imax(from, m->lo), hi = imin(last, m->hi);
      if (lo > hi) continue;
      from_[y] = imin(from_[y], lo), to_[y] = imax(to_[y], hi + 1);
      const int32_t dy = Y - m->y, dx = lo * 64 - 2016 - m->x;
      int32_t q = (int32_t)(((int64_t)m->a * (dx * dx) + 2 * (int64_t)m->b * (dx * dy) + (int64_t)m->c * (dy * dy)) >> 12) + 128;
      int32_t by = (int32_t)(((int64_t)m->a * (2 * dx + 64) + 2 * (int64_t)m->b * dy) >> 6);
      const int32_t by2 = 2 * m->a;
      const uint32_t* lrb = m->rb;
      const uint16_t* lgr = m->gr;
      for (int32_t x = lo; x <= hi; x++, q += by, by += by2) {
        const int32_t w = cover[x], i = q >> 16;
        if (!w || (uint32_t)i >= (uint32_t)LN) continue;
        const uint32_t c = lrb[i], g = lgr[i];
        if (w == 256) prb[x] += c, pgr[x] += g;
        else prb[x] += (((c >> 16) * w) >> 8) << 16 | ((c & 65535) * w) >> 8, pgr[x] += (g * w) >> 8;
      }
    }
    memset(cover + from, 0, (to - from + 2) * sizeof(int32_t));
  }
}

// each lamp's light on the way out from its middle, as it is turned up now
static void paint(int32_t lit) {
  litWas = lit;
  for (int32_t l = 0; l < LAMPS; l++)
    for (int32_t i = 0; i < LN; i++) {
      const int32_t v = imin(8191, (FALL[i] * lit) >> 8), up = v >= 1024, f = up ? v - 1024 : v, den = up ? 3072 : 1024;
      const uint32_t a = LIGHT[l][up], b = LIGHT[l][up + 1];
      const auto m = [&](int32_t sh) { return clip((((int32_t)((a >> sh) & 255) * (den - f) + (int32_t)((b >> sh) & 255) * f) * 8) / den, 0, 4095); };
      LRB[l][i] = (uint32_t)m(16) << 16 | (uint32_t)m(0), LGR[l][i] = m(8);
    }
}

// The light on every LED before it is drawn, 8ths
static void lights() {
  for (int32_t y = 0; y < FRAME_H; y++) {
    if (to_[y] > from_[y]) memset(rb + y * FRAME_W + from_[y], 0, (to_[y] - from_[y]) * sizeof(uint32_t)), memset(gr + y * FRAME_W + from_[y], 0, (to_[y] - from_[y]) * sizeof(uint16_t));
    from_[y] = FRAME_W, to_[y] = 0;
  }
  // a lamp is turned up by spreading, and only a little by burning brighter
  const int32_t k3 = (k_[3] + 128) >> 8, g = gain >> 8, lit = 256 + ((g - 256) >> 2);
  const int32_t wide = 188 + ((k3 * (k3 < 0 ? 36 : 260)) >> 8), breadth = (wide * (1024 + clip((g - 256) * 4, -300, 1024))) >> 8;
  const int32_t KQ = (int32_t)(34359738368LL / (breadth * breadth));  // Q16 of a step for an LED squared
  if (lit != litWas) paint(lit);
  // every face there is, and how far they reach, to keep them in the middle of the panel and inside it
  solid();
  int32_t n = 0, x0 = 25600, x1 = -25600, y0 = 25600, y1 = -25600;
  for (int32_t w = 0; w < pieces; w++)
    for (int32_t i = 0; i < planes[w]; i++) {
      if (iabs(plane[w][i].z) < 32) continue;
      const int32_t v = cutOut(plane[w], planes[w], i, corner[n]);
      if (v < 3) continue;
      for (int32_t c = 0; c < v; c++) x0 = imin(x0, corner[n][c][0]), x1 = imax(x1, corner[n][c][0]), y0 = imin(y0, corner[n][c][1]), y1 = imax(y1, corner[n][c][1]);
      corners[n] = v, owner[n++] = w * PLANES + i;
    }
  const int32_t mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1, fit = imin(4096, imin((7800 * 8192) / imax(1, x1 - x0), (15700 * 8192) / imax(1, y1 - y0)));
  for (int32_t i = 0; i < n; i++) pane(plane[owner[i] / PLANES][owner[i] % PLANES], corner[i], corners[i], mx, my, fit, KQ);
}
// how much there is in all, for lamps turned to one
static void took(int32_t sum) { got = imax(1000, (sum * 32) / (gain >> 8)); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &partK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cutsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &drawK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &spillK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  want[0] = clip(PFMath::ifloor(partK * 256.0f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(cutsK * 256.0f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(drawK * 256.0f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(spillK * 256.0f), -256, 256) * 256;
  if (fresh) {
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    lights();
    int32_t sum = 0;
    for (int32_t o = 0; o < FRAME_W * FRAME_H; o++) sum += imin(2040, imax(gr[o], imax(rb[o] >> 16, rb[o] & 65535)));
    took(sum);
    gain = aim();
    fresh = false;
  }
  if (input.btnPressed[0]) {
    if (open_ < 2048 && iabs(k_[0]) < 2048) split();  // whole, so it can be split anywhere
    hold = 130;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (ready()) {
    lights();
    int32_t sum = 0;
    for (int32_t y = 0; y < FRAME_H; y++)
      for (int32_t x = from_[y], o = y * FRAME_W + x; x < to_[y]; x++, o++) {
        const uint32_t c = rb[o];
        int32_t r = c >> 16, g = gr[o], b = c & 65535, m = imax(r, imax(g, b));
        sum += imin(2040, m);
        m >>= 3;
        if (m < 12) continue;
        r >>= 3, g >>= 3, b >>= 3;
        if (m > 255) {  // past what an LED has it keeps its colour and the rest goes to white
          const int32_t k = 16711680 / m, w = (imin(255, m - 255) * 200) >> 8;
          r = (r * k) >> 16, g = (g * k) >> 16, b = (b * k) >> 16;
          r += ((255 - r) * w) >> 8, g += ((250 - g) * w) >> 8, b += ((235 - b) * w) >> 8;
        }
        PFCanvas::setPixel(x, y, r, g, b);
      }
    took(sum);
  }
  PFCanvas::present();
}
}  // namespace Cleave
