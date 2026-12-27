// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: One Fell Swoop
// Author:  patternflow-lab
// Lineage: original, pattern round 744; paint dragged with a blade the width of the canvas is how Gerhard Richter made his abstract pictures from 1980 on
// Twin:    incoming/pattern-study/patterns/one-fell-swoop.js (the JavaScript is the source of truth)
//
// The device's copy of One Fell Swoop, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. To be measured.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is allocated
// after setup(). PFMem gives 80 KB: the paint on every LED, how thick it lies, and
// where the stroke crosses it. The square roots are whole numbers, worked out a bit
// at a time.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace OneFellSwoop {
const char* NAME = "One Fell Swoop";
const char* const KNOB_LABELS[4] = {"Swing", "Blobs", "Load", "Paint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, TICK = 16667, Q_ = 16384, BINS = 176, MID = 88, LINES = 16, MANY = 14, SPAN = 62, WIPE = 30, WAIT = 34;  // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; half LEDs along the blade, and its middle; the most steps the blade takes in a tick; blobs; and how many ticks a stroke takes, and the one that clears the canvas, and the row of blobs before a stroke
constexpr uint8_t LANES[5] = {2, 3, 5, 8, 12};
constexpr int32_t PAINTS = 5, SETS = 4;
constexpr uint32_t PAINT[SETS * PAINTS] = {
  0xfff1dc, 0x00a66a, 0xff9cc2, 0xff4a1c, 0x1e1a78,
  0xfff6e0, 0x1fb4ff, 0xff5a4a, 0xffd23a, 0x0c2e9c,
  0xc3a6ff, 0xd8f23c, 0xff2e88, 0xffffff, 0x005e6a,
  0x0c0a2a, 0xff2d6a, 0x19e0d0, 0xf6f24a, 0x6a3cff,
};

float swingK = 0.0f, blobsK = 2.0f, loadK = 0.0f, paintK = 0.06f;  // where the Lab opens them

struct Bend { int32_t px, py, r, way, flip, start, end; };
struct Blob { int32_t n, x, y, u, v, r, c, at; };
static Bend arcs[2];
static Blob blob[MANY];
static uint32_t* col = nullptr;  // the canvas: the paints, how thick they lie; and where the stroke crosses each LED
static int16_t* hgt = nullptr;
static int16_t* U_ = nullptr;
static uint16_t* V_ = nullptr;
static uint32_t hue[BINS], lc[BINS * LINES], pal[PAINTS], seed = 1;
static int32_t k_[4], want[4], made[4], nick[BINS], amt[BINS], skip_[BINS], order_[PAINTS], sin_[1026], arc_[258], hyp_[258];
static int16_t ld[BINS * LINES];
static int32_t acc = 0, tapped = 0, many = 0, now_ = 0, half_ = 0, front_ = 0, full_ = 0, rough = 0, phase = 0, t_ = 0, count_ = 0, sway = 0, ground = 0, clear_ = 0, span = SPAN, wait_ = WAIT, pr = 0, pa = 0;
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
static inline void polar(int32_t x, int32_t y) {  // how far off and which way round, 65536 to a turn
  const int32_t ax = mag(x), ay = mag(y), big = ax > ay ? ax : ay, small_ = ax > ay ? ay : ax;
  if (!big) { pr = pa = 0; return; }
  const int32_t q = small_ * 4096 / big, i = q >> 4, f = q & 15;
  pr = (big * (hyp_[i] + (((hyp_[i + 1] - hyp_[i]) * f) >> 4))) >> 14;
  int32_t a = arc_[i] + (((arc_[i + 1] - arc_[i]) * f) >> 4);
  if (ay > ax) a = Q_ - a;
  if (x < 0) a = 32768 - a;
  pa = (y < 0 ? -a : a) & 65535;
}
static inline int32_t rnd(int32_t n) { seed = seed * 1664525u + 1013904223u; return (int32_t)((seed >> 8) % (uint32_t)n); }
static inline uint32_t mix(uint32_t a, uint32_t b, int32_t f) {  // f of 256 of the way from a to b, all four bytes
  const uint32_t e = (uint32_t)f, g = 256 - e;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * e) >> 8) & 0xff00ff) | ((((a >> 8) & 0xff00ff) * g + ((b >> 8) & 0xff00ff) * e) & 0xff00ff00);
}
static inline uint32_t pure(int32_t c) { return c ? 255u << ((c - 1) * 8) : 0; }  // nothing but paint c
static inline int32_t atX(const Bend& A, int32_t a, int32_t r) { return A.px + ((cosine(a) * (r >> 3)) >> 11); }
static inline int32_t atY(const Bend& A, int32_t a, int32_t r) { return A.py + ((sine(a) * (r >> 3)) >> 11); }

static void chart(int32_t n) {  // where arc n crosses each LED: how far along the blade, and how far round
  const Bend A = arcs[n];
  now_ = n, front_ = 0;
  for (int32_t y = 0, i = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, i++) {
    polar(x * 64 + 32 - A.px, y * 64 + 32 - A.py);
    U_[i] = (int16_t)((pr - A.r) * A.flip), V_[i] = (uint16_t)((pa - A.start) * A.way);
  }
}
static int32_t reach(const Bend& A, int32_t a, int32_t way, int32_t over, int32_t most) {  // how far round the middle of the blade gets before it is this far off the panel
  const int32_t by = most_(8, 2670080 / A.r);
  int32_t t = 0;
  for (; t < most; t += by) {
    const int32_t x = atX(A, a + way * t, A.r), y = atY(A, a + way * t, A.r);
    if (x < -over || x > W_ * 64 + over || y < -over || y > H_ * 64 + over) break;
  }
  return least(t, most);
}
static void squeeze(int32_t n, int32_t u, int32_t v, int32_t r, int32_t c, int32_t at) {  // a blob for the blade to run into
  const Bend& A = arcs[n];
  const int32_t a = A.start + A.way * v, q = A.r + u * A.flip;
  blob[many++] = Blob{n, atX(A, a, q), atY(A, a, q), u, v, r, c, at};
}
static void daub(const Blob& b, int32_t r) {  // a blob on the canvas, a little out of round
  const int32_t o = r + (r >> 2), x0 = most_(0, (b.x - o) >> 6), x1 = least(W_ - 1, (b.x + o) >> 6), y0 = most_(0, (b.y - o) >> 6), y1 = least(H_ - 1, (b.y + o) >> 6);
  const uint32_t c = pure(b.c);
  for (int32_t y = y0; y <= y1; y++) for (int32_t x = x0; x <= x1; x++) {
    polar(x * 64 + 32 - b.x, y * 64 + 32 - b.y);
    const int32_t e = r + (((sine(pa * 3 + b.u * 90) + sine(pa * 2 + b.v * 50)) * r) >> 18), a = clip((e - pr + 32) * 4, 0, 256), i = y * W_ + x;
    if (!a) continue;
    const int32_t z = most_(0, pr * 256 / e - 128), lift = 256 - ((z * z) >> 6);
    col[i] = mix(col[i], c, a), hgt[i] = (int16_t)(hgt[i] + (((70 + ((most_(0, lift) * least(r, 420)) >> 9) - hgt[i]) * a) >> 8));
  }
}
static void swoop() {  // all of it out at once, and go
  for (int32_t j = 0; j < many; j++) daub(blob[j], blob[j].r);
  phase = 1, t_ = 0;
}
static void plan(bool clear) {  // the next stroke, or the one that clears the canvas for it
  Bend &A = arcs[0], &B = arcs[1];
  const int32_t tight = clear ? 0 : k_[0] + 256, loose = 256 - tight, curl = most_(0, -loose);
  for (int32_t i = 0; i < 4; i++) made[i] = k_[i];
  many = 0, phase = 0, t_ = 0, wait_ = clear_ ? 7 : WAIT, clear_ = clear, span = clear ? WIPE : SPAN;
  half_ = clear ? 2816 : 2112 - curl * 3;
  const bool snake = !clear && (count_ & 1);
  const int32_t turn = rnd(2) ? 1 : -1, down = rnd(2) * 32768 + Q_;
  int32_t r = loose > 0 ? 2560 + loose * loose * 334 / 1024 : 2560 - curl * 4, dir = down;
  if (snake) dir += turn * (1000 + rnd(3000) + (loose > 0 ? tight * 14 : 3584 + curl * 30));
  else if (!clear) dir += rnd(9000) - 4500, r += loose > 0 ? r >> 1 : (r * (256 - curl)) >> 9;
  const int32_t side = (dir - turn * Q_) & 65535, over = snake ? (side + 32768) & 65535 : side;  // which way the blade is from the point it turns about
  const int32_t jx = 2048 + (clear ? 0 : snake ? (rnd(13) - 6) * 64 : (cosine(side) * 9) >> 8);
  const int32_t jy = 4096 + (clear ? 0 : (rnd(25) - 12) * 64), most = 26000 + curl * (snake ? 90 : 20);
  A.r = B.r = r, A.way = turn, B.way = snake ? -turn : turn, A.flip = 1, B.flip = snake ? -1 : 1;
  A.px = jx - ((cosine(side) * (r >> 3)) >> 11), A.py = jy - ((sine(side) * (r >> 3)) >> 11);
  B.px = jx - ((cosine(over) * (r >> 3)) >> 11), B.py = jy - ((sine(over) * (r >> 3)) >> 11);
  A.end = reach(A, side, -turn, clear ? 320 : -448, most), A.start = (side - turn * A.end) & 65535;
  B.end = reach(B, over, B.way, 896, most), B.start = over;
  full_ = A.end + B.end, rough = clear ? 36 : 100 + ((k_[2] * (k_[2] < 0 ? 70 : 150)) >> 8);
  for (int32_t i = 0, a = 128, b = rnd(256), at = 0, n = 6; i < BINS; i++) {  // the edge of the blade is not quite straight
    if (at == n) { a = b, b = rnd(256), n = 4 + rnd(6), at = 0; }
    const int32_t t = at++ * 256 / n;
    nick[i] = a + (((b - a) * ((t * t * (768 - 2 * t)) >> 16)) >> 8), amt[i] = 0, hue[i] = 0;
  }
  for (int32_t i = 0, c = 0; i < PAINTS; i++) if (i != ground) order_[c++] = i;
  for (int32_t i = PAINTS - 2; i > 0; i--) { const int32_t j = rnd(i + 1), t = order_[i]; order_[i] = order_[j], order_[j] = t; }
  if (clear) { ground = order_[0]; for (int32_t i = 0; i < BINS; i++) amt[i] = 60000, hue[i] = pure(ground); }  // it comes loaded with one colour, and the notches in it leave a little of the last picture
  chart(0);
  if (clear) { swoop(); return; }
  const int32_t n = LANES[(k_[1] + 128) >> 8], gap = half_ * 2 / n, size = 256 + ((k_[2] * (k_[2] < 0 ? 100 : 120)) >> 8);
  for (int32_t i = 0; i < n; i++) {
    const int32_t u = (gap >> 1) - half_ + gap * i, v = (384 + rnd(400)) * 10430 / most_(r + u, 600);
    squeeze(0, u, v, (clip((gap * 5) >> 3, 160, 704) * size) >> 8, order_[i & 3], 1 + i * most_(0, wait_ - 14) / n);
  }
  for (int32_t i = 0; i < 2; i++) {
    const int32_t e = rnd(n), v = (B.end >> 3) + rnd(most_(1, B.end >> 1));
    squeeze(1, (gap >> 1) - half_ + gap * e, v, (clip((gap * 5) >> 3, 200, 576) * size) >> 8, order_[(e + 2) & 3], most_(1, wait_ - 12 + i * 4));
  }
}
static void edge(int32_t at, int32_t l, int32_t len) {  // the blade is at this angle: what it picks up, and what it leaves on line l
  const Bend& A = arcs[now_];
  const int32_t pour = 256 + (k_[2] < 0 ? (k_[2] * 150) >> 8 : k_[2]);
  uint32_t* const oc = lc + l * BINS;
  int16_t* const od = ld + l * BINS;
  for (int32_t j = 0; j < many; j++) {
    const Blob& b = blob[j];
    if (b.n != now_) continue;
    const int32_t e = (at - b.v) * ((A.r + b.u * A.flip) >> 6) / 163;
    if (e >= b.r || e <= -b.r) continue;
    const int32_t far_ = b.r * b.r - e * e, h = root(far_), to = least(BINS - 1, MID + ((b.u + h) >> 5));
    for (int32_t i = most_(0, MID + ((b.u - h) >> 5)); i <= to; i++) {
      const int32_t c = (i - MID) * 32 + 16 - b.u, p = (root(far_ - c * c) * pour * len) >> 11;
      if (p > 0) hue[i] = mix(hue[i], pure(b.c), least(256, p * (b.n ? 1400 : 512) / (amt[i] + p))), amt[i] += p;
    }
  }
  const int32_t out = half_ >> 5;
  int32_t a0 = 0;
  uint32_t h0 = 0;
  for (int32_t i = 0; i < BINS; i++) {
    const int32_t a = amt[i], a1 = i < BINS - 1 ? amt[i + 1] : 0, creep = (a0 + a1) >> 5;
    const uint32_t h = hue[i];
    if (creep) hue[i] = mix(h, a0 > a1 ? h0 : hue[i + 1], least(200, creep * 256 / (a + creep + 1)));
    a0 = a, h0 = h, amt[i] = a - (a >> 4) + creep;
    if (i < MID - out || i > MID + out) { od[i] = 0; continue; }
    skip_[i] += ((rnd(256) - skip_[i]) * 40) >> 8;
    const int32_t give = least(50 + (nick[i] >> 2), amt[i] >> 4);
    amt[i] -= least(amt[i], (give * len) >> 6), oc[i] = hue[i], od[i] = (int16_t)((clip(give * 6 - (skip_[i] - 60) * 2 - (clear_ ? (100 - (k_[2] >> 3) - nick[i]) * 12 : 0), 0, 256) * give) >> 8);
  }
}
static void drag(int32_t to) {  // the blade goes on to this angle, and leaves a film behind it
  const int32_t from = front_, outer = (arcs[now_].r + half_) >> 6, go = to - from;
  if (go <= 0) return;
  const int32_t n = clip(go * outer / 10430 + 1, 1, LINES), by = go / n + 1, len = most_(1, by * outer / 163);  // len is a line in 64ths of an LED
  for (int32_t l = 0; l < n; l++) edge(from + l * by, l, len);
  for (int32_t i = 0; i < N_; i++) {
    int32_t v = V_[i] - from;
    if (!from && v > 65200) v = 0;
    if (v < 0 || v >= go) continue;
    const int32_t u = U_[i] + MID * 32, b = u >> 5, f = (u & 31) << 3;
    if (b < 0 || b >= BINS - 1) continue;
    const int32_t o = v / by * BINS + b, d0 = ld[o], d1 = ld[o + 1], d = (d0 * (256 - f) + d1 * f) >> 8, cover = least(256, d * 9);
    if (!d) continue;
    col[i] = mix(col[i], d0 ? (d1 ? mix(lc[o], lc[o + 1], f) : lc[o]) : lc[o + 1], cover);
    const int32_t h = 40 + ((nick[b] * rough) >> 8) + (d >> 1) + (half_ - mag(U_[i]) < 128 && !clear_ ? 60 : 0);
    hgt[i] = (int16_t)(hgt[i] + (((h - hgt[i]) * cover) >> 8));
  }
  front_ = to;
}
static void stroke() {  // slow, fast, slow
  const int32_t x = ++t_ * 1024 / span, to = full_ * ((((x * x) >> 10) * (3072 - 2 * x)) >> 10) / 1024, cut = arcs[0].end;
  if (!now_) { drag(least(to, cut)); if (to > cut) chart(1); }
  if (now_) drag(to - cut);
  if (t_ >= span) phase = 2, t_ = 0;
}
static void next_(bool now) {  // three strokes, and then a clean canvas
  if (!now && !clear_ && count_ % 3 == 0) { plan(true); return; }
  count_++, plan(false);
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  sway = (sway + 300) & 65535;
  if (phase == 1) { for (int32_t i = tapped ? 3 : 1; i && phase == 1; i--) stroke(); return; }
  if (tapped || mag(k_[0] - made[0]) > 30 || mag(k_[1] - made[1]) > 130 || mag(k_[2] - made[2]) > 30) { tapped = 0, next_(true), swoop(); return; }  // a knob has turned, so show what it does
  t_++;
  if (phase) { if (clear_ || t_ > 6) next_(false); return; }
  for (int32_t j = 0; j < many; j++) { const Blob& b = blob[j]; const int32_t e = t_ - b.at; if (e == 0 || e == 2 || e == 4) daub(b, (b.r * (5 + ((e * 3) >> 2))) >> 3); }
  if (t_ > wait_) phase = 1, t_ = 0;
}

void setup() {
  if (!col) col = (uint32_t*)PFMem::alloc(N_ * sizeof(uint32_t));
  if (!hgt) hgt = (int16_t*)PFMem::alloc(N_ * sizeof(int16_t));
  if (!U_) U_ = (int16_t*)PFMem::alloc(N_ * sizeof(int16_t));
  if (!V_) V_ = (uint16_t*)PFMem::alloc(N_ * sizeof(uint16_t));
  first = true;
  if (!col || !hgt || !U_ || !V_) return;
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = v, sin_[512 + i] = sin_[1024 - i] = -v; }
  sin_[1024] = 0, sin_[1025] = sin_[1];
  for (int32_t i = 0; i <= 257; i++) arc_[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, hyp_[i] = root((65536 + i * i) * 4096);
  for (int32_t i = 0; i < N_; i++) col[i] = 0, hgt[i] = 60;
  for (int32_t i = 0; i < BINS; i++) skip_[i] = 0;
  acc = tapped = many = now_ = front_ = phase = t_ = count_ = sway = ground = clear_ = 0;
}

void update(float dt, const InputFrame& input) {
  if (!col || !hgt || !U_ || !V_) return;
  float* const knob[4] = {&swingK, &blobsK, &loadK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // it opens on a clean canvas, with a stroke already under way
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    ground = rnd(PAINTS), plan(true);
    while (phase == 1) stroke();
    count_ = 1, plan(false), swoop();
    for (int32_t i = 0; i < 14; i++) stroke();
  }
  if (input.btnPressed[0]) tapped = 1;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static uint32_t tint(uint32_t c) {  // what a mixture of the paints looks like
  const uint32_t w1 = c & 255, w2 = (c >> 8) & 255, w3 = (c >> 16) & 255, w4 = c >> 24, w0 = 256 - w1 - w2 - w3 - w4;
  const uint32_t rb = ((pal[0] & 0xff00ff) * w0 + (pal[1] & 0xff00ff) * w1 + (pal[2] & 0xff00ff) * w2 + (pal[3] & 0xff00ff) * w3 + (pal[4] & 0xff00ff) * w4) >> 8;
  const uint32_t g = (pal[0] & 0xff00) * w0 + (pal[1] & 0xff00) * w1 + (pal[2] & 0xff00) * w2 + (pal[3] & 0xff00) * w3 + (pal[4] & 0xff00) * w4;
  return (rb & 0xff00ff) | ((g >> 8) & 0xff00);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!col || !hgt || !U_ || !V_) { PFCanvas::present(); return; }
  const int32_t at = k_[3] * (SETS - 1), set = least(SETS - 2, at >> 8), f = clip((at - set * 256 - 64) * 2, 0, 256);
  for (int32_t i = 0; i < PAINTS; i++) pal[i] = mix(PAINT[set * PAINTS + i], PAINT[(set + 1) * PAINTS + i], f);
  const int32_t la = 8192 + ((sine(sway) * 7000) >> 14), deep = 320 + ((k_[2] * 160) >> 8), lx = (cosine(la) * deep) >> 14, ly = (sine(la) * deep) >> 14;  // the light is up on the left, and wanders
  const bool blade = phase < 2, going = phase == 1;
  const int32_t ar = arcs[now_].r, flip = arcs[now_].flip, half = half_, front = front_;
  uint32_t was = 1, base = 0;  // no mixture is 1
  for (int32_t y = 0, i = 0; y < H_; y++) {
    const int32_t up = y ? -W_ : 0, dn = y < H_ - 1 ? W_ : 0;
    for (int32_t x = 0; x < W_; x++, i++) {
      const uint32_t c = col[i];
      const int32_t lean = (hgt[x < W_ - 1 ? i + 1 : i] - hgt[x ? i - 1 : i]) * lx + (hgt[i + dn] - hgt[i + up]) * ly, sh = clip(lean >> 8, -120, 120);
      if (c != was) was = c, base = tint(c);
      uint32_t paint = base;
      int32_t much = 236 + sh, shine = sh > 44 ? ((sh - 44) * 3) >> 1 : 0;
      if (blade) {
        const int32_t u = U_[i];
        if (u > -half - 160 && u < half + 160) {
          const int32_t d = (((V_[i] - front + 32768) & 65535) - 32768) * ((ar + u * flip) >> 6);  // 163 to a 64th of an LED
          if (d > -84760 && d < 53790) {
            const int32_t e = d / 163;
            if (e > 60) {  // the paint it is pushing
              const int32_t q = clip((u >> 5) + MID, 0, BINS - 1), fat = least(amt[q] >> 4, 300 + k_[2]), z = e - 60;
              if (going && z < fat) paint = tint(hue[q]), much = 270 - (z < fat >> 1 ? 0 : (z - (fat >> 1)) * 200 / fat), shine = 0;
            } else if (e > -270) paint = e > -10 ? 0x101018 : e > -140 ? 0xfcfcff : e > -210 ? 0xb4b8c8 : 0x282838, much = 256, shine = 0;  // the blade
            else much = (much * (110 + (-270 - e) * 146 / 250)) >> 8;  // and its shadow
          }
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)clip((((int32_t)(paint >> 16) * much) >> 8) + shine, 0, 255), (uint8_t)clip((((int32_t)((paint >> 8) & 255) * much) >> 8) + shine, 0, 255), (uint8_t)clip((((int32_t)(paint & 255) * much) >> 8) + shine, 0, 255));
    }
  }
  PFCanvas::present();
}
}  // namespace OneFellSwoop
