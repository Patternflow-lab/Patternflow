// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Made to Be Swept
// Author:  patternflow-lab
// Lineage: dul-tson-kyil'khor, the Tibetan sand mandala, which is swept up when it is finished, pattern round 665
// Twin:    incoming/pattern-study/patterns/made-to-be-swept.js (the JavaScript is the source of truth)
// Round:   665
//
// The device's copy of Made to Be Swept, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 81 KB in one piece from the heap: the sand on each LED with its cover in the
// top byte, the picture being put together, a copy of what is under the broom, and what each LED holds. An LED is drawn
// from the design once, when its grain is poured: a square root, an arc tangent from a table and four looks at the motif.
// After that a frame copies the sand, sets the hands and the broom on it and lights it in one pass. A ring that is being
// poured looks at every other LED a tick. Turning a knob draws them all again over sixteen ticks. No libm call runs after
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

namespace MadeToBeSwept {
const char* NAME = "Made to Be Swept";
const char* const KNOB_LABELS[4] = {"Petal", "Circles", "Broom", "Hands"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t CHALK = 0, POUR = 1, KEEP = 2, SWEEP = 3, PUSH = 4, REST = 5;
constexpr int32_t NC = 5, NR = 14;  // mandalas on the table, and rings in one
constexpr int32_t NB = 41, NG = 32, NP = 8;
constexpr int32_t CO = 48;  // the side of the copy under the broom
// sands: a dark one first, and a pale one fifth
static const uint32_t SANDS[NP][6] = {
    {0x0a1e78, 0x1e78ff, 0xff2a3c, 0xffb400, 0xffffff, 0x00a878}, {0x78061e, 0xff6a00, 0xffd23c, 0x00a0d2, 0xfff0d2, 0xff3c82},
    {0x004a38, 0x14c864, 0xffe63c, 0xff4614, 0xffffff, 0x1464e6}, {0x3c0a78, 0xb43cff, 0xff4696, 0xffc800, 0xffdcf0, 0x28c8f0},
    {0x8c2800, 0xffa000, 0xd21432, 0x0a50c8, 0xfff5dc, 0x008c64}, {0x1a1a50, 0xff5a78, 0xffaa8c, 0x8c50ff, 0xffffff, 0x00c8b4},
    {0x003c64, 0x00c8c8, 0xff7828, 0xffe678, 0xf0ffff, 0xdc1e64}, {0x280a3c, 0x00b464, 0xff3ca0, 0xffdc00, 0xdcf0ff, 0x3c64ff},
};
static const uint32_t GROUND[7] = {0x00503c, 0x00466e, 0x0a1e82, 0x3c0a82, 0x640a50, 0x7d061e, 0x7a2600};  // strewn first, all of one, from green round to rust
// where they lie: the middle in LEDs and how wide, Q8
static const int16_t TABLE[NC][NC][3] = {
    {{32, 64, 15616}},
    {{32, 32, 7936}, {32, 96, 7936}},
    {{23, 22, 5632}, {41, 64, 5632}, {23, 106, 5632}},
    {{20, 20, 4780}, {44, 49, 4780}, {20, 79, 4780}, {44, 108, 4780}},
    {{32, 64, 7936}, {16, 16, 3840}, {48, 112, 3840}, {48, 16, 3840}, {16, 112, 3840}},
};
static const int32_t HANDS[8] = {3, 4, 5, 6, 8, 10, 12, 16};

float petalK = 0.0f, circlesK = 2.0f, broomK = 0.0f, handsK = 0.06f;  // where the Lab opens them

struct Mandala {
  int32_t slot, cx, cy, rad, ph, t, len, nr, pal, ring, k, at[NR + 1];
  uint32_t gnd;
  int32_t r0[NR], r1[NR], kind[NR], n[NR], arc[NR], iv[NR], off[NR], way[NR], e[NR];
  uint32_t b[NR], f[NR], a[NR], g[NR];
  int32_t wind, strokes, st, a0, a1, dir, bx, by, ux, uy, load, heap, hx, hy, out, lift, fx, fy;
  uint32_t hair[NB], grain[NG];
};
static Mandala M[NC];
static uint32_t *SAND = nullptr, *FB, *COPY;  // what lies on each LED, its colour times how much, how much on top
static uint8_t* LAID;                         // 1 chalk, 2 poured, 3 swept
static int16_t SINE[1024], ATN[257], SEC[257], PET[257], LOBE[65], DRAG[65];
static bool ready = false;
static uint32_t rs = 1;
static int32_t acc = 0, count = 0, now = 0, k1 = 0, k3 = 0, hands = 8, star = 0, again = 0;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13; rs ^= rs >> 17; rs ^= rs << 5;
  return (int32_t)((rs >> 16) % (uint32_t)m);
}
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
static inline int32_t sn(int32_t a) { return SINE[(a >> 2) & 1023]; }  // 4096 to the turn, Q10
static inline int32_t cs(int32_t a) { return SINE[((a >> 2) + 256) & 1023]; }
static inline int32_t lum(uint32_t c) { return (int32_t)(((c >> 16) * 77 + ((c >> 8) & 255) * 150 + (c & 255) * 29) >> 8); }
static inline uint32_t mix(uint32_t a, uint32_t b, int32_t k) {
  const uint32_t z = (uint32_t)(256 - k), q = (uint32_t)k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * q) >> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * q) >> 8) & 0xff00);
}
// all four bytes, and to the nearest, so sand that is pushed a hundred times is as bright as it was
static inline uint32_t mixa(uint32_t a, uint32_t b, int32_t k) {
  const uint32_t z = (uint32_t)(256 - k), q = (uint32_t)k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * q + 0x800080u) >> 8) & 0xff00ff) | ((((a >> 8) & 0xff00ff) * z + ((b >> 8) & 0xff00ff) * q + 0x800080u) & 0xff00ff00u);
}
// sand going: its colour to the nearest and its cover down, or the last of it would be black
static inline uint32_t thin(uint32_t c, uint32_t k) {
  const uint32_t a = ((c >> 24) * k) >> 8;
  return a < 24 ? 0 : (a << 24) | ((((c & 0xff00ff) * k + 0x800080u) >> 8) & 0xff00ff) | ((((c & 0xff00) * k + 0x8000u) >> 8) & 0xff00);
}
static inline uint32_t hash(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
static inline uint32_t scale(uint32_t c, int32_t k) {
  return ((uint32_t)imin(255, ((int32_t)(c >> 16) * k) >> 8) << 16) | ((uint32_t)imin(255, ((int32_t)((c >> 8) & 255) * k) >> 8) << 8) | (uint32_t)imin(255, ((int32_t)(c & 255) * k) >> 8);
}

void setup() {
  constexpr float PI_F = 3.14159265f;
  for (int32_t i = 0; i < 1024; i++) SINE[i] = (int16_t)PFMath::ifloor(sinf((float)i * PI_F / 512.0f) * 1024.0f + 0.51f);
  for (int32_t i = 0; i <= 256; i++) ATN[i] = (int16_t)PFMath::ifloor(atanf((float)i / 256.0f) * 2048.0f / PI_F + 0.5f);
  for (int32_t i = 0; i <= 256; i++) SEC[i] = (int16_t)PFMath::ifloor(sqrtf(1.0f + (float)(i * i) / 65536.0f) * 4096.0f + 0.51f);  // how much longer than its long side a slope is, Q12
  for (int32_t i = 0; i <= 256; i++) PET[i] = (int16_t)PFMath::ifloor(sinf(PI_F * (0.2f + (0.8f * (float)i) / 256.0f)) * 256.0f + 0.5f);  // half the width of a round petal from its foot to its tip
  for (int32_t i = 0; i <= 64; i++) LOBE[i] = (int16_t)(256 - isqrt(65536 - i * i * 16));  // the edge of a round lobe, from its middle to where it meets the next
  for (int32_t i = 0; i <= 64; i++) DRAG[i] = (int16_t)imin(256, PFMath::ifloor((1.0f - sqrtf((float)i / 64.0f)) * 560.0f + 0.5f));  // how much of the broom's own pace the sand under it takes
  if (!SAND) {
    uint8_t* p = (uint8_t*)PFMem::alloc(N * 9 + CO * CO * 4);
    if (!p) return;
    SAND = (uint32_t*)p; FB = SAND + N; COPY = FB + N; LAID = (uint8_t*)(COPY + CO * CO);
  }
  memset(SAND, 0, N * 9 + CO * CO * 4);
  memset(M, 0, sizeof(M));
  for (int32_t i = 0; i < NC; i++) { M[i].slot = i; M[i].ph = REST; M[i].len = 1; M[i].strokes = 1; M[i].dir = 1; M[i].out = 1; }
  ready = false; acc = 0; now = 0; count = 0; again = 0;
}

// ---- a drawing ------------------------------------------------------------------------------------------------------------
static int32_t starred() { return (iabs(k1) * (80 + 1000 / hands)) >> 8; }  // how far in, of 1024
static int32_t brush(const Mandala& m) { return 460 + ((m.rad * 62) >> 8); }
static int32_t heapR(const Mandala& m, int32_t k) { return (((m.rad * 78) >> 8) * isqrt(k * 256)) >> 8; }  // how wide a heap k of 256 of the sand makes
static uint32_t pick(const uint32_t* C, uint32_t far, uint32_t no) {
  for (int32_t i = 0; i < 12; i++) {
    const uint32_t c = C[rnd(6)];
    if (c != no && c != far && iabs(lum(c) - lum(far)) > 56) return c;
  }
  return lum(far) > 128 ? C[0] : C[4];
}
static int32_t few() { return clip(2048 / hands, 140, 560); }
// how many times each ring comes round, for so many hands
static void fit(Mandala& m) {
  for (int32_t i = 0; i < m.nr; i++) {
    const int32_t h = m.r1[i] - m.r0[i], mid = (m.r0[i] + m.r1[i]) >> 1, round = (mid * 1608) >> 8, k = m.kind[i];  // round: the way round, LEDs Q8
    int32_t n = hands;
    const int32_t want = ((k == 7 ? 900 : (h * (k == 0 || k == 1 ? 290 : k == 4 ? 420 : 300)) >> 8) * few()) >> 8;  // few hands make wide petals
    while (n > 5 && !(n & 1) && round < n * ((want * 150) >> 8)) n >>= 1;
    int32_t mul = 1;
    while (mul < 6 && round > n * (mul + 1) * want) mul++;
    n *= mul; m.n[i] = n; m.arc[i] = round / (n * 2); m.iv[i] = (1 << 22) / h;
  }
}
static void design(Mandala& m) {
  static const int16_t TALL[7] = {2300, 2100, 1250, 1700, 1300, 1700, 1500};
  int32_t p = 0;
  for (int32_t i = 0; i < 9; i++) {
    p = rnd(NP); bool used = false;
    for (int32_t j = 0; j < count; j++) if (M[j].pal == p) used = true;
    if (!used) break;
  }
  m.pal = p;
  const uint32_t* C = SANDS[p];
  int32_t r = 0, i = 0, last = -1;
  uint32_t bg = C[rnd(2) ? 0 : 2];
  while (i < NR) {
    const int32_t left = m.rad - r;
    int32_t k, h;
    if (i == 0) { k = 7; h = 1200 + (m.rad >> 4) + rnd(500); }
    else if (left < 2500 && (i > 2 || left < 1900)) { k = rnd(3) ? 0 : 5; h = left; }
    else {
      do k = rnd(7); while (k == last || (last == 0 && k == 1) || (last == 1 && k == 0));
      h = TALL[k] + rnd(500) + ((m.rad * (k < 2 ? 14 : 6)) >> 8);
      if (left - h < 1300) h = left - 1500 < 1100 ? left : left - 1500;
    }
    const bool end = r + h >= m.rad - 8;
    m.r0[i] = r; m.r1[i] = r + h; m.kind[i] = end && i ? (k == 5 ? 5 : 0) : k; last = k;
    m.b[i] = bg; m.f[i] = pick(C, bg, 0xffffffffu); m.a[i] = pick(C, m.f[i], bg); m.g[i] = pick(C, m.f[i], m.a[i]); m.e[i] = end ? 1 : 0;
    m.off[i] = rnd(2) * 2048; m.way[i] = rnd(3);
    bg = pick(C, bg, m.f[i]); r += h; i++;
    if (end) break;
  }
  m.nr = i;
  const int32_t g = rnd(6); m.gnd = mix(GROUND[g], GROUND[g + 1], rnd(257));
  fit(m);
}
// half as wide as a dart or a petal is at v, foot 0 to tip 256: darts are slim and stand apart, petals are fat and touch
static inline int32_t wide(int32_t v, int32_t pt) {
  const int32_t d = ((256 - v) * 176) >> 8, p = imin(256, (PET[v] * 290) >> 8);
  return d + (((p - d) * pt) >> 8);
}
constexpr uint32_t BARE = 0xffffffffu;
// the colour of ring i at r and th, or BARE for the table
static uint32_t drawn(const Mandala& m, int32_t i, int32_t r, int32_t th, int32_t pt) {
  const int32_t k = m.kind[i], h = m.r1[i] - m.r0[i];
  const bool bare = m.e[i] != 0;
  if (!bare && m.r1[i] - r < 230) return m.g[i];
  if (k == 7 && r < 500) return m.a[i];
  int32_t v = clip(((r - m.r0[i]) * m.iv[i]) >> 14, 0, 256);
  const int32_t q = (th * m.n[i] + m.off[i] + 2048) & 4095, u = iabs(q - 2048) >> 3, arc = m.arc[i];
  const uint32_t B = bare ? BARE : m.b[i];
  if (k == 0 || k == 1 || k == 7) {
    if (k == 1) v = 256 - v;
    const int32_t w = wide(v, pt);
    if (u < w) {
      const int32_t wi = wide(imin(256, (v * 350) >> 8), pt);
      return u < (wi * 140) >> 8 ? m.a[i] : (w - u) * arc < 200 * 256 && arc > 900 ? m.g[i] : m.f[i];
    }
    if (k != 7 && 256 - u < wide(imin(256, (v * 300) >> 8), pt)) return bare ? m.b[i] : m.g[i];  // the row behind
    return B;
  }
  if (k == 2) {
    const int32_t dx = (u * arc) >> 8, dy = iabs(((v - 128) * h) >> 8), hi = imax(dx, dy), lo = imin(dx, dy);
    const int32_t d = hi + lo - ((lo * 5 * pt) >> 11), R = (imin(arc, (h - 200) >> 1) * (170 + (pt >> 2))) >> 8;
    return d < (R * 110) >> 8 ? m.a[i] : d < R ? m.f[i] : B;
  }
  if (k == 3) {
    const int32_t z = iabs(v - 128) * 2, w0 = ((256 - z) * 170) >> 8, w = w0 + (((256 - ((z * z) >> 8) - w0) * pt) >> 8);
    return u < (w * 120) >> 8 ? m.a[i] : u < w ? m.f[i] : m.g[i];
  }
  if (k == 4) {
    const int32_t sq = u < 128 ? 80 : -80, w = 118 + sq + (((((SINE[((q >> 2) + 256) & 1023] * -80) >> 10) - sq) * pt) >> 8), d = ((v - w) * h) >> 8;
    return d > 110 ? m.f[i] : d > -110 ? m.a[i] : B;
  }
  if (k == 5) {
    const int32_t hi = imax(u, v), lo = imin(u, v), d = ((hi + lo - ((lo * 5 * pt) >> 11)) * (330 - ((pt * 74) >> 8))) >> 8;
    return d < 92 ? m.a[i] : d < 176 ? m.g[i] : d < 256 ? m.f[i] : B;
  }
  const int32_t z = iabs(v - 128) * 2, sh = z + (((((v * v) >> 8) - z) * pt) >> 8), w = (q + sh * 12) & 4095;
  return w < 1366 ? m.f[i] : w < 2731 ? m.a[i] : B;
}
static int32_t PR = 0, PT = 0, RR = 0;  // a place on a mandala: which ring it falls in, Q8, which way round from the top, and how far out it is
// the rings are not all round: with darts they draw in between two hands to a star, with petals to a flower
static inline int32_t pull(int32_t th) {  // Q10
  const int32_t u = iabs(((th * hands + 2048) & 4095) - 2048);
  return k1 < 0 ? (star * u) >> 11 : (star * LOBE[u >> 5]) >> 8;
}
static void polar(int32_t dx, int32_t dy) {
  const int32_t ax = iabs(dx), ay = iabs(dy), hi = imax(imax(ax, ay), 1), i = (imin(ax, ay) * 256) / hi;
  int32_t t = ax >= ay ? ATN[i] : 1024 - ATN[i];
  if (dx < 0) t = 2048 - t;
  if (dy < 0) t = -t;
  RR = (hi * SEC[i]) >> 12; PT = (t + 1024) & 4095; PR = RR + ((RR * pull(PT)) >> 10);
}
static inline int32_t ringOf(const Mandala& m, int32_t r) { int32_t i = 0; while (i < m.nr - 1 && r >= m.r1[i]) i++; return i; }
// when, 0 to 1023, a place in a ring is poured
static inline int32_t when(const Mandala& m, int32_t i, int32_t r, int32_t th) {
  const int32_t q = (th * hands + 2048) & 4095;
  if (m.way[i] == 2) return imin(1023, ((r - m.r0[i]) * m.iv[i]) >> 12);
  if (m.way[i] == 1 || hands > 8) return q >> 2;
  return imin(1023, iabs(q - 2048) >> 1);
}
// the ground, and the lines snapped in chalk on it
static void chalk(const Mandala& m, int32_t o) {
  int32_t q = (PT * hands) & 4095;
  if (q > 2048) q = 4096 - q;
  int32_t d = (((q * PR) >> 8) * 402) / (hands * 1024);  // from the nearest spoke, LEDs Q8
  for (int32_t i = 0; i < m.nr; i++) d = imin(d, iabs(PR - m.r1[i] + 128));
  const uint32_t a = (uint32_t)clip(m.rad + 128 - PR, 0, 255), c = mix(m.gnd, 0xffffff, clip(((230 - d) * 110) >> 8, 0, 90));
  SAND[o] = a << 24 | mix(0, c, (int32_t)a); LAID[o] = 1;
}
static void lay(const Mandala& m, int32_t x, int32_t y, int32_t o) {  // PR, PT and RR are set
  const int32_t r = RR, th = PT, c = cs(th - 1024), z = sn(th - 1024), kr = 166912 / imax(256, r), pt = (k1 + 256) >> 1;
  uint32_t R = 0, G = 0, B = 0, n = 0;
  for (int32_t j = 0; j < 4; j++) {
    const int32_t ex = j & 1 ? 64 : -64, ey = j & 2 ? 64 : -64, r1 = imax(0, r + ((ex * c + ey * z) >> 10));
    const int32_t tt = (th + ((((ey * c - ex * z) >> 10) * kr) >> 8)) & 4095, rr = r1 + ((r1 * pull(tt)) >> 10);
    if (rr >= m.rad) continue;
    const uint32_t q = drawn(m, ringOf(m, rr), rr, tt, pt);
    if (q != BARE) { R += q >> 16; G += (q >> 8) & 255; B += q & 255; n++; }
  }
  if (!n) { chalk(m, o); return; }
  const uint32_t k = 228 + ((hash(x, y) & 7) << 2), top = 255 * n;  // no two grains quite alike
  R = (R * k) >> 8; G = (G * k) >> 8; B = (B * k) >> 8;
  if (R > top) R = top;
  if (G > top) G = top;
  if (B > top) B = top;
  SAND[o] = (top >> 2) << 24 | (R >> 2) << 16 | (G >> 2) << 8 | B >> 2; LAID[o] = 2;
}
// what an LED should show now, drawn again from nothing
static void redo(int32_t x, int32_t y) {
  const int32_t o = y * W + x;
  for (int32_t j = 0; j < count; j++) {
    const Mandala& m = M[j];
    const int32_t dx = (x - m.cx) * 256 + 128, dy = (y - m.cy) * 256 + 128;
    if (iabs(dx) > m.rad + 128 || iabs(dy) > m.rad + 128) continue;
    polar(dx, dy);
    if (PR > m.rad + 128) continue;
    if (LAID[o] == 3) return;
    if (m.ph == CHALK) { if (PR < m.k) chalk(m, o); else { SAND[o] = 0; LAID[o] = 0; } return; }
    if (m.ph >= PUSH) return;
    if (m.ph == POUR) { const int32_t i = ringOf(m, PR); if (i > m.ring || (i == m.ring && when(m, i, PR, PT) >= m.k)) { chalk(m, o); return; } }
    lay(m, x, y, o);
    return;
  }
  SAND[o] = 0; LAID[o] = 0;
}

// ---- the round of one mandala ---------------------------------------------------------------------------------------------
static int32_t keepFor() { return k3 < 0 ? 110 + ((k3 * k3) >> 6) : 110 - ((k3 * 100) >> 8); }  // ticks
static void stroke(Mandala& m) {
  m.st++;
  const int32_t step = m.strokes > 6 ? (m.strokes % 5 ? 5 : 3) : 1;
  m.a1 = m.a0 + (((m.st * step) % m.strokes) * 4096) / m.strokes;
  const int32_t w = (m.wind * 402) >> 9, far = (m.rad * isqrt(65536 + ((w >> 4) * (w >> 4)))) >> 8;  // Q8, along the stroke
  m.len = imax(20, far / (330 + (m.rad >> 6))); m.t = 0; m.lift = 9;
  if (m.bx) m.fx = m.bx;
  if (m.by) m.fy = m.by;
}
static inline bool within(const Mandala& m, int32_t x, int32_t y, int32_t R) { return (x - m.cx) * (x - m.cx) + (y - m.cy) * (y - m.cy) <= R * R; }
static void begin(Mandala& m, int32_t ph) {
  m.ph = ph; m.t = 0;
  if (ph == CHALK) {
    const int16_t* T = TABLE[count - 1][m.slot];
    const int32_t a = rnd(4096);  // no two the same size, nor quite in the same place
    m.rad = (T[2] * (count == 2 ? 196 + rnd(61) : 226 + rnd(31))) >> 8;
    m.cx = T[0] + (((T[2] - m.rad) * cs(a)) >> 18); m.cy = T[1] + (((T[2] - m.rad) * sn(a)) >> 18);
    design(m); m.len = 34; m.k = 0;
    const int32_t R = (m.rad >> 8) + 1;
    for (int32_t y = imax(0, m.cy - R); y < imin(H, m.cy + R); y++) for (int32_t x = imax(0, m.cx - R); x < imin(W, m.cx + R); x++) if (LAID[y * W + x] == 3 && within(m, x, y, R)) { LAID[y * W + x] = 0; SAND[y * W + x] = 0; }
  } else if (ph == POUR) {  // many hands are quicker
    int32_t sum = 0;
    for (int32_t i = 0; i < m.nr; i++) { m.at[i] = sum; sum += (m.r1[i] - m.r0[i]) * (90 + (m.r0[i] * 80) / m.rad); }
    m.at[m.nr] = sum;
    m.len = ((150 + ((m.rad * 14) >> 8) + rnd(60)) * (256 + few())) >> 9; m.ring = 0; m.k = 0;
  } else if (ph == KEEP) { m.len = 200 + rnd(112); }  // of 256 of what the knob says
  else if (ph == SWEEP) {
    const int32_t k = k3 + 256; m.wind = (((k * k) >> 8) * 2650) >> 8;  // the turns in one stroke, 4096 each
    const int32_t w = (m.wind * 402) >> 8, slant = (1024 * 256) / isqrt(65536 + ((w >> 4) * (w >> 4)));  // Q10
    const int32_t rb = brush(m); m.strokes = imax(1, (((m.rad * 1608) >> 8) * slant) / (rb * 2 * 860) + 1);
    m.st = -1; m.a0 = rnd(4096); m.dir = rnd(2) ? 1 : -1; m.heap = 0; m.load = 0; m.hx = m.cx * 256; m.hy = m.cy * 256;
    for (int32_t i = 0; i < NG; i++) m.grain[i] = SANDS[m.pal][i % 6];
    for (int32_t i = 0; i < NB; i++) m.hair[i] = 0;
    m.out = m.cx > 32 || (m.cx == 32 && rnd(2)) ? 1 : -1; m.fx = m.cx * 256 + m.out * (m.rad + 2560); m.fy = m.cy * 256 - 2560;
    stroke(m);
  } else if (ph == PUSH) { m.len = 30 + (m.rad >> 9); m.lift = 12; m.fx = m.bx; m.fy = m.by; }
  else if (ph == REST) { m.len = 4 + rnd(8); m.heap = 0; }
}
static void broom(Mandala& m, int32_t t) {  // where the broom is, t of 1024 along its stroke
  const int32_t r = m.rad + 256 - (((m.rad - 500) * t) >> 10), a = m.a1 + m.dir * ((m.wind * t) >> 10);
  m.bx = m.cx * 256 + ((r * cs(a)) >> 10); m.by = m.cy * 256 + ((r * sn(a)) >> 10);
}
static void aim(Mandala& m, int32_t vx, int32_t vy) { const int32_t d = isqrt(vx * vx + vy * vy); if (d > 8) { m.ux = (vx * 256) / d; m.uy = (vy * 256) / d; } }
// the sand under the broom goes along with it
static void drag(Mandala& m, int32_t vx, int32_t vy) {
  const int32_t rb = brush(m), x0 = clip((m.bx - rb) >> 8, 0, W - 1), x1 = clip((m.bx + rb) >> 8, 0, W - 1), y0 = clip((m.by - rb) >> 8, 0, H - 1), y1 = clip((m.by + rb) >> 8, 0, H - 1);
  const int32_t q = rb >> 4, inv = 4194304 / (q * q), own = m.ph == PUSH ? 1 << 30 : ((m.rad >> 4) + 20) * ((m.rad >> 4) + 20);  // it keeps off the next one
  const int32_t px = clip(x0 - 4, 0, W - 1), py = clip(y0 - 4, 0, H - 1), qx = clip(x1 + 5, 0, W - 1), qy = clip(y1 + 5, 0, H - 1), pw = qx - px + 1;
  for (int32_t y = py; y <= qy; y++) memcpy(COPY + (y - py) * pw, SAND + y * W + px, (size_t)pw * 4);
  for (int32_t y = y0; y <= y1; y++) for (int32_t x = x0; x <= x1; x++) {
    const int32_t dx = (x * 256 + 128 - m.bx) >> 4, dy = (y * 256 + 128 - m.by) >> 4, d = ((dx * dx + dy * dy) * inv) >> 16;
    if (d >= 64) continue;
    const int32_t ox = (x - m.cx) * 16 + 8, oy = (y - m.cy) * 16 + 8;
    if (ox * ox + oy * oy > own) continue;
    const int32_t k = DRAG[d], gx = x * 256 - ((vx * k) >> 8), gy = y * 256 - ((vy * k) >> 8);
    if (gx < -128 || gy < -128 || gx > W * 256 - 128 || gy > H * 256 - 128) { SAND[y * W + x] = 0; LAID[y * W + x] = 3; continue; }  // no sand comes in from off the panel
    const int32_t sx = clip(gx, px * 256, qx * 256 - 256), sy = clip(gy, py * 256, qy * 256 - 256), i = ((sy >> 8) - py) * pw + (sx >> 8) - px;
    const int32_t fx = clip((sx & 255) * 6 - 640, 0, 256), fy = clip((sy & 255) * 6 - 640, 0, 256);  // sharper than a blend, since a grain keeps its colour
    SAND[y * W + x] = (fx | fy) & 255 ? mixa(mixa(COPY[i], COPY[i + 1], fx), mixa(COPY[i + pw], COPY[i + pw + 1], fx), fy) : COPY[i + (fx >> 8) + (fy ? pw : 0)];
    LAID[y * W + x] = 3;
  }
  // every hair of it takes up a colour and leaves a line of it
  const int32_t half = imin(20, rb >> 8);
  for (int32_t j = -half; j <= half; j++) {
    const int32_t hx = m.bx - ((m.uy * j) >> 2), hy = m.by + ((m.ux * j) >> 2), ax = (hx + m.ux * 2) >> 8, ay = (hy + m.uy * 2) >> 8, bx = (hx - m.ux) >> 8, by = (hy - m.uy) >> 8;
    if (ax >= 0 && ay >= 0 && ax < W && ay < H) { const uint32_t c = SAND[ay * W + ax]; if (c >> 24 > 200) m.hair[j + 20] = m.hair[j + 20] ? mix(m.hair[j + 20], c & 0xffffff, 70) : c & 0xffffff; }
    const uint32_t c = m.hair[j + 20], a = 70 + (hash(j, m.st) & 127);
    if (c && bx >= 0 && by >= 0 && bx < W && by < H && ((bx - m.cx) * (bx - m.cx) + (by - m.cy) * (by - m.cy)) * 256 < own) { const int32_t o = by * W + bx; if (SAND[o] >> 24 < a) SAND[o] = (a << 24) | mix(0, c, (int32_t)a); LAID[o] = 3; }
  }
}
// every LED between two circles round the middle of m that has no sand yet; step 2 looks at every other LED, and the rest the next tick
template <typename F>
static inline void around(const Mandala& m, int32_t ra, int32_t rb, int32_t step, F f) {
  const int32_t y0 = imax(0, m.cy - (rb >> 8) - 1), y1 = imin(H - 1, m.cy + (rb >> 8) + 1), out = rb + 128, inn = imax(0, (ra * 1024) / (1024 + star) - 128);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y - m.cy) * 256 + 128, a = out * out - dy * dy;
    if (a <= 0) continue;
    const int32_t xo = (isqrt(a) >> 8) + 1, b = inn * inn - dy * dy, xi = b > 0 ? isqrt(b) >> 8 : 0;
    const int32_t e = imin(W, m.cx + xo), g = m.cx - xi, h = m.cx + xi, odd = (y + now) & 1;
    for (int32_t k = 0; k < 2; k++) {  // left of the hole, and right of it
      int32_t x = imax(0, k ? h : m.cx - xo);
      const int32_t z = k ? e : imin(e, g);
      if (step > 1 && (x & 1) != odd) x++;
      for (; x < z; x += step) if (LAID[y * W + x] < 2) { polar((x - m.cx) * 256 + 128, dy); f(x, y, y * W + x); }
    }
  }
}
static void pour(const Mandala& m, int32_t i) {
  const bool last = i == m.nr - 1;
  around(m, m.r0[i], m.r1[i], m.k < 1024 ? 2 : 1, [&m, i, last](int32_t x, int32_t y, int32_t o) {
    if (PR >= m.r0[i] && (PR < m.r1[i] || (last && PR < m.rad + 128)) && when(m, i, PR, PT) < m.k) lay(m, x, y, o);
  });
}
static bool spare() {  // there are two brooms at most, so the table is never bare all over
  int32_t n = 0;
  for (int32_t j = 0; j < count; j++) { const Mandala& q = M[j]; if (q.ph > KEEP || q.ph == CHALK || (q.ph == POUR && q.t * 2 < q.len)) n++; }
  return n < (count > 3 ? 2 : 1);
}
static void clear(const Mandala& m) {  // whatever the strokes missed
  const int32_t R = (m.rad >> 8) + 2, x1 = imin(W, m.cx + R), y1 = imin(H, m.cy + R), p = now & 7;
  for (int32_t y = imax(0, m.cy - R); y < y1; y++) for (int32_t x = imax(0, m.cx - R) + ((p * 5 + y * 3) & 7); x < x1; x += 8) { const int32_t o = y * W + x; if (LAID[o] == 3 || (LAID[o] && within(m, x, y, R))) { LAID[o] = 3; SAND[o] = thin(SAND[o], 200); } }
}
static void follow(Mandala& m, int32_t gone) {  // which ring is being poured, and how far it has got
  int32_t i = m.ring;
  while (i < m.nr - 1 && gone >= m.at[i + 1]) i++;
  if (i > m.ring && ready) { m.k = 1024; pour(m, m.ring); }
  m.ring = i;
  m.k = clip(((gone - m.at[i]) >> 2) / imax(1, (m.at[i + 1] - m.at[i]) >> 12), 0, 1024);
}
static void turn(Mandala& m) {
  m.t++;
  if (m.ph == CHALK) {
    const int32_t k0 = m.k; m.k = ((m.rad + 256) * m.t) / m.len;
    around(m, k0, m.k, 1, [&m, k0](int32_t, int32_t, int32_t o) { if (PR >= k0 && PR < m.k) chalk(m, o); });
    if (m.t >= m.len) begin(m, POUR);
  } else if (m.ph == POUR) {
    follow(m, (m.at[m.nr] >> 6) / m.len * m.t * 64);
    if (m.t >= m.len) m.k = 1024;
    pour(m, m.ring);
    if (m.t >= m.len) begin(m, KEEP);
  } else if (m.ph == KEEP) { if (m.t >= (keepFor() * m.len) >> 8 && spare()) begin(m, SWEEP); }
  else if (m.ph == SWEEP) {
    if (m.lift) {  // through the air to where the next stroke begins
      const int32_t x = m.fx, y = m.fy, k = (10 - m.lift) * 25;
      broom(m, 0); m.lift--;
      const int32_t gx = m.bx, gy = m.by;
      broom(m, 40); aim(m, m.bx - gx, m.by - gy); m.bx = x + (((gx - x) * k) >> 8); m.by = y + (((gy - y) * k) >> 8); m.t = 0;
      if (!m.lift) broom(m, 0);
      return;
    }
    const int32_t x = m.bx, y = m.by;
    broom(m, (m.t * 1024) / m.len);
    const int32_t vx = m.bx - x, vy = m.by - y;
    aim(m, vx, vy); drag(m, vx, vy);
    m.load = (m.t * 256) / m.len;
    if (m.t >= m.len) { m.heap = ((m.st + 1) * 256) / m.strokes; m.load = 0; if (m.st + 1 < m.strokes) stroke(m); else begin(m, PUSH); }
  } else if (m.ph == PUSH) {  // and off the side of the table
    const int32_t hr = heapR(m, 256), cx = m.cx * 256, cy = m.cy * 256, x0 = cx - m.out * (hr + 300);
    if (m.lift) {
      const int32_t k = (13 - m.lift) * 20;
      m.lift--; m.bx = m.fx + (((x0 - m.fx) * k) >> 8); m.by = m.fy + (((cy - m.fy) * k) >> 8); m.t = 0; aim(m, m.out * 256, 0);
      if (!m.lift) { m.bx = x0; m.by = cy; }
      return;
    }
    const int32_t e = (m.t * m.t * 256) / (m.len * m.len), far = m.rad + hr * 2 + 900, x = m.bx;
    m.bx = x0 + ((m.out * far) >> 8) * e;
    drag(m, clip(m.bx - x, -900, 900), 0); m.hx = m.bx + m.out * (hr + 300);
    clear(m);
    if (m.t >= m.len) begin(m, REST);
  } else { clear(m); if (m.t >= m.len) begin(m, CHALK); }
}
static void table(int32_t n) {
  count = n; memset(LAID, 0, N); again = 16; ready = false;  // what lies there gives way to it an LED at a time
  for (int32_t i = 0; i < NC; i++) M[i].pal = -1;
  for (int32_t i = 0; i < n; i++) {
    Mandala& m = M[i];
    m.bx = m.by = 0; m.heap = 0; m.lift = 0;
    begin(m, CHALK); begin(m, POUR);
    if (i == 0) { begin(m, KEEP); m.t = ((keepFor() * m.len) >> 8) - 46; }
    else { m.t = (m.len * (((i * 158 + 200) & 255) + 20)) / 290; follow(m, (m.at[m.nr] >> 6) / m.len * m.t * 64); }
  }
  ready = true;
}
static void tick() {
  now = (now + 1) & 0xffffff;
  if (again) {  // the knobs have moved: every LED is drawn again, a sixteenth of them a tick
    again--;
    const int32_t p = again & 15;
    for (int32_t y = 0; y < H; y++) for (int32_t x = (p * 5 + y * 7) & 15; x < W; x += 16) redo(x, y);
  }
  for (int32_t y = 0, p = now & 15; y < H; y++) for (int32_t x = (p * 5 + y * 7) & 15; x < W; x += 16) { const int32_t o = y * W + x; if (LAID[o] == 3 && SAND[o] >> 24 < 150) SAND[o] = thin(SAND[o], 240); }  // a dusting blows away
  for (int32_t i = 0; i < count; i++) turn(M[i]);
}
static int32_t kn(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f + 0.5f), lo, hi); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &petalK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &circlesK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &broomK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &handsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!SAND) return;
  const int32_t p1 = kn(petalK, -256, 256), q1 = 96 + ((p1 * (p1 < 0 ? 352 : 160)) >> 8), n = (kn(circlesK, 256, 1280) + 128) >> 8, h = HANDS[((kn(handsK, -256, 256) + 256) * 7 + 256) >> 9];
  k3 = kn(broomK, -256, 256);
  if (!count) { rs = esp_random() | 1u; k1 = q1; hands = h; star = starred(); table(n); }
  if (h != hands) { hands = h; for (int32_t i = 0; i < count; i++) fit(M[i]); again = 16; }
  if (q1 != k1) { k1 = q1; again = 16; }
  star = starred();
  if (n != count) table(n);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) { acc -= TICK; tick(); }
}

// ---- drawing --------------------------------------------------------------------------------------------------------------
constexpr uint32_t FULL = 0xff000000u;
// a round spot over the picture, all Q8
static void dot(int32_t x, int32_t y, int32_t r, uint32_t c) {
  const int32_t x0 = imax(0, (x - r - 128) >> 8), x1 = imin(W - 1, (x + r + 128) >> 8), y0 = imax(0, (y - r - 128) >> 8), y1 = imin(H - 1, (y + r + 128) >> 8);
  for (int32_t j = y0; j <= y1; j++) for (int32_t i = x0; i <= x1; i++) {
    const int32_t dx = iabs(i * 256 + 128 - x), dy = iabs(j * 256 + 128 - y), a = clip(r + 128 - imax(dx, dy) - ((imin(dx, dy) * 3) >> 3), 0, 256);
    if (a) FB[j * W + i] = mixa(FB[j * W + i], c, a);
  }
}
static void pile(const Mandala& m, int32_t x, int32_t y, int32_t r) {  // a heap of everything that was swept
  if (r < 200) return;
  const int32_t x0 = imax(0, (x - r - 128) >> 8), x1 = imin(W - 1, (x + r + 128) >> 8), y0 = imax(0, (y - r - 128) >> 8), y1 = imin(H - 1, (y + r + 128) >> 8), iv = 65536 / r, xi = x >> 8, yi = y >> 8;
  const int32_t inn = (r - 128) * (r - 128), out = (r + 128) * (r + 128);
  for (int32_t j = y0; j <= y1; j++) for (int32_t i = x0; i <= x1; i++) {
    const int32_t dx = i * 256 + 128 - x, dy = j * 256 + 128 - y, d = dx * dx + dy * dy;
    if (d >= out) continue;
    const uint32_t g = hash(i - xi, j - yi), c = scale(mix(m.grain[g & 31], m.grain[(g >> 5) & 31], 70), 250 - (((dx + dy) * iv) >> 9)) | FULL;
    FB[j * W + i] = d <= inn ? c : mixa(FB[j * W + i], c, clip(r + 128 - isqrt(d), 0, 256));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!SAND) { PFCanvas::present(); return; }
  memcpy(FB, SAND, N * 4);
  for (int32_t i = 0; i < count; i++) {
    const Mandala& m = M[i];
    if (m.ph == POUR) {
      const int32_t q = m.ring, w = m.way[q], k = m.k, r0 = m.r0[q], h = m.r1[q] - r0, zig = (m.t * 41) & 1023, z = zig < 512 ? zig * 2 : 2047 - zig * 2;
      const bool one = hands > 8 || w;
      const int32_t r = w == 2 ? r0 + ((h * k) >> 10) : r0 + ((h * z) >> 10), lng = m.rad < 5700 || hands > 10 ? 4 : 7;
      const int32_t u = w == 2 ? (z - 512) * 3 : one ? k * 4 - 2048 : k * 2;  // from the middle of what one hand pours
      for (int32_t j = 0; j < hands; j++) for (int32_t g = one ? 1 : -1; g < 2; g += 2) {
        const int32_t a0 = (j * 4096 + u * g) / hands, a = a0 - 1024, rt = (r * 1024) / (1024 + pull(a0)), c = cs(a), v = sn(a);
        for (int32_t e = lng; e >= 0; e--) { const int32_t d = rt + e * 256; dot(m.cx * 256 + ((c * d) >> 10), m.cy * 256 + ((v * d) >> 10), 110 + e * 18, e ? mix(0xfff0c8, 0xb06428, e * 32) | FULL : 0xffffffffu); }
      }
    }
    if (m.ph == SWEEP || m.ph == PUSH) {
      pile(m, m.hx, m.hy, heapR(m, m.heap));
      if (m.load) pile(m, m.bx + m.ux * 2, m.by + m.uy * 2, heapR(m, (m.load * 90) >> 8));
      const int32_t L = (brush(m) * 3) / 4, n = (L >> 8) + 1;
      for (int32_t e = 2; e < 9; e++) dot(m.bx - m.ux * e, m.by - m.uy * e, 200, 0xffa0281eu);
      for (int32_t e = -n; e <= n; e++) { const int32_t d = (L * e) / n; dot(m.bx - ((m.uy * d) >> 8), m.by + ((m.ux * d) >> 8), 330, iabs(e) & 1 ? 0xffffe6b4u : 0xffe6be82u); }
    }
  }
  // one lamp hangs over the table, and swings
  const int32_t lx = 8192 + ((sn(now * 3) * 3600) >> 10), ly = 16384 + ((sn(now * 2 + 900) * 9000) >> 10);
  int32_t LX[W];
  for (int32_t x = 0; x < W; x++) { const int32_t dx = (x * 256 - lx) >> 6; LX[x] = (dx * dx) >> 3; }
  const uint32_t* p = FB;
  for (int32_t y = 0; y < H; y++) {
    const int32_t dy = (y * 256 - ly) >> 6, far = 34304 - ((dy * dy) >> 4);
    for (int32_t x = 0; x < W; x++) {
      uint32_t c = *p++;
      const uint32_t z = 255 - (c >> 24), l = (uint32_t)clip((far - LX[x]) >> 7, 150, 256);
      if (z) c += (((0x16002cu * z) >> 8) & 0xff00ff) | (((0x1200u * z) >> 8) & 0xff00);
      const uint32_t rb = (c & 0xff00ff) * l, g = (c & 0xff00) * l;
      PFCanvas::setPixel(x, y, (uint8_t)(rb >> 24), (uint8_t)(g >> 16), (uint8_t)(rb >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace MadeToBeSwept
