// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Warp Speed
// Author:  patternflow-lab
// Lineage: original, pattern round 702; a figured weave whose crossings are two round straps meeting in depth, folded round two ropes that make a plait, laid flat or wound round a hub
// Twin:    incoming/pattern-study/patterns/warp-speed.js (the JavaScript is the source of truth)
//
// The device's copy of Warp Speed, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The whole cloth is 512 crossings, and a tick,
// a sixtieth of a second, looks up two sines for each and moves it a step.
// Before drawing, how light a strap is across itself, along itself and at
// every crossing goes into tables. An LED then finds its crossing in a map
// (48 KB from PFMem) and is four additions, four multiplications and five
// looks into the tables; only balls take more. The map is drawn again only
// while Beads, Count or Wrap is turned; the whorl is the dear one, with a
// square root of fifteen steps, a division for the angle and a logarithm from
// a table for each LED of the right half, and the left half is its mirror. The
// seven seconds the cloth has been going before anyone looks are run by the first
// update(). No libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace WarpSpeed {
const char* NAME = "Warp Speed";
const char* const KNOB_LABELS[4] = {"Beads", "Count", "Thread", "Wrap"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;                 // microseconds, 60 ticks a second
constexpr int32_t LONG = 64, CELLS = LONG * 8;  // the cloth comes round every 64 crossings down and every 16 across
constexpr int32_t RINGS = 12;                   // there is room for
static const int32_t PITCH[5] = {7168, 5376, 4096, 2816, 1920};  // from strap to strap at each whole turn of Count, Q8 LEDs
static const uint32_t WARP[5] = {0x000000, 0x4c3c1c, 0xc4a868, 0xf4dc9c, 0xffeeb8}, WEFT[5] = {0x000000, 0x0a3018, 0x206c3c, 0x68bc78, 0xb4f8a8};
static const uint32_t DRIFT[6] = {3250000, 2210000, 2790000, 1270000, 1930000, 1610000};  // what each of the six slow phases gains a tick, 2^32 to a turn
constexpr uint32_t PACE = 14000000;  // and a light

float beadsK = 0.0f, countK = 2.0f, threadK = 0.0f, wrapK = 0.06f;  // where the Lab opens them

static int16_t SIN[257];                 // Q14, Bhaskara's rational sine
static int16_t ROUND[129], CORDS[129];   // how light a strap is across itself, from its middle to its edge at 128: one round strap, and three cords
static int16_t LIGHT[1024];              // a light and the tail it draws, over eight crossings
static uint32_t DYE[1024];               // the two dyes by how much light falls on them, 512 of each
static int32_t LN[257];                  // the natural logarithm of 1 to 2, Q16
// of every crossing: how far the warp is on top of 256, which way it leans, which side of the cloth is up, how much it still glows from being turned, and how light it lies
static int16_t lift[CELLS], lean[CELLS], side[CELLS], glow[CELLS], shine[CELLS];
static uint32_t phase[6], at[16], go[16];  // the slow phases, and the light on each of eight warp straps and on eight of weft
struct Ring {
  int32_t sum, dif, far_;
};
static Ring R[RINGS];
struct Look {
  int16_t u, v, s;  // where on the cloth an LED looks, U across the warp and V across the weft, 256 to a strap, and how light it is there
};
static Look* map_ = nullptr;
static int32_t k[4];
static int32_t rings = 0, acc = 0, next_ = 40, pitch_ = -1, wrap_ = 0, square_ = 0;
static bool begun = false, shade_ = false;  // shade_: the map has shade of its own

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size_(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mid(int32_t a, int32_t b, int32_t q) { return a + (((b - a) * q) >> 8); }
static inline int32_t along(const int32_t* T, int32_t v) {
  const int32_t i = least(3, v >> 8);
  return T[i] + (((T[i + 1] - T[i]) * (v - i * 256)) >> 8);
}
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
}
// the natural logarithm, Q16 in and out
static inline int32_t ln16(int32_t v) {
  int32_t e = 0;
  while (v >= 131072) v >>= 1, e++;
  while (v < 65536) v <<= 1, e--;
  const int32_t i = (v - 65536) >> 8;
  return e * 45426 + LN[i] + (((LN[i + 1] - LN[i]) * (v & 255)) >> 8);
}
static inline int32_t root(int32_t n) {
  int32_t r = 0;
  for (int32_t b = 16384; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return r;
}
// the angle of a point, 65536 to the turn
static inline int32_t angle(int32_t u, int32_t v) {
  const int32_t a = size_(u), b = size_(v), m = most(a, b), t = m ? least(a, b) * 256 / m : 0;
  int32_t q = t * 32 + ((t * (256 - t) * (2552 + ((t * 692) >> 8))) >> 16);
  if (b > a) q = 16384 - q;
  if (u < 0) q = 32768 - q;
  return v < 0 ? -q : q;
}
static inline int32_t quick(int32_t v) { return (v * (512 - size_(v))) >> 8; }  // a knob that does most of its work near the middle
static inline int32_t whole(int32_t v) { return (v + 128) >> 8; }
static inline int32_t slide(int32_t i) { return (sin16(phase[i] >> 16) * 4) >> 7; }  // the cloth slides two straps either way

// a ring that turns the cloth over, from a crossing outwards
static void ring(int32_t sum, int32_t dif) {
  if (rings == RINGS) return;
  R[rings++] = {sum, dif, 0};
}
static void tick(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 3;
  for (int32_t i = 0; i < 6; i++) phase[i] += DRIFT[i];
  for (int32_t i = 0; i < 16; i++) at[i] -= go[i];
  if (--next_ <= 0) {
    const uint32_t h = esp_random();
    ring(25 + (int32_t)((h >> 8) & 15), (int32_t)(h & 7) - 3);
    next_ = 300 + (int32_t)((h >> 16) & 255);
  }
  const int32_t knob = whole(k[0]), apart = knob < 0 ? -knob : 0, dim = 256 - ((most(0, quick(whole(k[2]))) * 230) >> 8);
  const int32_t a = phase[0] >> 16, b = phase[1] >> 16, c = phase[2] >> 16, d = phase[3] >> 16, e = phase[4] >> 16, f = phase[5] >> 16;
  int32_t swing[16], step[16], lying[16];
  for (int32_t dif = 0; dif < 16; dif++) swing[dif] = sin16(dif * 4096 + b) >> 1, step[dif] = f + (sin16(dif * 4096 + e) >> 1), lying[dif] = sin16(dif * 4096 + d);
  // Where warp strap i crosses weft strap j is kept by i + j, which grows down the panel, and by i; i - j grows across it.
  for (int32_t sum = 0, p = 0; sum < LONG; sum++) {
    const int32_t down = (sum - 32) * 7000 + a, sway = (sin16((sum - 32) * 3300 + d) >> 1) - c, pool = sin16((sum - 32) * 3800 - e);
    for (int32_t i = 0; i < 8; i++, p++) {
      const int32_t dif = (2 * i - sum) & 15;
      for (int32_t g = 0; g < rings; g++) {
        const int32_t x = ((dif - R[g].dif + 8) & 15) - 8, y = sum - R[g].sum, q = (x * x + y * y) * 65536, r = R[g].far_, r1 = r + 40 + (r >> 6);
        if (q < r1 * r1 && q >= r * r) side[p] = -side[p], glow[p] = 256;
      }
      glow[p] -= (glow[p] + 31) >> 5;
      // one slow pool of light lies on the cloth, and where it is not the straps sink
      shine[p] = (((330 + (((lying[dif] + pool) * 9) >> 11)) * dim) >> 8) + (glow[p] >> 1);
      const int32_t figure = (sin16(down + swing[dif]) + sin16(dif * 4096 + sway)) >> 7;
      lean[p] += (clip(side[p] * (44 + apart) + ((figure * (256 - apart)) >> 8), -256, 256) - lean[p]) >> 4;
      const bool over = ((sum * 16384 + step[dif]) & 65535) < lean[p] * 144 + 32768;  // a twill, and how much of it is warp
      lift[p] = clip(lift[p] + (over ? 24 : -24), 0, 256);
    }
  }
  int32_t n = 0;
  for (int32_t g = 0; g < rings; g++) {
    const int32_t r = R[g].far_ + 40 + (R[g].far_ >> 6);
    if (r > 11264) continue;
    R[n] = R[g], R[n++].far_ = r;
  }
  rings = n;
}

// Wrap opens on the plait, passes the flat cloth halfway up and ends on the whorl
static inline int32_t bend(int32_t v) { return (v < 16 ? v - 272 : (v - 16) * 32 / 15 - 256) * 256; }

// The straps lie at 56 degrees from the level, so the diamonds they make stand up like the panel; balls are laid square.
static void lay(int32_t pitch, int32_t wrap, int32_t beads) {
  if (pitch == pitch_ && wrap == wrap_ && beads == square_) return;
  pitch_ = pitch, wrap_ = wrap, square_ = beads;
  const int32_t across = 300 - ((44 * beads) >> 8), down = 202 + ((54 * beads) >> 8);
  const int32_t w = clip(wrap - 20, 0, 236), r = clip(-20 - wrap, 0, 236), q = 11863283 / pitch, qx = (q * across) >> 8, qy = (q * down) >> 8;  // 65536 / sqrt 2 / pitch, Q8
  if (w) {
    // LEDs from the middle down to the hub, how many straps go round it, and how far from it the cloth keeps its size
    const int32_t hub = least(300, 90 * (236 - w) / w), n = pitch > 5000 ? 8 : pitch > 2900 ? 16 : 32;
    const int32_t near_ = n * pitch * 1475 / 6553 * 256 / across, R0 = (hub >= 120 ? hub * 256 : hub <= 70 ? near_ : near_ + (hub - 70) * (30720 - near_) / 50) >> 4, l0 = ln16(R0 * 4096);
    shade_ = hub < 80;
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < 32; x++) {
        const int32_t u = x * 16 + 8, v = 16 * hub + 1016 - y * 16, d = most(16, root(u * u + v * v));  // Q4 from the hub, on the right; the left is its mirror
        const int32_t X = ((16384 - angle(u, v)) * R0 / 652 * qx) >> 16, Y = (-((((ln16(d * 4096) - l0) >> 4) * R0) >> 8) * qy) >> 16;
        const int32_t s = clip((d - 90) * 2, 0, 256);
        map_[y * W + 32 + x] = {(int16_t)(Y + X), (int16_t)(Y - X), (int16_t)s};
        map_[y * W + 31 - x] = {(int16_t)(Y - X), (int16_t)(Y + X), (int16_t)s};
      }
    return;
  }
  // First the cloth folds over from the left as far as the middle, then either half goes round a rope 32 LEDs thick;
  // past that each rope gives up its inner half to a mirror image, until there are four of 16.
  const int32_t f = least(118, r), g = (r - f) * 2, m = -(8192 * (118 - f) / 118), n = 4096 * clip(-268 - wrap, 0, 236) / 236, thick = 4096 - (n >> 1);
  shade_ = g > 0;
  for (int32_t x = 0; x < W; x++) {
    const int32_t x0 = x * 256 - 8064, x1 = r && x0 < m ? 2 * m - x0 : x0, x2 = n && x1 < n ? 2 * n - x1 : x1, o = clip(x2 - n - thick, -thick, thick), c = root(thick * thick - o * o);
    const int32_t X = (mid(x2, (angle(c, o) * ((thick * 1608) >> 8)) >> 16, g) * qx) >> 16, s = mid(256, least(256, c * 300 / thick), g);
    for (int32_t y = 0; y < H; y++) {
      const int32_t Y = ((y * 256 - 16256) * qy) >> 16;
      map_[y * W + x] = {(int16_t)(Y + X), (int16_t)(Y - X), (int16_t)s};
    }
  }
}

// what draw() works out before it goes over the LEDs
static int16_t BACK[256], RUN[1024], LEVEL[257];
static int32_t OFF[256], ON[256], SPOT[256];
struct Strap {
  int32_t at, slope[2], lie, lamp;  // how light its height makes it here, how much that changes towards the crossing before and the one after, how light it lies, and the light it carries
};
struct Crossing {
  Strap strap[2];  // weft, then warp
  int32_t top;
};
static Crossing* here_ = nullptr;
static int32_t worn_ = -1, beads_ = -1;

void setup() {
  if (!map_) map_ = (Look*)PFMem::alloc(W * H * sizeof(Look));
  if (!here_) here_ = (Crossing*)PFMem::alloc(CELLS * sizeof(Crossing));
  for (int32_t i = 0; i <= 128; i++) {
    const int32_t v = i * (128 - i), q = v * 65536 / (20480 - v), c = size_((i + 43) % 86 - 43) * 3;
    SIN[i] = q, SIN[i + 128] = -q;
    ROUND[i] = most(0, 262 - ((i * i * 190) >> 14)) + most(0, 40 - i * 2);
    CORDS[i] = most(0, 290 - ((c * c * 270) >> 14));
  }
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t t = ((1023 - i) * (1023 - i)) >> 10, b = (t * t) >> 10;
    LIGHT[i] = (((b * 310) >> 10) * least(32, i)) >> 5;
    const uint32_t* const T = i < 512 ? WARP : WEFT;
    const int32_t v = least(1023, ((i & 511) * (i < 512 ? 7 : 8)) >> 2), g = v >> 8;
    DYE[i] = 0;
    for (int32_t s = 0; s < 24; s += 8) DYE[i] |= (uint32_t)mid((T[g] >> s) & 255, (T[g + 1] >> s) & 255, v & 255) << s;
  }
  for (int32_t i = 0, t = 0; i <= 256; i++) LN[i] = t >> 8, t += 33554432 / (513 + 2 * i);
  begun = false, worn_ = beads_ = -1;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &beadsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &countK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &threadK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &wrapK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!map_) return;
  const int32_t want[4] = {
    clip(PFMath::ifloor(beadsK * 256.0f + 0.5f), -256, 256) * 256,
    clip(PFMath::ifloor(countK * 256.0f + 0.5f), 0, 1024) * 256,
    clip(PFMath::ifloor(threadK * 256.0f + 0.5f), -256, 256) * 256,
    bend(clip(PFMath::ifloor(wrapK * 256.0f + 0.5f), -256, 256)),
  };
  if (!begun) {
    begun = true;
    for (int32_t i = 0; i < 6; i++) phase[i] = esp_random();
    for (int32_t i = 0; i < 16; i++) {
      const uint32_t h = esp_random();
      at[i] = h, go[i] = PACE + (h & 0x7fffff);
    }
    for (int32_t i = 0; i < CELLS; i++) lift[i] = lean[i] = glow[i] = 0, side[i] = 1;
    for (int32_t i = 0; i < 4; i++) k[i] = want[i];
    rings = acc = 0, next_ = 40, pitch_ = -1;
    for (int32_t i = 0; i < 450; i++) tick(want);  // seven seconds before anyone looks
  }
  lay(along(PITCH, whole(k[1])), whole(k[3]), most(0, whole(k[0])));
  if (input.btnPressed[0]) {
    const Look& o = map_[64 * W + 32];
    const int32_t i = (o.u + slide(3)) >> 8, j = (o.v + 8192 + slide(4)) >> 8;  // the crossing in the middle of the panel
    ring(clip(i + j, 1, 62), i - j);
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; acc >= TICK; acc -= TICK) tick(want);
}

template <bool balls, bool shade>
static void weave(int32_t beads) {
  const int32_t du = slide(3), dv = 8192 + slide(4);
  const Look* o = map_;
  for (int32_t Y = 0; Y < H; Y++) {
    int32_t was = INT32_MIN;
    const Crossing* c = here_;
    for (int32_t X = 0; X < W; X++, o++) {
      const int32_t u = o->u + du, v = o->v + dv, x = u & 255, y = v & 255, bx = BACK[x], by = BACK[y];
      if (!(bx | by)) {
        PFCanvas::setPixel(X, Y, 0, 0, 0);
        continue;
      }
      const int32_t i = u >> 8, j = v >> 8, is = i * 4096 + j;
      if (is != was) was = is, c = here_ + ((((i + j) & 63) << 3) | (i & 7));
      const bool warp = bx && (!by || c->top);
      const int32_t on = warp ? y : x;
      int32_t back = warp ? bx : by, run = warp ? v : u;
      if (balls) {
        // the strap is cut into balls, each with a spot of its own, and one is lit from end to end at once
        back = mid(back, most(0, 350 - ((OFF[warp ? x : y] + ON[on]) >> 9)) + most(0, 230 - ((SPOT[x] + SPOT[y]) >> 2)), beads);
        run = mid(run, (run & -256) + 128, beads);
      }
      const Strap& s = c->strap[warp];
      const int32_t high = s.at + ((s.slope[on >> 7] * size_(on - 128)) >> 7);
      int32_t light = s.lie + RUN[((s.lamp + run * 32) & 65535) >> 6];
      if (shade) light = (light * o->s) >> 8;
      const uint32_t rgb = DYE[(warp ? 0 : 512) + least(511, (((back * high) >> 8) * light) >> 8)];
      PFCanvas::setPixel(X, Y, rgb >> 16, rgb >> 8, rgb);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!map_ || !here_) return;
  lay(along(PITCH, whole(k[1])), whole(k[3]), most(0, whole(k[0])));
  const int32_t thread = quick(whole(k[2])), beads = most(0, whole(k[0]));
  // how far a strap is split into cords, or worn to a wire; half its width in 256ths of the way to the next, and one over it
  const int32_t split = thread < 0 ? -thread : 0, worn = thread > 0 ? thread : 0, wide = 128 - ((worn * 82) >> 8), inv = 32768 / wide;
  for (int32_t i = 0; i < 256; i++) {
    const int32_t off = size_(i - 128), e = (off * inv) >> 8;
    BACK[i] = off <= wide ? mid(ROUND[e], CORDS[e], split) : 0;
    if (beads) OFF[i] = e * e * 12, ON[i] = off * off * 15, SPOT[i] = (i - 94) * (i - 94);
  }
  if (worn != worn_) {
    worn_ = worn;
    for (int32_t i = 0; i < 1024; i++) {
      const int32_t r = LIGHT[i] + ((LIGHT[(i + 512) & 1023] * worn) >> 8);
      RUN[i] = r + ((r * worn) >> 8);
    }
  }
  if (beads != beads_) {
    beads_ = beads;
    for (int32_t i = 0; i <= 256; i++) LEVEL[i] = mid(110 + ((i * 146) >> 8), 256, beads);
  }
  // no two neighbours are dyed quite alike
  int32_t dip[16];
  for (int32_t i = 0; i < 16; i++) dip[i] = ((((i * 5 + (i & 8 ? 3 : 0)) & 7) * 28 - 98) * (256 - ((worn * 230) >> 8))) >> 8;
  for (int32_t c = 0; c < CELLS; c++) {
    const int32_t here = lift[c], bright = LEVEL[here], under = LEVEL[256 - here], up = c - 8, down = c + 8, i = c & 7, j = 8 + (((c >> 3) - i) & 7);
    Crossing& x = here_[c];
    x.strap[1] = {bright, {LEVEL[(here + lift[up & 511]) >> 1] - bright, LEVEL[(here + lift[down & 511]) >> 1] - bright}, shine[c] + dip[i], (int32_t)(at[i] >> 16)};
    x.strap[0] = {under, {LEVEL[256 - ((here + lift[(up & 504) | ((i - 1) & 7)]) >> 1)] - under, LEVEL[256 - ((here + lift[(down & 504) | ((i + 1) & 7)]) >> 1)] - under},
                  shine[c] + dip[j], (int32_t)(at[j] >> 16)};
    x.top = here >= 128;
  }
  if (beads) shade_ ? weave<true, true>(beads) : weave<true, false>(beads);
  else shade_ ? weave<false, true>(0) : weave<false, false>(0);
  PFCanvas::present();
}
}  // namespace WarpSpeed
