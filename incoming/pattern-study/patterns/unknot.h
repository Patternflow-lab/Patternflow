// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Unknot
// Author:  patternflow-lab
// Lineage: original, pattern round 690; a twisted closed curve drawn as a run of overlapping spheres into a depth buffer, shaded once an LED across its own axis, with a second depth buffer from the lamp for the shadows
// Twin:    incoming/pattern-study/patterns/unknot.js (the JavaScript is the source of truth)
//
// The device's copy of Unknot, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The loop is 160 spheres, two LEDs apart or
// less. Placing them is some forty multiplies, eight looks at the sine, a root
// and a dozen divisions each, once a frame. Drawing them is one look into a
// table of roots, an add and a compare for each LED a sphere covers, some
// 30,000 a frame, and a quarter of that again for the lamp's own view, which
// has two LEDs to a cell. Only the LEDs that end up lit are shaded, 2,000 to
// 3,000 of them: eighteen multiplies for how they face the two lamps, nine
// more and nine looks for the shadow, two looks for the colours. A black LED
// is not drawn. The depth and the number of the sphere each LED belongs to are
// 24 KB from PFMem, and the lamp's view and the tables are statics.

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

namespace Unknot {
const char* NAME = "Unknot";
const char* const KNOB_LABELS[4] = {"Twist", "Bend", "Weight", "Lamp"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;                       // microseconds, 60 ticks a second
constexpr int32_t M = 128;                            // spheres along the loop
constexpr int32_t FAR_ = -32768;
// each colour from its dimmest to its brightest: the pale lamp's, and the red one's
static const uint32_t PALE[6] = {0x000000, 0x04221e, 0x145e50, 0x56ac8c, 0xc4eac4, 0xfffce6};
static const uint32_t RED_[5] = {0x000000, 0x2e1404, 0x8a4412, 0xe8903c, 0xffd490};
// how far the clocks go in a tick, 2^32 to a turn
static const int32_t PACE[14] = {1935000, 1140000, -1843000, 1290000, -2087000, 1410000, 2281000, 1033000, -1672000, 1571000, 2417000, 903000, 1467000, 480000};

float twistK = 0.0f, bendK = 2.0f, weightK = 0.0f, lampK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];    // Q14, Bhaskara's rational sine
static uint8_t SQ[4096];     // the root of sixteen times this
static uint32_t INK[256], GLOW[256];
static uint8_t KEY[513], FILL[513];  // by which way a place faces, 256 straight at the lamp: how much of the pale light it takes, and of the red
static int16_t* Z = nullptr;         // how near the eye
static uint8_t* I = nullptr;         // and which sphere it is
static uint8_t lo[H], hi[H];         // the LEDs of a row anything covers, and one past them
// a sphere: where it is and how thick, 16ths of an LED; what each lamp makes of it, and how that changes to the next one along
struct Ball {
  int32_t x, y, z, r;
  int32_t tx, ty, from, to, per;  // the slice of it that can be nearest, along the strand, and which way that runs across the panel
  int32_t t[3];             // how far along the strand a place is from its middle, 256 to the next
  int16_t a[6], b[6];
  int16_t edge, rim;        // how fast an LED fills up inwards from the edge, and how near the eye it is full
  int16_t dim, over;        // how much light reaches it, and how much is lost between two spheres
};
static Ball ball[M];
static uint32_t ph[14];
static int32_t want[4], is_[4];      // where the knobs are and where the picture has them, Q8
static int32_t acc = 0, hand = 1, wind_ = 4096, spin_ = 0;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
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
// a colour from a row of them, 256 to the whole way
static uint32_t pot(const uint32_t* P, int32_t n, int32_t v) {
  const int32_t k = imin(n - 1, (v * n) >> 8), t = clip(v * n - k * 256, 0, 256);
  uint32_t c = 0;
  for (int32_t s = 16; s >= 0; s -= 8) c = c << 8 | (((P[k] >> s) & 255) * (uint32_t)(256 - t) + ((P[k + 1] >> s) & 255) * (uint32_t)t) >> 8;
  return c;
}
static void readKnobs() {
  want[0] = clip(PFMath::ifloor(twistK * 256.0f), -256, 256);
  want[1] = clip(PFMath::ifloor(bendK * 256.0f), 0, 1024);
  want[2] = clip(PFMath::ifloor(weightK * 256.0f), -256, 256);
  want[3] = clip(PFMath::ifloor(lampK * 256.0f), -256, 256);
}
// up to by, either way
static int32_t wander(int32_t i, int32_t by) { return ((sin16((int32_t)(ph[i] >> 16)) * 5 + sin16((int32_t)(ph[i + 1] >> 16)) * 3) * by) >> 17; }
static void follow(int32_t by) {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t r = i == 1 ? 2 * by : by;
    is_[i] += clip(want[i] - is_[i], -r, r);
  }
}
static void step() {
  follow(6);
  for (int32_t k = 0; k < 14; k++) ph[k] += (uint32_t)PACE[k];
  // the hand it is wound to, 4096 one way and -4096 the other, on a soft spring
  spin_ += ((hand * 4096 - wind_) * 3 - spin_ * 100) >> 10, wind_ += spin_ >> 2;
}
// where the loop is: the places, how thick, and what each lamp makes of it
static void shape() {
  const int32_t k1 = is_[0], k2 = is_[1], k3 = is_[2], k4 = is_[3];
  const int32_t spin = ph[0] >> 16, tw = ((22000 + ((k1 * (k1 < 0 ? 19000 : 18000)) >> 8) + wander(1, 8000)) * wind_) >> 12;
  const int32_t wave = 3600 + ((k1 * 1200) >> 8), wp = ph[3] >> 16;
  const int32_t wide = 1330 - (((k1 + 256) * 190) >> 9) + wander(4, 130), high = 3200 + wander(5, 420), far_ = 4096 + wander(2, 620);  // 64ths of an LED; 4096 is as near as it was made
  const int32_t b1 = (wander(6, 900) * k2) >> 9, b2 = (wander(8, 520) * k2) >> 9, b3 = (wander(10, 700) * k2) >> 9;
  const int32_t roll = wander(7, 2600), cr = cos16(roll), sr = sin16(roll), tip = wander(9, 2600), cp = cos16(tip), sp = sin16(tip);
  const int32_t heavy = 138 + ((k3 * (k3 < 0 ? 134 : 70)) >> 8), base = 332 + ((k3 * (k3 < 0 ? 40 : 60)) >> 8), at = ph[11] >> 16, at2 = ph[12] >> 16;
  int32_t left = 9999, right = -9999, top = 9999, foot = -9999;
  for (int32_t i = 0; i < M; i++) {
    const int32_t a0 = i * 65536 / M, a = a0 + ((1500 * sin16(2 * a0) - ((4000 * heavy) >> 8) * cos16(a0 + at)) >> 14), u = cos16(a), v = sin16(a), uu = 16384 - ((u * u) >> 14);
    const int32_t th = spin + ((tw * u) >> 14) + ((wave * sin16(((u * 23000) >> 14) + wp)) >> 14), r = ((wide * v) >> 14) + ((130 * sin16(3 * a)) >> 14);
    const int32_t x = ((r * cos16(th)) >> 14) + ((b1 * uu + b2 * u) >> 14), z = ((r * sin16(th)) >> 14) + ((b3 * uu) >> 14), y = (high * u) >> 14;
    const int32_t y1 = (y * cp - z * sp) >> 14, z1 = (y * sp + z * cp) >> 14, x1 = (x * cr - y1 * sr) >> 14, y2 = (x * sr + y1 * cr) >> 14;
    const int32_t near_ = ((34078720 / (8320 - z1)) * far_) >> 12;  // nearer is larger, 4096 to one
    Ball& q = ball[i];
    q.x = 504 + ((x1 * near_) >> 14), q.y = 1016 + ((y2 * near_) >> 14), q.z = (z1 * near_) >> 14;
    q.r = clip(((base + ((heavy * sin16(a + at)) >> 14) + ((26 * sin16(2 * a - at2)) >> 14)) * near_) >> 14, 34, 246);
    q.dim = clip(214 + ((q.z * 52) >> 9), 90, 268);
    left = imin(left, q.x - q.r), right = imax(right, q.x + q.r), top = imin(top, q.y - q.r), foot = imax(foot, q.y + q.r);
  }
  // it hangs in the middle of the panel, whichever way it leans
  const int32_t ox = 504 - ((left + right) >> 1), oy = 1016 - ((top + foot) >> 1);
  for (int32_t i = 0; i < M; i++) ball[i].x += ox, ball[i].y += oy;
  // the pale lamp goes a little way round and back, and by hand further; the red one is always across from it, and lower
  const int32_t go = (int32_t)(ph[13] >> 16) + wander(11, 7000) + ((k4 * 32000) >> 8), up = 5200 + wander(9, 2600);
  const int32_t lx = (cos16(go) * cos16(up)) >> 14, ly = (sin16(go) * cos16(up)) >> 14, lz = sin16(up);
  const int32_t rx = -((cos16(go) * 15400) >> 14), ry = -((sin16(go) * 15400) >> 14), rz = -1500;
  for (int32_t i = 0; i < M; i++) {
    Ball& o = ball[i];
    const Ball &p = ball[i ? i - 1 : M - 1], &q = ball[i < M - 1 ? i + 1 : 0];
    const int32_t dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = imax(1, root((uint32_t)(dx * dx + dy * dy + dz * dz)));
    const int32_t tx = dx * 4096 / l, ty = dy * 4096 / l, tz = dz * 4096 / l, f = 65536 / o.r;  // Q12
    const int32_t a = (tx * lx + ty * ly + tz * lz) >> 12, b = (tx * rx + ty * ry + tz * rz) >> 12;
    // each lamp with the part along the strand taken out, over how thick it is
    o.a[0] = ((lx - ((tx * a) >> 12)) * f) >> 11, o.a[1] = ((ly - ((ty * a) >> 12)) * f) >> 11, o.a[2] = ((lz - ((tz * a) >> 12)) * f) >> 11;
    o.a[3] = ((rx - ((tx * b) >> 12)) * f) >> 11, o.a[4] = ((ry - ((ty * b) >> 12)) * f) >> 11, o.a[5] = ((rz - ((tz * b) >> 12)) * f) >> 11;
    o.edge = 2048 / o.r, o.rim = root((uint32_t)(32768 / o.edge)) + 1, o.over = imin(160, l * l * 32 / (o.r * o.r));
    // only a slice of a sphere can be the nearest, the rest is inside the next ones
    const int32_t half = ((l >> 1) + 8) * 4096;
    o.tx = tx, o.ty = ty, o.from = -half - (tz > 0 ? tz * o.r : 0), o.to = half - (tz < 0 ? tz * o.r : 0), o.per = tx < 200 && tx > -200 ? 0 : 1048576 / tx;
    o.t[0] = tx * 512 / l, o.t[1] = ty * 512 / l, o.t[2] = tz * 512 / l;
  }
  for (int32_t i = 0; i < M; i++) {
    const int16_t *p = ball[i ? i - 1 : M - 1].a, *q = ball[i < M - 1 ? i + 1 : 0].a;
    for (int32_t k = 0; k < 6; k++) ball[i].b[k] = (q[k] - p[k]) >> 1;
  }
}
// the spheres, nearest kept
static void cast() {
  for (int32_t o = 0; o < N; o++) Z[o] = FAR_;
  memset(lo, W, H), memset(hi, 0, H);
  for (int32_t i = 0; i < M; i++) {
    const int32_t cx = ball[i].x, cy = ball[i].y, cz = ball[i].z, r = ball[i].r, r2 = r * r, e = (r + 8) * (r + 8), tx = ball[i].tx, ty = ball[i].ty, from = ball[i].from, to = ball[i].to, per = ball[i].per;
    for (int32_t y = imax(0, (cy - r + 7) >> 4), y1 = imin(H - 1, (cy + r + 8) >> 4); y <= y1; y++) {
      const int32_t dy = y * 16 - cy, w = e - dy * dy;
      if (w <= 0) continue;
      const int32_t h = SQ[imin(4095, w >> 4)], a = from - dy * ty, b = to - dy * ty;
      int32_t left = -h, right = h;
      if (per) {
        const int32_t p = ((a >> 6) * per) >> 14, q = ((b >> 6) * per) >> 14;
        left = imax(left, imin(p, q) - 16), right = imin(right, imax(p, q) + 16);
      } else if (b + 200 * r < 0 || a - 200 * r > 0) continue;
      const int32_t x0 = imax(0, (cx + left + 15) >> 4), x1 = imin(W - 1, (cx + right) >> 4);
      if (x0 > x1) continue;
      if (x0 < lo[y]) lo[y] = x0;
      if (x1 >= hi[y]) hi[y] = x1 + 1;
      int32_t dx = x0 * 16 - cx, q = r2 - dy * dy - dx * dx;
      int16_t* z = Z + y * W + x0;
      uint8_t* n = I + y * W + x0;
      for (const int16_t* end = z + (x1 - x0); z <= end; z++, n++) {
        const int32_t v = cz + (q > 0 ? SQ[q >> 4] : 0);
        if (v > *z) *z = v, *n = i;
        q -= 32 * dx + 256, dx += 16;
      }
    }
  }
}

void setup() {
  if (!Z) Z = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!I) I = (uint8_t*)PFMem::alloc(N);
  if (!Z || !I) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), s = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = s;
    SIN[i + 512] = -s;
  }
  for (int32_t i = 0; i < 4096; i++) SQ[i] = root((uint32_t)i * 16);
  for (int32_t i = 0; i < 256; i++) INK[i] = pot(PALE, 5, i), GLOW[i] = pot(RED_, 4, i);
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t l = i - 256, a = imax(0, (l + 26) * 256 / 282), b = imax(0, l - 200) * 256 / 56, f = imax(0, l + 20) * 256 / 276;
    KEY[i] = imin(255, ((a * (120 + ((a * 124) >> 8))) >> 8) + ((b * b * 12) >> 16));
    FILL[i] = (f * (60 + ((f * 170) >> 8))) >> 8;
  }
  acc = spin_ = 0, hand = 1, wind_ = 4096;
  readKnobs();
  is_[0] = 0, is_[1] = 512, is_[2] = 0, is_[3] = 15;
  for (int32_t k = 0; k < 14; k++) ph[k] = esp_random();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bendK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &weightK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!Z || !I) return;
  readKnobs();
  if (input.btnPressed[0]) hand = -hand;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
  shape(), cast();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (Z && I) {
    for (int32_t y = 0; y < H; y++) {
      for (int32_t x = lo[y], x1 = hi[y], o = y * W + x; x < x1; x++, o++) {
        const int32_t z = Z[o];
        if (z == FAR_) continue;
        const Ball& q = ball[I[o]];
        const int32_t dx = x * 16 - q.x, dy = y * 16 - q.y, dz = z - q.z;
        const int32_t on = clip((dx * q.t[0] + dy * q.t[1] + dz * q.t[2]) >> 12, -256, 256), full = 256 + ((on * on * q.over) >> 16);
        const int32_t l = (dx * q.a[0] + dy * q.a[1] + dz * q.a[2] + (((dx * q.b[0] + dy * q.b[1] + dz * q.b[2]) >> 8) * on)) >> 11;
        // an LED the edge runs through takes its share
        const int32_t by = dz < q.rim ? (q.dim * (96 + ((clip(128 + (((q.r * q.r - dx * dx - dy * dy) * q.edge) >> 8), 0, 256) * 160) >> 8))) >> 8 : q.dim;
        uint32_t c = INK[imin(255, (KEY[clip(((l * full) >> 8) + 256, 0, 512)] * by) >> 8)];
        // where the pale lamp is well up the red one is behind
        if (l <= 125) {
          const int32_t b = (dx * q.a[3] + dy * q.a[4] + dz * q.a[5] + (((dx * q.b[3] + dy * q.b[4] + dz * q.b[5]) >> 8) * on)) >> 11, f = FILL[clip(((b * full) >> 8) + 256, 0, 512)];
          if (f) {
            // red and blue share a word with sixteen bits each; what goes over 255 stays there
            const uint32_t p = GLOW[imin(255, (f * by) >> 8)], rb = (c & 0xff00ff) + (p & 0xff00ff), g = (c & 0xff00) + (p & 0xff00);
            c = ((rb | ((rb >> 8) & 0x10001) * 255) & 0xff00ff) | ((g | ((g >> 8) & 0x100) * 255) & 0xff00);
          }
        }
        if (c & 0xf0f0f0) PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Unknot
