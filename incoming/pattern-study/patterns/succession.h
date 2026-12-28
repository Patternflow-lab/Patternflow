// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Succession
// Author:  patternflow-lab
// Lineage: original, pattern round 750; a front that moves one LED at a step (C. Huygens, 1690; H. Blum's grass fire, 1967, both from memory), kept as the step it came at, read as a height and lit from one side
// Twin:    incoming/pattern-study/patterns/succession.js (the JavaScript is the source of truth)
//
// The device's copy of Succession, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. 4 to 6 ms a frame on the board. A step asks every LED for one look at
// its neighbours, 14 to 43 times a second, and only while a telling is still
// going round. Turning K4 builds the light again.
//
// Only the knobs are floats, and libm is never called. The panel and its rim
// take 14 KB and the light 8 KB more, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Succession {
const char* NAME = "Succession";
const char* const KNOB_LABELS[4] = {"Points", "Slab", "Stretch", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, M_ = 8, UNDER = 40, X_ = W_ + 2 * M_, Y_ = H_ + M_ + UNDER, N_ = X_ * Y_;  // the panel, the rim round it nobody sees and the deeper one below, and all of it together
constexpr int32_t HOLD = 6000, FULL = 24, FAR_ = 9999;  // the milliseconds from one time to the next, and the most points there can be
constexpr uint8_t LIGHT[5][24] = {  // the face away from the lamp, the two between, and the one that looks at it. Each has the colour of its foot and the colour of its edge
  {24, 0, 110, 84, 14, 236, 110, 0, 90, 230, 0, 88, 170, 10, 20, 255, 105, 0, 255, 84, 0, 255, 242, 208},
  {20, 0, 90, 30, 24, 170, 10, 0, 130, 0, 80, 230, 0, 50, 180, 20, 185, 245, 0, 130, 225, 246, 252, 255},
  {14, 0, 90, 0, 56, 160, 0, 46, 120, 0, 156, 146, 130, 0, 40, 244, 52, 10, 236, 80, 0, 255, 230, 176},
  {70, 0, 120, 168, 0, 130, 40, 0, 140, 0, 60, 232, 0, 64, 170, 0, 206, 216, 0, 170, 170, 250, 255, 240},
  {10, 10, 18, 40, 42, 54, 20, 20, 32, 92, 94, 108, 44, 46, 60, 172, 172, 178, 90, 92, 104, 255, 255, 250},
};
constexpr int32_t WIDE[5] = {12, 18, 28, 40, 56}, PACE[5] = {70000, 48000, 33333, 28000, 23000};  // how wide a slab can be, and how long a step is then, in microseconds. A slab takes about a second to go by
constexpr int32_t FOLD[6] = {1, 3, 2, 3, 0, 3};  // the folds one after the other: 3 is squares, 0 diamonds, and 1 and 2 lean one way and the other
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};
constexpr int32_t OPEN[4][2] = {{63, 10}, {-1, 46}, {65, 84}, {0, 124}};  // the first four

float pointsK = 0.0f, slabK = 2.0f, stretchK = 0.0f, lightK = 0.06f;  // where the Lab opens them

struct Core { int32_t x, y, late; };
static Core cores[FULL];
static int32_t some = 0;  // and how many of them there are
static uint8_t at[N_];  // the step each heard it at, round and round. 64 is which time it was, and 128 whether it sinks in
static uint32_t tint[33][64];
static int16_t sin_[1024];
static uint8_t tone[81], slope[128], twice[128], high[256];
static int32_t k_[4], want[4], go[2];
static int32_t acc = 0, n_ = 28, pace = 33333, t_ = 0, now_ = 0, up_ = 0, fold = 3, told = 0, wait_ = 2000, idle = 0, far_ = 34, long_ = 0, sy = 0, lit = -1;
static bool first = true, tapped = false, busy = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t wrap(int32_t d, int32_t n) { return d > n >> 1 ? d - n : d < -(n >> 1) ? d + n : d; }
static int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 65536 is a turn
static int32_t apart(const Core& c, int32_t x, int32_t y) { const int32_t a = (mag(c.x - x) * (far_ > 26 ? 3 : 5)) >> 3, b = mag(c.y - y); return a > b ? a : b; }
static int32_t room() { return k_[0] < 0 ? 34 - ((k_[0] * 76) >> 8) : 34 - ((k_[0] * 17) >> 8); }  // how far apart they are kept

static void fill(int32_t top) {  // one more point, and one more, in the widest gap there is, until there is no room. A few stand at the sides and a crowd stands anywhere
  while (some < FULL) {
    int32_t best = 0, bx = 0, by = 0;
    for (int32_t i = 0; i < 24; i++) {
      const uint32_t a = esp_random();
      const int32_t b = (int32_t)((a >> 16) & 15), x = far_ > 26 ? (b < 8 ? M_ - 6 + b : M_ + W_ - 10 + b) : M_ + 4 + (int32_t)((a >> 16) % (uint32_t)(W_ - 8)), y = top + (int32_t)((a & 65535) % (uint32_t)(Y_ - 4 - top));
      int32_t near = FAR_;
      for (int32_t c = 0; c < some; c++) { const int32_t d = apart(cores[c], x, y); if (d < near) near = d; }
      if (near > best) best = near, bx = x, by = y;
    }
    if (best <= far_) break;
    cores[some++] = {bx, by, 0};
  }
}
static void tell() {  // something new to tell. It starts at the points, a little sooner at one than at another
  for (int32_t p = 0; p < N_; p++) at[p] = (uint8_t)((at[p] & 191) | now_);
  now_ ^= 64, busy = true, long_ = k_[2], go[0] = go[1] = 0;
  for (int32_t i = 0; i < some; i++) cores[i].late = 1 + (int32_t)(esp_random() % (uint32_t)n_);
}
static void drift() {  // the panel looks a little further down
  if ((sy += pace / 980) < 256) return;
  sy -= 256, memmove(at, at + X_, N_ - X_);
  for (int32_t p = N_ - 2 * X_; p < N_; p++) {  // a face goes on as it was
    const int32_t a = at[p - X_], b = at[p - 2 * X_];
    at[p] = (uint8_t)((a ^ b) & 192 ? a : (a & 192) | (((a & 63) + clip(wrap((a & 63) - (b & 63), n_), -3, 3) + n_) % n_));
  }
  int32_t left = 0;
  for (int32_t i = 0; i < some; i++) { Core c = cores[i]; if (--c.y > 2) cores[left++] = c; }
  some = left;
}
static void spread() {  // whoever has not heard it and stands next to one who has, hears it now, and keeps the time
  if (!busy) return;
  const int32_t E = now_;
  const uint8_t mark = (uint8_t)(((t_ + (up_ ? 0 : 5)) % n_) | E | up_);
  const int32_t most = clip(256 - 2048 / n_, 0, 172), rate[2] = {256 + (((long_ < 0 ? long_ : 0) * most) >> 8), 256 - (((long_ > 0 ? long_ : 0) * most) >> 8)};
  bool ok[2] = {false, false}, more = false;
  for (int32_t i = 0; i < 2; i++) { go[i] += rate[i]; if (go[i] >= 256) go[i] -= 256, ok[i] = true; }
  const bool across = ok[0], down = ok[1], a = across && down && (fold & 1), b = across && down && (fold & 2);
  for (int32_t y = 1; y < Y_ - 1; y++) {
    uint8_t* p = at + y * X_ + 1;
    for (int32_t x = 1; x < X_ - 1; x++, p++) {
      const auto heard = [p, E](int32_t d) { return !((p[d] ^ E) & 64); };
      if (heard(0)) continue;
      if ((down && (heard(-X_) || heard(X_))) || (across && (heard(1) || heard(-1))) || (a && (heard(-X_ - 1) || heard(X_ + 1))) || (b && (heard(1 - X_) || heard(X_ - 1)))) *p |= 63, more = true;
    }
  }
  for (int32_t i = 0; i < some; i++) if (cores[i].late) {
    uint8_t& c = at[cores[i].y * X_ + cores[i].x];
    more = true;
    if (!--cores[i].late && ((c ^ E) & 64)) c |= 63;
  }
  if (more) for (int32_t p = 0; p < N_; p++) if ((at[p] & 63) == 63) at[p] = mark;
  for (int32_t x = 0; x < X_; x++) at[x] = at[x + X_], at[N_ - X_ + x] = at[N_ - 2 * X_ + x];
  for (int32_t y = 0; y < Y_; y++) at[y * X_] = at[y * X_ + 1], at[y * X_ + X_ - 1] = at[y * X_ + X_ - 2];
  busy = more;
}
static void step() {
  const int32_t wide = (k_[1] + 128) >> 8, n = WIDE[wide], far = room();
  const bool still = k_[0] == want[0] && k_[2] == want[2];
  t_ = (t_ + 1) % 2520, idle++, drift();
  bool again = idle > 5 && (n != n_ || mag(far - far_) > (still ? 0 : 3) || mag(long_ - k_[2]) > (still ? 0 : 40));
  if (n != n_ && again) {  // the faces keep their places
    for (int32_t p = 0; p < N_; p++) at[p] = (uint8_t)((at[p] & 192) | ((t_ + n - ((t_ + n_ - (at[p] & 63)) % n_) * n / n_) % n));
    n_ = n, pace = PACE[wide];
  }
  if (far != far_ && again) {
    far_ = far;
    for (int32_t i = 0; i < some; i++) for (int32_t j = i + 1; j < some;) {
      if (apart(cores[i], cores[j].x, cores[j].y) * 5 < far * 4) { some--; for (int32_t m = j; m < some; m++) cores[m] = cores[m + 1]; } else j++;
    }
    fill(M_ + 4);
  }
  wait_ -= pace / 1000;
  if (tapped || (wait_ <= 0 && !busy) || wait_ < -HOLD) {  // every few seconds there is something new, once the last has been all round
    fill(M_ + H_ - 14), again = true, wait_ = HOLD;
    if (!tapped) told = (told + 1) % 9;
    if (tapped || told % 3 == 0) up_ ^= 128;  // and now and then what stood out sinks in
    else fold = FOLD[told - 1 - told / 3];
    tapped = false;
  }
  if (again) idle = 0, tell();
  spread();
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t j = -4; j <= 4; j++) for (int32_t i = -4; i <= 4; i++) {  // which of 32 ways a face leans, and 32 is a flat one
    int32_t best = 0, t = 32;
    if (mag(i) + mag(j) > 1) for (int32_t a = 0; a < 32; a++) { const int32_t v = i * sine(a * 2048 + 16384) + j * sine(a * 2048); if (v > best) best = v, t = a; }
    tone[(j + 4) * 9 + i + 4] = (uint8_t)t;
  }
  acc = t_ = now_ = up_ = told = idle = sy = some = 0, fold = 3, n_ = 28, pace = 33333, wait_ = 2000, far_ = 34, lit = -1, first = true, tapped = false;
  k_[0] = k_[1] = k_[2] = k_[3] = 0;
  memset(at, 0, sizeof(at));
  for (int32_t i = 0; i < 4; i++) cores[some++] = {M_ + OPEN[i][0], M_ + OPEN[i][1], 0};
  tell();
  for (int32_t i = 0; i < 150; i++) t_++, spread();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&pointsK, &slabK, &stretchK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  if (first) { first = false; for (int32_t i = 0; i < 4; i++) k_[i] = want[i]; }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += e ? e : d > 0 ? 1 : d < 0 ? -1 : 0; }
  while (acc >= pace) acc -= pace, step();
}

static void light() {  // the colour of a face for each way it can lean, and up the slab from its foot to its edge
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256), lx = sine(13400 + 16384), ly = sine(13400);
  int32_t ink[24];
  for (int32_t i = 0; i < 24; i++) ink[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t t = 0; t <= 32; t++) {
    const int32_t to = t < 32 ? -((sine(t * 2048 + 16384) * lx + sine(t * 2048) * ly) >> 20) : -256;  // how much it looks at the lamp, out of 256
    const int32_t q = clip((to + 240) * 6, 0, 3071), i = q >> 10, g = clip((q - i * 1024 - 256) >> 1, 0, 256);
    for (int32_t v = 0; v < 64; v++) {
      const int32_t b = t < 32 ? 26 + ((v * (90 + ((v * 166) >> 6)) * 230) >> 14) : 60, w = clip((v - 56) * 32, 0, 256), up = (w * (38 + clip((to + 77) >> 1, 0, 128))) >> 8;
      uint32_t c = 0;
      for (int32_t z = 2; z >= 0; z--) {
        const auto face = [&](int32_t o) { return (ink[o * 6 + z] * (63 - v) + ink[o * 6 + 3 + z] * v) >> 6; };
        const int32_t base = (face(i) * (256 - g) + face(i + 1) * g) >> 8, h = (base * b) >> 8;
        c = (c << 8) | (uint32_t)(h + (((255 - h) * up) >> 8));
      }
      tint[t][v] = c;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t n = n_, part = acc * 64 / pace;
  if (k_[3] != lit) lit = k_[3], light();
  for (int32_t i = 0; i < 128; i++) slope[i] = (uint8_t)(clip(wrap(i - 64, n) * 2, -4, 4) + 4), twice[i] = (uint8_t)(clip(wrap(i - 64, n) * 4, -4, 4) + 4);
  for (int32_t v = 0; v < n; v++) {  // how high it stands: how long ago it heard, round and round
    const int32_t h = (((t_ + n - v) % n) * 64 + part) * 63 / (n * 64);
    high[v] = (uint8_t)h, high[v | 128] = (uint8_t)(63 - h);
  }
  const auto lean = [](const uint8_t* p, int32_t d) -> int32_t {  // across the line between those who have heard and those who have not, only this side counts
    const int32_t a = p[-d], b = p[d];
    if ((a ^ b) & 64) { const int32_t c = *p; return (a ^ c) & 64 ? twice[(b & 63) - (c & 63) + 64] : twice[(c & 63) - (a & 63) + 64]; }
    return slope[(b & 63) - (a & 63) + 64];
  };
  for (int32_t y = 0; y < H_; y++) {
    const uint8_t* p = at + (y + M_) * X_ + M_;
    for (int32_t x = 0; x < W_; x++, p++) {
      const int32_t i = lean(p, X_) * 9 + lean(p, 1);
      const uint32_t c = tint[tone[*p & 128 ? i : 80 - i]][high[*p & 191]];
      PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace Succession
