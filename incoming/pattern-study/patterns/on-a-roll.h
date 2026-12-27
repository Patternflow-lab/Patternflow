// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: On a Roll
// Author:  patternflow-lab
// Lineage: original, pattern round 741; the winds follow Archimedes' spiral, so the roll and the ribbon it lays down always add up to one length, and the road follows Langbein and Leopold's curve for a river that meanders (1966)
// Twin:    incoming/pattern-study/patterns/on-a-roll.js (the JavaScript is the source of truth)
//
// The device's copy of On a Roll, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 9 ms a frame where the knobs open and 11 ms at the slowest, all
// four knobs at the top. An arc of what lies flat is asked only about the LEDs in
// the slanted box it fits in, a row at a time, and how far off the middle of the
// ribbon an LED is comes out of a table of 2305 square roots. On a roll every other
// LED is worked out and the one between is halfway, but not near the middle. The
// ribbon goes straight on to the row, and the shadow round it is that same shape
// from three or five rows above.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it. The square roots are whole numbers, worked
// out a bit at a time.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace OnARoll {
const char* NAME = "On a Roll";
const char* const KNOB_LABELS[4] = {"Unroll", "Bends", "Swing", "Paint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, Q_ = 16384, K_ = 28, EDGE = 8, LEAN = 5, ROW = W_ + EDGE, LUT = 128, PAD = 16;  // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the arcs in the road, and how far a shadow can fall
constexpr int32_t BANDS = 5, SET = 1 + BANDS, SETS = 5;
constexpr uint32_t PAINT[SET * SETS] = {  // the ground, then the stripes from one edge of the ribbon to the other
  0x30b8e0, 0xfff4d8, 0xffc830, 0xff7828, 0xe82850, 0x701058,
  0x2430b0, 0xffffff, 0xffb8d0, 0xff5890, 0xd82068, 0x600848,
  0xffc030, 0xffffff, 0x70e0e0, 0x10a0c0, 0x1858b0, 0x181858,
  0xff6858, 0xfff0c0, 0x90e8b0, 0x20b098, 0x107088, 0x102858,
  0x5a1c8c, 0xfff0a0, 0xffb050, 0xff5858, 0xd02890, 0x301070,
};
constexpr int32_t SWING[8] = {66, 66, 78, 86, 92, 98, 102, 102}, RUN[8] = {160, 160, 230, 300, 430, 640, 960, 960};  // how far the road turns off its line, in degrees, and how many ticks it takes to roll down it, by how many times it crosses
constexpr int32_t WAIT = 24, TWIST = 84;  // ticks it rocks before it goes, and how long it takes to turn over

float unrollK = 0.0f, bendsK = 2.0f, swingK = 0.0f, paintK = 0.06f;  // where the Lab opens them

struct Spot { int32_t x, y, h, ax, ay, R; };
struct Part { int32_t roll, x, y, R, hub, all, a, face, turn, big, ax, ay, hx, hy, hc, hs, tx, ty, tc, ts, l1, l2, from, t0, tm, cx, cy, A, B, ix, iy, sh, inv; };
struct Layer { int32_t n, first, sx, sy, dark, x, y, lo[EDGE], hi[EDGE]; uint32_t seen; uint8_t was[ROW * EDGE]; };
static Part part_[K_ + 2];
static Layer layer[3];  // what lies flat, and the two rolls on top of it
static int16_t bow[2305];
static uint32_t lut[2 * (LUT + 2 * PAD)], line[ROW], rows[H_ + LEAN];  // and which parts each row crosses, a bit to a part
static int32_t shade[ROW], k_[4], want[4], sin_[1026], arc[258], hyp[258], jx[K_ + 1], jy[K_ + 1], jh[K_ + 1];
static int32_t acc = 0, tapped = 0, time_ = 0, trip = 0, low = 0, kept = 0, up_ = 0, side = 1, face_ = 1, turn_ = 0, way = 1, twist = 0, cross_ = 1024;  // the road, and where on it the ribbon lies
static int32_t rr[ROW + 2], aa[ROW + 2], n_ = K_, seg = 64, L_ = 2560, w_ = 640, from_ = 0, to_ = 0, pr = 0, pa = 0, out_ = 0, in_ = 0, parts = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static int32_t root(int32_t v) {  // the whole part of a square root
  if (v <= 0) return 0;
  uint32_t n = (uint32_t)v, r = 0, b = 1u << ((31 - __builtin_clz(n)) & ~1);
  while (b) { const uint32_t t = r + b; r >>= 1; if (n >= t) n -= t, r += b; b >>= 2; }
  return (int32_t)r;
}
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023; return sin_[i] + (((sin_[i + 1] - sin_[i]) * (a & 63)) >> 6); }
static inline int32_t cosine(int32_t a) { return sine(a + Q_); }
static inline int32_t ease(int32_t t) { return t <= 0 ? 0 : t >= Q_ ? Q_ : (((t * t) >> 14) * (3 * Q_ - 2 * t)) >> 14; }
static inline void polar(int32_t x, int32_t y) {  // how far off and which way round, 65536 to a turn
  const int32_t ax = mag(x), ay = mag(y), big = ax > ay ? ax : ay, small_ = ax > ay ? ay : ax;
  if (!big) { pr = pa = 0; return; }
  const int32_t q = small_ * 4096 / big, i = q >> 4, f = q & 15;
  pr = (big * (hyp[i] + (((hyp[i + 1] - hyp[i]) * f) >> 4))) >> 14;
  int32_t a = arc[i] + (((arc[i + 1] - arc[i]) * f) >> 4);
  if (ay > ax) a = Q_ - a;
  if (x < 0) a = 32768 - a;
  pa = (y < 0 ? -a : a) & 65535;
}
static inline int32_t roll(int32_t t) { return t <= 0 ? 0 : t >= Q_ ? Q_ : t < 3277 ? (((t * t) >> 14) * 25) >> 3 : t > Q_ - 3277 ? Q_ - (((((Q_ - t) * (Q_ - t)) >> 14) * 25) >> 3) : ((t - 1638) * 5) >> 2; }  // it gets going, and then it rolls at one speed
static inline int32_t far_(int32_t x, int32_t y) {  // only how far off
  const int32_t ax = mag(x), ay = mag(y), big = ax > ay ? ax : ay, small_ = ax > ay ? ay : ax;
  if (!big) return 0;
  const int32_t q = small_ * 4096 / big, i = q >> 4;
  return (big * (hyp[i] + (((hyp[i + 1] - hyp[i]) * (q & 15)) >> 4))) >> 14;
}
static inline int32_t winds(int32_t l, int32_t w) { return root(l * 4096 / w * 5215) * 8; }  // how many times round a length goes, 65536 to a turn
static inline int32_t between(const int32_t* t, int32_t c) { return t[c >> 8] + (((t[(c >> 8) + 1] - t[c >> 8]) * (c & 255)) >> 8); }
static Spot along(int32_t j, int32_t l) {  // the point this far along arc j, which way the road heads there, and the middle of the arc
  const int32_t h = jh[j], turn = jh[j + 1] - h, x = jx[j], y = jy[j];
  Spot p;
  p.h = h + turn * l / seg, p.R = p.ax = p.ay = 0;
  if (turn < 128 && turn > -128) { p.x = x + ((cosine(h) * l) >> 14), p.y = y + ((sine(h) * l) >> 14); return p; }
  const int32_t R = p.R = seg * 10430 / turn;
  p.ax = x + ((R * cosine(h + Q_)) >> 14), p.ay = y + ((R * sine(h + Q_)) >> 14);
  p.x = p.ax - ((R * cosine(p.h + Q_)) >> 14), p.y = p.ay - ((R * sine(p.h + Q_)) >> 14);
  return p;
}
static Spot at(int32_t l) { const int32_t j = clip(l / seg, 0, n_ - 1); return along(j, l - j * seg); }
static void road() {  // where it goes, corner to corner and top to bottom however many bends there are
  const int32_t c = cross_, k3 = k_[2], n = n_ = 4 + (c >> 6);
  int32_t deg = between(SWING, c) * 256, x = 0, y = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0;  // 256ths of a degree
  deg = (deg * (256 + ((k3 * (k3 < 0 ? 146 : 73)) >> 8))) >> 8;
  deg += (((deg * sine(time_ * 90)) >> 14) * 5) >> 8;  // it breathes a little
  deg = least(deg, 118 * 256);
  const int32_t swing = deg * 182 / 256, line_ = (up_ ? -Q_ : Q_) + ((sine(time_ * 37) * 1500) >> 14);
  for (int32_t j = 0; j <= n; j++) {
    jh[j] = line_ + side * ((swing * sine(j * c * 128 / n)) >> 14);
    if (!j) continue;
    const int32_t h = (jh[j] + jh[j - 1]) >> 1;
    x += cosine(h) >> 4, y += sine(h) >> 4, x0 = least(x0, x), x1 = most_(x1, x), y0 = least(y0, y), y1 = most_(y1, y);
  }
  seg = least((50 << 16) / most_(1, x1 - x0), (106 << 16) / most_(1, y1 - y0)), L_ = seg * n, w_ = clip((3700 << 12) / L_, 448, 1728);  // the longer it is the thinner, so there is always as much of it
  to_ = (L_ * out_) >> 14, from_ = (L_ * in_) >> 14;
  jx[0] = jy[0] = x0 = x1 = y0 = y1 = 0;
  for (int32_t j = 0; j < n; j++) { const Spot p = along(j, seg); x = jx[j + 1] = p.x, y = jy[j + 1] = p.y, x0 = least(x0, x), x1 = most_(x1, x), y0 = least(y0, y), y1 = most_(y1, y); }
  const int32_t mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
  int32_t all = 0, gx = 0, gy = 0;
  for (int32_t i = 0; i < 2; i++) {  // laid out it lies in the middle, but as long as a roll is big that is what stays there
    const int32_t l = i ? from_ : L_ - to_, d = i ? -side : side, r = (winds(l, w_) * w_) >> 16, g = ease(clip((r + (w_ >> 1) - 512) * 10, 0, Q_));
    const Spot p = at(i ? from_ : to_);
    all += g, gx += ((mx - p.x - d * ((cosine(p.h + Q_) * r) >> 14)) * g) >> 6, gy += ((my - p.y - d * ((sine(p.h + Q_) * r) >> 14)) * g) >> 6;
  }
  all = most_(all, Q_) >> 6;
  const int32_t ox = W_ * 32 - mx + gx / all, oy = H_ * 32 - my + gy / all;
  for (int32_t j = 0; j <= n; j++) jx[j] += ox, jy[j] += oy;
}
static inline int32_t crossings() { return (2 + ((want[1] + 128) >> 8)) * 256; }
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  const int32_t d = crossings() - cross_, go = d / 12, k1 = k_[0];
  cross_ += go ? go : clip(d, -1, 1), time_ = (time_ + 1) & 0xffffff;
  int32_t run = between(RUN, cross_), lag = run, top = Q_, bottom = 0;  // how long an end takes to roll, how long after the first the other one sets off, and how much of the ribbon a roll has at most and at least
  if (k1 < 0) lag = (run * (256 + ((k1 * 236) >> 8))) >> 8, run = ((2 * run - lag) * (256 + ((k1 * 110) >> 8))) >> 8, top = Q_ + k1 * 16, bottom = -k1 * 12;
  else top = Q_ - k1 * 42, lag = run = (run * (64 + ((top * 3) >> 8))) >> 8;
  const int32_t t = ++trip - WAIT;
  if (turn_) { if (--turn_ == 0) face_ = -face_; }
  if (tapped && !turn_) tapped = 0, turn_ = TWIST, way = in_ + out_ < Q_ ? -1 : 1;  // out of whichever roll is the bigger
  out_ = low + (((Q_ - bottom - low) * roll(t * Q_ / run)) >> 14), in_ = kept + (((top - kept) * roll((t - lag) * Q_ / run)) >> 14);
  if (t - lag >= run) {  // and back the way it came
    const int32_t next_ = Q_ - in_;
    in_ = kept = Q_ - out_, out_ = low = next_, trip = 0, up_ ^= 1, face_ = -face_, way = -way;
  }
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = v, sin_[512 + i] = sin_[1024 - i] = -v; }
  sin_[1024] = 0, sin_[1025] = sin_[1];
  for (int32_t i = 0; i <= 257; i++) arc[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, hyp[i] = root((65536 + i * i) * 4096);
  for (int32_t i = 0; i <= 2304; i++) bow[i] = (int16_t)(Q_ - 2 * root((2304 - i) << 18));  // how far a point is inside a circle, by how much nearer its middle it is squared, from three times as far out
  memset(layer, 0, sizeof(layer));
  acc = tapped = trip = low = kept = turn_ = in_ = out_ = 0, way = 1, first = true;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&unrollK, &bendsK, &swingK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    const uint32_t v = esp_random();
    first = false, side = v & 1u ? 1 : -1, up_ = (int32_t)((v >> 1) & 1u), face_ = v & 4u ? 1 : -1, time_ = (int32_t)(v >> 12);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    cross_ = crossings(), trip = WAIT + ((between(RUN, cross_) * 3) >> 1), step();  // it opens half wound up
  }
  if (input.btnPressed[0]) tapped = 1;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline uint32_t mix(uint32_t a, uint32_t b, int32_t f) {  // f of 256 of the way from a to b
  const uint32_t e = (uint32_t)f, g = 256u - e;
  return ((((a & 0xff00ffu) * g + (b & 0xff00ffu) * e) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * g + (b & 0xff00u) * e) >> 8) & 0xff00u);
}
static void wound(Layer& l, const Spot& p, int32_t d, int32_t len, int32_t face, int32_t rock) {  // what is wound up at p, on the d side of the road
  l.first = parts, l.n = 0, l.x = p.x, l.y = p.y;
  if (len < 4) return;
  const int32_t w = w_, all = winds(len, w), r = (all * w) >> 16;
  Part& q = part_[parts++];
  l.n = 1, q.roll = 1, q.x = p.x + d * ((cosine(p.h + Q_) * r) >> 14), q.y = p.y + d * ((sine(p.h + Q_) * r) >> 14), q.R = r + (w >> 1) + 32;
  q.hub = all < 32768 ? ((w >> 1) * all) >> 15 : w >> 1, q.all = all, q.a = p.h - d * Q_ + rock, q.face = face, l.dark = least(all >> 8, 256);
  q.tm = 0;
  if (!turn_) return;
  int32_t a = twist - way * w * 3, b = twist;  // turned over at a, and not yet at b
  if (d == side) a = L_ - a, b = L_ - b;
  a = winds(most_(a, 0), w), b = winds(most_(b, 0), w), q.t0 = b, q.tm = a == b ? 0 : (1 << 20) / (a - b);
  if (a == b && d == side * way) q.t0 = -256, q.tm = 4096;  // all of it is
}
static void flat(Layer& l) {  // and what lies between the two, arc by arc
  const int32_t half = w_ >> 1;
  l.first = parts, l.n = 0;
  for (int32_t j = least(n_ - 1, from_ / seg); j < n_ && (!l.n || j * seg < to_); j++) {
    const int32_t a = clip(from_ - j * seg, 0, seg), b = least(to_ - j * seg, seg);
    const Spot t = along(j, a), h = along(j, b), m = along(j, (a + b) >> 1);
    Part& q = part_[parts++];
    q.l1 = l.n ? -64 : -half - 32, q.l2 = to_ > (j + 1) * seg ? -64 : -half - 32;  // where it ends it is round
    l.n++, q.roll = 0, q.turn = h.R, q.big = mag(h.R), q.ax = h.ax, q.ay = h.ay, q.face = face_;
    q.hx = h.x, q.hy = h.y, q.hc = cosine(h.h), q.hs = sine(h.h), q.tx = t.x, q.ty = t.y, q.tc = cosine(t.h), q.ts = sine(t.h);
    const int32_t cx = q.cx = cosine(m.h), cy = q.cy = sine(m.h), dx = h.x - t.x, dy = h.y - t.y, sag = mag((m.x - t.x) * cy - (m.y - t.y) * cx) >> 14, wide = mag(sine((h.h - t.h) >> 1));  // the box it lies in, along the line from end to end
    q.A = ((dx * cx + dy * cy) >> 15) + most_(((half * wide) >> 14) + 80, -least(q.l1, q.l2) + 32), q.B = half + (sag >> 1) + 48, q.x = (((t.x + h.x) >> 1) + m.x) >> 1, q.y = (((t.y + h.y) >> 1) + m.y) >> 1;
    q.R = (q.A * mag(cy) + q.B * mag(cx)) >> 14, q.ix = mag(cx) < 1024 ? 0 : (1 << 28) / cx, q.iy = mag(cy) < 1024 ? 0 : (1 << 28) / cy;
    if (q.big > Q_) q.inv = (1 << 23) / q.turn;
    else if (q.big) { int32_t sh = 0, z = q.big * q.big; while (z >= Q_) z >>= 1, sh++; q.sh = sh, q.inv = (1 << 26) / z; }
    q.from = j * seg + a, q.t0 = twist, q.tm = turn_ ? -way * ((1 << 20) / (w_ * 3)) : 0;
  }
}
static void stripes(uint32_t* to, int32_t set) {  // the colours across the ribbon
  const int32_t soft = clip(LUT * 28 / w_, 1, 12);
  const uint32_t* const band = PAINT + set * SET + 1;
  for (int32_t i = 0; i < LUT; i++) { const int32_t b = i * BANDS / LUT; to[i] = mix(band[b], band[least(b + 1, BANDS - 1)], clip((i - (b + 1) * LUT / BANDS) * 128 / soft + 128, 0, 128)); }
  for (int32_t i = 1; i <= PAD; i++) to[-i] = to[0], to[LUT - 1 + i] = to[LUT - 1];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  road();
  const int32_t t4 = k_[3] * (SETS - 1), set = least(SETS - 2, t4 >> 8), open = clip((t4 - set * 256 - 72) * 80 / 112, 0, 80), w = w_, half = w >> 1, inv = (LUT << 16) / w, rw = 65536 / w;  // the new paint has opened this far
  uint32_t *const was_ = lut + PAD, *const will = was_ + LUT + 2 * PAD;
  stripes(was_, set), stripes(will, set + 1);
  const int32_t gone = (L_ + w * 3) * (TWIST - turn_) / TWIST;
  twist = way > 0 ? gone : L_ - gone;  // how far along it has turned over
  parts = 0;
  flat(layer[0]);
  wound(layer[1], at(from_), -side, from_, -face_, 0);
  wound(layer[2], at(to_), side, L_ - to_, face_, trip < WAIT && !low && !kept ? (side * sine(trip * 2730)) >> 3 : 0);
  memset(rows, 0, sizeof(rows));
  for (int32_t j = 0; j < parts; j++) for (int32_t y = most_(-LEAN, (part_[j].y - part_[j].R + 31) >> 6), to = least(H_ - 1, (part_[j].y + part_[j].R - 32) >> 6); y <= to; y++) rows[y + LEAN] |= 1u << j;
  for (Layer& l : layer) l.sx = 3, l.sy = LEAN, l.seen = 0;
  layer[0].sx = 2, layer[0].sy = 3, layer[0].dark = 256;
  const uint32_t old = PAINT[set * SET], fresh = PAINT[(set + 1) * SET];
  uint32_t* const c0 = line + EDGE;
  int32_t *const far0 = rr + EDGE, *const ang0 = aa + EDGE, *const dark0 = shade + EDGE;
  for (int32_t y = -LEAN; y < H_; y++) {
    const int32_t py = y * 64 + 32, ring = y & (EDGE - 1), e0 = root(open * open - (y - 64) * (y - 64)), x0 = 32 - e0, x1 = 32 + e0;
    const uint32_t wide = (uint32_t)(x1 - x0);
    const uint32_t bit = 1u << ring;
    if (y >= 0) {
      memset(shade, 0, sizeof(shade));
      const int32_t a = most_(0, x0), b = least(W_, x1);
      for (int32_t x = 0; x < a; x++) c0[x] = old;
      for (int32_t x = a; x < b; x++) c0[x] = fresh;
      for (int32_t x = b; x < W_; x++) c0[x] = old;
    }
    const uint8_t* const under = layer[0].was + ring * ROW + EDGE, * const beside = layer[1].was + ring * ROW + EDGE;
    for (Layer& l : layer) {
      uint8_t* const now = l.was + ring * ROW + EDGE;
      const bool on = &l != layer && (layer[0].seen & bit), too = &l == layer + 2 && (layer[1].seen & bit);  // is there ribbon under it in this row, and is there a roll
      l.seen &= ~bit;
      for (uint32_t m = (rows[y + LEAN] >> l.first) & ((1u << l.n) - 1u); m; m &= m - 1u) {
        const Part& p = part_[l.first + __builtin_ctz(m)];
        const int32_t dy = py - p.y;
        int32_t lo = -99999, hi = 99999;
        if (p.roll) hi = least(p.R, ((p.R * 181) >> 7) - mag(dy)), lo = -hi;
        else {  // where the row runs through its box
          const int32_t a = (dy * p.cy) >> 14, b = (dy * p.cx) >> 14;
          if (p.ix) { const int32_t u = ((-p.A - a) * p.ix) >> 14, v = ((p.A - a) * p.ix) >> 14; lo = least(u, v), hi = most_(u, v); }
          if (p.iy) { const int32_t u = ((b - p.B) * p.iy) >> 14, v = ((b + p.B) * p.iy) >> 14; lo = most_(lo, least(u, v)), hi = least(hi, most_(u, v)); }
        }
        const int32_t from = most_(-EDGE, (p.x + lo - 32) >> 6), to = least(W_ - 1, (p.x + hi + 31) >> 6);
        if (from > to) continue;
        if (!(l.seen & bit)) memset(now - EDGE, 0, ROW), l.seen |= bit, l.lo[ring] = from, l.hi[ring] = to;
        else l.lo[ring] = least(l.lo[ring], from), l.hi[ring] = most_(l.hi[ring], to);
        const int32_t slope = p.face < 0 ? -inv : inv;
        // an LED: how much of it is covered, how far off the middle of the ribbon it is, and how far along
        const int32_t over = p.tm;
        const auto lay = [&](int32_t x, int32_t a, int32_t v, int32_t where) __attribute__((always_inline)) {
          if (a <= 0) return;
          if (over) {  // and how far the ribbon has turned over there
            const int32_t f = clip(((where - p.t0) * over) >> 12, 0, 256);
            if (f == 256) v = -v;
            else if (f) {
              const int32_t c = cosine(f * 128);
              a = least(a, ((((half * mag(c)) >> 14) - mag(v)) << 2) + 128);
              if (a <= 0) return;
              v = c ? clip(v * 16384 / c, -half, half) : 0;
            }
          }
          const uint32_t tint = ((uint32_t)(x - x0) < wide ? will : was_)[(v * slope + (LUT << 15)) >> 16];
          if (a >= 256) c0[x] = tint, now[x] = 255;
          else {
            const int32_t had = now[x];
            c0[x] = mix(c0[x], tint, had && had < 255 ? most_(0, a - had) : a), now[x] = (uint8_t)most_(had, least(a, 255));  // an edge is not laid on an edge twice
          }
          dark0[x] = 0;
        };
        if (p.roll) {
          for (int32_t x = from; x <= to + 1; x += 2) polar(x * 64 + 32 - p.x, dy), far0[x] = pr, ang0[x] = pa;  // every other LED is asked, and one between two far from the middle is halfway
          for (int32_t x = from + 1; x <= to; x += 2) {
            if (far0[x - 1] < 512 || far0[x + 1] < 512) polar(x * 64 + 32 - p.x, dy), far0[x] = pr, ang0[x] = pa;
            else far0[x] = (far0[x - 1] + far0[x + 1]) >> 1, ang0[x] = ang0[x - 1] + ((((ang0[x + 1] - ang0[x - 1] + 32768) & 65535) - 32768) >> 1);
          }
          const int32_t all = p.all, a0 = p.a, hub = p.hub, sd = side;
          for (int32_t x = from; x <= to; x++) {  // which wind it is on
            const int32_t r = far0[x], left = all - ((sd * (ang0[x] - a0)) & 65535), out = ((left * w) >> 16) - r + half;
            int32_t n = out > 0 ? (out * rw) >> 16 : 0, v = out - n * w;
            if (v >= w) v -= w, n++;
            if (left < n * 65536) lay(x, least(((hub - r) << 2) + 128, left < 0 && on ? 255 - under[x] : 256), least(r, half), 0);  // the ribbon's end, in the very middle, and under the ribbon until that has gone once round it
            else lay(x, n ? 256 : (v << 2) + 128, most_(v, 0) - half, left - n * 65536);
          }
        } else {
          int32_t g1 = (from * 64 + 32 - p.tx) * p.tc + (py - p.ty) * p.ts, g2 = (p.hx - from * 64 - 32) * p.hc + (p.hy - py) * p.hs;
          const int32_t zy = p.big * p.big - (py - p.ay) * (py - p.ay), l1 = p.l1, l2 = p.l2, d1 = 64 * p.tc, d2 = 64 * p.hc;
          const int32_t ax = p.ax, sh = p.sh, bend = p.inv, turn = p.turn, along0 = p.from;
          const bool bent = p.big && p.big <= Q_;
          for (int32_t x = from; x <= to; x++, g1 += d1, g2 -= d2) {
            const int32_t e1 = g1 >> 14, e2 = g2 >> 14, px = x * 64 + 32;
            if (e1 < l1 || e2 < l2) continue;
            int32_t a, v;
            if (e1 < 0 && l1 < -64) v = ((py - p.ty) * p.tc - (px - p.tx) * p.ts) >> 14, a = half - far_(v, e1);
            else if (e2 < 0 && l2 < -64) v = ((py - p.hy) * p.hc - (px - p.hx) * p.hs) >> 14, a = half - far_(v, e2);
            else {
              if (bent) {
                const int32_t q = clip(((((zy - (px - ax) * (px - ax)) >> sh) * bend) >> 14) + 32768, 0, 36864);
                v = (turn * bow[q >> 4]) >> 14;
              } else v = (((py - p.hy) * p.hc - (px - p.hx) * p.hs) >> 14) - (p.big ? (e2 * e2 * p.inv) >> 24 : 0);
              a = half - mag(v);
              if (l1 == -64) a = least(a, e1 + 32);  // each arc goes on a little way under the next
              if (l2 == -64) a = least(a, e2 + 32);
            }
            lay(x, (a << 2) + 128, v * side, along0 + e1);
          }
        }
      }
      if (y < 0) continue;
      const int32_t above = (y - l.sy) & (EDGE - 1);
      const uint8_t* const up = l.was + above * ROW + EDGE - l.sx;
      const bool here = l.seen & bit;
      if ((l.seen >> above) & 1u) for (int32_t x = most_(0, l.lo[above] + l.sx), to = least(W_ - 1, l.hi[above] + l.sx); x <= to; x++) {  // its shadow, on whatever is beside it
        const int32_t a = here ? now[x] : 0;
        int32_t d = up[x];
        if (!d || a == 255) continue;
        d = (d * l.dark * (256 - a)) >> 16;
        if ((on && under[x]) || (too && beside[x])) d = (d * clip((mag(x * 64 + 32 - l.x) + mag(py - l.y) - w) * 56 / w, 0, 104)) >> 8;  // but less on the ribbon and on the other roll, and not where the ribbon runs into this one
        if (d <= dark0[x]) continue;  // two shadows are no darker than one
        const uint32_t c = c0[x];
        c0[x] = mix(c, (((c >> 16) * 100u) >> 8) << 16 | ((((c >> 8) & 255u) * 110u) >> 8) << 8 | (((c & 255u) * 150u) >> 8), d - dark0[x]), dark0[x] = d;
      }
    }
    if (y >= 0) for (int32_t x = 0; x < W_; x++) { const uint32_t c = c0[x]; PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
  }
  PFCanvas::present();
}
}  // namespace OnARoll
