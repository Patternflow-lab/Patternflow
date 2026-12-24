// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Unknot
// Author:  patternflow-lab
// Lineage: original, pattern round 690; a twisted closed curve drawn as a run of overlapping spheres into two depth buffers, one for each half of the loop, so that both strands of a crossing are shaded and their light added
// Twin:    incoming/pattern-study/patterns/unknot.js (the JavaScript is the source of truth)
//
// The device's copy of Unknot, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The loop is 116 spheres, two LEDs apart or
// less. Placing them is some sixty multiplies, eight looks at the sine, five
// roots and a dozen divisions each, once a frame. Drawing them is one look
// into a table of roots, an add and a compare for each LED a sphere covers,
// 9,000 to 14,000 a frame. Only the LEDs that end up lit are shaded, 2,000 to
// 3,000 of them: ten multiplies for how one faces the pale lamp, seven more
// for the ember lamp on the half of them it reaches, and two looks for the
// colours. A black LED is not drawn. The nearest sphere of each LED and how
// near it is share a word, 32 KB from PFMem; the tables are statics, 21 KB.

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
constexpr int32_t M = 88;                             // spheres along the loop, half of them to a strand
constexpr int32_t FAR_ = -1073741824;
constexpr int32_t TURN = 18000;                       // six levels of light in 256 from one sphere to the next
// each light from its dimmest to its brightest, and the brightest only comes where two strands cross: on the lamp's side of a strand, jade and later ice, and on the other, rose and later ember
static const uint32_t NEAR_[2][6] = {{0x000000, 0x04221e, 0x145e50, 0x56ac8c, 0xc4eac4, 0xfffce6}, {0x000000, 0x061c30, 0x1c4e78, 0x6aa4c4, 0xcce4ec, 0xfffcf4}};
static const uint32_t AWAY[2][5] = {{0x000000, 0x2c0c10, 0x84303a, 0xe07c74, 0xffd0b8}, {0x000000, 0x2e1404, 0x8a4412, 0xe8903c, 0xffd490}};
// how far the clocks go in a tick, 2^32 to a turn
constexpr int32_t CLOCKS = 17;
static const int32_t PACE[CLOCKS] = {1935000, 1140000, -1843000, 1290000, -2087000, 1410000, 2281000, 1033000, -1672000, 1571000, 2417000, 903000, 1467000, 480000, 357000, 6100000, -3700000};

float twistK = 0.0f, bendK = 2.0f, weightK = 0.0f, lampK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];    // Q14, Bhaskara's rational sine
static uint16_t SQ[4096];    // the root of sixteen times this, and that times 256
static uint32_t RAMP[4][256], INK[256], GLOW[256];  // the two pairs of lights, and what they are now
// how bright a place is by which way it faces, 256 straight at the lamp: KEY for the lamp's side, FILL for the other; and ROPE by how squarely it faces the eye, nothing at the edge
static uint8_t KEY[513], FILL[513];
static uint16_t ROPE[257];
static uint16_t SEEN[M];       // how much of a sphere shows through another, 256 all of it: none where the loop turns over
static int32_t* Z = nullptr;         // for each LED and each strand how near the eye, and in the low eight bits which sphere it is
static uint8_t lo[H], hi[H];         // the LEDs of a row anything covers, and one past them
// a sphere: where it is and how thick, 16ths of an LED; how a place on it faces the lamp and the eye, and how that changes to the next one along
struct Ball {
  int32_t x, y, z, r;
  int32_t t[3];             // how far along the strand a place is from its middle, 256 to the next
  int16_t a[6], b[6];
  int16_t dim, turns;       // how much light it gives, and whether the way it faces changes much
};
static Ball ball[M];
static uint32_t ph[CLOCKS];
static int32_t want[4], is_[4];      // where the knobs are and where the picture has them, Q8
static int32_t acc = 0, hand = 1, wind_ = 4096, spin_ = 0, c1 = 0, c2 = 0;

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
// how long a line across a strand comes out when it leans a to the strand, Q12; and how much to make up for that, Q8: the lamp in part, the eye wholly
static int32_t across(int32_t a) { return root((uint32_t)imax(0, 16777216 - ((a * a) >> 4))); }
static int32_t lift(int32_t p) { return (2048 + (p >> 1)) * 256 / imax(p, 1200); }
static int32_t full(int32_t p) { return 1048576 / imax(p, 1400); }
// between two colours, 256 to the whole way; red and blue share a word with sixteen bits each
static inline uint32_t blend(uint32_t a, uint32_t b, uint32_t t) {
  return ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >> 8) & 0xff00);
}
// a colour from a row of them
static uint32_t pot(const uint32_t* P, int32_t n, int32_t v) {
  const int32_t k = imin(n - 1, (v * n) >> 8);
  return blend(P[k], P[k + 1], (uint32_t)clip(v * n - k * 256, 0, 256));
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
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] += (uint32_t)PACE[k];
  // the hand it is wound to, 4096 one way and -4096 the other, on a soft spring
  spin_ += ((hand * 4096 - wind_) * 3 - spin_ * 100) >> 10, wind_ += spin_ >> 2;
}
// where the loop is: the places, how thick, and what each lamp makes of it
static void shape() {
  const int32_t k1 = is_[0], k2 = is_[1], k3 = is_[2], k4 = is_[3];
  const int32_t spin = ph[0] >> 16, tw = ((22000 + ((k1 * (k1 < 0 ? 19000 : 18000)) >> 8) + wander(1, 8000)) * wind_) >> 12;
  const int32_t wave = 3600 + ((k1 * 1200) >> 8), wp = ph[3] >> 16;
  // an end of it stays a while where it lies open to the eye and is soon past where it would come to a point
  const int32_t top0 = spin + tw, foot0 = spin - tw, top1 = top0 - ((4700 * sin16(2 * top0)) >> 14), foot1 = foot0 - ((4700 * sin16(2 * foot0)) >> 14), mid = (top1 + foot1) >> 1, half = (top1 - foot1) >> 1;
  const int32_t wide = 1330 - (((k1 + 256) * 190) >> 9) + wander(4, 130), high = 3200 + wander(5, 300), far_ = 4000 + wander(2, 460);  // 64ths of an LED; 4096 is as near as it was made
  const int32_t b1 = (wander(6, 900) * k2) >> 9, b2 = (wander(8, 520) * k2) >> 9, b3 = (wander(10, 700) * k2) >> 9;
  const int32_t roll = wander(7, 2600), cr = cos16(roll), sr = sin16(roll), tip = wander(9, 2600), cp = cos16(tip), sp = sin16(tip);
  const int32_t heavy = 135 + ((k3 * (k3 < 0 ? 131 : 65)) >> 8), base = 305 + ((k3 * (k3 < 0 ? 25 : 60)) >> 8), at = ph[11] >> 16, at2 = ph[12] >> 16, f1 = ph[15] >> 16, f2 = ph[16] >> 16;
  int32_t left = 9999, right = -9999, top = 9999, foot = -9999;
  for (int32_t i = 0; i < M; i++) {
    const int32_t a0 = i * 65536 / M, a = a0 + ((1500 * sin16(2 * a0) - ((4000 * heavy) >> 8) * cos16(a0 + at)) >> 14), u = cos16(a), v = sin16(a), uu = 16384 - ((u * u) >> 14);
    const int32_t th = mid + ((half * u) >> 14) + ((((wave * uu) >> 14) * sin16(((u * 23000) >> 14) + wp)) >> 14), r = ((wide * v) >> 14) + ((130 * sin16(3 * a)) >> 14);
    const int32_t x = ((r * cos16(th)) >> 14) + ((b1 * uu + b2 * u) >> 14), z = ((r * sin16(th)) >> 14) + ((b3 * uu) >> 14), y = (high * u) >> 14;
    const int32_t y1 = (y * cp - z * sp) >> 14, z1 = (y * sp + z * cp) >> 14, x1 = (x * cr - y1 * sr) >> 14, y2 = (x * sr + y1 * cr) >> 14;
    const int32_t near_ = ((34078720 / (8320 - z1)) * far_) >> 12;  // nearer is larger, 4096 to one
    Ball& q = ball[i];
    q.x = 504 + ((x1 * near_) >> 14), q.y = 1016 + ((y2 * near_) >> 14), q.z = (z1 * near_) >> 14;
    q.r = clip(((base + ((heavy * sin16(a + at)) >> 14) + ((26 * sin16(2 * a - at2)) >> 14)) * near_) >> 14, 34, 246);
    // nearer is brighter, and some of the light runs round the loop
    q.dim = clip(238 + ((q.z * 40) >> 9) + (((sin16(a + f1) + sin16(2 * a + f2)) * 84) >> 15), 80, 340);
    left = imin(left, q.x - q.r), right = imax(right, q.x + q.r), top = imin(top, q.y - q.r), foot = imax(foot, q.y + q.r);
  }
  // it hangs in the middle of the panel, whichever way it leans
  const int32_t ox = 504 - ((left + right) >> 1), oy = 1016 - ((top + foot) >> 1);
  for (int32_t i = 0; i < M; i++) ball[i].x += ox, ball[i].y += oy;
  // the lamp goes round it in two and a half minutes, and by hand
  const int32_t go = (int32_t)(ph[13] >> 16) + wander(11, 7000) + ((k4 * 32000) >> 8), up = 5200 + wander(9, 2600);
  const int32_t lx = (cos16(go) * cos16(up)) >> 14, ly = (sin16(go) * cos16(up)) >> 14, lz = sin16(up);
  // the other side is what faces away from it, level with the panel: so much of the eye's line less so much of the lamp's
  c2 = 3932160 / cos16(up), c1 = (c2 * lz) >> 14;
  for (int32_t i = 0; i < M; i++) {
    Ball& o = ball[i];
    const Ball &p = ball[i ? i - 1 : M - 1], &q = ball[i < M - 1 ? i + 1 : 0];
    const int32_t dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = imax(1, root((uint32_t)(dx * dx + dy * dy + dz * dz)));
    const int32_t tx = dx * 4096 / l, ty = dy * 4096 / l, tz = dz * 4096 / l, f = 65536 / o.r;  // Q12
    // the lamp's line and the eye's, each with the part along the strand taken out, over how thick it is
    const int32_t a = (tx * lx + ty * ly + tz * lz) >> 12, b = tz * 4, fa = (f * lift(across(a))) >> 8, fb = (f * full(across(b))) >> 8;
    o.a[0] = ((lx - ((tx * a) >> 12)) * fa) >> 11, o.a[1] = ((ly - ((ty * a) >> 12)) * fa) >> 11, o.a[2] = ((lz - ((tz * a) >> 12)) * fa) >> 11;
    o.a[3] = (-((tx * b) >> 12) * fb) >> 11, o.a[4] = (-((ty * b) >> 12) * fb) >> 11, o.a[5] = ((16384 - ((tz * b) >> 12)) * fb) >> 11;
    // a strand that comes straight at the eye goes dim, or it would end in a bright knob
    const int32_t t2 = (tz * tz) >> 12;
    o.dim = (o.dim * (4096 - ((((t2 * t2) >> 12) * 13) >> 4))) >> 12;
    o.t[0] = tx * 512 / l, o.t[1] = ty * 512 / l, o.t[2] = tz * 512 / l;
  }
  // how all that changes to the next sphere, for the ones it changes much for: where the loop turns
  for (int32_t i = 0; i < M; i++) {
    const int16_t *p = ball[i ? i - 1 : M - 1].a, *q = ball[i < M - 1 ? i + 1 : 0].a;
    int32_t most = 0;
    for (int32_t k = 0; k < 6; k++) {
      const int32_t v = (q[k] - p[k]) >> 1;
      ball[i].b[k] = v, most = imax(most, v < 0 ? -v : v);
    }
    ball[i].turns = most * ball[i].r > TURN;
  }
}
// the spheres, the nearest of each strand kept
static void cast() {
  for (int32_t o = 0; o < N * 2; o++) Z[o] = FAR_;
  memset(lo, W, H), memset(hi, 0, H);
  for (int32_t i = 0; i < M; i++) {
    const int32_t cx = ball[i].x, cy = ball[i].y, cz = ball[i].z * 256 + i, r = ball[i].r, r2 = r * r;
    int32_t* const strand = i < M / 2 ? Z : Z + N;
    for (int32_t y = imax(0, (cy - r + 15) >> 4), y1 = imin(H - 1, (cy + r) >> 4); y <= y1; y++) {
      const int32_t dy = y * 16 - cy, w = r2 - dy * dy, h = SQ[w >> 4] >> 8, x0 = imax(0, (cx - h + 15) >> 4), x1 = imin(W - 1, (cx + h) >> 4);
      if (x0 > x1) continue;
      if (x0 < lo[y]) lo[y] = x0;
      if (x1 >= hi[y]) hi[y] = x1 + 1;
      int32_t dx = x0 * 16 - cx, q = w - dx * dx;
      int32_t* z = strand + y * W + x0;
      for (const int32_t* end = z + (x1 - x0); z <= end; z++) {
        *z = imax(*z, cz + SQ[q >> 4]);
        q -= 32 * dx + 256, dx += 16;
      }
    }
  }
}
// the two lights go from one pair to the other and back in three minutes and a third
static void dye() {
  const uint32_t t = 128 + (sin16((int32_t)(ph[14] >> 16)) >> 7);
  for (int32_t i = 0; i < 256; i++) INK[i] = blend(RAMP[0][i], RAMP[1][i], t), GLOW[i] = blend(RAMP[2][i], RAMP[3][i], t);
}
// the light of one place on a strand, w of 256 of it: the lamp's side added to v and the other to f
static inline void shade(int32_t z, int32_t x, int32_t y, int32_t w, int32_t& v, int32_t& f) {
  const Ball& q = ball[z & 255];
  const int32_t dx = x * 16 - q.x, dy = y * 16 - q.y, dz = (z >> 8) - q.z;
  int32_t l = dx * q.a[0] + dy * q.a[1] + dz * q.a[2], n = dx * q.a[3] + dy * q.a[4] + dz * q.a[5];
  if (q.turns) {
    const int32_t on = clip((dx * q.t[0] + dy * q.t[1] + dz * q.t[2]) >> 12, -256, 256);
    l += ((dx * q.b[0] + dy * q.b[1] + dz * q.b[2]) >> 8) * on, n += ((dx * q.b[3] + dy * q.b[4] + dz * q.b[5]) >> 8) * on;
  }
  l = clip(l >> 11, -256, 256), n = clip(n >> 11, 0, 256);
  const int32_t g = (ROPE[n] * q.dim * w) >> 16;
  v += (KEY[l + 256] * g) >> 8, f += (FILL[clip((n * c1 - l * c2) >> 8, -256, 256) + 256] * g) >> 8;
}

void setup() {
  if (!Z) Z = (int32_t*)PFMem::alloc(N * 2 * sizeof(int32_t));
  if (!Z) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), s = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = s;
    SIN[i + 512] = -s;
  }
  for (int32_t i = 0; i < 4096; i++) SQ[i] = root((uint32_t)i * 16) * 256;
  for (int32_t i = 0; i < 256; i++)
    for (int32_t k = 0; k < 2; k++) RAMP[k][i] = pot(NEAR_[k], 5, i), RAMP[k + 2][i] = pot(AWAY[k], 4, i);
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t l = i - 256, a = imax(0, (l + 26) * 256 / 282), f = imax(0, (l + 64) * 256 / 320);
    KEY[i] = 5 + ((((a * (96 + ((a * 160) >> 8))) >> 8) * 209) >> 8);
    FILL[i] = 5 + ((((f * (96 + ((f * 160) >> 8))) >> 8) * 231) >> 8);
  }
  for (int32_t i = 0; i <= 256; i++) ROPE[i] = (i * (512 - i)) >> 8;
  for (int32_t i = 0; i < M; i++) {
    const int32_t e = i % (M / 2);
    SEEN[i] = clip((imin(e, M / 2 - e) - 3) * 28, 0, 256);
  }
  acc = spin_ = 0, hand = 1, wind_ = 4096;
  readKnobs();
  is_[0] = 0, is_[1] = 512, is_[2] = 0, is_[3] = 15;
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] = esp_random();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bendK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &weightK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!Z) return;
  readKnobs();
  if (input.btnPressed[0]) hand = -hand;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
  shape(), cast(), dye();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (Z) {
    for (int32_t y = 0; y < H; y++) {
      const int32_t* z = Z + y * W + lo[y];
      for (int32_t x = lo[y], x1 = hi[y]; x < x1; x++, z++) {
        const int32_t p = imax(z[0], z[N]), q = imin(z[0], z[N]);
        if (p == FAR_) continue;
        int32_t v = 0, f = 0;
        shade(p, x, y, 256, v, f);
        // the strand behind shows through, but not where the two are one and the loop turns over
        if (q != FAR_) {
          const int32_t w = (clip((((p - q) >> 8) - 60) * 3, 0, 256) * SEEN[q & 255]) >> 8;
          if (w) shade(q, x, y, w, v, f);
        }
        // red and blue share a word; what goes over 255 stays there
        const uint32_t a = INK[imin(255, v)], b = GLOW[imin(255, f)], rb = (a & 0xff00ff) + (b & 0xff00ff), g = (a & 0xff00) + (b & 0xff00);
        const uint32_t c = ((rb | ((rb >> 8) & 0x10001) * 255) & 0xff00ff) | ((g | ((g >> 8) & 0x100) * 255) & 0xff00);
        if (c & 0xf0f0f0) PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Unknot
