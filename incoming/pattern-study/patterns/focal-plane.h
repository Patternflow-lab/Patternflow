// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Focal Plane
// Author:  patternflow-lab
// Lineage: original, pattern round 768, sheet 770; the magnification of a thin lens held in front of a picture, one less its distance over its focal length, and Gabriel Lippmann's plate of small lenses (1908)
// Twin:    incoming/pattern-study/patterns/focal-plane.js (the JavaScript is the source of truth)
//
// The device's copy of Focal Plane, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Where a lens looks changes smoothly over it, so that is worked out at
// every fourth LED over and down and carried between by adding. Where lenses
// meet inside such a block, every lens showing there is worked out for its four
// corners. A corner keeps what it has seen for the block to its right and the
// one below. An LED then takes the mean of a stretch of either light, two looks
// into a table of sums and one into a table of what to share them by, and adds
// the two colours. No LED divides, and none asks which light it is in.
//
// Only the knobs are floats, and libm is never called. Tables, colours and the
// corners in hand are 29 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FocalPlane {
const char* NAME = "Focal Plane";
const char* const KNOB_LABELS[4] = {"Lift", "Edge", "Curl", "Shape"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, STEP = 16667;  // sixty steps a second. An LED is 256
constexpr int32_t FAR_[5] = {492, 4300, 9400, 13200, 19000}, SWELL[5] = {3072, 3400, 2050, 1700, 900};  // K1's five stops, how far off the middle of the sheet is, 4096 for one focal length, and how high the swell goes, 4096 for the whole of that
constexpr int32_t RIM[5] = {-4096, -1700, 2458, 3000, 1800}, BASE_[5] = {4096, 4096, 4096, 1900, 3200}, FOLD[5] = {0, 0, 0, 200, 288}, TIP[5] = {0, 130, 256, 190, 90};  // K2's, how much stronger a lens is at its rim than in its middle, how strong it is in the middle, how far it is folded, and how much of 256 its corners lose
constexpr int32_t ROUND_[5] = {120, 440, 1000, 1700, 2100}, SADDLE[5] = {120, 440, 1000, 1700, -1500}, LINE_[5] = {330, 256, 190, 0, -120}, AIM[5] = {-15000, 0, 6000, 11000, 16000};  // K3's, how the lights are bent across and down, how much of them is straight, and how far round that lies, 65536 to a turn
constexpr int32_t WIDE[5] = {25856, 17152, 11264, 7424, 6400}, TALL[5] = {4864, 8704, 15360, 26624, 46080}, TILT[5] = {-1800, 900, 3650, 5600, 6800}, ALONG[5] = {360, 360, 360, 300, 220};  // K4's, how wide and tall a lens is, how far round the sheet is, and how strong a lens is along, 256 for as strong as K1 says
constexpr int32_t ACROSS = 200, BOW = 102;  // how strong it is across, and how its rows are bowed
constexpr int32_t NEXT_ = 11474, ABOVE = 17732, BRICK = 26214;  // how far on the swell is one lens over and one lens down, 65536 to a turn, and how far each file is set down from the last, 65536 for a whole lens
constexpr int32_t PITCH = 745, DRIFT = 2684355, SLIDE = 170, PUSH = 72;  // one over 88 LEDs, from one light to the next, how fast the lights go and the sheet, and how far the lights run on as K2 or K3 turns, 72 for one light and a little more from end to end
constexpr int32_t SWAY = 1500, OFF_ = 11842, TURN = 1600;  // how far the sheet sways, and how far round the lights are and sway from that
constexpr int32_t DARK = 130, SHADE = 166, CUT = 48000;  // how much of 256 a picture loses that is too fine, how much a lens near its focus loses towards its sides and its lower end, 171 for all of it, and how far out its corners start to go dark, 32768 for the middle of a side and 65536 for the corner
constexpr int32_t DOWN_ = 20, HELD = 50, UP_ = 130;  // a tap, in steps
constexpr int32_t GOLD[18] = {0, 0, 0, 42, 27, 0, 104, 76, 2, 200, 162, 20, 234, 214, 112, 252, 246, 220}, VIOLET[18] = {0, 0, 0, 20, 4, 44, 52, 14, 112, 142, 62, 206, 206, 164, 242, 242, 234, 252};  // the two lights, from none to all. Half of one and half of the other added up stay under 255
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1024, 768, 256};

float liftK = 0.0f, edgeK = 2.0f, curlK = 0.0f, shapeK = 0.06f;  // where the Lab opens them

static int32_t sine[257], sum[2050][2], k_[4], run_;
static uint32_t one_[1025];
static uint32_t ink[512][2];
static int32_t us_ = 0, swell_ = 0, way_ = 0, lean_ = 0, age = 0;
static uint32_t ph = 0, slid = 0;
static bool first = true, ask = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one
static inline int32_t pick(const int32_t* stops, int32_t at, int32_t bits) { const int32_t i = least(3, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); }
static inline int32_t many(int32_t v) { return 67108864 / v; }  // lenses to an LED, 262144 for one

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 257; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  sum[0][0] = sum[0][1] = 0;
  one_[0] = 0;
  for (int32_t i = 1; i < 1025; i++) one_[i] = 4194304u / (uint32_t)i;
  for (int32_t n = 0; n < 2049; n++) {  // one light in the middle and half of the other to either side, a short rise and a long fall each, added up so that any stretch of them is one subtraction
    const int32_t i = (n + 512) & 1023, z = 1024 - i, v = i < 24 ? i * 511 / 24 : z * (z + 1000) / 3913, mid = n > 511 && n < 1536;
    sum[n + 1][0] = sum[n][0] + (mid ? v : 0), sum[n + 1][1] = sum[n][1] + (mid ? 0 : v);
  }
  for (int32_t i = 0; i < 512; i++) {  // from no light to all of it
    const int32_t v = i * 5, j = (v >> 9) * 3, g = v & 511;
    for (int32_t z = 0; z < 2; z++) {
      const int32_t* const c = (z ? VIOLET : GOLD) + j;
      ink[i][z] = (uint32_t)((c[0] * (512 - g) + c[3] * g) >> 9) << 20 | (uint32_t)((c[1] * (512 - g) + c[4] * g) >> 9) << 10 | (uint32_t)((c[2] * (512 - g) + c[5] * g) >> 9);
    }
  }
  us_ = 0, slid = 0, age = 0, first = true, ask = false;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  run_ = 0;
  swell_ = 45056 + (int32_t)(esp_random() >> 19);  // it opens with a large lens lying low in the middle and a light just come up in it
  way_ = (int32_t)(esp_random() >> 16);
  lean_ = (int32_t)(esp_random() >> 16);
  ph = (23136u + (esp_random() >> 19)) << 15;
}

static void step(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 8, top = (HIGH_[i] - LOW_[i]) >> 7; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -top, top); }  // two seconds from end to end at the fastest, so that a hand going to and fro does not make it flash
  run_ += clip(k_[1] + k_[2] - run_, -5, 5);  // and three for how far the lights have run on
  swell_ = (swell_ + 95) & 65535, way_ = (way_ + 23) & 65535, lean_ = (lean_ + 17) & 65535, ph += (uint32_t)DRIFT;
  slid += (uint32_t)((SLIDE * many(pick(WIDE, k_[3] + 256, 7))) >> 14);
  if (age) age = age < 200 ? age + 1 : 0;
  if (ask && !age) ask = false, age = 1;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&liftK, &edgeK, &curlK, &shapeK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = i == 1 ? 0.0f : -1.0f, high = i == 1 ? 4.0f : i == 2 ? 3.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  if (first) first = false, run_ = k_[1] + k_[2];
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

// Whatever does not change over the panel in one frame
static int32_t far, high, rim, base, fold, tip, cx, cy, wide, tall, iw, ih, strong, cr, sr, ax, ay, fine;
static uint32_t push;
// One lens, or a quarter of one where they are folded, and how far off it is
struct Lens { uint32_t name, u, v; int32_t sx, sy, d, near, focus, tip; };
// Through a lens at a corner of the grid: where on the lights it looks, and in one number how much of them it takes in to either side and how bright that is
struct Look { uint32_t name, at, take; };
static Look seen[2][17][4];  // the corners above and below the row of blocks being drawn, through up to four lenses each
static int32_t held[2][17];
static uint32_t name_[2][17], cu[2][17], cv[2][17];  // the lens at each of them, and where in the sheet that is
static Lens now;
static const Look *lastB, *lastE;
static int32_t lastX, lastY;

static inline int32_t across(int32_t qx, int32_t qy) { return (int32_t)((uint32_t)(((qx + (((qy >> 4) * (qy >> 4) * BOW) >> 16)) * iw) >> 10) + slid); }  // 65536 to a lens
static inline int32_t along(int32_t qy, int32_t i) { return (int32_t)((uint32_t)((qy * ih) >> 10) + (uint32_t)i * (uint32_t)BRICK); }

// Which lens a corner of the grid is under, and which quarter of it where they are folded, as one number
static void under(int32_t nx, int32_t ny) {
  const int32_t px = nx * 1024 - 8064, py = ny * 1024 - 16256, qy = (py * cr - px * sr) >> 14;
  const uint32_t u = (uint32_t)across((px * cr + py * sr) >> 14, qy), v = (uint32_t)((qy * ih) >> 10), i = (uint32_t)((int32_t)u >> 16), w = v + i * (uint32_t)BRICK;
  cu[ny & 1][nx] = u, cv[ny & 1][nx] = v, held[ny & 1][nx] = 0;
  name_[ny & 1][nx] = (i << 18) | ((w >> 16) << 2) | (fold ? ((u >> 15) & 1) | ((w >> 14) & 2) : 3u);
}

static void lens(uint32_t name) {
  // the number has fourteen bits of how far over it is, and the rest is that of the lens the sheet has slid to
  const int32_t near = (int32_t)(slid) >> 16, i = (int16_t)(near + ((int32_t)(((name >> 18) - (uint32_t)near) << 18) >> 18)), j = (int16_t)(name >> 2);
  int32_t d = far + ((((wave((int32_t)((uint32_t)i * (uint32_t)NEXT_ + (uint32_t)j * (uint32_t)ABOVE + (uint32_t)swell_)) * high) >> 14) * far) >> 12);
  if (age) {
    const int32_t a = (((int32_t)(((uint32_t)i << 16) + 32768u - slid) >> 8) * (wide >> 8)) >> 8, b = (((int32_t)(((uint32_t)j << 16) + 32768u - (uint32_t)i * (uint32_t)BRICK) >> 8) * (tall >> 8)) >> 8, t = age - (most(size(a), size(b)) >> 1);
    const int32_t e = t < 0 || t >= UP_ ? 0 : t < DOWN_ ? t * 256 / DOWN_ : t < HELD ? 256 : (UP_ - t) * 256 / (UP_ - HELD);
    d = (d * (256 - ((e * e * (768 - 2 * e)) >> 16))) >> 8;
  }
  now.name = name, now.u = ((uint32_t)i << 16) + 32768u, now.v = ((uint32_t)j << 16) + 32768u - (uint32_t)i * (uint32_t)BRICK, now.sx = name & 1 ? 1 : -1, now.sy = name & 2 ? 1 : -1;
  now.d = d, now.near = (d * base) >> 12, now.focus = (most(0, least((d * 3) >> 1, 10240 - d)) * SHADE) >> 12, now.tip = (least(d, 4096) * tip) >> 12;
}

static const Look* look(uint32_t name, int32_t nx, int32_t ny) {
  Look* const row = seen[ny & 1][nx];
  int32_t& got = held[ny & 1][nx];
  for (int32_t n = 0; n < least(got, 4); n++) if (row[n].name == name) return row + n;
  Look& o = row[got++ & 3];
  const int32_t d = now.d, px = nx * 1024 - 8064, py = ny * 1024 - 16256;
  const int32_t X = (int32_t)(cu[ny & 1][nx] - now.u), Y = (int32_t)(cv[ny & 1][nx] - now.v), X2 = ((X >> 2) * (X >> 2)) >> 11, Y2 = ((Y >> 2) * (Y >> 2)) >> 11, r = X2 + Y2;  // 32768 from its middle to its rim
  const int32_t m = (d * (base + ((rim * (rim < 0 ? r - (((X2 >> 3) * (Y2 >> 3)) >> 9) : r - ((((r >> 2) * (r >> 2)) >> 11) * 205 >> 10))) >> 15))) >> 12;
  const int32_t mx = (m * ACROSS) >> 8, my = (m * strong) >> 8, bx = X + (((2 * now.sx * X - 32768 - X) * fold) >> 8), by = Y + (((2 * now.sy * Y - 32768 - Y) * fold) >> 8);
  const int32_t fx = (((bx * wide) >> 18) * (mx >> 2)) >> 12, fy = (((by * tall) >> 18) * (my >> 2)) >> 12;
  const int32_t ux = px - ((fx * cr - fy * sr) >> 10), uy = py - ((fx * sr + fy * cr) >> 10), vx = ux >> 4, vy = uy >> 4;
  const int32_t g = least(65535, size((ax >> 8) + ((cx * vx) >> 11)) + size((ay >> 8) + ((cy * vy) >> 11)));
  o.name = name;
  o.at = (uint32_t)(((int64_t)ux * ax + (int64_t)uy * ay + (int64_t)vx * vx * cx + (int64_t)vy * vy * cy) >> 16) + push;
  const int32_t h = clip((((g * ((most(size(4096 - mx), size(4096 - my)) + 2 * size(m - now.near) + ((size(m) * fold) >> 8) + 1200) >> 6)) >> 6) * 26) >> 6, 40, 32767);
  const int32_t dim = ((256 - least(DARK, (h * fine) >> 12)) * (256 - ((now.focus * clip((X2 + Y + 16384) >> 8, 0, 255)) >> 8))) >> 8;
  o.take = (uint32_t)((dim * (256 - ((now.tip * clip((r - CUT) >> 5, 0, 256)) >> 8))) >> 8) << 19 | (uint32_t)h;
  return &o;
}

// Both over a block, sixteen times as large: at its first LED, one over, one down, and what one of each adds to that
struct Part { uint32_t name, at, atX, atY, atXY, take, takeX, takeY, takeXY; };
static void part(Part& o, uint32_t name, int32_t nx, int32_t ny) {
  const bool on = name == now.name && nx == lastX && ny == lastY;
  if (name != now.name) lens(name);
  const Look *const a = on ? lastB : look(name, nx, ny), *const c = on ? lastE : look(name, nx, ny + 1), *const b = look(name, nx + 1, ny), *const e = look(name, nx + 1, ny + 1);
  lastB = b, lastE = e, lastX = nx + 1, lastY = ny;
  o.name = name;
  o.at = a->at * 16, o.atX = (b->at - a->at) * 4, o.atY = (c->at - a->at) * 4, o.atXY = e->at - b->at - c->at + a->at;
  o.take = a->take * 16, o.takeX = (b->take - a->take) * 4, o.takeY = (c->take - a->take) * 4, o.takeXY = e->take - b->take - c->take + a->take;
}
static inline void dot(int32_t x, int32_t y, uint32_t at, uint32_t take) {
  const uint32_t mid = ((at >> 4) & 65535) + 32768, h = (take >> 4) & 32767, a = (mid - h) >> 6, b = (mid + h) >> 6, share = one_[b - a], dim = take >> 23, back = (at >> 20) & 1;
  const int32_t *const from = sum[a], *const to = sum[b];
  const uint32_t c = ink[(((uint32_t)(to[0] - from[0]) * share >> 14) * dim) >> 16][back] + ink[(((uint32_t)(to[1] - from[1]) * share >> 14) * dim) >> 16][back ^ 1];
  PFCanvas::setPixel(x, y, (uint8_t)(c >> 20), (uint8_t)(c >> 10), (uint8_t)c);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = k_[0] + 256, k2 = k_[1], k3 = k_[2] + 256, k4 = k_[3] + 256, line = pick(LINE_, k3, 8) * PITCH, sway = (wave(lean_) * SWAY) >> 14, lean = pick(TILT, k4, 7) + sway, way = OFF_ + pick(AIM, k3, 8) + sway + ((wave(way_) * TURN) >> 14);
  far = pick(FAR_, k1, 7), high = pick(SWELL, k1, 7), rim = pick(RIM, k2, 8), base = pick(BASE_, k2, 8), fold = pick(FOLD, k2, 8), tip = pick(TIP, k2, 8);
  cx = pick(ROUND_, k3, 8), cy = pick(SADDLE, k3, 8), wide = pick(WIDE, k4, 7), tall = pick(TALL, k4, 7), iw = many(wide), ih = many(tall), strong = pick(ALONG, k4, 7);
  cr = wave(lean + 16384), sr = wave(lean), ax = (line * (wave(way + 16384) >> 2)) >> 12, ay = (line * (wave(way) >> 2)) >> 12;
  push = (ph >> 15) + (uint32_t)(run_ * PUSH), fine = (40263680 / most(far, 6000)) >> 5;
  const uint32_t side = fold ? 32768 : 65536;
  now.name = ~name_[0][0];
  for (int32_t n = 0; n < 17; n++) under(n, 0);
  lens(name_[0][0]), lastX = -1;
  Part some[16];
  for (int32_t by = 0; by < H_; by += 4) {
    const int32_t ny = by >> 2;
    const uint32_t *const above = name_[ny & 1], *const below = name_[(ny + 1) & 1];
    for (int32_t n = 0; n < 17; n++) under(n, ny + 1);
    for (int32_t bx = 0; bx < W_; bx += 4) {  // four LEDs by four, and in them every lens that shows there
      const int32_t nx = bx >> 2;
      const uint32_t one = above[nx];
      if (above[nx + 1] == one && below[nx] == one && below[nx + 1] == one) {
        Part o;
        part(o, one, nx, ny);
        for (int32_t y = by; y < by + 4; y++) {
          uint32_t at = o.at, take = o.take;
          for (int32_t x = bx; x < bx + 4; x++, at += o.atX, take += o.takeX) dot(x, y, at, take);
          o.at += o.atY, o.atX += o.atXY, o.take += o.takeY, o.takeX += o.takeXY;
        }
        continue;
      }
      const uint32_t* const cu0 = cu[ny & 1] + nx, * const cv0 = cv[ny & 1] + nx;
      const uint32_t uX = (uint32_t)((int32_t)(cu0[1] - cu0[0]) >> 2), vX = (uint32_t)((int32_t)(cv0[1] - cv0[0]) >> 2), uY = (uint32_t)((int32_t)(cu[(ny + 1) & 1][nx] - cu0[0]) >> 2), vY = (uint32_t)((int32_t)(cv[(ny + 1) & 1][nx] - cv0[0]) >> 2);
      int32_t got = 0;
      const Part* o = some;
      uint32_t u0 = 0, v0 = 0;
      for (int32_t y = 0; y < 4; y++) {
        uint32_t at = 0, take = 0, atX = 0, takeX = 0, u = cu0[0] + uY * (uint32_t)y, v = cv0[0] + vY * (uint32_t)y;
        bool on = false;
        for (int32_t x = 0; x < 4; x++, u += uX, v += vX) {
          if (!got || u - u0 >= side || v - v0 >= side) {
            const uint32_t i = (uint32_t)((int32_t)u >> 16), up = i * (uint32_t)BRICK, w = v + up, name = (i << 18) | ((w >> 16) << 2) | (fold ? ((u >> 15) & 1) | ((w >> 14) & 2) : 3u);
            int32_t n = 0;
            while (n < got && some[n].name != name) n++;
            if (n == got) part(some[got++], name, nx, ny);
            o = some + n, u0 = u & ~(side - 1), v0 = (w & ~(side - 1)) - up, on = false;
          }
          if (on) at += atX, take += takeX;
          else {
            const uint32_t X = (uint32_t)x, Y = (uint32_t)y;
            atX = o->atX + o->atXY * Y, takeX = o->takeX + o->takeXY * Y, on = true;
            at = o->at + o->atY * Y + atX * X, take = o->take + o->takeY * Y + takeX * X;
          }
          dot(bx + x, by + y, at, take);
        }
      }
    }
  }
  PFCanvas::present();
}
}  // namespace FocalPlane
