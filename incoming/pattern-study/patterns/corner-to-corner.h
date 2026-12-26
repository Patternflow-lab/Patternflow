// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Corner to Corner
// Author:  patternflow-lab
// Lineage: original, pattern round 712; kirigami, the net of turning squares that hinge at their corners, stretched by a function of one complex number so every piece stays square
// Twin:    incoming/pattern-study/patterns/corner-to-corner.js (the JavaScript is the source of truth)
//
// The device's copy of Corner to Corner, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, ten slow angles and three
// pulls. A frame colours a table of the distances from the lamp, about 400 of
// them, and fills the panel from it, one addition and a look-up for an LED.
// Then it works out which part of the net can show and lays out that part,
// about 120 pieces at the opening, of which 50 reach the panel. A piece takes
// nine sines from a table, seventy multiplies and three divisions to find where
// the pulls have put it, and a table of up to 49 colours, from its edge to six
// LEDs in. Where a row of the panel goes into it and out of it are four sums
// that go up by a step from row to row. An LED inside it costs four multiplies
// for how far in it is, and four to lay its colour over what is there. With the
// fourth knob to the right, four more for the satin. No float past update(), no
// libm, no division for an LED, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CornerToCorner {
const char* NAME = "Corner to Corner";
const char* const KNOB_LABELS[4] = {"Cut", "Pieces", "Roll", "Lamp"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, ONE = 65536;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t LIFE = 1080, PULL = 14000;  // how long a pull lasts in ticks, and how far it stretches the sheet at its height, 65536ths
constexpr int32_t BEND = 16500;  // how far the sheet is rolled up when the third knob is at 0, 65536 all the way
constexpr int32_t WIDE = 84000, TILT = -5632;  // as far as a cut opens, 65536 shut, and how the sheet hangs
constexpr int32_t RUN = 6400000;               // how far a pull travels in a tick, 2^32 to a turn
static const int32_t SIZE[5] = {3014656, 1769472, 1048576, 734003, 557056};  // the side of a square for the second knob, 65536ths of an LED
static const int16_t FIRST[3][4] = {{360, 15015, 172, 25}, {0, 13595, 216, 99}, {720, 9845, 187, 91}};  // the first three pulls: how old, which way in 65536ths of a turn, LEDs from crest to crest, and where its crest is, 256 to a turn
static const uint32_t GO[10] = {4842000, 3002000, 2227300, 4871000, 3613000, 12589000, 3873600, 851000, 546000, 1350000};  // how far each slow angle turns in a tick, 2^32 to a turn
static const uint8_t OPEN_[10] = {229, 133, 3, 54, 179, 111, 19, 188, 190, 108};  // where each one opens, 256 to a turn
static const uint32_t GLOW[2][5] = {{0x1e1822, 0x54342c, 0xac6c34, 0xecb464, 0xfff0d0}, {0x20142a, 0x5a2a48, 0xb0545c, 0xec9c80, 0xffe6d4}};  // what comes through, far from the lamp to near it, amber and rose
static const uint32_t NIGHT[2][3] = {{0x18162e, 0x1c2140, 0x242c50}, {0x18162e, 0x261e3e, 0x34284e}};  // a square against the light, from shut to open, the two ways they turn
static const uint32_t SATIN[5] = {0x0a1020, 0x123448, 0x24706c, 0x94b890, 0xfff0c8};  // a square with the lamp on it
constexpr int32_t SKIN = 24000, FAR_ = 1 << 30;  // how far past its edge a piece can still tint an LED, 65536ths, and far enough
constexpr uint32_t DARK = 0x281428, SHUT = 0x0c0a14;

float cutK = 0.0f, piecesK = 2.0f, rollK = 0.0f, lampK = 0.06f;  // where the Lab opens them

struct Wave {
  int32_t a, c, s, at, px, py, qx, qy, r, far;
};

static uint32_t* P = nullptr;  // the panel, red, green and blue in one word
static int32_t SIN[1025], ASIN[1025], COSH[258], SINH[258], EXP[513];
static int16_t RIM[49];
static uint16_t ROOT[512], F[512];
static uint32_t G[512], SHEEN[64], ph[10], where_[3];
static int32_t k_[4], want[4], off_[4], id_[4], age[3], way[3], long_[3], go_[3], tap_, acc;
static bool fresh = true;
// what draw() works out once for all the pieces of a frame
static Wave wave[3];
static bool tri;
static int32_t star, whole, roll_, far_, lx, ly, burst, cm, pull, L, A, B, lean, dx_, dy_, tilt, flat, lap, reach, middle, e1x, e1y, e2x, e2y, ox, oy, odd0, kv_, ku_, move_, room;
static bool wrap, lit_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mul(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 16); }
static inline int32_t mul48(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 32); }
static inline int32_t m24(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 24); }
static inline int32_t div(int32_t a, int32_t b) {  // most of them fit a division of 32 bits
  if (a > -32768 && a < 32768) return a * ONE / b;
  return (int32_t)((int64_t)a * ONE / b);
}
static inline int32_t floordiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((b - 1 - a) / b); }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + mul(b - a, t); }
static inline int32_t soft(int32_t t) { return mul(mul(t, t), 3 * ONE - 2 * t); }
static uint32_t root(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  for (; b; b >>= 2) {
    if (v >= r + b) v -= r + b, r = (r >> 1) + b;
    else r >>= 1;
  }
  return r;
}
static int32_t root64(uint64_t v) {
  uint64_t r = 0, b = 1ull << 62;
  while (b > v) b >>= 2;
  for (; b; b >>= 2) {
    if (v >= r + b) v -= r + b, r = (r >> 1) + b;
    else r >>= 1;
  }
  return (int32_t)r;
}
// two colours, t in 256ths
static inline uint32_t blend(uint32_t a, uint32_t b, uint32_t t) {
  return ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >> 8) & 0xff00);
}
static uint32_t ramp(const uint32_t* p, int32_t v, int32_t last) {  // v from 0 to 65536
  const int32_t u = clip(v, 0, ONE) * last, i = imin(last - 1, u >> 16);
  return blend(p[i], p[i + 1], (u - i * ONE) >> 8);
}
// the sine and cosine of an angle in 65536ths of a turn, and back
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t asin16(int32_t v) {
  const int32_t i = imin(1023, v >> 6);
  return ASIN[i] + (((ASIN[i + 1] - ASIN[i]) * (v - i * 64)) >> 6);
}
static int32_t exp16(int32_t v) {
  const int32_t u = clip(v, -262144, 262000) + 262144, i = u >> 10, r = u & 1023;
  return mul(EXP[i], ONE + r + ((r * r) >> 17));
}
// a little over the logarithm of 1 + v
static int32_t log16(int32_t v) { return div(mul(v, 6 * ONE + v), 6 * ONE + 4 * v); }
static inline int32_t sw(int32_t i) { return sin16((int32_t)(ph[i] >> 16)); }
static int32_t side(int32_t v) {
  const int32_t n = imin(3, v >> 16);
  return mix(SIZE[n], SIZE[n + 1], v - n * ONE);
}

void setup() {
  if (!P) P = (uint32_t*)PFMem::alloc(W_ * H_ * sizeof(uint32_t));
  for (int32_t i = 0; i <= 256; i++) {  // a quarter of the sine from its powers, 2^24 to one
    const int32_t x = (int32_t)(((int64_t)105414357 * i) >> 10);
    int32_t t = x, v = x;
    for (int32_t n = 2; n < 14; n += 2) t = -(m24(m24(t, x), x) / (n * (n + 1))), v += t;
    v = (v + 128) >> 8;
    SIN[i] = SIN[512 - i] = v;
    SIN[512 + i] = SIN[1024 - i] = -v;
  }
  SIN[1024] = SIN[512] = 0;
  for (int32_t i = 0, j = 0; i <= 1024; i++) {  // the angle whose sine is i/1024
    while (j < 255 && SIN[j + 1] <= i * 64) j++;
    ASIN[i] = j * 64 + ((i * 64 - SIN[j]) * 64) / (SIN[j + 1] - SIN[j]);
  }
  int32_t g = 16777216, h = g;
  for (int32_t i = 0; i <= 257; i++) COSH[i] = (g + h + 256) >> 9, SINH[i] = (g - h + 256) >> 9, g = m24(g, 16888998), h = m24(h, 16666174);
  g = 1048576, h = 16777216;
  for (int32_t i = 0; i <= 256; i++) EXP[256 + i] = (g + 8) >> 4, EXP[256 - i] = (h + 128) >> 8, g = m24(g, 17041419), h = m24(h, 16517109);
  g = 16777216;
  for (int32_t i = 0; i <= 48; i++) RIM[i] = (int16_t)((g * imin(16, 48 - i) + 524288) >> 20), g = m24(g, 15859549);
  for (int32_t i = 0; i < 64; i++) SHEEN[i] = ramp(SATIN, i * 1040, 4);
  for (int32_t i = 0; i < 512; i++) ROOT[i] = (uint16_t)root((uint32_t)(i * 32 + 64) * 65536u);
  for (int32_t i = 0; i < 4; i++) off_[i] = id_[i] = 0;
  tap_ = acc = 0;
  fresh = true;
}

// How far the sheet has slid, in pieces, for the squares and for the triangles.
static void slide(int32_t i, int32_t by) {
  off_[i] += by;
  while (off_[i] < 0) off_[i] += ONE, id_[i]++;
  while (off_[i] >= ONE) off_[i] -= ONE, id_[i]--;
}
// A new pull: which way it runs, how long it is, and up the panel or down.
static void renew(int32_t i) {
  const uint32_t r = esp_random(), q = esp_random();
  age[i] = 0, way[i] = 16384 + ((((int32_t)(r >> 16) - 32768) * 9000) >> 15), long_[i] = 180 + (int32_t)(((r & 65535) * 80) >> 16), where_[i] = q, go_[i] = q & 256 ? RUN : -RUN;
}
static void step() {
  for (int32_t i = 0; i < 3; i++) {
    where_[i] += (uint32_t)go_[i];
    if (++age[i] >= LIFE) renew(i);
  }
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 2;
  for (int32_t i = 0; i < 10; i++) ph[i] += GO[i];
  const int32_t go = 2785 + mul(5570, imax(0, -k_[2])), l = mul(side(k_[1]), 78643), a = -div(mul(go, sin16(TILT)), l), b = -div(mul(go, cos16(TILT)), l), tb = div(b, 113512);
  slide(0, a), slide(1, b), slide(2, div(a, 131072) - (tb >> 1)), slide(3, tb);
  if (tap_ && ++tap_ > 200) tap_ = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &piecesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rollK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  const float kv[4] = {cutK, piecesK, rollK, lampK};
  for (int32_t i = 0; i < 4; i++) want[i] = clip(PFMath::ifloor(kv[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256) * 256;
  if (fresh) {
    fresh = false;
    for (int32_t i = 0; i < 10; i++) ph[i] = ((uint32_t)OPEN_[i] << 24) + (esp_random() >> 6);
    for (int32_t i = 0; i < 3; i++) age[i] = FIRST[i][0], way[i] = FIRST[i][1], long_[i] = FIRST[i][2], where_[i] = ((uint32_t)FIRST[i][3] << 24) + (esp_random() >> 6), go_[i] = i & 1 ? -RUN : RUN;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) tap_ = 1;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// How far a place is from the lamp, squared, as a place in G; 256ths of an LED.
static inline int32_t across(int32_t x) { return (((x - lx) * (x - lx)) >> 8) * 369 >> 8; }
static inline int32_t down(int32_t y) { return ((y - ly) * (y - ly)) >> 8; }

// One piece: its middle and half its length and breadth in 65536ths of an LED, how it is turned, which of the two ways, and how far the cuts round it are open.
template <bool TRI, bool FRONT>
static void paint(int32_t X, int32_t Y, int32_t an, int32_t ha, int32_t hb, int32_t odd, int32_t f) {
  const int32_t c = cos16(an), n = sin16(an), ac = iabs(c), as = iabs(n);
  const int32_t ex = (TRI ? ha : mul(ac, ha) + mul(as, hb)) + SKIN, ey = (TRI ? ha : mul(as, ha) + mul(ac, hb)) + SKIN;
  const int32_t y0 = imax(0, (Y - ey + 32767) >> 16), y1 = imin(H_ - 1, (Y + ey - 32768) >> 16);
  if (X + ex < 32768 || X - ex > W_ * ONE - 32768 || y0 > y1 || hb < 20000) return;
  const int32_t at = (across(clip(X >> 8, 0, W_ * 256)) + down(clip(Y >> 8, 0, H_ * 256))) >> 13;
  const uint32_t edge = G[at], front = F[at], base = blend(ramp(NIGHT[odd], f * 256, 2), SHUT, (far_ * 230) >> 16);
  const int32_t shine = ((90 - ((far_ * 60) >> 16) + ((f * 140) >> 8)) * (256 - (int32_t)front)) >> 8;
  // what an LED of it shows, by how far in it is, in eighths of an LED
  uint32_t lit[52];
  const int32_t top = imin(48, (hb >> 13) + 3);
  for (int32_t i = 0; i <= top; i++) lit[i] = blend(base, edge, (RIM[i] * shine) >> 8);
  const int32_t hollow = star * 97, ia = hollow ? div(hollow, ha) : 0, ib = hollow ? div(hollow, hb) : 0, ka = mul(ha, hollow) - star * 35, kb = mul(hb, hollow) - star * 35, ea = ha - kb, eb = hb - ka;
  // the box it lies in, and where a row of the panel goes into the box and out of it: between its two ends, and between its two sides
  const int32_t fy = y0 * ONE + 32768 - Y, fx = 32768 - X;
  int32_t s1 = 0, l1 = -FAR_, r1 = FAR_, s2 = 0, l2 = -FAR_, r2 = FAR_;
  if (ac > 900) {
    const int32_t p = div(TRI ? -(ha >> 1) - SKIN : -ha - SKIN, c), q = TRI ? div(ha + 2 * SKIN, c) : -p;
    s1 = -div(n, c), l1 = X + mul(s1, fy) + imin(p, q), r1 = X + mul(s1, fy) + imax(p, q);
  }
  if (as > 900) {
    const int32_t p = iabs(div(TRI ? mul(ha, 56756) + 2 * SKIN : hb + SKIN, n));
    s2 = div(c, n), l2 = X + mul(s2, fy) - p, r2 = X + mul(s2, fy) + p;
  }
  int32_t un = mul(fy, n) + mul(fx, c), vn = mul(fy, c) - mul(fx, n);
  // satin: the light falls across it from below, and how much it gets goes with how it is turned
  int32_t gx = 0, gy = 0, gn = 0;
  if (FRONT) {
    const int32_t R = TRI ? ha : ha + hb;
    gx = -234881024 / (R >> 8), gy = -402653184 / (R >> 8), gn = 30 * ONE + cos16(2 * an + 9000) * 11 + mul(fx, gx) + mul(fy, gy);
  }
  uint32_t* line = P + y0 * W_;
  for (int32_t y = y0; y <= y1; y++, line += W_, l1 += s1, r1 += s1, l2 += s2, r2 += s2, un += n, vn += c, gn += gy) {
    const int32_t x0 = imax(0, (imax(l1, l2) + 32767) >> 16), x1 = imin(W_ - 1, (imin(r1, r2) - 32768) >> 16);
    int32_t u = un + x0 * c, v = vn - x0 * n;
    for (int32_t x = x0; x <= x1; x++, u += c, v -= n) {
      const int32_t au = iabs(u), av = iabs(v), a8 = au >> 8, b8 = av >> 8;
      const int32_t e = TRI ? (ha >> 1) - imax(-u, (u >> 1) + ((b8 * 56756) >> 8)) : imin(ea - au + ((((b8 * b8) >> 8) * ib) >> 8), eb - av + ((((a8 * a8) >> 8) * ia) >> 8));  // its sides are hollow
      uint32_t l = lit[clip(e >> 13, 0, top)];
      if (FRONT) l = blend(l, SHEEN[clip((gn + x * gx) >> 16, 0, 63)], front);
      line[x] = blend(line[x], l, clip((e >> 8) + 82, 0, 256));
    }
  }
}

// Where the pulls and the roll have put one piece of the net.
static void piece(int32_t i, int32_t j, int32_t h) {
  int32_t x = i * e1x + j * e2x + ox, y = i * e1y + j * e2y + oy;
  if (h) x += (e1x + e2x) / 3, y += (e1y + e2y) / 3;
  if (wrap) x -= lap * floordiv(x + (lap >> 1), lap);
  else if (roll_ && mul(mul(exp16(mul48(-y - move_, ku_)), reach), sin16(mul48(iabs(x) - room, kv_))) > 33 * ONE) return;
  const int32_t odd = tri ? h : (i + j + odd0) & 1;
  int32_t turn = tilt, big = ONE, open = cm, stretch = ONE;
  if (pull) {  // three pulls, and the sheet gives by a function of one complex number
    int32_t dr = ONE, di = 0, mx = 0, my = 0;
    for (const Wave& w : wave) {
      const int32_t p = mul(x, w.px) + mul(y, w.py) - w.at, q = clip(mul(x, w.qx) + mul(y, w.qy), -ONE, ONE), v = iabs(q), n = v >> 8, f = v & 255;
      const int32_t ch = COSH[n] + (((COSH[n + 1] - COSH[n]) * f) >> 8), sh0 = SINH[n] + (((SINH[n + 1] - SINH[n]) * f) >> 8), sh = q < 0 ? -sh0 : sh0, sp = sin16(p), cp = cos16(p);
      const int32_t cr = mul(cp, ch), ci = -mul(sp, sh), sr = mul(sp, ch), si = mul(cp, sh);
      dr += mul(w.a, cr + ((mul(cr, cr) - mul(ci, ci)) >> 1) - 16384), di += mul(w.a, ci + mul(cr, ci));
      const int32_t re = mul(w.r, sr + ((mul(sr, cr) - mul(si, ci)) >> 2)), im = mul(w.r, si + ((mul(sr, ci) + mul(si, cr)) >> 2));
      mx += mul(re, w.c) - mul(im, w.s), my += mul(re, w.s) + mul(im, w.c);
    }
    x += mx, y += my;
    const int32_t r = clip(div(di, imax(4096, dr)), -ONE, ONE), r2 = mul(r, r);
    stretch = mul(dr, ONE + mul(r2, 32277 - mul(r2, 5131))), open = mul(cm, stretch);
    turn += mul(r, 10381 - mul(r2, 3011 - mul(r2, 827)));
  }
  if (roll_) {
    const int32_t u = mul48(-y, ku_), v = mul48(x, kv_), out = mul(big = exp16(u), reach);
    if (out < 4 * ONE || out > middle + 90 * ONE) return;
    x = mul(out, sin16(v)), y = middle - mul(out, cos16(v)), turn += v;
    open = mix(open, mix(78643 + mul(13107, sin16(mul(u, 33378) - (int32_t)(ph[5] >> 16))) + mul(3277, sw(6)), 67600, far_), ONE - flat);
  }
  if (burst) {  // a tap: a front goes out from the middle, and behind it every cut stands open
    const int32_t d = (iabs(x) + iabs(y)) >> 1, w = clip(tap_ * 4 * ONE - d, 0, 16 * ONE) >> 4;
    open = mix(open, WIDE, mul(w, burst));
  }
  const int32_t wide = clip(open, ONE, WIDE), f = ((wide - ONE) * 633) >> 16;  // 0 shut, 178 as wide as it goes
  int32_t ha, hb, an;
  if (tri) {
    const int32_t at = 57672 + mul(wide - ONE, 19000), t = 16384 - asin16(at);
    an = turn + 5461 + (h ? 32768 - t : t), ha = hb = mul(mul(mul(L, 51800), big), mul(whole, div(mul(cm, stretch), at)));
  } else {
    const int32_t t = asin16(mul(mul(wide, wide) - ONE, lean)) >> 1, c = cos16(t), n = sin16(t);
    const int32_t q = mul(mul(whole, big), mul(stretch, imin(div(dx_, mul(A, c) + mul(B, n)), div(dy_, mul(A, n) + mul(B, c)))));
    an = turn + (odd ? t : -t), ha = mul(A, q) >> 1, hb = mul(B, q) >> 1;
  }
  const int32_t X = x + 32 * ONE, Y = y + 64 * ONE;
  if (tri) lit_ ? paint<true, true>(X, Y, an, ha, hb, odd, f) : paint<true, false>(X, Y, an, ha, hb, odd, f);
  else lit_ ? paint<false, true>(X, Y, an, ha, hb, odd, f) : paint<false, false>(X, Y, an, ha, hb, odd, f);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t cut = k_[0], slat = cut < -32768 ? 0 : imax(0, k_[2]), come = k_[3] > 3932 ? ((k_[3] - 3932) * 170) / 61604 - 20 : -20;
  tri = cut < -32768, far_ = imax(0, -k_[3]), roll_ = k_[2] < 0 ? BEND + mul(-k_[2], ONE - BEND) : BEND - k_[2];
  if (roll_ <= 1600) roll_ = 0;
  star = imax(0, 40 - ((far_ * 40) >> 16)) + ((imax(0, cut) * 244) >> 16), whole = cut < 0 ? imin(ONE, 24576 + iabs(cut + 32768) * 3) : ONE;
  // the lamp behind, and what comes through at each distance from it, squared
  lit_ = come > -20;
  lx = 8192 + ((sw(1) * 12 + sw(3) * 9) >> 8), ly = 16384 + ((sw(2) * 26 + sw(4) * 18) >> 8);
  const int32_t fade = mix(780 + ((sw(9) * 150) >> 16), 546, far_), hue = 128 + (sw(8) >> 9);
  uint32_t glow[5];
  for (int32_t i = 0; i < 5; i++) glow[i] = blend(GLOW[0][i], GLOW[1][i], hue);
  const int32_t last = (imax(across(0), across(W_ * 256)) + imax(down(0), down(H_ * 256))) >> 13;  // no LED is further off, and it stays under 500
  for (int32_t i = 0; i <= last; i++) {
    const int32_t d = ROOT[i];
    G[i] = ramp(glow, imax(6554, 73400 - ((d * fade) >> 8)), 4), F[i] = 0;
    if (come * 256 > d) F[i] = (uint16_t)(soft(imin(((come * 256 - d) * 32) / 5, ONE)) >> 8), G[i] = blend(G[i], DARK, F[i]);
  }
  int32_t col[W_];
  for (int32_t x = 0; x < W_; x++) col[x] = across(x * 256 + 128);
  uint32_t* o = P;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t r = down(y * 256 + 128);
    for (int32_t x = 0; x < W_; x++) *o++ = G[(col[x] + r) >> 13];
  }

  // half a piece's length and breadth, and how far apart they stand when a pull is halfway
  burst = tap_ ? (tap_ < 20 ? div(tap_, 20) : div(200 - tap_, 180)) : 0;
  flat = clip((24000 - roll_) * 16, 0, ONE);
  cm = mix(mix(74000 + mul(sw(0), 1966), 67600, far_), 90000, burst), pull = mul(mul(flat, ONE - mul(47186, far_)), ONE - mul(26000, slat));
  L = side(k_[1]), A = mul(L, ONE + mul(68000, slat)), B = mul(L, ONE - mul(36000, slat)), lean = div(2 * mul(A, B), mul(A, A) + mul(B, B));
  const int32_t half = asin16(mul(mul(cm, cm) - ONE, lean)) >> 1, cell = mul(L, cm);
  dx_ = mul(A, cos16(half)) + mul(B, sin16(half)), dy_ = mul(A, sin16(half)) + mul(B, cos16(half));
  // the two steps of the net the pieces hang in, before it is tilted
  const int32_t ax = tri ? mul(cell, 131072) : dx_, bx = tri ? ax >> 1 : 0, by = tri ? mul(cell, 113512) : dy_;
  int32_t n1 = 0, n2 = 0;
  tilt = TILT, lap = reach = middle = kv_ = ku_ = 0;
  if (roll_) {  // rolled up, the net has to meet itself again after one turn, a whole number of steps each way
    const int32_t n = (int32_t)imin(300 * ONE, div(clip(div(173 * ONE, L), 8 * ONE, 24 * ONE), roll_)), nx = mul(n, 56210), ny = mul(n, 33693);  // how many squares would go round
    n2 = imax(1, (div(mul(ny, cell), by) + 32768) >> 16), n1 = (div(mul(nx, cell) - n2 * bx, ax) + 32768) >> 16;
    if (!tri && ((n1 + n2) & 1)) n1++;
    const int32_t cx = n1 * ax + n2 * bx, cy = n2 * by;
    lap = root64((uint64_t)((int64_t)(cx >> 8) * (cx >> 8) + (int64_t)(cy >> 8) * (cy >> 8))) * 256;  // once round
    tilt -= (int32_t)((int64_t)(mul(cy, 56210) - mul(cx, 33693)) * 10430 / lap);
    reach = mul(lap, 10430), middle = mul(reach, ONE - mul(roll_, mul(roll_, roll_)));
    kv_ = (int32_t)(((int64_t)10430 << 32) / reach), ku_ = (int32_t)(((int64_t)ONE << 32) / reach);
  }
  if (!roll_) tilt += mul(sw(7), 1600);
  const int32_t ct = cos16(tilt), st = sin16(tilt), s = tri ? 2 : 0;
  e1x = mul(ax, ct), e1y = mul(ax, st), e2x = mul(bx, ct) - mul(by, st), e2y = mul(bx, st) + mul(by, ct);
  ox = mul(e1x, off_[s]) + mul(e2x, off_[s + 1]), oy = mul(e1y, off_[s]) + mul(e2y, off_[s + 1]), odd0 = id_[0] + id_[1];
  for (int32_t i = 0; i < 3; i++) {
    Wave& w = wave[i];
    const int32_t c = cos16(way[i]), n = sin16(way[i]), l = long_[i], up = sin16((age[i] * 32768) / LIFE), edge = imin(256, (int32_t)((int64_t)((roll_ ? 58 : 32) * iabs(n) + (roll_ ? 84 : 64) * iabs(c)) * 946 / ((int64_t)l * ONE)));
    w.a = div(mul(mul(PULL, pull), mul(up, up)), imax(ONE, mul(COSH[edge], 55000)));  // the longer its crest runs across the panel, the more it grows towards the edge, so it starts lower
    w.c = c, w.s = n, w.at = (int32_t)(where_[i] >> 16), w.px = c / l, w.py = n / l, w.qx = (-n * 946) / (l * 256), w.qy = (c * 946) / (l * 256), w.r = mul(w.a * l, 10430), w.far = mul(w.r, COSH[edge] + 8000);
  }

  // which of the net can show, before it is pulled and rolled: how far to either side, how far up and down, and how far a pull can bring a piece in
  wrap = roll_ && middle < 84 * ONE, move_ = wave[0].far + wave[1].far + wave[2].far, room = move_ + (tri ? mul(L, 150000) : mul(A + B, 29491));
  int32_t xm = 33 * ONE + room, ya = -65 * ONE - room, yb = 65 * ONE + room;
  if (roll_) {
    const int32_t low = imax(4 * ONE, middle - 66 * ONE), high = middle + 74 * ONE;
    ya = -room - (high > reach ? mul(reach, log16(div(high, reach) - ONE)) : 0), yb = room;
    if (low < reach) {
      const int64_t in = ((int64_t)reach * log16(div(reach, low) - ONE)) >> 16, most = ((int64_t)reach * 200000) >> 16;
      yb += (int32_t)(in < most ? in : most);
    }
    if (!wrap) xm = room + mul(lap, asin16(div(33 * ONE, root64((uint64_t)((int64_t)(low >> 8) * (low >> 8)) + 71368704u) * 256)));
  }
  const int32_t kinds = tri ? 1 : 0;
  if (wrap) {  // rolled right round: every piece of the net once, n2 rows of them
    for (int32_t j = 0; j < n2; j++) {
      const int32_t at = j * e2y + oy, a = (ya - at) / e1y, b = (yb - at) / e1y;
      for (int32_t i = imin(a, b) - 1; i <= imax(a, b) + 1; i++)
        for (int32_t h = 0; h <= kinds; h++) piece(i, j, h);
    }
  } else {
    const int64_t net = (int64_t)ax * by, lo = (int64_t)e1x * (ya - oy) + (int64_t)e1y * (xm + ox), hi = (int64_t)e1x * (yb - oy) - (int64_t)e1y * (xm - ox);
    const int32_t j0 = lo >= 0 ? (int32_t)(lo / net) : -(int32_t)((net - 1 - lo) / net), j1 = (hi >= 0 ? (int32_t)(hi / net) : -(int32_t)((net - 1 - hi) / net)) + 1;
    for (int32_t j = j0; j <= j1; j++) {
      const int32_t x0 = j * e2x + ox, y0 = j * e2y + oy, i1 = imin(floordiv(xm - x0, e1x), floordiv(y0 - ya, -e1y));
      for (int32_t i = imax(floordiv(-xm - x0, e1x), floordiv(y0 - yb, -e1y)) + 1; i <= i1; i++)
        for (int32_t h = 0; h <= kinds; h++) piece(i, j, h);
    }
  }
  const uint32_t* q = P;
  for (int32_t y = 0; y < H_; y++)
    for (int32_t x = 0; x < W_; x++, q++) PFCanvas::setPixel(x, y, *q >> 16, (*q >> 8) & 255, *q & 255);
  PFCanvas::present();
}
}  // namespace CornerToCorner
