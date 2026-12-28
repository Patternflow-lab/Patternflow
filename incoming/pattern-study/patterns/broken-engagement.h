// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Broken Engagement
// Author:  patternflow-lab
// Lineage: original, pattern round 748; two vortex rings meeting head on and reconnecting into smaller ones, as T. T. Lim and T. B. Nickels photographed it in red and blue dye (Nature, 1992, from memory)
// Twin:    incoming/pattern-study/patterns/broken-engagement.js (the JavaScript is the source of truth)
//
// The device's copy of Broken Engagement, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 11 ms a frame as it opens and 11.7 ms at the slowest, with the fattest
// rings, by a PC's clock beside Origin's. Half of it is the edges of the round spots a
// ring is made of; whatever is certainly inside one is filled a row at a time.
//
// Only the knobs are floats, and libm is never called. The two sheets of ink take
// 16 KB, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BrokenEngagement {
const char* NAME = "Broken Engagement";
const char* const KNOB_LABELS[4] = {"Tilt", "Pieces", "Body", "Inks"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, Q_ = 16384, CX = 2016, CY = 4064, EYE = 130 * 64;  // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the middle of the panel and how far off the eye is, 64ths of an LED
constexpr int32_t HIT = 112, SNAP = 180, LEAVE = 256, FLY = 68, BORN = 32, PAIRS = 3;  // ticks of a pair's life: they meet, they snap, the pieces leave, how long that takes them, and at what tick of their own the next two are first seen. And how many pairs there can be
constexpr int32_t MANY[5] = {2, 4, 6, 8, 10}, MORE[4] = {0, 2, 0, -2}, MOST = 12;  // pieces, at each stop of the second knob, how many more one crash after another makes, and the most of them. Always an even number
constexpr int32_t LEVEL = 6000, COMING = 15400, VIEW[4] = {13000, 15000, 12400, 14400};  // where the eye is, straight above being a quarter turn: at either end of the first knob, while they come, and once they snap, by turns
constexpr int32_t LONG_ = 256;
constexpr uint32_t FADES[4] = {4227, 760, 1618, 3196};  // how much of what is left goes each tick, 65536ths
constexpr uint32_t SHADE = 5;  // eighths of the paper left where a shadow falls
constexpr int32_t GAP = 96;  // how much paper shows on each side of whatever goes over, 64ths of an LED
constexpr int32_t PARTS = 20, PLACES = 96, DEEP = 2300, NONE = -30000;  // the most parts an arc is drawn in and all of them can have, how far out from its middle a ring catches the light, 4096ths of it, and nowhere to draw on from
constexpr int32_t LOOKS = 5;
constexpr uint32_t PAINT[LOOKS * 4] = {  // the paper, the two inks, and the one over the other
  0x1a2a9c, 0xff5a3c, 0x20d8e8, 0xfff0b8,
  0x6a1060, 0xffb420, 0xff5aa0, 0xfff4d8,
  0x005c58, 0xff6a3c, 0xffe8c8, 0xffc828,
  0x7a5200, 0xfff0c8, 0x8a58ff, 0xff8ab8,
  0x3c1890, 0xff70b0, 0x40e0b0, 0xfff4c8,
};

float tiltK = 0.0f, piecesK = 2.0f, bodyK = 0.0f, inksK = 0.06f;  // where the Lab opens them

struct Pair { bool on, fast; int32_t t, turn, lean, view, flip, more, look, go; };
struct Spot { int32_t x, y, r; };
struct Place { int32_t x, y, ct, st; };
struct Eye { int32_t ca, sa, cl, sl, zoom; };
static Pair pair_[PAIRS];
static Place place[PLACES];
static uint8_t ink[2][W_ * H_];
static int32_t k_[4], want[4], sin_[1026], half_[66], fade[4][LONG_], depth[MOST], order[MOST], slip[PARTS + 1], plump[PARTS + 1], turn[PARTS + 1], mid[2][PARTS + 1][3], rim[2][PARTS + 1][6];
static int32_t acc = 0, last_ = 0, look_ = 0, seq = 0, odd = 0;
static bool first = true, tapped = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static int32_t root(int32_t v) {  // the whole part of a square root
  if (v <= 0) return 0;
  uint32_t n = (uint32_t)v, r = 0, b = 1u << ((31 - __builtin_clz(n)) & ~1);
  while (b) { const uint32_t t = r + b, yes = 0u - (uint32_t)(n >= t); n -= t & yes, r = (r >> 1) + (b & yes), b >>= 2; }
  return (int32_t)r;
}
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023; return sin_[i] + (((sin_[i + 1] - sin_[i]) * (a & 63)) >> 6); }
static inline int32_t cosine(int32_t a) { return sine(a + Q_); }
static int32_t ease(int32_t t, int32_t n) { const int32_t x = clip(t * 4096 / n, 0, 4096); return (((x * x) >> 12) * (12288 - 2 * x)) >> 12; }  // t of n, slow at both ends, 4096ths

static void launch(bool fast, int32_t t) {  // sends the next two on their way
  for (Pair& o : pair_) if (o.on) o.go = least(o.go, o.t);
  const uint32_t r = esp_random();
  last_ = (last_ + 1) % PAIRS;
  Pair& p = pair_[last_];
  if (first) odd = (int32_t)((r >> 30) & 2);
  p.on = true, p.fast = fast, p.t = t, p.turn = (int32_t)(r & 65535), p.lean = (14200 + (int32_t)((((r >> 17) & 1023) * 2200) >> 10)) * ((r >> 16) & 1 ? 1 : -1);
  p.view = VIEW[(seq + odd) & 3], p.flip = seq & 1, p.more = MORE[seq & 3], p.look = look_, look_ = (look_ + 1) % LOOKS, p.go = 9999;
  seq = seq > 1000 ? 1 + (seq & 3) : seq + 1;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  for (Pair& p : pair_) if (p.on) { p.t += p.t < (p.fast ? HIT : 100) ? 2 : 1; if (p.t >= p.go + FLY) p.on = false; }
  Pair& p = pair_[last_];
  if (tapped && p.t < HIT - 8) p.fast = true, tapped = false;  // they are on their way, and run the rest of it
  else if (tapped && p.t >= SNAP + 46) {  // the pieces make room for the next two
    launch(true, BORN - 2 * FLY), tapped = false;
  } else if (p.t >= LEAVE) launch(false, BORN - 2 * FLY);
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = v, sin_[512 + i] = sin_[1024 - i] = -v; }
  for (int32_t i = 0; i <= 65; i++) half_[i] = i < 64 ? root((4096 - i * i) << 8) : 0;  // how far a circle reaches at i 64ths of the way up it, 1024ths
  sin_[1024] = 0, sin_[1025] = sin_[1];
  for (int32_t j = 0; j < 4; j++) { uint32_t v = 65536; for (int32_t i = 0; i < LONG_; i++, v -= (v * FADES[j]) >> 16) fade[j][i] = (int32_t)(v >> 4); }  // 4096ths
  for (Pair& p : pair_) p = {false, false, 0, 0, 0, 0, 0, 0, 0, 0};
  acc = last_ = look_ = seq = odd = 0, first = true, tapped = false;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&tiltK, &piecesK, &bodyK, &inksK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // it opens with the first two well on their way
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    launch(false, SNAP - 24), first = false;
  }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// A round spot of ink, where the paper takes it only once. Whatever is printed on the other sheet, off, goes from under it.
static void disc(uint8_t* sheet, uint8_t* off, int32_t x, int32_t y, int32_t r) {
  if (r < 34) return;
  const int32_t x0 = most_(0, (x - r + 31) >> 6), x1 = least(W_ - 1, (x + r + 32) >> 6), y0 = most_(0, (y - r + 31) >> 6), y1 = least(H_ - 1, (y + r + 32) >> 6), by = 32768 / r;
  const int32_t in = r - 70, by_in = r < 200 ? 0 : (1 << 22) / in, out = r + 44, by_out = (1 << 22) / out;  // so far from the middle it is all ink for certain, and so far there is none
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t dy = j * 64 - y, left = r * r - dy * dy, far = mag(dy);
    uint8_t *const o = sheet + j * W_, *const u = off ? off + j * W_ : nullptr;
    const auto edge = [&](int32_t i, int32_t stop) {
      if (!off) for (; i < stop; i++) { const int32_t dx = i * 64 - x, v = least(255, 128 + (((left - dx * dx) * by) >> 14)), was = o[i]; o[i] = (uint8_t)(v > was ? v : was); }
      else for (; i < stop; i++) { const int32_t dx = i * 64 - x, v = clip(128 + (((left - dx * dx) * by) >> 14), 0, 255), was = o[i], out = u[i]; o[i] = (uint8_t)(v > was ? v : was), u[i] = (uint8_t)least(out, 255 - v); }
    };
    if (by_in && far < in) {
      const int32_t h = (half_[(far * by_in >> 16) + 1] * in) >> 10, a = clip((x - h + 63) >> 6, x0, x1 + 1), b = clip((x + h) >> 6, a - 1, x1), f = ((half_[far * by_out >> 16] + 1) * out >> 10) + 2;
      edge(most_(x0, (x - f + 63) >> 6), a), memset(o + a, 255, b - a + 1), edge(b + 1, least(x1, (x + f) >> 6) + 1);
      if (off) memset(u + a, 0, b - a + 1);
    } else edge(x0, x1 + 1);
  }
}
static void bite(int32_t x, int32_t y, int32_t r) {  // takes a round spot out of both sheets
  if (r < 34) return;
  const int32_t x0 = most_(0, (x - r + 31) >> 6), x1 = least(W_ - 1, (x + r + 32) >> 6), y0 = most_(0, (y - r + 31) >> 6), y1 = least(H_ - 1, (y + r + 32) >> 6), by = 32768 / r;
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t dy = j * 64 - y, left = r * r - dy * dy;
    uint8_t *const a = ink[0] + j * W_, *const b = ink[1] + j * W_;
    for (int32_t i = x0; i <= x1; i++) {
      const int32_t dx = i * 64 - x, v = 255 - clip(128 + (((left - dx * dx) * by) >> 14), 0, 255);
      a[i] = (uint8_t)least(a[i], v), b[i] = (uint8_t)least(b[i], v);
    }
  }
}
// Draws on from where the last stroke stopped, p, to q, in spots so close, by step, that their edge is a line. A stroke too short for a spot of its own waits for the next one, unless it is the last.
static void stroke(uint8_t* sheet, uint8_t* off, Spot& p, const Spot& q, bool last, int32_t step) {
  const Spot a = p;
  const int32_t wide = most_(a.r, q.r), dx = q.x - a.x, dy = q.y - a.y;
  const bool seen = wide >= 34 && least(a.x, q.x) <= W_ * 64 + wide && most_(a.x, q.x) >= -wide && least(a.y, q.y) <= H_ * 64 + wide && most_(a.y, q.y) >= -wide;
  const int32_t far = most_(mag(dx), mag(dy)) + (least(mag(dx), mag(dy)) >> 1), room = wide * step;
  if (seen && !last && far * far < wide * 10) return;
  p = q;
  if (!seen) return;
  const int32_t one = root(room), n = clip((far + (one >> 1)) / one, 1, 24);
  for (int32_t i = 1; i <= n; i++) disc(sheet, off, a.x + dx * i / n, a.y + dy * i / n, a.r + (q.r - a.r) * i / n);
}
// Where the eye sees what is x out from ex and ey, y along and z up, where out and along are turned by ct and st.
static Spot see(const Eye& i, int32_t ex, int32_t ey, int32_t x, int32_t y, int32_t z, int32_t r, int32_t ct, int32_t st) {
  const int32_t e = ex + ((x * ct - y * st) >> 14), f = ey + ((x * st + y * ct) >> 14), up = (z * i.ca + f * i.sa) >> 14, far = EYE + ((f * i.ca - z * i.sa) >> 14), near = far < 2400 ? 20000 : i.zoom * EYE / far;
  if (near > 16384) return {NONE, 0, 0};  // it is past the eye
  return {CX + ((((e * i.cl - up * i.sl) >> 14) * near) >> 12), CY - ((((up * i.cl + e * i.sl) >> 14) * near) >> 12), (r * near) >> 12};
}
static inline void on(uint8_t* sheet, uint8_t* off, Spot& p, const Spot& q, bool last, int32_t step) {
  if (q.x != NONE && p.x != NONE) { stroke(sheet, off, p, q, last, step); return; }
  p = q;
  if (p.x != NONE) disc(sheet, off, p.x, p.y, p.r);
}

static void crash(const Pair& p) {
  bool bare = true;  // there is no ink on the paper yet
  const int32_t t = p.t, u = most_(0, t - SNAP), v = most_(0, t - p.go), U = least(LONG_ - 1, u);
  const int32_t kn = k_[1] >> 8, n = clip((kn > 3 ? MANY[4] : MANY[kn] + ((((MANY[kn + 1] - MANY[kn]) * (k_[1] & 255) + 256) >> 9) << 1)) + p.more, MANY[0], MOST), wind_ = clip(SNAP - t, 0, SNAP - HIT), round = wind_ * wind_ + (n > 4 ? p.turn : (p.turn >> 3) - 4096 - (n > 2 ? 0 : Q_));  // two pieces go one above the other, and four two by two
  // where the eye is, how near it goes and how the panel is held
  int32_t eye = COMING + (((p.view - COMING) * ease(t - SNAP + 30, 70)) >> 12);
  eye += ((LEVEL - eye) * mag(k_[0])) >> 8;
  const int32_t lean = p.lean - ((p.lean * most_(0, k_[0])) >> 8);
  Eye i_ = {cosine(eye), sine(eye), cosine(lean), sine(lean), 0};
  const int32_t ca = i_.ca, sa = i_.sa, tall = 4096 + ((5500 * (256 - mag(k_[0]))) >> 8), side = (i_.cl * tall) >> 12, low = (i_.sl * sa) >> 14, across = root(side * side + low * low);  // the panel is twice as tall as it is wide, and so are they, unless they lie across it
  // the two as they come, and as they spread and buckle, 64ths of an LED
  int32_t high, R;
  const int32_t g = clip((t - HIT) * 4096 / (SNAP - HIT), 0, 4096);
  if (t < HIT) { const int32_t c = (HIT - t) * Q_ / HIT, a = Q_ - c; high = 416 + ((6700 * ((c * root(c << 14)) >> 14)) >> 14), R = ((1024 + ((384 * ((((a * a) >> 14) * a) >> 14)) >> 14)) * ease(t - BORN + 9, 20)) >> 12; }
  else high = 416 - (g >> 6), R = 1408 + ((320 * g) >> 12);
  const int32_t b = ease(t - SNAP + 17, 30), c = 4096 - b;  // how far from two rings to many
  // the pieces: how far out they are, and half their width and height, which take turns to be the larger
  const int32_t reach = (R * 12868 / 4096 / n * (4096 + (((tall - 4096) * 1430) >> 12))) >> 12, r0 = (reach * 4096) >> 12, wob = (((fade[1][U] * cosine(u * least(1000, 400000 / r0 + 330))) >> 14) * 700) >> 12, big = 5120 - (fade[2][U] >> 2);
  const int32_t rho = R + 330 - ((330 * ((fade[0][U] * cosine(u * 700)) >> 14)) >> 12) + (u * 10 >> 4) + ((v * 22 + (v * v * 11 >> 4) + (v * v * v >> 8)) * (3000 + r0) >> 12);
  const int32_t swell = ease(t - BORN + 9, 20), more = 4096 + ((v * 80 * sa) >> 14);  // the two open out from a bead, and the pieces get larger as they leave
  const int32_t near_ = clip((t - HIT + 70) * 4096 / (SNAP - HIT + 70), 0, 4096), amp = (least((r0 * 2700) >> 12, R >> 1) * ((near_ * near_) >> 12)) >> 12, set = ease(u, 20);  // how far apart the two swing on their way round each other, and how far the pieces have rounded out
  const int32_t w = (reach + ((((((r0 * (4096 + wob)) >> 12) * big) >> 12) - reach) * set >> 12)) * more >> 12;
  const int32_t h = (amp + ((((((r0 * (4096 - wob)) >> 12) * big) >> 12) - amp) * set >> 12)) * more >> 12;
  const int32_t girth = 346 + ((k_[2] * (k_[2] < 0 ? 190 : 150)) >> 8);
  const int32_t tube = (((girth * c + least((girth * clip(r0 * 5, 3200, 7800)) >> 12, (r0 * 2294) >> 12) * b) >> 12) * (t > SNAP ? more : swell)) >> 12;
  // they are small and far until both of them fit, and as near as they can be with all of it on the panel, whichever way the panel is held
  const int32_t near = least(least(least(6500, 4096 * Q_ / most_(1, across)), most_(4000, 1900 * 4096 / (((most_(1024, R) * sa + high * ca) >> 14) + tube))), 3750 * 4096 / (((most_(1024, R) * tall) >> 12) + tube)), spread = R + (((330 + u) * b) >> 12), room = amp + (((((r0 * 5) >> 2) - amp) * set) >> 12) + tube, whole = least(1980 * 4096 / (((spread * across) >> 14) + room), 3880 * 4096 / (((spread * tall) >> 12) + room));
  i_.zoom = near + (((whole - near) * ease(t - HIT, 40)) >> 12);
  const int32_t fold = (12516 * ease(eye - 6884, 5736)) >> 12, co = cosine(fold), so = sine(fold), bow = w * w / (2 * rho) * fade[3][U] >> 12;  // seen from above they lie back like petals
  // The oval they lie on. The place a turned by a of 1 out from the middle, and the way straight out of it there.
  const int32_t bend = ((tall - 4096) * 1640) >> 12;
  const auto oval = [&](int32_t a) -> Place {  // the places are closer together where it bends less, so that no two pieces are far apart
    const int32_t g = a + ((bend * sine(a * 2)) >> 14), gc = cosine(g), gs = sine(g), ny = (gs * tall) >> 12, ln = most_(1, root(gc * gc + ny * ny));
    return {(gc * tall) >> 12, gs, gc * Q_ / ln, ny * Q_ / ln};
  };
  // One arc of the upper ring and one of the lower, x out from the oval, y along it and z up. Every piece has the same two.
  const int32_t glow = 1100 - ((900 * ease(v, 40)) >> 12);  // the light on them goes out as they leave
  const int32_t m = clip((53 + n) / n, 6, PARTS), trim = least(12000, (tube * 6000 / w * b) >> 12);
  for (int32_t i = 0; i <= m; i++) {
    const int32_t f = trim + i * (32768 - 2 * trim) / m, a = (f - Q_) / n * 2, e = -cosine(f), q = sine(f), sn = sine(a), cs = cosine(a), wave = (cosine(a * n) >> 3) + 2048;  // f is half a turn from one end of it to the other
    plump[i] = tube - ((((tube * (4096 - wave)) >> 12) * ((c * 1400) >> 12)) >> 12);  // each is a string of as many as they will break into
    slip[i] = (plump[i] * ((glow * c + (((glow * least(Q_, q * 3 + 3000)) >> 14) * b)) >> 12)) >> 12;  // the shine runs out towards the ends of a piece
    turn[i] = a;
    const int32_t swing = (amp * q) >> 14, rise = (h * q) >> 14, out = (((swing * so) >> 14) * cs) >> 14, along = (((swing * so) >> 14) * sn) >> 14;  // the two go round each other, crossing where they will break
    const int32_t y = ((w * e) >> 14) * b, x = -((bow * ((e * e) >> 14)) >> 14) * b, lie = out * c + ((rise * so) >> 14) * b, z = ((swing * co) >> 14) * c + ((rise * co) >> 14) * b;
    for (int32_t o = 0; o < 2; o++) {
      const int32_t up = o ? -1 : 1;
      int32_t* const at = mid[o][i];
      at[0] = (x + lie * up) >> 12, at[1] = (y + along * c * up) >> 12, at[2] = (z * up) >> 12;
      // two ways across the ring: straight out from its middle, and straight through it
      const int32_t nx = (cs * c + ((q * so) >> 14) * b * up) >> 12, ny = (sn * c + e * b) >> 12, nz = (((q * co) >> 14) * b * up) >> 12, m0 = (co * b) >> 12, m2 = (Q_ * c - so * b) >> 12;
      const int32_t ln = most_(1, root(nx * nx + ny * ny + nz * nz)), slant = (nx * m0 + nz * m2) / ln * 4096 / ln, mx = m0 - ((nx * slant) >> 12), my = -((ny * slant) >> 12), mz = m2 - ((nz * slant) >> 12), lm = most_(1, root(mx * mx + my * my + mz * mz));
      int32_t* const r = rim[o][i];
      r[0] = nx * Q_ / ln, r[1] = ny * Q_ / ln, r[2] = nz * Q_ / ln, r[3] = mx * Q_ / lm, r[4] = my * Q_ / lm, r[5] = mz * Q_ / lm;
    }
  }
  // Where on the oval the parts of each arc are. Those of a ring are each at a place of their own, and a whole piece has only the one.
  for (int32_t l = 0; l < n; l++) {
    const int32_t th = round + (l * 2 + 1) * 32768 / n;
    const Place q = oval(th);
    const int32_t px = (q.x * rho) >> 14, py = (q.y * rho) >> 14;
    for (int32_t i = 0; i <= m; i++) {
      Place& at = place[l * (m + 1) + i];
      if (!c) { at = {px, py, q.ct, q.st}; continue; }
      const Place g = oval(th + turn[i]);
      const int32_t sn = sine(turn[i]), cs = cosine(turn[i]);
      at = {(((g.x * R) >> 14) * c + px * b) >> 12, (((g.y * R) >> 14) * c + py * b) >> 12,
            (((g.ct * cs + g.st * sn) >> 14) * c + q.ct * b) >> 12, (((g.st * cs - g.ct * sn) >> 14) * c + q.st * b) >> 12};
    }
  }
  const int32_t apart = (high * c) >> 12, gx = -6000, gy = 8600, gz = 12580, light[3] = {(gx * i_.cl + gy * i_.sl) >> 14, ((((gy * i_.cl - gx * i_.sl) >> 14) * sa) >> 14) - ((gz * ca) >> 14), ((((gy * i_.cl - gx * i_.sl) >> 14) * ca) >> 14) + ((gz * sa) >> 14)};  // the light is over your left shoulder
  const auto tube_ = [&](int32_t l, int32_t o, int32_t i0, int32_t i1) {  // from one part of an arc to another, over whatever is behind it
    const Place* const on_ = place + l * (m + 1);
    const int32_t sheet = (l + o + p.flip) & 1, lift = (l + o) & 1 ? -apart : apart;
    Spot q = {NONE, 0, 0};
    for (int32_t i = i0; i <= i1; i++) on(ink[sheet], bare ? nullptr : ink[1 - sheet], q, see(i_, on_[i].x, on_[i].y, mid[o][i][0], mid[o][i][1], mid[o][i][2] + lift, plump[i], on_[i].ct, on_[i].st), i == i1, 210);
    bare = false;
  };
  const auto shine = [&](int32_t l, int32_t o, int32_t i0, int32_t i1) {  // one line of light runs along it, printed in the other ink
    const Place* const on_ = place + l * (m + 1);
    const int32_t sheet = (l + o + p.flip) & 1, lift = (l + o) & 1 ? -apart : apart;
    Spot q = {NONE, 0, 0};
    for (int32_t i = i0; i <= i1; i++) {
      const int32_t *const at = mid[o][i], *const r = rim[o][i], ct = on_[i].ct, st = on_[i].st, lx = (light[0] * ct + light[1] * st) >> 14, ly = (light[1] * ct - light[0] * st) >> 14, lz = light[2];
      const int32_t g = (lx * r[0] + ly * r[1] + lz * r[2]) >> 14, e = (lx * r[3] + ly * r[4] + lz * r[5]) >> 14, ln = most_(1, root(g * g + e * e)), deep = (plump[i] * DEEP) >> 12;
      const auto out = [&](int32_t a) { return ((r[a] * g + r[a + 3] * e) / ln * deep) >> 14; };
      on(ink[1 - sheet], nullptr, q, see(i_, on_[i].x, on_[i].y, at[0] + out(0), at[1] + out(1), at[2] + lift + out(2), (slip[i] * ln) >> 14, ct, st), i == i1, 210);
    }
  };
  const auto body = [&](int32_t l, int32_t o, int32_t i0, int32_t i1) { tube_(l, o, i0, i1), shine(l, o, i0, i1); };
  const auto clear = [&](int32_t l, int32_t o, int32_t i0, int32_t i1) {  // the paper shows on both sides of whatever goes over
    const Place* const on_ = place + l * (m + 1);
    for (int32_t i = i0; i <= i1; i++) { const Spot q = see(i_, on_[i].x, on_[i].y, mid[o][i][0], mid[o][i][1], mid[o][i][2], plump[i], on_[i].ct, on_[i].st); if (q.x != NONE) bite(q.x, q.y, q.r + GAP); }
  };
  for (int32_t l = 0; l < n; l++) {  // the furthest first
    const int32_t d = sine(round + (l * 2 + 1) * 32768 / n);
    int32_t i = l;
    for (; i && depth[i - 1] < d; i--) depth[i] = depth[i - 1], order[i] = order[i - 1];
    depth[i] = d, order[i] = l;
  }
  const int32_t most = (m * 5) >> 3, cut = most_(2, (m + 2) >> 2);  // they cross in the last third of an arc
  uint8_t seen[MOST] = {};
  if (t < SNAP) {  // two rings, the further one first
    for (int32_t e = 1; e >= 0; e--) for (int32_t i = 0; i < n; i++) {
      const int32_t l = order[i], before = (l + n - 1) % n, after = (l + 1) % n;
      const bool a = seen[before] == 2 - e, b = seen[after] == 2 - e;  // the round end of an arc covers the end of the one beside it, which waits for that with its light
      tube_(l, (l + e) & 1, 0, m), shine(l, (l + e) & 1, a ? 0 : cut, b ? m : m - cut), seen[l] = 2 - e;
      if (a) shine(before, (before + e) & 1, m - cut, m);
      if (b) shine(after, (after + e) & 1, 0, cut);
    }
    return;
  }
  for (int32_t i = 0; i < n; i++) {  // or many, each of them through the next. So the one that is under it on one side is over it on the other
    const int32_t l = order[i], before = (l + n - 1) % n, after = (l + 1) % n;
    if (seen[before]) clear(l, 1, 2, m - most - 1);
    if (seen[after]) clear(l, 0, most + 1, m - 2);
    body(l, 1, 0, m), body(l, 0, 0, m), seen[l] = 1;
    if (seen[before]) clear(before, 0, most + 1, m - 2), body(before, 0, most, m - 1);
    if (seen[after]) clear(after, 1, 2, m - most - 1), body(after, 1, 1, m - most);
  }
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t f) {  // f of 256 of the way from a to b
  const uint32_t g = 256 - f;
  return ((((a & 0xff00ffu) * g + (b & 0xff00ffu) * f) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * g + (b & 0xff00u) * f) >> 8) & 0xff00u);
}

static inline int32_t follow(int32_t& v, int32_t most) {  // the last whole number up to 63 whose square is under most, from what it was a row ago
  while (v >= 0 && v * v >= most) v--;
  while (v < 63 && (v + 1) * (v + 1) < most) v++;
  return v;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t at = k_[3] * 4, look = at >> 8, edge = clip((at & 255) - 64, 0, 128);  // the rows that have the next inks already
  memset(ink, 0, sizeof ink);
  const Pair &old = pair_[(last_ + PAIRS - 1) % PAIRS], &front = old.on && old.t - old.go < FLY ? old : pair_[last_];
  crash(front);  // there are never two crashes at once, so the inks can change between them
  const int32_t age = most_(0, front.t - front.go), wide = age + ((age * age) >> 5);  // the next paper opens from the middle as the pieces leave
  const int32_t rise = ease(front.t - SNAP + 10, 40), right = 2 + ((rise * 4 + 2048) >> 12), down = 4 + ((rise * 4 + 2048) >> 12);  // how far off its shadow falls. It jumps up from the paper as it snaps
  const int32_t k = front.look * 4;
  const auto over = [](uint32_t a, uint32_t b, uint32_t v) { return mix(a, b, v + (v >> 7)); };
  const auto dim = [](uint32_t c) { return ((c >> 3) & 0x1f1f1fu) * SHADE; };
  int32_t end = 0, had = -2, was = -1;  // how far out the next paper is, what it was a row ago, and whose inks that row had
  uint32_t paper[W_], dusk[W_], edge_[4], o[4] = {};  // the paper of this row, the same in shadow, and the paint for each of the inks and both
  const uint8_t *one = ink[0], *two = ink[1];
  for (int32_t y = 0; y < H_; y++) {
    const int32_t l = least(LOOKS - 1, look + (y < edge ? 1 : 0)) * 4, to = follow(end, wide * wide - (y * 2 - 127) * (y * 2 - 127));
    if (l != was || to != had) {
      const auto tone = [&](int32_t n) { return PAINT[(l + n) % (LOOKS * 4)]; };
      const uint32_t now = tone(k), next = tone(k + 4), now_ = dim(now), next_ = dim(next);
      for (int32_t i = 1; i < 4; i++) o[i] = tone(k + i);
      for (int32_t d = 1, r = 32, q = 31; d < W_; d += 2, r++, q--) {  // out from the middle
        const bool in = d <= to;
        paper[r] = paper[q] = in ? next : now, dusk[r] = dusk[q] = in ? next_ : now_;
      }
      had = to, was = l;
    }
    const auto put = [&](int32_t x, uint32_t c) { PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); };
    const auto four = [&](int32_t x, uint32_t a, uint32_t b, uint32_t c, uint32_t d) { put(x, a), put(x + 1, b), put(x + 2, c), put(x + 3, d); };
    const uint8_t *const a = ink[0] + most_(0, y - down) * W_, *const b = ink[1] + most_(0, y - down) * W_;  // what throws a shadow on this row
    for (int32_t x = 0; x < W_; x += 4) {  // four at a time, and mostly all four have all of an ink or nothing
      uint32_t a4, b4, s4 = 0, t4 = 0;
      memcpy(&a4, one + x, 4), memcpy(&b4, two + x, 4);
      if (a4 + 1 == 0 || b4 + 1 == 0) {  // covered by the one, and by how much of the other
        const bool first = a4 + 1 == 0;
        const uint32_t c = o[first ? 1 : 2], v = first ? b4 : a4;
        if (!v) four(x, c, c, c, c);
        else { const uint8_t* const w = (first ? two : one) + x; four(x, over(c, o[3], w[0]), over(c, o[3], w[1]), over(c, o[3], w[2]), over(c, o[3], w[3])); }
        continue;
      }
      const uint32_t *p = paper + x;
      const int32_t at_ = x - right;
      if (at_ >= 0) memcpy(&s4, a + at_, 4), memcpy(&t4, b + at_, 4);
      else for (int32_t i = 0; i < 4; i++) s4 |= (uint32_t)most_(a[most_(0, at_ + i)], b[most_(0, at_ + i)]) << i * 8;
      if (s4 + 1 == 0 || t4 + 1 == 0) p = dusk + x;
      else if (s4 | t4) {  // the edge of a shadow
        for (int32_t i = 0; i < 4; i++) edge_[i] = over(paper[x + i], dusk[x + i], most_((s4 >> i * 8) & 255, (t4 >> i * 8) & 255));
        p = edge_;
      }
      const uint8_t *const m = one + x, *const n = two + x;
      if (!(a4 | b4)) four(x, p[0], p[1], p[2], p[3]);
      else if (!a4 || !b4) { const uint8_t* const w = b4 ? n : m; const uint32_t c = o[b4 ? 2 : 1]; four(x, over(p[0], c, w[0]), over(p[1], c, w[1]), over(p[2], c, w[2]), over(p[3], c, w[3])); }
      else for (int32_t i = 0; i < 4; i++) put(x + i, over(over(p[i], o[1], m[i]), over(o[2], o[3], m[i]), n[i]));
    }
    one += W_, two += W_;
  }
  PFCanvas::present();
}
}  // namespace BrokenEngagement
