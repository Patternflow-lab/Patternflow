// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Headlong
// Author:  patternflow-lab
// Lineage: original, pattern round 694; particles carried by a flow along the contours of a warped phase field and pulled to tracks beside its bands, drawn as streaks in a buffer that fades
// Twin:    incoming/pattern-study/patterns/headlong.js (the JavaScript is the source of truth)
//
// The device's copy of Headlong, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, works out a quarter of the
// 17 x 33 nodes the water is known at: a phase made of three waves and one
// tilt, its slope, one reciprocal and some thirty multiplies, with a root more
// inside the whirlpool. Turning Law or Corner works out all of them at once.
// Then each head, 150 at the opening and 480 at most, reads six numbers between
// four nodes every other tick, moves every tick, and presses its spot into the
// buffer once or twice on the way, 3 x 3 LEDs at the opening and 11 x 11 for the
// eleven comets. The buffer is one byte an LED, six bits of level and one of
// colour, and it fades by the same amount everywhere, four LEDs in one word.
// draw() is a table lookup an LED, and the dark ones are not drawn. The first
// update() draws the seed and runs two and a half seconds, since where the heads
// stand depends on the knobs. PFMem gives 8 KB for the buffer. No libm, and
// nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Headlong {
const char* NAME = "Headlong";
const char* const KNOB_LABELS[4] = {"Law", "Tail", "Corner", "Many"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t GW = 17, GH = 33, NODES = GW * GH;  // the current is worked out every fourth LED and read between
constexpr int32_t MAXN = 480;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t PACE = 280;    // how fast the water runs, 256ths of an LED a tick
constexpr int32_t PULL = 150;    // how hard a head is drawn to its own track
constexpr int32_t LANE = 1640;   // the tilt of the bands: 65536ths of a turn an LED, two bands to a turn
constexpr int32_t EDDY = 32768;  // how deep the eddies cut, 65536ths of a turn
static const int32_t RATE[10] = {330000, 1900000, 4300000, -5100000, 3700000, 1500000, 1130000, 2600000, 2100000, -3300000};
static const uint32_t TEAL[5] = {0x000000, 0x04282a, 0x0e6264, 0x3cb0a4, 0xc0f0e0};
static const uint32_t COPPER[5] = {0x000000, 0x301408, 0x90482a, 0xf09a68, 0xffdcc0};

float lawK = 0.0f, tailK = 2.0f, cornerK = 0.0f, manyK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];           // Q14, Bhaskara's rational sine
static int32_t RCP[1024];           // one over n, Q16
static int32_t LOG_[200];           // how far a spiral has wound by each LED out from its middle, 65536ths of a turn
static uint32_t COL[128];           // what a level of light looks like, 64 of them in each colour
static int16_t OX[NODES], OY[NODES];  // the way out from the middle of the panel at each node, Q8
// At each node: the way the water runs, the pull to the middle of the band, the pull a quarter turn on, and which band it is.
struct Node {
  int16_t vx, vy, sx, sy, tx, ty, band;
};
static Node G[NODES];
// The heads: place in Q8 LEDs, ticks to live, own speed and track, how it moves, and which way it goes on the wires.
struct Head {
  int32_t x, y;
  int16_t life, spd, vx, vy;
  int8_t track, dir;
};
static Head P[MAXN];
static int8_t left_[MAXN];           // how many of a rank are still going
static uint8_t STAMP[16 * 121];
static uint32_t* B = nullptr;        // each LED's level, 0..63, and 64 for copper, four LEDs to a word
static uint32_t ph[10], rs = 1;
static int32_t half_ = 0, size_ = -1, acc = 0, fade_ = 0, tick_ = 0, burst = 0, n_ = 0, T = 0, M = 1, gap_ = 0, step_ = 512;
static int32_t k1 = 0, k2 = 512, k3 = 0;
static bool all_ = true, started = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
// the sine and cosine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cos16(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }
// the root of n, bit by bit
static int32_t root(int32_t n) {
  int32_t r = 0;
  for (int32_t b = 32768; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= n) r += b;
  return r;
}
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}

// The water. The currents are the bands of a phase, stripes bent by three waves, and the swarm runs along the bands: down the slope
// of the phase it is pulled, across the slope it runs. Law straightens the stripes or winds them into a spiral, and Corner cuts eddies
// into the same phase, so the same currents close up into rings. One row in four is worked out each tick.
static void lay(int32_t from) {
  int32_t p[10];
  for (int32_t i = 0; i < 10; i++) p[i] = (int32_t)(ph[i] >> 16);
  const int32_t lanes = k1 < 0 ? -k1 : 0, free_ = 256 - lanes, reach = k1 > 0 ? 128 + ((k1 * 100) >> 4) : 0, e = k3 > 0 ? k3 : 0;
  const int32_t lean = (((sin16(p[0]) * 12500 + sin16(p[1]) * 5500) >> 14) * free_) >> 8, g0 = LANE - ((LANE * e) >> 9), g1 = g0 + (((2048 - g0) * lanes) >> 8);
  const int32_t bx = (cos16(lean) * g1) >> 14, by = (sin16(lean) * g1) >> 14;
  const int32_t a0 = (11000 * free_) >> 8, a1 = (9000 * free_) >> 8, cut = (EDDY * e) >> 8, slope = (((cut * 6434) >> 10) * 1280) >> 16;
  const int32_t cx = 512 + ((sin16(p[5]) * 110) >> 14), cy = 1024 + ((sin16(p[6]) * 260) >> 14), spin = p[7];  // the middle of the whirlpool, Q4
  const int32_t hold = imin(256, burst * 4), blast = 200 + burst * 6;
  for (int32_t j = from; j < GH; j += 4) {
    const int32_t y = j * 4;
    for (int32_t i = 0, c = j * GW; i < GW; i++, c++) {
      const int32_t x = i * 4;
      int32_t eq = 0, ex = 0, ey = 0;
      if (e) {
        const int32_t X = x * 1280 + p[8] + ((sin16(y * 500 + p[9]) * 8000) >> 14), Y = y * 1100 + p[9] + ((sin16(x * 700 + p[3]) * 7000) >> 14);
        const int32_t sX = sin16(X) >> 6, sY = sin16(Y) >> 6;
        eq = (((sX * sY) >> 8) * cut) >> 8;
        ex = ((((cos16(X) >> 6) * sY) >> 8) * slope) >> 8;
        ey = (((sX * (cos16(Y) >> 6)) >> 8) * slope) >> 8;
      }
      int32_t vx = 0, vy = 0, sx = 0, sy = 0, tx = 0, ty = 0, band = 0;
      const int32_t dx = x * 16 - cx, dy = y * 16 - cy, r = reach ? root(dx * dx + dy * dy) + 1 : 0, whirl = reach ? clip((reach - r) * 2, 0, 256) : 0;
      for (int32_t part = 0; part < 2; part++) {
        const int32_t w = part ? whirl : 256 - whirl;
        if (!w) continue;
        int32_t cq, sq, gx, gy, way = 256;
        if (!part) {
          int32_t q = (x - 32) * bx + (y - 64) * by + 192 * lanes + eq;
          const int32_t q0 = x * 620 + y * 540 + p[2], q1 = -x * 760 + y * 420 + p[3], q2 = x * 260 - y * 900 + p[4];
          q += ((sin16(q0) * a0) >> 14) + ((sin16(q1) * a1) >> 14) + ((sin16(q2) * a1) >> 14);
          const int32_t d0 = (((cos16(q0) * a0) >> 14) * 6434) >> 10, d1 = (((cos16(q1) * a1) >> 14) * 6434) >> 10, d2 = (((cos16(q2) * a1) >> 14) * 6434) >> 10;
          gx = bx + ex + ((d0 * 620 - d1 * 760 + d2 * 260) >> 16);
          gy = by + ey + ((d0 * 540 + d1 * 420 - d2 * 900) >> 16);
          cq = cos16(q), sq = sin16(q);
          if (lanes > 40) way = clip(cq >> 4, -360, 360);  // every other current runs the other way
        } else {
          // two turns of phase round the middle and a logarithm outward make four arms
          const int32_t ir = RCP[imin(1023, r >> 2)], ux = clip((dx * ir) >> 10, -256, 256), uy = clip((dy * ir) >> 10, -256, 256);
          const int32_t c2 = (ux * ux - uy * uy) >> 8, s2 = (2 * ux * uy) >> 8, a = LOG_[imin(199, r >> 4)] + spin + eq, ca = cos16(a), sa = sin16(a);
          const int32_t g = imin(3500, (ir * 9) >> 4);
          cq = (c2 * ca - s2 * sa) >> 8, sq = (s2 * ca + c2 * sa) >> 8;
          gx = (((ux * 241 - uy * 87) >> 8) * g) >> 8, gy = (((uy * 241 + ux * 87) >> 8) * g) >> 8;
        }
        // squeezed bands are steep, and there the water runs faster
        const int32_t ax = iabs(gx), ay = iabs(gy), m = imax(ax, ay) + ((3 * imin(ax, ay)) >> 3) + 1, ir = RCP[imin(1023, (m >> 3) + 1)];
        const int32_t nx = clip((gx * ir) >> 11, -256, 256), ny = clip((gy * ir) >> 11, -256, 256);
        const int32_t sp = (((PACE * clip(150 + ((m * 15) >> 8), 170, 340)) >> 8) * way) >> 8;
        const int32_t s1 = -((((sq * cq) >> 13) * PULL) >> 14), c1 = (((cq * cq - sq * sq) >> 14) * PULL) >> 14;
        vx += ((-ny * sp) >> 8) * w, vy += ((nx * sp) >> 8) * w;
        sx += ((nx * s1) >> 8) * w, sy += ((ny * s1) >> 8) * w;
        tx += ((nx * c1) >> 8) * w, ty += ((ny * c1) >> 8) * w;
        band += (cq * w) >> 8;
      }
      vx >>= 8, vy >>= 8, sx >>= 8, sy >>= 8, tx >>= 8, ty >>= 8;
      if (hold) {
        vx += ((((OX[c] * blast) >> 8) - vx) * hold) >> 8, vy += ((((OY[c] * blast) >> 8) - vy) * hold) >> 8;
        sx -= (sx * hold) >> 8, sy -= (sy * hold) >> 8, tx -= (tx * hold) >> 8, ty -= (ty * hold) >> 8;
      }
      Node& to = G[c];
      to.vx = vx, to.vy = vy, to.sx = sx, to.sy = sy, to.tx = tx, to.ty = ty, to.band = band;
    }
  }
}
static inline int32_t node(int32_t x, int32_t y) { return clip((y + 512) >> 10, 0, GH - 1) * GW + clip((x + 512) >> 10, 0, GW - 1); }
static inline int32_t wire(int32_t v) { return (v >> 11) * 2048 + 1024; }  // the wires stand 8 LEDs apart

// A head sets out in the middle of a current, where the water comes in if the last one went out, else anywhere. A rank sets out
// together, as many abreast as there are tracks, and row behind row.
static void spawn(int32_t g, int32_t edge) {
  int32_t x = 0, y = 0, c = 0;
  for (int32_t t = 0; t < 16; t++) {
    int32_t in = 61;
    if (edge && t < 6) {
      const int32_t u = rnd(384), v = u & 127;
      x = u < 128 ? 0 : u < 256 ? W * 256 - 1 : (v & 63) * 256 + 128;
      y = u < 256 ? v * 256 + 128 : v < 64 ? 0 : H * 256 - 1;
      c = node(x, y);
      in = u < 128 ? G[c].vx : u < 256 ? -G[c].vx : v < 64 ? G[c].vy : -G[c].vy;
    } else {
      x = rnd(W * 256);
      y = rnd(H * 256);
      c = node(x, y);
    }
    if (in > 60 && iabs(G[c].band) > 13500) break;
  }
  const int32_t vx = G[c].vx, vy = G[c].vy, life = 60 + rnd(150), side = k1 < -40 ? (G[c].band < 0 ? -3 : 3) : 5;
  const int32_t dir = iabs(vx) > iabs(vy) ? (vx > 0 ? 0 : 2) : vy > 0 ? 1 : 3;
  left_[g] = M;
  for (int32_t t = 0, i = g * M; t < M; t++, i++) {
    const int32_t o = 2 * ((M > 1 ? t : i) % T) - T + 1, off = o * gap_ * side, back = (t / T) * 6;
    Head& a = P[i];
    a.x = x + ((vy * off) >> 8) - vx * back;
    a.y = y - ((vx * off) >> 8) - vy * back;
    if (k3 < -100) {
      if (dir & 1) a.x = wire(a.x);
      else a.y = wire(a.y);
    }
    a.track = o;
    a.life = life;
    a.spd = 216 + rnd(81);
    a.dir = dir, a.vx = vx, a.vy = vy;
  }
}
// The mark a head leaves: a round spot, R sixteenths of an LED from its middle to its rim, at each of 4 x 4 places inside an LED.
static void stamps(int32_t R) {
  const int32_t h = (R + 21) >> 4, side = 2 * h - 1, R2 = R * R;
  size_ = R;
  half_ = h - 1;
  for (int32_t p = 0, o = 0; p < 16; p++)
    for (int32_t j = 0; j < side; j++)
      for (int32_t i = 0; i < side; i++, o++) {
        const int32_t dx = (i - h + 1) * 16 + 6 - (p & 3) * 4, dy = (j - h + 1) * 16 + 6 - (p >> 2) * 4, d = R2 - dx * dx - dy * dy;
        STAMP[o] = d <= 0 ? 0 : imin(63, d * 110 / R2);
      }
}

static void step() {
  for (int32_t i = 0; i < 10; i++) ph[i] += (uint32_t)RATE[i];
  if (burst) burst--;
  if (all_)
    for (int32_t k = 0; k < 4; k++) lay(k);
  else
    lay(tick_ & 3);
  all_ = false;
  tick_++;
  // the streaks fade, each LED by as much, so a streak lasts so many ticks and no longer
  fade_ += 16128 / (4 + ((k2 * k2 * 15) >> 18) - (k2 >> 8));
  const int32_t d = fade_ >> 8;
  fade_ &= 255;
  if (d) {
    // Four LEDs at once. Bit 7 of each byte is free and lends what the byte is short of; where the level is not over d the LED goes out.
    const uint32_t by = (uint32_t)d * 0x01010101u, over = (uint32_t)(d + 1) * 0x01010101u;
    for (int32_t i = 0; i < W * H / 4; i++) {
      const uint32_t v = B[i];
      if (!v) continue;
      const uint32_t on = ((((v & 0x3f3f3f3fu) | 0x80808080u) - over) & 0x80808080u) >> 7;
      B[i] = ((v | 0x80808080u) - by) & (on * 127u);
    }
  }
  uint8_t* const L = (uint8_t*)B;
  const int32_t h = half_, side = 2 * h + 1, pace = size_ * 20, wires = k3 < 0 ? imin(256, (-k3 * 5) >> 2) : 0;
  const int32_t ex = 8192 + ((sin16((int32_t)(ph[5] >> 16)) * 110) >> 10), ey = 16384 + ((sin16((int32_t)(ph[6] >> 16)) * 260) >> 10);
  for (int32_t i = 0; i < n_; i++) {
    Head& a = P[i];
    if (a.life < 0) continue;
    int32_t x = a.x, y = a.y, dir = a.dir;
    if ((i ^ tick_) & 1) {  // every other tick it looks where the water goes
      const int32_t gx = clip(x >> 10, 0, GW - 2), gy = clip(y >> 10, 0, GH - 2), fx = clip((x >> 2) - gx * 256, 0, 256), fy = clip((y >> 2) - gy * 256, 0, 256);
      const Node *n0 = &G[gy * GW + gx], *n1 = n0 + 1, *n2 = n0 + GW, *n3 = n2 + 1;
      const int32_t w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2;
      const int32_t rx = (n0->vx * w0 + n1->vx * w1 + n2->vx * w2 + n3->vx * w3) >> 8, ry = (n0->vy * w0 + n1->vy * w1 + n2->vy * w2 + n3->vy * w3) >> 8;
      const int32_t sx = (n0->sx * w0 + n1->sx * w1 + n2->sx * w2 + n3->sx * w3) >> 8, sy = (n0->sy * w0 + n1->sy * w1 + n2->sy * w2 + n3->sy * w3) >> 8;
      const int32_t qx = (n0->tx * w0 + n1->tx * w1 + n2->tx * w2 + n3->tx * w3) >> 8, qy = (n0->ty * w0 + n1->ty * w1 + n2->ty * w2 + n3->ty * w3) >> 8;
      const int32_t o = a.track * gap_ * 128, co = cos16(o), so = sin16(o), q = 256 + (((a.spd - 256) * step_) >> 9);
      a.vx = ((rx * q) >> 8) + ((sx * co + qx * so) >> 14), a.vy = ((ry * q) >> 8) + ((sy * co + qy * so) >> 14);
    }
    int32_t vx = a.vx, vy = a.vy;
    if (wires) {
      // on the wires it goes straight on and turns only at a crossing, when the water has turned; at one crossing in four a little is enough
      const int32_t ax = iabs(vx), ay = iabs(vy), sp = imax(ax, ay) + ((3 * imin(ax, ay)) >> 3), go = dir < 2 ? sp : -sp, along = dir & 1 ? y : x;
      if ((along - 1024) >> 11 != (along + go - 1024) >> 11) {
        const int32_t on = dir & 1 ? vy : vx, post = (((dir < 2 ? along + go : along) - 1024) >> 11) * 2048 + 1024;
        const int32_t across = (dir & 1 ? x : post) >> 11, down = (dir & 1 ? post : y) >> 11, bend = ((across * 37 + down * 101 + across * down * 13) >> 2) & 3;
        if ((dir & 1 ? ax : ay) * 4 > (dir < 2 ? on : -on) * (bend ? 5 : 1)) {
          if (dir & 1) dir = vx > 0 ? 0 : 2, y = post;
          else dir = vy > 0 ? 1 : 3, x = post;
          a.dir = dir;
        }
      }
      const int32_t run = dir < 2 ? sp : -sp, tx = dir & 1 ? (wire(x) - x) >> 2 : run, ty = dir & 1 ? run : (wire(y) - y) >> 2;
      vx += ((tx - vx) * wires) >> 8, vy += ((ty - vy) * wires) >> 8;
    }
    // it takes the colour of the current it is in, or on the wires copper going down and teal any other way
    const uint8_t hue = (wires > 128 ? dir == 1 : G[node(x, y)].band < 0) ? 64 : 0;
    const int32_t m = imax(iabs(vx), iabs(vy)), sh = m < pace ? 0 : m < 2 * pace ? 1 : m < 4 * pace ? 2 : 3;
    for (int32_t k = 1; k <= 1 << sh; k++) {
      const int32_t px = x + ((vx * k) >> sh), py = y + ((vy * k) >> sh), X = (px >> 8) - h, Y = (py >> 8) - h;
      const int32_t i0 = imax(0, -X), i1 = imin(side, W - X), j0 = imax(0, -Y), j1 = imin(side, H - Y);
      const uint8_t* st = STAMP + ((((py >> 6) & 3) * 4 + ((px >> 6) & 3)) * side + j0) * side;
      uint8_t* to = L + (Y + j0) * W + X;
      for (int32_t j = j0; j < j1; j++, st += side, to += W)
        for (int32_t u = i0; u < i1; u++) {
          const uint8_t l = st[u];
          if (l > (to[u] & 63)) to[u] = l | hue;
        }
    }
    a.x = x += vx, a.y = y += vy;
    int32_t gone = (x < -512 && vx < 0) || (y < -512 && vy < 0) || (x > W * 256 + 512 && vx > 0) || (y > H * 256 + 512 && vy > 0) ? 1 : 0;
    if (k1 > 0 && iabs(x - ex) < 700 && iabs(y - ey) < 700) gone = 1;  // down the whirlpool
    if (m < 130) a.life -= 12;                                          // caught in the eye of an eddy
    if (--a.life < 0 || gone) {
      a.life = -1;
      const int32_t g = i / M;
      if (--left_[g] <= 0) spawn(g, gone);
    }
  }
}

void setup() {
  if (!B) B = (uint32_t*)PFMem::alloc(W * H);
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i < 1024; i++) RCP[i] = 65536 / imax(1, i);
  for (int32_t i = 1; i < 200; i++) LOG_[i] = LOG_[i - 1] + 114736 / (2 * i - 1);
  // what a panel would not show is left out
  for (int32_t i = 1; i < 128; i++) {
    const uint32_t* C = i & 64 ? COPPER : TEAL;
    const int32_t l = i & 63, k = imin(3, l >> 4), f = l - 16 * k;
    uint32_t c = 0;
    int32_t most = 0;
    for (int32_t s = 16; s >= 0; s -= 8) {
      const int32_t a = (C[k] >> s) & 255, b = (C[k + 1] >> s) & 255, v = a + (((b - a) * f) >> 4);
      c |= (uint32_t)v << s;
      most = imax(most, v);
    }
    COL[i] = most < 20 ? 0 : c;
  }
  for (int32_t j = 0, c = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++, c++) {
      const int32_t dx = i * 4 - 32, dy = j * 4 - 64, r = imax(1, root((dx * dx + dy * dy) * 256));
      OX[c] = dx * 4096 / r;
      OY[c] = dy * 4096 / r;
    }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lawK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tailK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cornerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &manyK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!B) return;
  const int32_t law = clip(PFMath::ifloor(lawK * 256.0f), -256, 256), corner = clip(PFMath::ifloor(cornerK * 256.0f), -256, 256), k4 = clip(PFMath::ifloor(manyK * 256.0f), -256, 256);
  if (law != k1 || corner != k3) all_ = true;  // the water turns at once
  k1 = law, k2 = clip(PFMath::ifloor(tailK * 256.0f), 0, 1024), k3 = corner;
  const bool first = !started;
  if (first) {
    started = true;
    rs = esp_random();
    if (!rs) rs = 1;
    for (int32_t i = 0; i < 10; i++) ph[i] = (uint32_t)rnd(65536) << 16;
    for (int32_t k = 0; k < 4; k++) lay(k);
  }
  // How many tracks a current has, how far apart they are, in 512ths of a band, and how many heads there are. When the streaks
  // are short the heads grow, all keep one pace, and march in ranks of twelve.
  const int32_t brief = k2 < 512 ? 512 - k2 : 0;
  const int32_t tracks = k4 < -170 ? 1 : k4 < -85 ? 2 : k4 > 85 ? 6 : k1 < -40 ? 3 : 4, rank = k2 < 320 && tracks > 2 ? 12 : 1;
  gap_ = tracks < 3 ? 60 * (tracks - 1) : tracks == 3 ? 60 : tracks == 4 ? 50 + (brief >> 6) : 43;
  step_ = 512 - brief;
  int32_t want = k4 < 0 ? 11 + (((256 + k4) * (256 + k4) * 139) >> 16) : 150 + ((k4 * 220) >> 8);
  want -= (want * brief) >> 11;
  want += (want * (k3 > 0 ? k3 : 0)) >> 10;
  want -= (want * (k1 < 0 ? -k1 : 0)) >> 10;
  want = rank > 1 ? (tracks == 6 ? 34 : 32) : imin(want, MAXN);
  int32_t g = n_ / M;
  if (tracks != T || rank != M) {
    if (rank != M) g = 0;
    T = tracks, M = rank;
    for (int32_t i = 0; i < g; i++) P[i].track = 2 * (i % T) - T + 1;
  }
  for (; g < want; g++) spawn(g, 0);
  n_ = want * M;
  const int32_t R = (k4 < 0 ? 22 + ((k4 * k4 * 62) >> 16) : 22 - ((k4 * 4) >> 8)) + ((brief * 6) >> 9);
  if (R != size_) stamps(R);
  if (first)
    for (int32_t i = 0; i < 150; i++) step();
  if (input.btnPressed[0]) burst = 90, all_ = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (B) {
    const uint8_t* L = (const uint8_t*)B;
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x += 4, L += 4) {
        if (!*(const uint32_t*)L) continue;
        for (int32_t i = 0; i < 4; i++) {
          const uint32_t c = COL[L[i]];
          if (c) PFCanvas::setPixel(x + i, y, c >> 16, (c >> 8) & 255, c & 255);
        }
      }
  }
  PFCanvas::present();
}
}  // namespace Headlong
