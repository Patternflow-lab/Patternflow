// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Fit to Burst
// Author:  patternflow-lab
// Lineage: original, pattern round 743; the beats are gutgeori jangdan, the twelve-beat Korean drum rhythm, as it is played on the janggu
// Twin:    incoming/pattern-study/patterns/fit-to-burst.js (the JavaScript is the source of truth)
//
// The device's copy of Fit to Burst, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 9 ms a frame at the opening by the estimate in tools/twin.ts, and 10
// at the slowest setting measured, all four knobs up. A row of LEDs works out one
// width for the balloon, and after that an LED is two looks into a table. The bands
// are mixed before the frame starts, five colours in 32 lights each. While a balloon
// comes apart there are three skins to a row: the far side of the old one, the new
// one, and the near side of the old one.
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

namespace FitToBurst {
const char* NAME = "Fit to Burst";
const char* const KNOB_LABELS[4] = {"Shape", "Stripes", "Twist", "Paint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, Q_ = 16384, CX = 32 * 64, CY = 62 * 64, BEAT = 24, PUFFS = 10, RIPS = 30;  // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the middle of the balloon in 64ths of an LED; ticks to a beat; puffs of air behind one that got away, and how many ticks the skin takes to come off
constexpr uint8_t BAR[12] = {1, 0, 2, 3, 0, 4, 3, 0, 2, 3, 0, 4};  // gutgeori: deong, deok, kung and the roll
constexpr int32_t BREATH[8] = {22000, 34000, 43000, 49000, 54000, 58500, 62500, 65536};  // how big each beat blows it, and the first breaths are the biggest
constexpr int32_t LOOKS = 4, BANDS = 5, SET = 1 + BANDS, SETS = 4;
constexpr uint32_t PAINT[SETS * LOOKS * SET] = {  // the ground and the bands, for four balloons
  0x20b0e0, 0xfff0d0, 0xffc828, 0xff7820, 0xe82048, 0x700848,
  0xffb018, 0xfff4e0, 0x78e0e8, 0x1098c8, 0x0c48a0, 0x0a1048,
  0xe02850, 0xfff0d0, 0xffd838, 0x60c850, 0x088878, 0x083850,
  0x2838b0, 0xfff0e0, 0xffb0b8, 0xff5088, 0xc01888, 0x480868,

  0x401070, 0xffffff, 0xffe860, 0xffa020, 0xff4030, 0xa00850,
  0x00a090, 0xffffff, 0xffc0d8, 0xff60a8, 0xb02098, 0x400868,
  0xff6030, 0xffffff, 0xa0f0ff, 0x30a8f0, 0x2050d0, 0x181070,
  0x1868c0, 0xffffff, 0xf0ff80, 0x90e030, 0x20a050, 0x085048,

  0xf0c8a0, 0xffffff, 0xf8a090, 0xe84830, 0xa01020, 0x400810,
  0xa01828, 0xffffff, 0xffe0b0, 0xf0b050, 0xb06018, 0x502008,
  0x186058, 0xffffff, 0xffd8b8, 0xf89070, 0xd84030, 0x700818,
  0xe88828, 0xffffff, 0xb8e0d0, 0x48a090, 0x106058, 0x082828,

  0x101838, 0xf8fff0, 0xa8ffe0, 0x10d8c0, 0x0880d0, 0x2830a0,
  0x480828, 0xfff0f0, 0xffb0c8, 0xff4080, 0xc81070, 0x601070,
  0x083028, 0xffffe0, 0xffe060, 0xff9820, 0xe04020, 0x801828,
  0x281048, 0xf8fff0, 0xc0f878, 0x40c870, 0x088888, 0x084878,
};

float shapeK = 0.0f, stripesK = 2.0f, twistK = 0.0f, paintK = 0.06f;  // where the Lab opens them

struct Skin { int32_t on, rx, ry, rt, spin, wind, knot, x0, x1, iw, w, t, off, light, tall, shine, gap, shape[257], slope[257]; uint32_t ramp[BANDS * 32]; };
struct Puff { int32_t x, y, age; };
static Skin skin[3];  // the one there is, the one that is coming off it, and the one that got away
static Puff puff[PUFFS];
static uint8_t far0[66][32];
static uint32_t ground[32], line[W_], seed = 1;
static int32_t k_[4], want[4], sin_[1026], arc[258], hyp[258], size_[400], round_[257], lon[513], lit[513], wide[257], ring[2];
static int32_t acc = 0, tapped = 0, clock_ = 0, beat = 0, blown = 0, now_ = 0, z_ = 0, zv = 0, aim = 0, old = 0, many = 3, fling = 0, wound = 0, tight = 0, was = 0, bang = 9999, spin = 0, turn = 0, shake = 0, sv = 0, tear = 0, held = 0, hit = 0;
static int32_t loose = 0, lx = 0, ly = 0, lh = 0, lz = 0, way = 1, ls = 0, pr = 0, pa = 0;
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
static void polar(int32_t x, int32_t y) {  // how far off and which way round, 65536 to a turn
  const int32_t ax = mag(x), ay = mag(y), big = ax > ay ? ax : ay, small_ = ax > ay ? ay : ax;
  if (!big) { pr = pa = 0; return; }
  const int32_t q = small_ * 4096 / big, i = q >> 4, f = q & 15;
  pr = (big * (hyp[i] + (((hyp[i + 1] - hyp[i]) * f) >> 4))) >> 14;
  int32_t a = arc[i] + (((arc[i + 1] - arc[i]) * f) >> 4);
  if (ay > ax) a = Q_ - a;
  if (x < 0) a = 32768 - a;
  pa = (y < 0 ? -a : a) & 65535;
}
static inline int32_t rnd(int32_t n) { seed = seed * 1664525u + 1013904223u; return (int32_t)((seed >> 8) % (uint32_t)n); }
static void burst() {  // the outer one goes, and what was in it is the outer one now
  old = z_, z_ -= 65536, aim = 15000, blown = 0, now_++, held = spin, was = wound, wound = 0, tight = 3000, turn = now_ & 1 ? 500 : -500, hit = 0, ring[0] = ring[1] = 9999;
  loose = 0, bang = 0;
  if (now_ > 1 && now_ % 3 == 2 && old > 40000) { loose = 1, lx = CX * 4, ly = CY * 4, lh = -Q_, lz = old, way = rnd(2) ? 1 : -1, ls = spin, turn = turn > 0 ? 200 : -200; return; }  // the knot gives
  tear = rnd(18000) - 9000;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  if (++clock_ >= BEAT) clock_ = 0, beat = (beat + 1) % 12;
  if (tapped && bang > 60) tapped = clock_ = beat = 0;
  if (!clock_) {
    const int32_t b = BAR[beat];
    if (b == 1) burst();
    else if (b) aim = BREATH[blown], blown = least(blown + 1, 7);
    if (b > 1) tight = least(65536, tight + (b == 2 ? 13500 : 6300));  // and every beat winds it up
    if (b == 3) zv += 800, ring[hit] = 0, hit ^= 1;
    if (b == 2) turn += turn > 0 ? 260 : -260;
    if (b == 4) sv += 1500;
  }
  zv += (((aim - z_) * 2002) >> 16) - ((zv * 7600) >> 16), z_ = least(z_ + zv, 81920);
  wound += (tight - wound) / 9;
  turn += (((turn > 0 ? 122 : -122) - turn) * 2403) >> 16, spin = (spin + turn) & 0xffffff;
  sv -= ((shake * 2913) >> 16) + ((sv * 3277) >> 16), shake += sv;
  if (bang < 9999) bang++;
  for (int32_t i = 0; i < 2; i++) if (ring[i] < 9999) ring[i]++;
  for (Puff& p : puff) if (p.age < 99) p.age++;
  if (loose) {  // it goes where its neck pushes it, and turns back when it is too far out
    const int32_t t = ++loose, go = clip((t - 6) * 22, 0, least(450, 690 - many * 80));
    if (t > 27) {
      lh += way * (620 + ((sine(t * 760) * 480) >> 14));
      const int32_t dx = CX * 4 - lx, dy = CY * 4 - ly, out = most_(mag(dx) * 10 / 256, mag(dy) * 5 / 256);
      if (out > 256) { polar(dx, dy); const int32_t d = ((pa - lh + 32768) & 65535) - 32768; lh += (d * least(out, 512)) >> 12; }
    }
    lx += (cosine(lh) * go) >> 14, ly += (sine(lh) * go) >> 14;
    lz -= t < 24 ? 3000 : 520, ls = (ls + 60) & 0xffffff;
    if (t > 20 && t % 7 == 0) {  // the air it leaves behind
      Puff& p = puff[t / 7 % PUFFS];
      const int32_t r = 100 + ((size_[clip((81920 - lz) >> 10, 0, 398)] * 5) >> 2);
      p.x = lx - ((cosine(lh) * r) >> 12), p.y = ly - ((sine(lh) * r) >> 12), p.age = 0;
    }
    if (t > 150) loose = 0;
  }
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = v, sin_[512 + i] = sin_[1024 - i] = -v; }
  sin_[1024] = 0, sin_[1025] = sin_[1];
  for (int32_t i = 0; i <= 257; i++) arc[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, hyp[i] = root((65536 + i * i) * 4096);
  for (int32_t i = 0, v = 1118208; i < 400; i++) size_[i] = v >> 8, v -= ((v >> 4) * 869) >> 12;  // each balloon is 2.35 times the one inside it
  for (int32_t i = 0; i <= 256; i++) { const int32_t t = (i - 128) * 128; round_[i] = root(Q_ * Q_ - t * t); }
  for (int32_t i = -256; i <= 256; i++) {  // across a skin: how far round it is, and how it faces a light up on the left
    const int32_t u = i * 64, z = root(Q_ * Q_ - u * u);
    polar(z, u), lon[i + 256] = pa >= 32768 ? pa - 65536 : pa, lit[i + 256] = (z * 141 - u * 108) >> 8;
  }
  for (int32_t y = 0; y < 66; y++) for (int32_t x = 0; x < 32; x++) polar(x * 64 + 32, y * 64 + 32), far0[y][x] = (uint8_t)(pr >> 5);
  acc = tapped = zv = shake = sv = tear = was = held = hit = now_ = loose = fling = 0, bang = 9999, ring[0] = ring[1] = 0, many = 3, seed = 1, first = true;
  for (Puff& p : puff) p = Puff{0, 0, 99};
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&shapeK, &stripesK, &twistK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // it opens with the last breath in it
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    beat = 11, ring[0] = ring[1] = 9999, clock_ = 1, blown = 7, z_ = 60300, aim = 65536, turn = -200, wound = tight = 62000, spin = rnd(65536);
  }
  if (input.btnPressed[0]) tapped = 1;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline uint32_t mix(uint32_t a, uint32_t b, int32_t f) {  // f of 256 of the way from a to b
  const uint32_t t = (uint32_t)f, g = 256u - t;
  return ((((a & 0xff00ffu) * g + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * g + (b & 0xff00u) * t) >> 8) & 0xff00u);
}
static uint32_t paint(int32_t n, int32_t j) {  // colour j of balloon n
  const int32_t at = k_[3] * (SETS - 1), set = least(SETS - 2, at >> 8), i = ((n + LOOKS) % LOOKS) * SET + j;
  return mix(PAINT[set * LOOKS * SET + i], PAINT[(set + 1) * LOOKS * SET + i], clip((at - set * 256 - 96) * 4, 0, 256));
}
static void blow(Skin& l, int32_t z, int32_t n, int32_t tw, int32_t more) {  // skin l, balloon n, as big as z says and wound up this far
  const int32_t q = most_((81920 - z) >> 10, 0), r = q > 398 ? 0 : size_[q] - (((size_[q] - size_[q + 1]) * ((81920 - z) & 1023)) >> 10), k = k_[0];
  int32_t* const shape = l.shape;
  l.on = r > 100 ? 1 : 0;
  if (!l.on) return;
  for (int32_t i = 0; i <= 256; i++) {  // the shape it is turned to
    const int32_t t = (i - 128) * 128, tt = (t * t) >> 14, b = Q_ - 3 * tt;
    int32_t w = round_[i];
    if (k > 0) w += ((root(w << 14) - w) * k * 5) >> 11, w -= (((w * ((Q_ - cosine(t * 6)) >> 7)) >> 8) * k * 106) >> 16;
    w = (w * (Q_ - ((t * 33) >> 8) - ((tt * 13) >> 8))) >> 14;
    if (k < 0 && b > 0) w += (((w * ((b * b) >> 20)) >> 8) * k * 148) >> 16;
    shape[i] = w;
  }
  for (int32_t i = 0; i <= 256; i++) l.slope[i] = (shape[least(i + 2, 256)] - shape[most_(i - 2, 0)]) * (i < 2 || i > 254 ? 2 : 1) * 32;
  const int32_t tall = Q_ + ((clip(r - 1280, 0, 2304) * 692) >> 8) + (k > 0 ? k * 20 : k * -14);
  int32_t rx = r - (k > 0 ? (r * k) >> 10 : 0);
  if (rx > 1984) rx = 1984 + 704 * (rx - 1984) / (rx - 1984 + 896);
  l.rx = ((rx + ((rx * shake) >> 17)) * more) >> 8, l.ry = least(3904, (r * (tall >> 4)) >> 10), l.ry = ((l.ry - ((l.ry * shake) >> 18)) * more) >> 8;
  l.rt = (Q_ << 8) / l.ry, l.knot = 64 + (l.rx >> 3), l.wind = ((tw >> 4) * (256 + k_[2]) * (n & 1 ? -1 : 1)) >> 4;  // over half its height, 65536 to a set of bands
  for (int32_t j = 0; j < BANDS; j++) {
    const uint32_t c = paint(n, 1 + j), d = mix(c, 0x180038, 150);
    for (int32_t i = 0; i < 32; i++) l.ramp[j * 32 + i] = i < 13 ? mix(d, c, i * 20) : mix(c, 0xffffff, i > 22 ? (i - 22) * 7 : 0);
  }
}
static bool row(Skin& l, int32_t py) {  // where a row of LEDs cuts skin l
  const int32_t dy = py - CY, *const shape = l.shape;
  l.w = 0;
  if (!l.on || dy >= l.ry || dy <= -l.ry) return false;
  const int32_t t = l.t = (dy * l.rt) >> 8, at = t + Q_, i = at >> 7, f = at & 127, w = (l.rx * (shape[i] + (((shape[i + 1] - shape[i]) * f) >> 7))) >> 14;
  if (w < 40) return false;
  l.w = w, l.iw = (256 << 14) / w, l.x0 = most_(0, (CX - w - 32) >> 6), l.x1 = least(W_ - 1, (CX + w + 31) >> 6);
  const int32_t m = clip(l.slope[i] * (l.rx >> 3) / (l.ry >> 3), -32768, 32768), n = root(Q_ * Q_ + m * m), v = t + 9200;
  l.light = m * 72 / (n >> 8), l.tall = Q_ * 256 / n, l.off = ((t * l.wind) >> 14) + l.spin * least(many, 3);
  l.shine = root(6250000 - v * v) >> 6;  // half as wide as the light that shines on it is in this row
  return true;
}
static void lay(const Skin& l, bool back) {  // one side of skin l, over what is behind it
  const int32_t w = l.w, iw = l.iw, gap = l.gap, off = l.off, tall = l.tall, light = l.light + 7400, shine = l.shine, n = many;
  const uint32_t* const ramp = l.ramp;
  int32_t at0 = (l.x0 * 64 - CX) * iw, u = clip(at0 >> 14, -256, 256), p = lon[u + 256];
  for (int32_t x = l.x0; x <= l.x1; x++) {
    at0 += iw * 64;
    const int32_t v = clip(at0 >> 14, -256, 256), over = lon[v + 256], mid = (u + v) >> 1, q = mid > 240 ? p : over;  // the last LED before it goes out of sight takes the band next to it
    if (mid < -240) p = over;
    const int32_t len = (q - p) * n, lo = ((back ? 32768 - q : p) * n + off) & 65535;
    int32_t edge = least(256, (w - mag(x * 64 + 32 - CX) + 32) * 4);
    u = v, p = over;
    if (edge <= 0) continue;
    const int32_t shade = back ? 6 : clip((((lit[mid + 256] * tall) >> 8) + light) >> 10, 0, 31), at = lo * BANDS, i = at >> 16, e = (at & 65535) + len * BANDS;
    uint32_t tint = ramp[i * 32 + shade];
    if (e > 65536) {  // more than one band in it
      const uint32_t next = ramp[(i + 1 == BANDS ? 0 : i + 1) * 32 + shade];
      tint = e < 131072 ? mix(tint, next, (e - 65536) * 256 / (len * BANDS)) : next;
    }
    if (gap) {  // the skin has split between the bands
      const int32_t a = 32768 - gap - mag((((lo + (len >> 1)) * BANDS) & 65535) - 32768);
      if (a <= 0) continue;
      edge = least(edge, 64 + (a >> 5));
    } else if (shine) { const int32_t a = shine - mag(mid + 122); if (a > 0) tint = mix(tint, 0xffffff, least(a * 18, 232)); }
    line[x] = edge >= 256 ? tint : mix(line[x], tint, edge);
  }
}
static void knot(const Skin& l, int32_t py) {
  const int32_t d = py - CY - l.ry, w = 70 + ((d * 180) >> 8);
  if (!l.on || d < -32 || d > l.knot || l.rx < 420) return;
  for (int32_t x = most_(0, (CX - w - 32) >> 6), to = least(W_ - 1, (CX + w + 31) >> 6); x <= to; x++) line[x] = mix(line[x], l.ramp[96 + (d > (l.knot >> 1) ? 17 : 11)], clip((w - mag(x * 64 + 32 - CX) + 32) * 4, 0, 256));
}
static void flying(const Skin& l, int32_t py) {  // the one that got away
  const int32_t c = cosine(lh + Q_), d = sine(lh + Q_), cx = lx >> 2, cy = ly >> 2, R = most_(l.ry + l.knot, l.rx) + 32, dy = py - cy;
  if (!l.on || dy > R || dy < -R) return;
  for (int32_t x = most_(0, (cx - R) >> 6), to = least(W_ - 1, (cx + R) >> 6); x <= to; x++) {
    const int32_t dx = x * 64 + 32 - cx, px = (dx * c + dy * d) >> 14, y = (dy * c - dx * d) >> 14;
    if (y >= l.ry) {
      const int32_t e = y - l.ry, a = clip((56 + ((e * 180) >> 8) - mag(px) + 32) * 4, 0, 256);
      if (e < l.knot && a) line[x] = mix(line[x], l.ramp[96 + 13], a);
      continue;
    }
    if (y <= -l.ry) continue;
    const int32_t t = (y * l.rt) >> 8, i = (t + Q_) >> 7, w = (l.rx * l.shape[i]) >> 14, edge = clip((w - mag(px) + 32) * 4, 0, 256);
    if (!edge || w < 40) continue;
    const int32_t u = clip((px * wide[i]) >> 14, -256, 256), v = t + 9200, len = (wide[i] * many * BANDS) >> 3, at = ((lon[u + 256] * many + ((t * l.wind) >> 14) + l.spin * least(many, 3)) & 65535) * BANDS, b = at >> 16, e = (at & 65535) - 65536 + len, shade = clip((lit[u + 256] + 7400) >> 10, 0, 31);
    uint32_t tint = l.ramp[b * 32 + shade];
    if (e > 0) tint = mix(tint, l.ramp[(b + 1 == BANDS ? 0 : b + 1) * 32 + shade], least(256, e * 256 / len));
    if (v < 2500 && v > -2500 && u < -80) { const int32_t a = (root(6250000 - v * v) >> 6) - mag(u + 122); if (a > 0) tint = mix(tint, 0xffffff, least(a * 18, 232)); }
    line[x] = mix(line[x], tint, edge);
  }
}

static void air(int32_t py) {
  for (const Puff& p : puff) if (p.age < 32) {
    const int32_t r = 150 + p.age * 9, dy = py - (p.y >> 2), cx = p.x >> 2, h = root(r * r - dy * dy), much = 200 - p.age * 6;
    if (h) for (int32_t x = most_(0, (cx - h) >> 6), to = least(W_ - 1, (cx + h) >> 6); x <= to; x++) line[x] = mix(line[x], 0xffffff, (much * clip(h - mag(x * 64 + 32 - cx) + 32, 0, 64)) >> 6);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  Skin &here = skin[0], &rip = skin[1], &gone = skin[2];
  many = 1 + ((k_[1] + 128) >> 8), fling = clip(300 - many * 40 - (mag(k_[2]) >> 1), 40, 230);
  blow(here, z_, now_, wound, 256), here.spin = spin, here.gap = 0;
  rip.on = gone.on = 0;
  if (loose) {
    blow(gone, lz, now_ - 1, was * clip(40 - loose, 4, 40) / 40, 256), gone.spin = ls, gone.rx = (gone.rx * 218) >> 8;  // its bands unwind as the air goes out
    for (int32_t i = 0; i <= 256; i++) wide[i] = (256 << 14) / most_(40, (gone.rx * gone.shape[i]) >> 14);
  } else if (bang < RIPS) blow(rip, old, now_ - 1, was, 256 + bang * bang * fling / 256 + bang * 3), rip.spin = held;
  const uint32_t fresh = paint(now_, 0), stale = paint(now_ + 3, 0);
  const int32_t wipe = loose ? bang * 5 : bang * 9;  // half LEDs
  for (int32_t i = 0; i < 32; i++) ground[i] = mix(fresh, 0xffffff, i * 4);
  const int32_t out = here.rx >> 5, r0 = ring[0] * 4 + out, r1 = ring[1] * 4 + out, a0 = clip(44 - ring[0], 0, 31), a1 = clip(44 - ring[1], 0, 31);
  const bool wiping = wipe < 160;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t py = y * 64 + 32;
    const uint8_t* const far_ = far0[y < 62 ? 61 - y : y - 62];
    for (int32_t x = 0; x < 32; x++) {
      const int32_t d = far_[x];
      int32_t a = 0;
      if (a0) { const int32_t e = r0 - d; if (e > 0 && e < 24) a = a0; }
      if (a1) { const int32_t e = r1 - d; if (e > 0 && e < 24 && a1 > a) a = a1; }
      line[31 - x] = line[32 + x] = wiping && d >= wipe ? stale : ground[a];
    }
    const bool split = row(rip, py);  // the skin comes off in strips, and the far side of it behind the new one
    if (split) { rip.gap = clip(bang * 1700 - (mag(rip.t - tear) >> 1), 0, 32768); if (rip.gap) lay(rip, true); }
    if (loose || now_ % 3 == 2) air(py);
    knot(here, py);
    if (row(here, py)) lay(here, false);
    if (split) lay(rip, false);
    if (loose) flying(gone, py);
    for (int32_t x = 0; x < W_; x++) { const uint32_t c = line[x]; PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
  }
  PFCanvas::present();
}
}  // namespace FitToBurst
