// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Half-Light
// Author:  patternflow-lab
// Lineage: original, pattern round 686; coloured shadows from two lamps, turned inside out, of a band whose sway, depth and twist are three damped wave equations along its length; each edge is as soft as that edge of the band is far from the wall
// Twin:    incoming/pattern-study/patterns/half-light.js (the JavaScript is the source of truth)
//
// The device's copy of Half-Light, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, five a second, moves 144 nodes of band in
// sway, depth and twist, five multiplies a node, and fifteen breaths of air push
// some 80 nodes each. A frame draws the band between two ticks and finds its two
// edges for each lamp on each of 130 rows: twelve multiplies for the curve, a
// square root in thirteen steps and two divisions. A row then takes eight divisions
// for how soft its edges are and how its light leans and folds, and an LED on an
// edge one multiply and a table. An LED no light reaches is skipped. The others take
// a table for the folds, then six multiplies and a table for the colour, for each
// lamp. On a lit wall every LED does. setup() builds the tables and runs the band
// for its first 140 seconds. No libm, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HalfLight {
const char* NAME = "Half-Light";
const char* const KNOB_LABELS[4] = {"Split", "Bends", "Twist", "Away"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t N = 144, MID = 72;               // the band, in nodes, and the one at the middle of the panel
constexpr int32_t TICK = 200000;                   // microseconds; the frames between two ticks are drawn between them
constexpr int32_t FULL = 180000;                   // as far as a node may go, 1024 to an LED; it comes nowhere near
constexpr int32_t RUB = 9000;                      // how the band's own stuff wears its kinks out, Q16
constexpr int32_t LEVEL = 235, SLANT = -27;         // how bright the band is where the light comes through, and how much more on its near side
constexpr int32_t WARM = 75, COOL = -130;            // where both lamps come through, the warm one burns up and the cool one steps back, Q8
constexpr int32_t PLEAT = 18841, SHEEN = 105, TWINE = 40;  // soft folds run along the band: how much of FOLD lies across it, 16384 to all, how bright they are, and how fast they wander across it
constexpr int32_t SWAP = 3200000;                  // microseconds a tap takes to turn the picture inside out
constexpr int32_t NG = 5;                          // breaths of air at once, for each of sway, depth and twist
constexpr int32_t BROAD = 3400, THICK = 860;       // the band is flat but not thin: half its breadth and half its thickness, Q8
constexpr int32_t FREE = 4608, REST = 3584;        // how far aside a lamp may throw the band before it is held back, and how much further it can go at all, Q8
static const uint32_t LAMP_A[4] = {0x000000, 0x80203c, 0xf88068, 0xffd290};
static const uint32_t LAMP_B[4] = {0x000000, 0x0c3e4c, 0x1c889c, 0xa4ecdc};
static const uint32_t DEEP[4] = {0x000000, 0x3a0c26, 0x701e4c, 0x701e4c};
static const int32_t PUSH[3] = {1536, 1664, 2048};  // how strong the air is on sway, depth and twist, in 64ths of a node's unit
// e to the minus z squared, z in sixteenths, Q14
static const int16_t BELL[67] = {16384, 16320, 16130, 15818, 15391, 14860, 14235, 13530, 12760, 11940, 11086, 10213, 9335, 8467, 7619, 6803, 6027, 5298, 4621, 3999, 3434, 2926, 2474, 2075, 1727, 1426, 1168, 950, 766, 613, 487, 384, 300, 233, 179, 137, 104, 78, 58, 43, 32, 23, 17, 12, 9, 6, 4, 3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};

struct Breath {
  int32_t n, d, at, r, a;
};

float splitK = 0.0f, bendsK = 2.0f, twistK = 0.0f, awayK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];                           // Q14, Bhaskara's rational sine
static int16_t FOLD[1024];                          // Q14, one broad fold and the narrower ones beside it, by 1024ths across
static int16_t B0[128], B1[128], B2[128], B3[128];  // a smooth curve through four neighbours, by how far past the second one, in 128ths; the four weights add to 1024
static int16_t EASE[257];                           // light coming back past an edge, Q8
static int16_t ROOT[257];                           // how much longer a leaning edge is along its row, Q8, by its slope in 16ths
static int16_t HOLD[N];                             // how hard the air holds the band, Q16
static uint32_t TA[384], TB[384], TE[384];          // the two lamps and the dark where both are hidden, ten bits a channel
static int32_t node[3][2][N];                       // sway, depth and twist, now and a tick ago
static int32_t now;                                 // which of the two is now
static int32_t V[3][N];                             // the band as it is drawn
static int32_t E[4][H + 2], Z[4][H + 2];            // the two edges for each lamp, and how far from the wall each is
static int32_t F[2][H + 2];                         // where the folds stand on every row, 1024ths of a turn
static int32_t AX[2][W], EX[W], C[2][W], S[2][W];
static Breath G[3][NG];
static uint32_t rs, ph[2];
static int32_t acc, spin, lead, coil, lit, wall, k1, k2, k3, k4;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
// the sine of an angle in 65536ths of a turn
static int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
// the bell at z in Q12
static int32_t bell(int32_t z) {
  if (z >= 16384) return 0;
  return BELL[z >> 8] + (((BELL[(z >> 8) + 1] - BELL[z >> 8]) * (z & 255)) >> 8);
}
static int32_t pool(int32_t d, int32_t r) { return bell(imin(16384, mag(d) * 4096 / r)) >> 6; }  // Q8
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 4096; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}
// a lamp or the dark at 0 to 383, ten bits a channel, so that three add without a carry
static uint32_t pot(const uint32_t* P, int32_t l) {
  const int32_t k = l >> 7, f = l - 128 * k;
  uint32_t c = 0;
  for (int32_t i = 16; i >= 0; i -= 8) {
    const int32_t a = (P[k] >> i) & 255, b = (P[k + 1] >> i) & 255;
    c = c << 10 | (uint32_t)(a + (b - a) * f / 128);
  }
  return c;
}

static void breath(Breath& g, int32_t f) {
  g.n = 0;
  g.d = 110 + rnd(130);
  g.at = rnd(N * 256);
  g.r = 3600 + rnd(2800);
  g.a = (PUSH[f] * (160 + rnd(160))) >> 8;
  if (rnd(2)) g.a = -g.a;
}
static void push(int32_t* o, int32_t at, int32_t r, int32_t a) {
  const int32_t i0 = imax(1, (at - 3 * r) >> 8), i1 = imin(N - 2, (at + 3 * r) >> 8);
  for (int32_t i = i0; i <= i1; i++) o[i] = clip(o[i] + ((a * bell(imin(16384, mag(i * 256 - at) * 4096 / r)) + 524288) >> 20), -FULL, FULL);
}
static void step() {
  spin = (spin + 71) & 65535;   // the whole band turns to one side and back in three minutes
  lead = (lead + 57) & 65535;   // and the lamps swing about each other once in four
  coil = (coil + 151) & 65535;  // it hangs in a loose coil, which goes round once in a minute and a half
  ph[0] += 3900000u;
  ph[1] += 2700000u;
  for (int32_t f = 0; f < 3; f++) {
    const int32_t* h = node[f][now];
    int32_t* o = node[f][now ^ 1];
    // each node goes on as it went, pulled by its neighbours, held by the air, and rubbed by the band's own stuff
    int32_t wl = h[0] - o[0], w = h[1] - o[1];
    for (int32_t i = 1; i < N - 1; i++) {
      const int32_t v = h[i], wr = h[i + 1] - o[i + 1];
      o[i] = clip(v + w + ((2100 * (h[i - 1] + h[i + 1] - 2 * v) + RUB * (wl + wr - 2 * w) - w * HOLD[i] - v * 75 + 32768) >> 16), -FULL, FULL);
      wl = w;
      w = wr;
    }
    o[0] = o[1];
    o[N - 1] = o[N - 2];
    for (int32_t i = 0; i < NG; i++) {
      Breath& g = G[f][i];
      if (g.n >= g.d) breath(g, f);
      g.n++;
      push(o, g.at, g.r, (sin16(g.n * 65536 / g.d) * g.a) >> 14);
    }
  }
  now ^= 1;
}

static void turned() {
  k1 = clip(PFMath::ifloor(splitK * 256.0f), -256, 256);
  k2 = clip(PFMath::ifloor(bendsK * 256.0f), 0, 1024);
  k3 = clip(PFMath::ifloor(twistK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(awayK * 256.0f), -256, 256);
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 1024; i++) FOLD[i] = (int16_t)((150 * SIN[i] + 110 * SIN[(2 * i + 180) & 1023] + 25 * SIN[(3 * i + 420) & 1023]) >> 8);
  for (int32_t i = 0; i < 128; i++) {
    const int32_t j = 128 - i;
    B0[i] = (int16_t)((j * j * j + 6144) / 12288);
    B3[i] = (int16_t)((i * i * i + 6144) / 12288);
    B1[i] = (int16_t)((8388608 - 768 * i * i + 3 * i * i * i + 6144) / 12288);
    B2[i] = (int16_t)(1024 - B0[i] - B1[i] - B3[i]);
  }
  int32_t r = 256;
  for (int32_t i = 0; i <= 256; i++) {
    EASE[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
    while (r * r < 65536 + i * i * 256) r++;
    ROOT[i] = (int16_t)r;
  }
  for (int32_t i = 0; i < N; i++) HOLD[i] = (int16_t)(700 + imax(0, 14 - imin(i, N - 1 - i)) * 900);  // harder near the ends, so that nothing comes back
  for (int32_t i = 0; i < 384; i++) {
    TA[i] = pot(LAMP_A, i);
    TB[i] = pot(LAMP_B, i);
    TE[i] = pot(DEEP, i);
  }
  memset(node, 0, sizeof(node));
  now = acc = lit = wall = 0;
  turned();
  rs = esp_random();
  if (!rs) rs = 1;
  spin = rnd(65536);
  lead = 0;
  coil = rnd(65536);
  ph[0] = (uint32_t)rnd(65536) << 16;
  ph[1] = (uint32_t)rnd(65536) << 16;
  for (int32_t f = 0; f < 3; f++)
    for (int32_t i = 0; i < NG; i++) {
      breath(G[f][i], f);
      G[f][i].n = rnd(G[f][i].d);
    }
  for (int32_t i = 0; i < 700; i++) step();
  lead = 65536 - 16384 + rnd(6000);  // it opens with the warm lamp above and to the left
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &splitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bendsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &awayK, -1.0f, 1.0f, 2.0f / 48.0f);
  turned();
  // A tap trades light and shadow: from the middle outwards the band lets the lamps through and the wall goes dark, or back again.
  if (input.btnPressed[0]) lit = SWAP - lit;
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  wall = wall < lit ? imin(lit, wall + us) : imax(lit, wall - us);
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    step();
  }
}

static inline int32_t curve(const int32_t* v, int32_t q) { return (B0[q] * v[-1] + B1[q] * v[0] + B2[q] * v[1] + B3[q] * v[2]) >> 10; }

// where lamp l puts the two edges of the band on every row, and how far from the wall each edge is
static void edges(int32_t l, int32_t tx, int32_t ty, int32_t per, int32_t turn, int32_t face, int32_t back) {
  int32_t *E1 = E[2 * l], *E2 = E[2 * l + 1], *Z1 = Z[2 * l], *Z2 = Z[2 * l + 1];
  for (int32_t y = 0; y < H + 2; y++) {
    const int32_t u = (MID << 16) + (((y - 65) * 256 - ty) >> 4) * (per >> 4), i = u >> 16, q = (u >> 9) & 127;
    const int32_t z = back + ((curve(V[1] + i, q) * back) >> 13), a = face + curve(V[2] + i, q) + ((((u >> 8) - MID * 256) * turn) >> 8);
    const int32_t c = sin16(a + 16384), d = sin16(a);
    // the band cut across is an oval; what it hides from the lamp ends where the lamp's light grazes it
    const int32_t p = (BROAD * (c + ((d * tx) >> 8))) >> 14, r = (THICK * (((c * tx) >> 8) - d)) >> 14, half = imax(1, root(p * p + r * r));
    const int32_t lean = (((BROAD * d) >> 14) * p + ((THICK * c) >> 14) * r) / half, sway = curve(V[0] + i, q) + ((tx * z) >> 8), o = mag(sway) - FREE;
    const int32_t aside = o > 0 ? FREE + o * REST / (o + REST) : mag(sway), x = 32 * 256 + (sway < 0 ? -aside : aside);
    F[l][y] = ((u * TWINE) >> 16) + (coil >> 6);
    E1[y] = x - half;
    E2[y] = x + half;
    Z1[y] = imax(0, z - lean);
    Z2[y] = imax(0, z + lean);
  }
}

// how much of lamp l every LED of row y gets past the band, and how bright the band is there when it is the light
static void shade(int32_t l, int32_t y, int32_t& from, int32_t& to) {
  int32_t *D = C[l], *T = S[l], end[2], lo = W;
  for (int32_t x = 0; x < W; x++) D[x] = 256;
  for (int32_t k = 0; k < 2; k++) {
    // the shadow begins at its left edge and ends at its right one, each over its own softness
    const int32_t *P = E[2 * l + k], p = P[y + 1], lean = imin(256, mag(P[y + 2] - P[y]) >> 5);
    const int32_t soft = ((180 + ((Z[2 * l + k][y + 1] * 34) >> 8)) * ROOT[lean]) >> 8, inv = 8388608 / soft;  // Q16, 128 to a softness
    const int32_t x0 = imax(0, (p - soft) >> 8), x1 = clip(((p + soft) >> 8) + 1, 0, W);
    for (int32_t x = x0; x < x1; x++) {
      const int32_t a = EASE[clip(128 + (((x * 256 + 128 - p) * inv) >> 16), 0, 256)];
      D[x] += k ? a : -a;
    }
    end[k] = x1;
    lo = imin(lo, x0);
  }
  for (int32_t x = end[0]; x < end[1]; x++) D[x] -= 256;
  for (int32_t x = end[1]; x < end[0]; x++) D[x] += 256;
  const int32_t hi = imax(end[0], end[1]);
  from = imin(from, lo);
  to = imax(to, hi);
  // where the band lets the light through, the side of it nearer the wall, which is the sharp one, is the brighter
  const int32_t e1 = E[2 * l][y + 1], e2 = E[2 * l + 1][y + 1], z1 = Z[2 * l][y + 1], z2 = Z[2 * l + 1][y + 1];
  const int32_t wide = imax(16, (e2 - e1) >> 4), deep = clip(((wide - 90) * SHEEN) >> 8, 0, SHEEN);
  const int32_t g = clip(z2 - z1, -4600, 4600) * SLANT / wide, t = PLEAT / wide;  // Q8 of a 256th and Q4 of a 1024th of a turn, to a 16th of an LED
  int32_t v = LEVEL * 256 + ((128 - ((e1 + e2) >> 1)) >> 4) * g + 16 * g * lo, f = ((128 - e1) >> 4) * t + F[l][y + 1] * 16 + 16 * t * lo;
  for (int32_t x = lo; x < hi; x++, v += 16 * g, f += 16 * t) T[x] = clip((v >> 8) + ((FOLD[(f >> 4) & 1023] * deep) >> 14), 50, 384);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t f = acc * 32 / TICK, e = 32 - f;
  // the band between two ticks: sway and depth in 256ths of an LED, held softly inside the panel, and twist in 65536ths of a turn
  for (int32_t k = 0; k < 3; k++) {
    const int32_t *h = node[k][now], *o = node[k][now ^ 1], m = k == 0 ? 34 * 256 : 26 * 256;
    for (int32_t i = 0; i < N; i++) {
      int32_t a = (o[i] * e + h[i] * f) >> 7;
      if (k < 2) a += (sin16(coil + i * 1250 + k * 16384) * (k ? 1700 : 6400)) >> 14;
      V[k][i] = a;
    }
    if (k == 2) break;
    // the bends come out wide, and three quarters of what carries the whole band to one side is taken away
    int32_t c = 0;
    if (!k)
      for (int32_t i = MID - 24; i < MID + 24; i++) c += V[0][i];
    c >>= 6;
    for (int32_t i = 0; i < N; i++) {
      const int32_t a = k ? V[k][i] : ((V[k][i] - c) * 3) >> 1;
      V[k][i] = a * m / (mag(a) + m);
    }
  }
  const int32_t per = 9000 + k2 * 18 + ((k2 * k2) >> 6);                                          // nodes to an LED, Q16
  const int32_t slack = k3 + 256, turn = 40 + ((slack * slack) >> 7) + (k3 > 0 ? k3 * 3 : 0);     // how far it turns from one node to the next
  const int32_t face = (((sin16(spin) * imin(256, slack)) >> 8) * 5) >> 2;                        // and which way its middle faces
  const int32_t back = 18 * 256 + k4 * 14 + (k4 > 0 ? k4 * 6 : 0);                                // how far the band hangs from the wall
  // how far a lamp throws, across and down, Q8 to an LED of depth: the lamps are opposite each other
  const int32_t cast = 205 + ((k1 * 190) >> 8), tip = 16384 + ((sin16(lead) * 9000) >> 14);
  const int32_t over = (sin16(tip + 16384) * cast) >> 14, down = (sin16(tip) * cast * 3) >> 15, fall = imin(7168, (down * back) >> 8);
  edges(0, over, fall, per, turn, face, back);
  edges(1, -over, -fall, per, turn, face, back);
  // the two pools of light on the wall
  const int32_t ox = (sin16(tip + 16384) * 18) >> 14, oy = (sin16(tip) * 30) >> 14;
  const int32_t px = 32 + ((sin16((int32_t)(ph[0] >> 16)) * 9) >> 14), py = 64 + ((sin16((int32_t)(ph[1] >> 16)) * 18) >> 14);
  for (int32_t x = 0; x < W; x++) {
    AX[0][x] = pool(x - px + ox, 42);
    AX[1][x] = pool(x - px - ox, 44);
    EX[x] = pool(x - 32, 60);
  }
  const int32_t *a = AX[0], *b = AX[1], *ca = C[0], *cb = C[1], *sa = S[0], *sb = S[1];
  for (int32_t y = 0; y < H; y++) {
    // how far this row has gone from light in the dark (0) to shadow on a lit wall (256): the middle first
    const int32_t m = EASE[clip(wall / 6250 - mag(y - 64) * 4, 0, 256)], dim = 165 + ((m * 91) >> 8);  // in the dark the light runs further along the band
    const int32_t ya = 256 - (((256 - pool(y - py + oy, 70)) * dim) >> 8), yb = 256 - (((256 - pool(y - py - oy, 80)) * dim) >> 8), ye = (pool(y - 64, 100) * m) >> 8;
    int32_t from = W, to = 0;  // the LEDs of this row the band has a part in; on a lit wall they all count
    shade(0, y, from, to);
    shade(1, y, from, to);
    if (m) from = 0, to = W;
    if (!m) {
      // in the dark an LED off the band stays black, and most of the others meet one lamp only
      for (int32_t x = from; x < to; x++) {
        const int32_t ha = 256 - clip(ca[x], 0, 256), hb = 256 - clip(cb[x], 0, 256);
        if (!(ha | hb)) continue;
        int32_t wa = (ha * sa[x]) >> 8, wb = (hb * sb[x]) >> 8;
        if (ha && hb) {
          const int32_t hot = (ha * hb) >> 8;
          wa = (wa * (256 + ((hot * WARM) >> 8))) >> 8;
          wb = (wb * (256 + ((hot * COOL) >> 8))) >> 8;
        }
        uint32_t c = 0;
        if (wa) c = TA[imin(383, (((a[x] * ya) >> 8) * wa) >> 8)];
        if (wb) c += TB[imin(383, (((b[x] * yb) >> 8) * wb) >> 8)];
        if (c) PFCanvas::setPixel(x, y, imin(255, c >> 20), imin(255, (c >> 10) & 1023), imin(255, c & 1023));
      }
      continue;
    }
    for (int32_t x = from; x < to; x++) {
      const int32_t ha = 256 - clip(ca[x], 0, 256), hb = 256 - clip(cb[x], 0, 256);  // how much of each lamp the band meets
      if (!m && !(ha | hb)) continue;
      const int32_t ga = (ha * sa[x]) >> 8, gb = (hb * sb[x]) >> 8, va = ga + (((256 - ha - ga) * m) >> 8), vb = gb + (((256 - hb - gb) * m) >> 8);
      const int32_t hot = (((ha * hb) >> 8) * (256 - m)) >> 8, wa = (va * (256 + ((hot * WARM) >> 8))) >> 8, wb = (vb * (256 + ((hot * COOL) >> 8))) >> 8;
      uint32_t c = TA[imin(383, (((a[x] * ya) >> 8) * wa) >> 8)] + TB[imin(383, (((b[x] * yb) >> 8) * wb) >> 8)];
      if (m && ha && hb) c += TE[imin(383, (((EX[x] * ye) >> 8) * ((ha * hb) >> 8)) >> 8)];
      if (c) PFCanvas::setPixel(x, y, imin(255, c >> 20), imin(255, (c >> 10) & 1023), imin(255, c & 1023));
    }
  }
  PFCanvas::present();
}
}  // namespace HalfLight
