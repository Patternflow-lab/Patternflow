// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Gap Mode
// Author:  patternflow-lab
// Lineage: original, pattern round 831, sheet 833. Black slabs float and press
//          on each other, and only the gaps between two faces are lit, the
//          brighter the narrower. From memory
// Twin:    incoming/pattern-study/patterns/gap-mode.js (the JavaScript is the source of truth)
// 
// The device's copy of Gap Mode, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
// 
// Cost. The light is smooth, so it is found at every fourth LED of every
// fourth row and drawn straight on in between. Each slab is asked only as far
// as its light gets along the row, and all of it is sums of whole numbers, with
// a root and one over it from two tables. The slabs themselves are cut sharp at
// every LED. Along a row it is worked out where the inside of one begins and
// ends, so that only the LEDs on its edge are looked at. With K3 up those inside
// are lit too, and for each of them that is two products and no root. What
// moves them is two steps to a frame, and two slabs touch at three or five
// places along the sides that look at each other. No floats in the drawing.
// 26.2 KB of statics, no PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GapMode {
const char* NAME = "Gap Mode";
const char* const KNOB_LABELS[4] = {"Press", "Slab", "Clear", "Split"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

// How many bodies there are. K4 makes two of each.
constexpr int32_t W = FRAME_W, H = FRAME_H, N = 10;
// The room they are in, 65536 to an LED. What leaves it on one side comes in on the other, outside the panel.
constexpr int32_t TX = 72 * 65536, TY = 136 * 65536;
// Where the four knobs start, and what takes each from there to 65536.
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}; constexpr float SPAN[4] = {65536.0f / 3.0f, 65536.0f / 3.0f, 65536.0f, 65536.0f / 0.94f};
// How hard a body can be pressed before it gives way.
constexpr int32_t HOLD = 110000;
// How wide the ridge is between two sides of a body, 256 to an LED.
constexpr int32_t RIDGE = 640;
// The light takes every corner for at least this round, 256 to an LED, or its colour would jump where one goes by.
constexpr int32_t ROUND = 640;
// How fast a tap runs out, 256 LEDs to 1024, how long it lasts, how long before another counts in full, how hard it shoves what it passes and how long it takes to come up.
constexpr int32_t RUN = 30, LAST = 1000, FULL = 1000, SHOVE = 180000, UP = 280, WAVES = 4;
// The fastest a body goes, 7 LEDs a second, and its ends hardly turn faster.
constexpr int32_t FAST = 110000;
// Slabs that are pressed together tremble, so they are drawn where they come to rest, a twelfth of a second behind.
constexpr int32_t EASE = 12;
// The picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves.
constexpr int32_t GLIDE = 110;
// How wide a gap is before it is lit in full, 256 to an LED. The narrower it gets from there the dimmer, and where two faces touch it is dark.
constexpr int32_t GAP = 384;
// How much farther apart than their faces they are held, 256 to an LED, so a gap that is pressed shut goes dim before it goes out.
constexpr int32_t SEAM = 96;
// From how far off they still draw each other in, 256 to an LED.
constexpr int32_t FAR_ = 3584;
// How many sixteenths of an LED the light of a face reaches, what K1 adds to it when it is down and takes from it when it is up, and what K4 takes from it.
constexpr int32_t REACH[4] = {256, 220, 145, 40};
// The two lamps, from dark to as bright as they get, 1024 to all.
struct Stop { int32_t at; uint32_t c; };
constexpr Stop INK[2][6] = {
  {{0, 0}, {205, 0x240e00}, {410, 0x783200}, {614, 0xf07806}, {819, 0xffcd5a}, {1024, 0xfffae1}},
  {{0, 0}, {205, 0x000a28}, {410, 0x002878}, {614, 0x0a78e6}, {819, 0x6ed2ff}, {1024, 0xf0fcff}},
};

float pressK = 0.0f, slabK = 2.0f, clearK = 0.0f, splitK = 0.06f;  // where the Lab opens them

struct Body {
  int32_t x, y, vx, vy; uint32_t a; int32_t w;  // where it is, how fast it goes, 16777216 to an LED in 1024th of a second, and how it is turned, 4294967296 to a turn
  int32_t size, long_;  // how big it is, 256 to an LED, and how long it is beside the others
  int32_t full, sink, held, warm;  // how far it has filled, whether it is giving way, how hard it is pressed, and how bright that makes it with K3 up
  int32_t sx, sy; uint32_t sa;  // where it is drawn and how it is turned there
  int32_t tilt, slide;  // how the two halves of it turn from each other when K4 splits it, 65536 to a turn, and how far they slide, 4096 to their length
  int32_t P, Q, T, m, turn, top;  // how far along the halves are and how far across, how they are turned, how heavy it is, how hard to turn and how fast it turns at most
};
struct Part { int32_t x, y; uint32_t a; int32_t c, n, A, B, R, ox, oy, ex, ey, fx, fy, tq, push; };  // one half, or all of it while it is whole
struct Wave { int32_t age, x, y, loud, now; };
struct Seen {  // what is near enough to be seen, and where its middle is from the panel's corner
  const Part* b; int32_t x, y, ex, ey, soft, side, mid;  // and how bright its faces are, which half it is and how far off the cut is
  int32_t cu, su, cv, sv;  // along a row, where its long middle line crosses and where the short one does, 65536 to an LED, and how far both move on from row to row
  int32_t lu, lv, gu, gv, iu, iv, from;  // how far to both sides of those its light goes, its edge and what is all behind it and lit in full with K3, and how far in from its faces that light begins
  int32_t y0, y1;  // the rows it is in
  int32_t pa, pb, rise;  // how bright it is by itself for either lamp, and how fast that grows from its faces in
};
constexpr int32_t ROOM = 96;
static Body b_[N];
static Part p_[N * 2];
static Wave waves_[WAVES];
static Seen list_[ROOM];
static int32_t count_;
static int32_t k_[4], to_[4], left_[4], on_, part_, next_, calm_, near_, spotx_, spoty_;
static uint32_t seed_, stir_[3];
static int32_t two_, much_, slit_, dim_, hold_, hard_, pull_, apart_, far_, reach_, gain_;
static uint16_t roots_[769], backs_[769];
static int16_t glow_[REACH[0] + REACH[1] + 1], bright_[513], half_[257];
static uint32_t tone_[2][561];
constexpr int32_t G = (W >> 2) + 1;  // the light is found at every fourth LED of every fourth row
static int32_t la_[2][G], lb_[2][G], S_[G], X_[G], Y_[G], L_[G], E_[G], D_[G], one_[G], pair_[G];
static int16_t fa_[4][W + 1], fb_[4][W + 1];  // how bright the slabs are there by themselves
static int16_t cover_[4][W + 1], thru_[4][W + 1], whole_[4][W + 1];  // how much of each LED of four rows is behind the edges of bodies, how much of the light comes through there with K3 up, and where what is all behind one begins and ends

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static inline int32_t root(uint32_t n) {  // of a whole number, by a table and straight on between its steps
  if (!n) return 0;
  const int32_t s = __builtin_clz(n) & 30;
  const uint32_t m = n << s, i = (m >> 22) - 256;
  return (int32_t)((roots_[i] + (((uint32_t)(roots_[i + 1] - roots_[i]) * ((m >> 6) & 65535u)) >> 16)) >> (s >> 1));
}
static inline int32_t sine(uint32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383u;
  if (t & 16384u) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768u ? -r : r;
}
static uint32_t mix(uint32_t a, uint32_t b, int32_t much) {  // two colours, 256 to all of the second. Red and blue go together
  const uint32_t t = (uint32_t)much, k = 256u - t;
  return ((((a & 0xff00ffu) * k + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * k + (b & 0xff00u) * t) >> 8) & 0xff00u);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint64_t)n) >> 16);
}

static void place(bool seen = false) {  // where the halves are, for the pressing or for the eye
  for (int32_t i = 0; i < N; i++) {
    const Body& b = b_[i];
    const int32_t bx = seen ? b.sx : b.x, by = seen ? b.sy : b.y;
    const uint32_t ba = seen ? b.sa : b.a;
    const int32_t c = sine((ba >> 16) + 16384u), n = sine(ba >> 16);
    for (int32_t j = 0; j < two_; j++) {
      Part& p = p_[i * 2 + j];
      const int32_t g = j ? -1 : 1;
      p.ox = g * ((b.P * c - b.Q * n) >> 14), p.oy = g * ((b.P * n + b.Q * c) >> 14);
      p.x = bx + p.ox * 256, p.y = by + p.oy * 256, p.a = ba + (uint32_t)(g * b.T * 65536);
      if (p.x < 0) p.x += TX; else if (p.x >= TX) p.x -= TX;
      if (p.y < 0) p.y += TY; else if (p.y >= TY) p.y -= TY;
      p.c = sine((p.a >> 16) + 16384u), p.n = sine(p.a >> 16);
    }
  }
}
static void shape(bool seen = false) {  // what K1, K2 and K4 make of each body
  const int32_t k1 = k_[0], k2 = k_[1], k4 = k_[3];
  const int32_t less = (most(0, 21845 - k1) * 3) >> 1, past = (most(0, k1 - 21845) * 3) >> 2, firm = past + ((past * (32768 - past)) >> 17);  // the clicks round where it opens do the most
  const int32_t room = 65536 + ((firm * 30000 - (less * 20000 + ((less * less) >> 15) * 24000)) >> 15);
  const int32_t thin = most(0, k2 - 43691), rest = (65536 - k4) >> 2, some = 65536 - ((rest * rest) >> 12);  // the first clicks of K4 do the most
  const int32_t reach = REACH[0] + ((less * REACH[1] - firm * REACH[2]) >> 15) - ((some * REACH[3]) >> 16), fade = 16384 - 51200 / reach;
  if (reach != reach_) {  // how much of the light of a face is left with every sixteenth of an LED, 4096 to all. With K1 down it gets farther
    reach_ = reach;
    int32_t last = 65535;
    for (int32_t i = 0; i < reach; i++) last = (last * fade) >> 14;
    for (int32_t i = 0, e = 65535; i <= reach; i++) glow_[i] = (int16_t)((e - last) >> 4), e = (e * fade) >> 14;
  }
  gain_ = 256 + ((some * 150) >> 16) + ((k_[2] * 190) >> 16) + ((most(0, k4 - 20000) * 420) >> 16) + ((((past * past) >> 15) * 420 + ((less * less) >> 15) * 120) >> 15);  // and the less far it gets the brighter it is
  hold_ = HOLD + firm * 24 + less * 4, hard_ = 20 + (firm >> 10) - ((less * 13) >> 15) + ((some * 50) >> 16) - (thin >> 11), pull_ = 9 - ((most(most(less * 2, thin * 3), some) * 9) >> 16), apart_ = 384 + ((less * 1900) >> 15) + ((some * 500) >> 16) + (thin >> 5), far_ = most(apart_ + 400, FAR_ - ((some * 1500) >> 16) - (thin >> 5));  // from how close they push each other off, and from how far they feel each other
  const int32_t late = most(0, k2 - 10923) >> 2, len = (k2 * 60 + late * 80 + ((late * late) >> 11) * 71 + most(0, k2 - 43691) * 90) >> 4, edge = most(3900, 65536 - k2 * 3);  // how far they are drawn out, and how round their corners are
  const int32_t slim = 4096 + (k2 < 18000 ? k2 * 2000 / 18000 : k2 < 43691 ? (43691 - k2) * 2000 / 25691 : (43691 - k2) * 1900 / 21845);  // and they are thick for that on the way up, and thin at the top
  const int32_t tilted = (k4 * 5 + most(0, k4 - 24000) * 5) >> 8, shrink = (k4 * 40 - most(0, k4 - 32768) * 20) >> 8, lean = least(k4, 32768) >> 5, thinnest = k4 > 0 ? least(128, 64 + (k4 >> 7)) : 128, open = least(4096, k4 * 24), cut = (least(8192, k4 * 2) * 35) >> 12, apart = cut + ((k4 * 270 + most(0, k4 - 24000) * 400) >> 16);  // the first click of K4 cuts every one of them in two from end to end. The cut comes out of the halves, and from there they get shorter and thinner, move apart and turn. They give up room from the first clicks, or they would still be shoving each other about after the hand has stopped
  slit_ = least(256, (k4 * 40) >> 10), dim_ = 256 - ((slit_ * most(0, 80 - (k4 >> 10))) >> 8);  // the faces in the cut light up as it opens, and while they do all of them give a little less
  two_ = k4 > 0 ? 2 : 1, much_ = k4 > 0 ? 3072 + (least(4096, k4 >> 2) >> 2) : 4096;
  for (int32_t i = 0; i < N; i++) {
    Body& b = b_[i];
    int32_t r = (b.size * ((40632 + ((b.full * 24904) >> 16)) >> 2)) >> 14;  // filled or not
    r = (r * (room >> 4)) >> 12;
    const int32_t out = 4096 + ((((len >> 4) * (b.long_ >> 4)) >> 12) * 5 >> 2), q = root((uint32_t)out * 4096u), A = (((r * q) >> 5) * 29) >> 12, B = ((r * 3712 / q) * slim) >> 12;  // how long it is for its width, 4096 to one
    const int32_t half = (B * (8192 - open - lean)) >> 13, A2 = A - ((A * shrink) >> 14), B2 = most(thinnest, half + ((half * (k4 >> 4) * 14) >> 18) - cut), R2 = most(1, (B2 * (edge >> 4)) >> 12);
    b.T = (((b.tilt * (65536 - ((thin * 11) >> 2))) >> 16) * tilted) >> 12, b.P = (((A2 * b.slide) >> 12) * ((k4 >> 6) + (((k4 >> 6) * (k4 >> 6) * 3) >> 10))) >> 12;  // how the halves are turned, how far along they are and how far across. They never touch each other
    b.Q = B - half + ((most(0, ((A2 * sine((uint32_t)b.T) + B2 * sine((uint32_t)b.T + 16384u)) >> 14) - half) * open) >> 12) + apart;
    const int32_t Ae = A2 >> 4, Be = B2 >> 4, Pe = b.P >> 4, Qe = b.Q >> 4;
    b.m = most(150, ((A2 * B2) >> 13) * two_), b.turn = most(8, b.m * (((Ae * Ae + Be * Be + (Pe * Pe + Qe * Qe) * 3) >> 8) * 2 + 20) / 1333), b.top = 1200000000 / (A2 + mag(b.P) + 500);
    for (int32_t j = 0; j < 2; j++) { Part& p = p_[i * 2 + j]; p.A = A2, p.B = B2, p.R = R2; }
  }
  place(seen);
}

struct Face { int32_t x, y, e; };  // which way the face looks that a look found, 16384 to one, and how far into a ridge it is
// How far off the face of a body is from a place beside its middle, 256 to an LED. u and v are that place along the body and across it.
static inline int32_t off(const Part& b, int32_t u, int32_t v) {
  const int32_t qx = mag(u) - b.A + b.R, qy = mag(v) - b.B + b.R;
  if (qx > 0 && qy > 0) return root((uint32_t)qx * (uint32_t)qx + (uint32_t)qy * (uint32_t)qy) - b.R;
  return most(qx, qy) - b.R;
}
static inline __attribute__((always_inline)) void fill_at(const Seen& s, int32_t u, int32_t v, int32_t keep, int16_t& cover, int16_t& thru, int16_t& fa, int16_t& fb) {  // and how bright that one is there. Along its middle it is brightest
  const int32_t d = off(*s.b, u, v), in = clip(-d - s.from, 0, 256);
  if (d >= 128) return;
  cover = 1, thru = (int16_t)(thru + ((((keep * in) >> 8) - thru) * least(256, 128 - d) >> 8));
  if (!in) return;
  const int32_t h = (in * (106 + ((most(0, s.b->B - mag(v)) * s.rise) >> 12))) >> 8;
  fa = (int16_t)most(fa, (s.pa * h) >> 8), fb = (int16_t)most(fb, (s.pb * h) >> 8);
}
static inline __attribute__((always_inline)) int32_t look(const Part& b, int32_t u, int32_t v, int32_t far, int32_t R, int32_t side, int32_t whole, int32_t in_, Face& face) {  // a half that is still whole with the other one has no face on that side yet, and no corners there
  const int32_t near = v * side;
  if (near < 0) R = in_;
  const int32_t qx = mag(u) - b.A + R;
  int32_t qy = mag(v) - b.B + R;
  if (near < 0 && whole > 0 && qy <= R) whole = (whole * least(256, (b.B - mag(v)) * 256 / ((((256 - whole) * b.B) >> 7) + 1))) >> 8, qy += (near * whole) >> 7;  // and as far as the cut is open it has one close to it
  int32_t gx = 0, gy = 0, d;
  face.e = 0;
  if (qx > 0 && qy > 0) {
    const uint32_t n = (uint32_t)qx * (uint32_t)qx + (uint32_t)qy * (uint32_t)qy;
    const int32_t s = __builtin_clz(n) & 30, h = s >> 1;
    const uint32_t m = n << s, i = (m >> 22) - 256, f = (m >> 6) & 65535u;
    d = (int32_t)((roots_[i] + (((uint32_t)(roots_[i + 1] - roots_[i]) * f) >> 16)) >> h) - R;
    if (d >= far) return d;
    const uint32_t back = backs_[i] - (((uint32_t)(backs_[i] - backs_[i + 1]) * f) >> 16);
    gx = (int32_t)((((uint32_t)qx << h) * back) >> 17), gy = (int32_t)((((uint32_t)qy << h) * back) >> 17);
  } else if (qx > qy) d = qx - R, gx = 16384;
  else d = qy - R, gy = 16384;
  if (d < 0) {  // inside, the way the nearest face looks turns over from one to the next along the ridges, and the deeper in the wider they are
    const int32_t r = clip((R - most(qx, qy)) * 2, 1, RIDGE), to = 8192 + clip(qx - qy, -r, r) * 8192 / r, off = v + ((side * whole * b.B) >> 8), cu = mag(u), cv = mag(off), ru = clip(b.A - R, 1, RIDGE), rv = clip((b.B + ((whole * b.B) >> 8)) >> 1, 1, RIDGE), t = least(256, -d * 256 / most(1, R));
    int32_t hx = to == 0 ? 0 : to == 16384 ? 16384 : root((uint32_t)to * 16384u), hy = to == 16384 ? 0 : to == 0 ? 16384 : root((uint32_t)(16384 - to) * 16384u);
    if (cu < ru) hx = hx * cu / ru;
    if (cv < rv) hy = hy * cv / rv;
    if ((off < 0) != (v < 0)) hy = -hy;
    gx += ((hx - gx) * t) >> 8, gy += ((hy - gy) * t) >> 8;
    face.e = most(0, 16384 - ((gx * gx + gy * gy) >> 14));
  }
  if (u < 0) gx = -gx;
  if (v < 0) gy = -gy;
  face.x = (gx * b.c - gy * b.n) >> 14, face.y = (gx * b.n + gy * b.c) >> 14;
  return d;
}
static inline int32_t wrap(int32_t d, int32_t n) { return d > n >> 1 ? d - n : d < -(n >> 1) ? d + n : d; }

static void touch(Part& a, Part& b, int32_t dx, int32_t dy, int32_t turn, int32_t much) {  // the corners of one and a few places between them, along the side that looks at the other
  const int32_t u = a.A - a.R, v = a.B - a.R, count = u <= 64 ? 1 : a.A > 1536 && a.A > a.B * 3 ? 5 : 3, q = dy * a.c - dx * a.n < 0 ? -v : v;
  for (int32_t i = 0; i < count; i++) {
    const int32_t p = count > 1 ? (i * 2 - count + 1) * u / (count - 1) : 0, ax = (p * a.c - q * a.n) >> 14, ay = (p * a.n + q * a.c) >> 14;
    Face face = {0, 0, 0};
    const int32_t px = ax - dx, py = ay - dy, g = look(b, (px * b.c + py * b.n) >> 14, (py * b.c - px * b.n) >> 14, far_ + a.R + SEAM + 1, b.R, 0, 0, b.R, face) - a.R - SEAM;
    if (g > far_) continue;
    if (g < -512) { const int32_t r = most(1, root((uint32_t)(dx * dx + dy * dy))); face.x = -dx * 16384 / r, face.y = -dy * 16384 / r; }  // where one lies right across the other they go straight apart
    if (g < 900) {  // where two of them are close, nearest to the middle of the panel
      const int32_t x = wrap(a.x + ax * 256 - 32 * 65536, TX) >> 8, y = wrap(a.y + ay * 256 - 64 * 65536, TY) >> 8, away = mag(x) + mag(y);
      if (away < near_) near_ = away, spotx_ = x + 8192, spoty_ = y + 16384;
    }
    int32_t f = g < apart_ ? (g - apart_) * hard_ : (((((far_ - g) * (g - apart_)) >> 8) * pull_) >> 8);  // a little farther away they draw each other in
    const int32_t o = (turn * (far_ - most(0, g))) >> 11;  // and two faces turn until they stand side by side
    a.tq += (o * much) >> 12, b.tq -= (o * much) >> 12;
    f = most(-80000, count == 1 ? f * 3 : f);
    const int32_t fx = -(f * face.x) >> 14, fy = -(f * face.y) >> 14, fx2 = (fx * much) >> 12, fy2 = (fy * much) >> 12;
    a.fx += fx2, a.fy += fy2, b.fx -= fx2, b.fy -= fy2;
    a.tq += ((((ax >> 4) * fy - (ay >> 4) * fx) >> 10) * much) >> 6, b.tq -= ((((px >> 4) * fy - (py >> 4) * fx) >> 10) * much) >> 6;
    if (f < 0) a.push -= (f * much) >> 12, b.push -= (f * much) >> 12;
  }
}
static void step(int32_t t) {
  const int32_t much = (much_ * much_) >> 12, near = far_ + SEAM + 32;
  for (Part& b : p_) b.fx = b.fy = b.tq = b.push = 0, b.ex = (b.A * mag(b.c) + b.B * mag(b.n)) >> 14, b.ey = (b.A * mag(b.n) + b.B * mag(b.c)) >> 14;  // how far it goes to the side and up
  near_ = 1 << 20;
  for (int32_t i = 2; i < N * 2; i += 3 - two_) for (int32_t j = 0; j < (i & -2); j += 3 - two_) {
    Part &a = p_[i], &b = p_[j];
    const int32_t dx = wrap(b.x - a.x, TX) >> 8;
    if (mag(dx) > a.ex + b.ex + far_) continue;
    const int32_t dy = wrap(b.y - a.y, TY) >> 8;
    if (mag(dy) > a.ey + b.ey + far_) continue;
    const int32_t co = mag(a.c * b.c + a.n * b.n) >> 14, si = mag(a.n * b.c - a.c * b.n) >> 14, past = near + most(0, most(a.R - least(a.A, a.B), b.R - least(b.A, b.B))) * 2;  // as either one lies, all of the other is too far off. Half a disc is rounder than it is thick and reaches that much farther
    if (mag((dx * b.c + dy * b.n) >> 14) - ((a.A * co + a.B * si) >> 14) - b.A > past || mag((dy * b.c - dx * b.n) >> 14) - ((a.A * si + a.B * co) >> 14) - b.B > past) continue;
    if (mag((dx * a.c + dy * a.n) >> 14) - ((b.A * co + b.B * si) >> 14) - a.A > past || mag((dy * a.c - dx * a.n) >> 14) - ((b.A * si + b.B * co) >> 14) - a.B > past) continue;
    const int32_t turn = sine((b.a - a.a) >> 15);
    touch(a, b, dx, dy, turn, much), touch(b, a, -dx, -dy, sine((a.a - b.a) >> 15), much);
  }
  for (Wave& o : waves_) if (o.age < LAST) o.age += t;
  stir_[0] += 18000u * (uint32_t)t, stir_[1] += 23000u * (uint32_t)t, stir_[2] += 27000u * (uint32_t)t;
  for (int32_t i = 0; i < N; i++) {
    Body& b = b_[i];
    const int32_t m = b.m, turn = b.turn, top = b.top;
    int32_t fx = 0, fy = 0, tq = 0, push = 0;
    for (int32_t j = 0; j < two_; j++) {
      const Part& p = p_[i * 2 + j];
      const int32_t x = clip(p.fx, -900000, 900000), y = clip(p.fy, -900000, 900000);
      fx += x, fy += y, push += p.push, tq += clip(p.tq, -700000, 700000) + (((p.ox >> 4) * y - (p.oy >> 4) * x) >> 4);
    }
    b.vx += clip(fx, -900000, 900000) * t * 68 / m + ((sine((uint32_t)(b.y / 136) + (stir_[0] >> 16)) * 1100) >> 14) * t;
    b.vy += clip(fy, -900000, 900000) * t * 68 / m + ((sine((uint32_t)(b.x / 72) + (stir_[1] >> 16)) * 1100) >> 14) * t;
    b.w += (clip(tq, -700000, 700000) * t / turn * 652) >> 6;
    for (const Wave& o : waves_) if (o.age < LAST) {  // what a tap passes is shoved away from it
      const int32_t x = wrap(b.x - o.x * 256, TX) >> 8, y = wrap(b.y - o.y * 256, TY) >> 8, away = most(256, root((uint32_t)(x * x) + (uint32_t)(y * y))), past = o.age * RUN;
      if (away <= past && away > past - t * RUN) b.vx += x * 256 / away * ((SHOVE >> 8) * o.loud >> 8), b.vy += y * 256 / away * ((SHOVE >> 8) * o.loud >> 8);
    }
    b.vx = clip(b.vx - (b.vx >> 8) * t * 4, -FAST, FAST), b.vy = clip(b.vy - (b.vy >> 8) * t * 4, -FAST, FAST), b.w = clip(b.w - (b.w >> 8) * t * 5, -top, top);
    b.x += (b.vx * t) >> 8, b.y += (b.vy * t) >> 8, b.a += (uint32_t)b.w * (uint32_t)t;
    if (b.x < 0) b.x += TX; else if (b.x >= TX) b.x -= TX;
    if (b.y < 0) b.y += TY; else if (b.y >= TY) b.y -= TY;
    b.sx += (wrap(b.x - b.sx, TX) * t * EASE) >> 10, b.sy += (wrap(b.y - b.sy, TY) * t * EASE) >> 10, b.sa += (uint32_t)((((int32_t)(b.a - b.sa) >> 8) * t * EASE) >> 2);
    if (b.sx < 0) b.sx += TX; else if (b.sx >= TX) b.sx -= TX;
    if (b.sy < 0) b.sy += TY; else if (b.sy >= TY) b.sy -= TY;
    b.warm += ((b.held - b.warm) * t) >> 8;
    b.held += ((push - b.held) * t) >> 8;  // it fills until it is pressed too hard. Then it gives way and fills again
    if (b.sink) { b.sink = least(400, b.sink + t), b.full -= least(b.sink >> 3, 6 + (b.full >> 10)) * t; if (b.full < 3000) b.full = 3000, b.sink = 0; }
    else { b.full += 5 * t; if (b.held > hold_ || b.full > 75000) b.sink = 1; }
  }
  place();
}

void setup() {
  for (uint32_t i = 0, r = 32768; i < 769; i++) {
    const uint64_t v = (uint64_t)(256 + i) * 4194304u;
    while ((uint64_t)(r + 1) * (r + 1) <= v) r++;
    roots_[i] = (uint16_t)(r < 65535u ? r : 65535u), backs_[i] = (uint16_t)(i ? 2147483648u / roots_[i] : 65535u);
  }
  seed_ = esp_random();
  constexpr int32_t OPEN[4] = {21845, 43691, 0, 0};
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = OPEN[i], left_[i] = 0;
  on_ = part_ = next_ = spotx_ = spoty_ = reach_ = 0, calm_ = FULL;
  for (Wave& o : waves_) o.age = LAST, o.x = o.y = o.loud = o.now = 0;
  for (uint32_t& s : stir_) s = (uint32_t)deal(65536) * 65536u;
  for (int32_t i = 0; i < N; i++) {  // they begin spread out over the room
    Body& b = b_[i];
    const bool wide = i % 4 == 0;
    b.x = ((i & 1) * 2 + ((i >> 1) & 1)) * 1179648, b.x = (b.x + deal(65536) * 10) % TX;
    b.y = (i >> 1) * 1782579, b.y = (b.y + deal(65536) * 10) % TY;
    b.a = (uint32_t)deal(65536) * 65536u, b.vx = b.vy = b.w = 0;
    b.size = wide ? 3800 + deal(900) : 2500 + deal(2000);
    b.long_ = 24000 + deal(wide ? 14000 : 28000);
    b.tilt = 600 + deal(8000);
    b.slide = deal(2) ? 900 + deal(2600) : -900 - deal(2600);
    b.full = 20000 + deal(45536), b.sink = b.held = b.warm = 0;
    b.sx = b.x, b.sy = b.y, b.sa = b.a;
  }
  for (int32_t i = 0; i <= 512; i++) { const uint32_t v = (uint32_t)root((uint32_t)(i * 37) * 16384u); bright_[i] = (int16_t)least(1120, (int32_t)((v * (uint32_t)root((uint32_t)root(v * 16384u) * 16384u)) >> 18)); }
  for (int32_t i = 0; i <= 256; i++) half_[i] = (int16_t)least(256, root((uint32_t)i * 256u));
  for (int32_t f = 0; f < 2; f++) for (int32_t n = 0, j = 1; n < 561; n++) {
    const int32_t t = least(1023, n * 2);
    while (t >= INK[f][j].at) j++;
    const Stop a = INK[f][j - 1], b = INK[f][j];
    const uint32_t c = mix(a.c, b.c, (t - a.at) * 256 / (b.at - a.at));
    tone_[f][n] = ((c & 0xff0000u) << 4) | ((c & 0xff00u) << 2) | (c & 255u);  // ten bits to each, so two of them can be put together at once
  }
  shape();
  for (int32_t i = 0; i < 260; i++) step(16), shape();  // the first four seconds, before anyone looks
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&pressK, &slabK, &clearK, &splitK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 65536.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 65536.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 65536);
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (to == k_[i]) continue;
    k_[i] += !on_ || t >= left_[i] ? to - k_[i] : (to - k_[i]) * t / left_[i], left_[i] -= t;
  }
  on_ = 1, calm_ = least(FULL, calm_ + t);
  if (input.btnPressed[3]) {
    Wave& o = waves_[next_];
    o.age = 0, o.x = spotx_, o.y = spoty_, o.loud = calm_ * calm_ / (FULL * FULL >> 8), next_ = (next_ + 1) & (WAVES - 1), calm_ = 0;
  }
  shape();
  for (; t > 0; t -= 18) step(least(t, 18));  // in short steps, or long bars that are pressed together tremble
  shape(true);
}

static inline int32_t span(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 16); }
static void row(int32_t y, int32_t* la, int32_t* lb, int32_t lx, int32_t ly) {  // the light along every fourth LED of a row. A face alone gives none, only two that look at each other do
  for (int32_t i = 0; i < G; i++) E_[i] = D_[i] = S_[i] = X_[i] = Y_[i] = L_[i] = 0, one_[i] = pair_[i] = 65536;
  const int32_t far = reach_ * 16, blunt = least(248, (k_[3] * 600) >> 16);  // the ends of what K4 has split hardly give light, or the colour jumps where one slides past
  for (int32_t n = 0; n < count_; n++) {
    const Seen& s = list_[n];
    const int32_t py = y * 256 - s.y;
    if (mag(py) > s.ey + far) continue;
    const Part& b = *s.b;
    const int32_t cu = s.cu + s.su * y, cv = s.cv + s.sv * y, whole = s.side ? 256 - slit_ : 0, R = most(b.R, least(ROUND, b.B + ((b.B * whole) >> 8))), in_ = (R * (256 - whole)) >> 8;
    const int32_t i0 = most(0, (most(cu - s.lu, cv - s.lv) + 262143) >> 18), i1 = least(G - 1, least(cu + s.lu, cv + s.lv) >> 18), px = i0 * 1024 - s.x;
    int32_t u = px * b.c + py * b.n, v = py * b.c - px * b.n;
    for (int32_t i = i0; i <= i1; i++, u += 1024 * b.c, v -= 1024 * b.n) {  // of the two halves of one body the farther one only counts as far as the cut is open
      Face face = {0, 0, 0};
      const int32_t d = look(b, u >> 14, v >> 14, far, R, s.side, whole, in_, face), h = (v >> 14) * s.side + s.mid < 0 ? d + whole * 4 : d;
      if (d >= far) continue;
      if (h < one_[i]) pair_[i] = one_[i], one_[i] = h; else if (h < pair_[i]) pair_[i] = h;  // how far off the nearest two faces are, which together is how wide the gap is
      int32_t lit = s.soft;
      if (s.side) { const int32_t end = (face.x * b.c + face.y * b.n) >> 20; lit = (((lit * (slit_ + (((256 - slit_) * clip((v >> 14) * s.side + s.mid + 128, 0, 256)) >> 8))) >> 8) * (256 - ((end * end * blunt) >> 16))) >> 8; }
      const int32_t g = (glow_[most(0, d) >> 4] * lit) >> 8, c = (face.x * lx + face.y * ly) >> 14;
      if (face.e) E_[i] += ((g * g) >> 8) * (face.e >> 6), D_[i] += (g * face.e) >> 14;
      S_[i] += g, X_[i] += (g * face.x) >> 14, Y_[i] += (g * face.y) >> 14, L_[i] += (g * ((c * c) >> 14)) >> 14;
    }
  }
  for (int32_t i = 0; i < G; i++) {
    const int32_t q = S_[i];
    if (q < 8) { la[i] = lb[i] = 0; continue; }
    const int64_t both = (int64_t)q * q - (int64_t)X_[i] * X_[i] - (int64_t)Y_[i] * Y_[i] - E_[i];
    int32_t n = both > 0 ? (int32_t)(both >> 17) : 0;
    if (q > 8192) n = n * 8192 / q;  // where three or more meet they do not add up to more than two
    const int32_t wide = (clip(one_[i] + pair_[i], 0, GAP) * 170) >> 8;
    n = (((n * gain_) >> 8) * wide) >> 8;
    for (const Wave& o : waves_) if (o.age < LAST) {
      const int32_t dx = i * 1024 - o.x, dy = y * 256 - o.y, on = (int32_t)root((uint32_t)(dx * dx) + (uint32_t)(dy * dy)) - o.age * RUN, near = most(0, 256 - (on > 0 ? on / 48 : -on / 64));
      n += (((n * ((near * near * (768 - near * 2)) >> 16)) >> 8) * o.now) >> 8;
    }
    if (!n) { la[i] = lb[i] = 0; continue; }
    const int32_t v = bright_[least(512, n)], p = clip(L_[i] * 640 / most(8, q - D_[i]) - 192, 0, 256);  // mostly the one lamp or the other
    la[i] = v * half_[p], lb[i] = v * half_[256 - p];  // 256 x 1024 to all
  }
}

static inline __attribute__((always_inline)) void put(int32_t x, int32_t y, int32_t a, int32_t b) {  // one LED, from how bright it is for either lamp
  const uint32_t pa = tone_[0][a], pb = tone_[1][b];
  if (!(pa | pb)) return;
  uint32_t p = pa + pb - ((uint32_t)(least((pa >> 10) & 255, (pb >> 10) & 255) >> 1) << 10);
  const uint32_t over = p & 0x10040100u;
  p |= over - (over >> 8);
  PFCanvas::setPixel(x, y, (uint8_t)(p >> 20), (uint8_t)(p >> 10), (uint8_t)p);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k3 = k_[2], open = most(0, 65536 - ((k3 * 25) >> 4)) >> 8, out = (open * (open + 256)) >> 9, late = ((k3 >> 4) * (8192 - (k3 >> 4))) >> 12, inn = least(250, (root((uint32_t)k3 * 8u) + ((k3 * 135) >> 12)) >> 1), still = ((65536 - (((k3 >> 4) * (k3 >> 4)) >> 8)) * 13) >> 4, keep = span(inn, 65536 - ((k3 * 96) >> 8));
  int32_t wait = (65536 - k3) >> 4;  // K3 draws a line along the middle of every slab within its first clicks, the gaps are dark before it is two thirds of the way up, and from there on the lines widen to the faces
  for (int32_t i = 0; i < 4; i++) wait = (wait * wait) >> 12;
  const uint32_t lamp = stir_[2] >> 16;
  const int32_t lx = sine(lamp + 16384u), ly = sine(lamp), far = reach_ * 16;
  for (Wave& o : waves_) o.now = (o.loud * least(UP, o.age) * (300 - ((k_[3] * 2) >> 10)) / (UP << 8) * least(256, most(0, LAST - o.age))) >> 8;  // a tap comes up in a few frames and burns twice as bright where it passes, and it dies away behind more slowly than it comes. With K4 up there is more for it to light and it burns less
  const Seen* seen[ROOM];  // the ones that are on the panel themselves, and not only their light
  int32_t shown = 0;
  count_ = 0;
  for (int32_t k = 0; k < N * 2; k += 3 - two_) {
    const Part& b = p_[k];
    const int32_t ca = mag(b.c), na = mag(b.n), ex = ((b.A * ca + b.B * na) >> 14) + 128, ey = ((b.A * na + b.B * ca) >> 14) + 128;  // how far it goes to the side and up
    const int32_t c = (b.c * ly - b.n * lx) >> 14, p = clip((((c * c) >> 14) * 640 >> 14) - 192, 0, 256), f = (240 * (4096 - wait) + ((least(hold_, b_[k >> 1].warm) * 510 / hold_ * (k3 >> 4)) >> 12) * late) >> 12;  // and with K3 up every slab has a light of its own, for the lamp it faces, and the harder it is pressed the brighter that is
    for (int32_t y = (b.y >> 8) - (TY >> 8); y - ey - far < H * 256; y += TY >> 8) for (int32_t x = (b.x >> 8) - (TX >> 8); x - ex - far < W * 256; x += TX >> 8)  // it can come in on one side while it leaves on the other
      if (x + ex + far > 0 && y + ey + far > 0 && count_ < ROOM) {
        Seen& s = list_[count_++];
        s.b = &b, s.x = x, s.y = y, s.ex = ex, s.ey = ey, s.soft = (least(256, (b.B * 3) >> (3 - two_)) * dim_) >> 8, s.side = two_ < 2 ? 0 : k & 1 ? -1 : 1, s.mid = b_[k >> 1].Q;
        s.y0 = (y - ey + 247) >> 8, s.y1 = (y + ey + 8) >> 8, s.from = ((b.B * (still >> 4)) >> 12) - 128, s.pa = (f * half_[p]) >> 8, s.pb = (f * half_[256 - p]) >> 8, s.rise = 614400 / most(1, b.B);
        if (x + ex > -8 && x - ex < W * 256 + 8 && s.y0 < H && s.y1 >= 0) seen[shown++] = &s;
        const int32_t in = (k3 ? s.from + 256 : 128) + 8 + ((b.R * 77) >> 8);
        s.cu = s.cv = s.su = s.sv = 0, s.lu = s.lv = s.gu = s.gv = 1 << 30, s.iu = s.iv = -1;
        if (ca >= 256) s.su = -b.n * 65536 / b.c, s.cu = x * 256 - span(y * 256, s.su), s.lu = span((b.A + far + 8) * 256, 1073741824 / ca), s.gu = span((b.A + 136) * 256, 1073741824 / ca), s.iu = b.A > in ? span((b.A - in) * 256, 1073741824 / ca) : -1;
        if (na >= 256) s.sv = b.c * 65536 / b.n, s.cv = x * 256 - span(y * 256, s.sv), s.lv = span((b.B + far + 8) * 256, 1073741824 / na), s.gv = span((b.B + 136) * 256, 1073741824 / na), s.iv = b.B > in ? span((b.B - in) * 256, 1073741824 / na) : -1;
      }
  }
  row(0, la_[1], lb_[1], lx, ly);
  for (int32_t y4 = 0, top = 0; y4 < H; y4 += 4) {  // four rows at a time, between one row of light and the next
    top ^= 1, row(y4 + 4, la_[top ^ 1], lb_[top ^ 1], lx, ly);
    memset(cover_, 0, sizeof cover_), memset(whole_, 0, sizeof whole_);
    if (k3) for (auto& row : thru_) for (auto& t : row) t = (int16_t)out;
    if (k3) memset(fa_, 0, sizeof fa_), memset(fb_, 0, sizeof fb_);
    for (int32_t n = 0; n < shown; n++) {  // how much of each LED is behind a body. Only along its edge is it looked at, or all over with K3 up
      const Seen& s = *seen[n];
      const int32_t r0 = most(0, s.y0 - y4), r1 = least(3, s.y1 - y4);
      if (r0 > r1) continue;
      const Part& b = *s.b;
      const int32_t du = 256 * b.c, dv = 256 * b.n;
      for (int32_t r = r0; r <= r1; r++) {
        const int32_t y = y4 + r, cu = s.cu + s.su * y, cv = s.cv + s.sv * y, py = y * 256 - s.y;
        const int32_t i0 = most(0, (most(cu - s.gu, cv - s.gv) + 65535) >> 16), i1 = least(W - 1, least(cu + s.gu, cv + s.gv) >> 16);
        if (i0 > i1) continue;
        int32_t j0 = most(i0, (most(cu - s.iu, cv - s.iv) + 65535) >> 16), j1 = least(i1, least(cu + s.iu, cv + s.iv) >> 16);
        if (j0 > j1) j0 = i1 + 1, j1 = i1;
        int32_t u = (i0 * 256 - s.x) * b.c + py * b.n, v = py * b.c - (i0 * 256 - s.x) * b.n;
        if (!k3) {
          whole_[r][j0] += 256, whole_[r][j1 + 1] -= 256;  // it adds up along the row
          for (int32_t i = i0; i < j0; i++, u += du, v -= dv) cover_[r][i] += clip(128 - off(b, u >> 14, v >> 14), 0, 256);
          u += (j1 + 1 - j0) * du, v -= (j1 + 1 - j0) * dv;
          for (int32_t i = j1 + 1; i <= i1; i++, u += du, v -= dv) cover_[r][i] += clip(128 - off(b, u >> 14, v >> 14), 0, 256);
          continue;
        }
        int16_t *const fa = fa_[r], *const fb = fb_[r];
        for (int32_t i = i0; i < j0; i++, u += du, v -= dv) fill_at(s, u >> 14, v >> 14, keep, cover_[r][i], thru_[r][i], fa[i], fb[i]);
        for (int32_t i = j0; i <= j1; i++, u += du, v -= dv) {
          const int32_t h = 106 + (((b.B - mag(v >> 14)) * s.rise) >> 12);
          cover_[r][i] = 1, thru_[r][i] = (int16_t)keep, fa[i] = (int16_t)most(fa[i], (s.pa * h) >> 8), fb[i] = (int16_t)most(fb[i], (s.pb * h) >> 8);
        }
        for (int32_t i = most(i0, j1 + 1); i <= i1; i++, u += du, v -= dv) fill_at(s, u >> 14, v >> 14, keep, cover_[r][i], thru_[r][i], fa[i], fb[i]);
      }
    }
    const int32_t *const pa = la_[top], *const pb = lb_[top], *const na = la_[top ^ 1], *const nb = lb_[top ^ 1];
    for (int32_t r = 0; r < 4; r++) {
      const int16_t *const cover = cover_[r], *const thru = thru_[r], *const whole = whole_[r], *const fa = fa_[r], *const fb = fb_[r];
      int32_t sum = 0, a1 = pa[0] * (4 - r) + na[0] * r, b1 = pb[0] * (4 - r) + nb[0] * r;
      for (int32_t x = 0; x < W; x += 4) {
        const int32_t i = (x >> 2) + 1, a0 = a1, b0 = b1;
        a1 = pa[i] * (4 - r) + na[i] * r, b1 = pb[i] * (4 - r) + nb[i] * r;
        const int32_t da = a1 - a0, db = b1 - b0;
        int32_t a = a0 * 4, b = b0 * 4;
        const bool clear = !(cover[x] | cover[x + 1] | cover[x + 2] | cover[x + 3]);
        if (k3) {
          if (!clear) for (int32_t j = x; j < x + 4; j++, a += da, b += db) {
            const int32_t w = thru[j];
            put(j, y4 + r, least(560, (((a >> 12) * w) >> 9) + fa[j]), least(560, (((b >> 12) * w) >> 9) + fb[j]));
          }
          else if (out) for (int32_t j = x; j < x + 4; j++, a += da, b += db) put(j, y4 + r, ((a >> 12) * out) >> 9, ((b >> 12) * out) >> 9);
          continue;
        }
        const bool even = !(whole[x] | whole[x + 1] | whole[x + 2] | whole[x + 3]);
        if ((a0 | a1 | b0 | b1) < 4096 || (even && sum)) {  // nothing to see here
          if (!even) sum += whole[x] + whole[x + 1] + whole[x + 2] + whole[x + 3];
          continue;
        }
        if (even && clear) for (int32_t j = x; j < x + 4; j++, a += da, b += db) put(j, y4 + r, a >> 13, b >> 13);
        else for (int32_t j = x; j < x + 4; j++, a += da, b += db) {
          sum += whole[j];
          const int32_t w = 256 - least(256, cover[j] + sum);
          put(j, y4 + r, ((a >> 12) * w) >> 9, ((b >> 12) * w) >> 9);
        }
      }
    }
  }
  PFCanvas::present();
}
}  // namespace GapMode
