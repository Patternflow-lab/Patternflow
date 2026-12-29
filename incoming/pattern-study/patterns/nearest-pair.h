// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Nearest Pair
// Author:  patternflow-lab
// Lineage: original, pattern round 781, sheet 783; joining the two nearest over and over is an old way to sort things into kinds (K. Florek and others, 1951; P. H. A. Sneath, 1957), and boxes in boxes round what is near is how a picture made by tracing rays finds what a ray can hit (S. Rubin and T. Whitted, 1980; B. Walter and others, 2008)
// Twin:    incoming/pattern-study/patterns/nearest-pair.js (the JavaScript is the source of truth)
//
// The device's copy of Nearest Pair, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Thirty dots make at most 29 boxes, and which two lie nearest is only
// asked again after a strike, a tap or a turn of K2. In every other frame
// the boxes there are take their edges from the dots in them. Each box is laid
// into one byte an LED, a row at a time, the last one made first, so that an LED
// is coloured once however many boxes it lies in. The frame the boxes stand in is
// turned once a frame, and going along a row in it takes two sums an LED.
//
// Only the knobs are floats, and libm is never called. The statics are 14 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NearestPair {
const char* NAME = "Nearest Pair";
const char* const KNOB_LABELS[4] = {"Ruler", "Join", "Fill", "Tilt"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N = 30, MOST = 2 * N - 1, PUSHES = 3, ALL = (1 << N) - 1;  // the most dots there can be, and the most boxes with the dots counted, how many pushes there are, and every dot, a bit for each
constexpr int32_t SLICE = 4000, REST = 42;  // how often a dot can move on by one LED, in millionths of a second, and how many of those the boxes hold before a strike can take them apart again
constexpr int32_t VX[PUSHES] = {61, 104, 150}, VY[PUSHES] = {97, 83, 47}, LED = 250;  // how fast a dot with each push goes, LEDs a second, across and down, and what one LED comes to when that is added up once a slice
constexpr int32_t RULE[5] = {64, 160, 256, 410, 1024};  // what one LED across counts, 256 for one, and the same read backwards for one down, from the top of the panel to the bottom
constexpr int32_t DOTS[4] = {5, 11, 20, 30}, LOOSE[4] = {3, 3, 3, 1};  // K2's, how many dots there are, and how many of them and of their boxes are left in no other box
constexpr int32_t VIOLET[15] = {0, 0, 0, 40, 0, 110, 110, 10, 255, 170, 70, 255, 245, 225, 255}, GOLD[15] = {0, 0, 0, 78, 44, 0, 226, 132, 0, 255, 164, 0, 255, 246, 205};  // from no light to all of it
constexpr int32_t LOW_[4] = {-256, 0, -256, 26}, HIGH_[4] = {256, 768, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM[4] = {-1.0f, 0.0f, -1.0f, 0.1f}, TO[4] = {1.0f, 3.0f, 1.0f, 1.0f};  // and as the knobs have them

float rulerK = 0.0f, joinK = 2.0f, fillK = 0.0f, tiltK = 0.1f;  // where the Lab opens them

static int32_t x_[N], y_[N], thrown[N], who[PUSHES], vx[PUSHES], vy[PUSHES], ax[PUSHES], ay[PUSHES], k_[4], box[MOST * 4], live[N], pair[MOST * 2], to_[MOST], has[MOST], flat[MOST];
static int32_t made, cut, rest_, turn_, hold, dots, loose, tick_, out_, want, lean, still, burst, hush;
static uint32_t ink[512], dice;
static uint8_t on_[W_ * H_];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sign(int32_t a) { return a > 0 ? 1 : a < 0 ? -1 : 0; }
template <int M> static int32_t pick(const int32_t (&stops)[M], int32_t at) {
  const int32_t i = least(M - 2, at >> 8);
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - i * 256)) >> 8);
}
static int32_t roll(uint32_t n) {
  dice ^= dice << 13, dice ^= dice >> 17, dice ^= dice << 5;
  return (int32_t)((dice >> 8) % n);
}
static int32_t met(int32_t i, int32_t x, int32_t y, int32_t n) {  // the dot that is there already
  for (int32_t j = 0; j < n; j++) if (j != i && size(x - x_[j]) < 3 && size(y - y_[j]) < 3) return j;
  return -1;
}
static inline bool flown(int32_t m) { return m * 7 < dots - 2; }  // one dot in seven or so has a push, three at most
static inline bool edge(int32_t x, int32_t y) { return x < 1 || y < 1 || x > W_ - 2 || y > H_ - 2; }
static bool flung() {  // whether a tap still has a dot in the air
  for (int32_t i = 0; i < N; i++) if (thrown[i]) return true;
  return false;
}

void setup() {
  dice = esp_random() | 1u;
  for (int32_t i = 0; i < 512; i++) {
    const int32_t *const of = i < 256 ? VIOLET : GOLD, j = ((i & 255) >> 6) * 3, f = i & 63;
    uint32_t c = 0;
    for (int32_t z = 0; z < 3; z++) c = c * 256 + (uint32_t)((of[j + z] * (64 - f) + of[j + 3 + z] * f) >> 6);
    ink[i] = c;
  }
  for (int32_t i = 0; i < N; i++) has[i] = 1 << i, thrown[i] = 0, x_[i] = 0, y_[i] = 0;
  for (int32_t m = 0; m < PUSHES; m++) {
    who[m] = m, ax[m] = 0, ay[m] = 0;
    vx[m] = roll(2) ? VX[m] : -VX[m];
    vy[m] = roll(2) ? VY[m] : -VY[m];
  }
  made = N, cut = ALL, rest_ = 0, turn_ = 0, hold = 0, dots = 0, loose = 0, tick_ = 0, out_ = 0, want = 0, lean = 0, still = 0, burst = 0, hush = 0;
}

static void push(int32_t m, int32_t dx, int32_t dy) {  // the dot that has the push goes on by one LED, or strikes another and stops
  const int32_t i = who[m], x = x_[i] + dx, y = y_[i] + dy;
  if (thrown[i]) return;
  if (edge(x, y)) { if (dx) vx[m] = -vx[m]; else vy[m] = -vy[m]; return; }
  const int32_t j = met(i, x, y, dots);
  if (j < 0) { x_[i] = x, y_[i] = y; return; }
  for (int32_t q = 0; q < PUSHES; q++) if (who[q] == j) who[q] = i;
  who[m] = j, cut |= 1 << i | 1 << j;  // and at a strike the boxes these two are in come apart
  const int32_t off = dx ? y_[j] - y : x_[j] - x;  // struck off its middle, it flies off to that side
  if (off) { if (dx) vy[m] = sign(off) * size(vy[m]); else vx[m] = sign(off) * size(vx[m]); }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&rulerK, &joinK, &fillK, &tiltK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM[i], TO[i], (TO[i] - FROM[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  if (input.btnPressed[0]) {
    out_ = out_ ? 0 : 1, burst = 1;
    for (int32_t i = 0; i < dots; i++) {
      const int32_t u = 2 * x_[i] - W_ + 1, v = 2 * y_[i] - H_ + 1, way = thrown[i] ? ((thrown[i] + 1) & 3) + 1 : 2 * size(u) > size(v) ? (u > 0 ? 1 : 3) : v > 0 ? 2 : 4;  // the edge it is nearest to, and one still in the air turns round
      thrown[i] = out_ || thrown[i] ? way : ((way + 1) & 3) + 1;
    }
  }
  const int32_t n = pick(DOTS, k_[1]), l = pick(LOOSE, k_[1]);
  if (n != dots || l != loose) loose = l, turn_ = 1;
  for (; dots > n; thrown[dots] = 0) dots--;
  for (; dots < n; dots++) for (int32_t g = 0, room = -1; g < 4; g++) {  // of four places a new dot comes down in the emptiest
    const int32_t u = 1 + roll(W_ - 2), v = 1 + roll(H_ - 2);
    int32_t free = 1 << 20;
    for (int32_t j = 0; j < dots; j++) free = least(free, (u - x_[j]) * (u - x_[j]) + (v - y_[j]) * (v - y_[j]));
    if (free > room) room = free, x_[dots] = u, y_[dots] = v;
  }
  for (int32_t m = 0; m < PUSHES; m++) for (int32_t j = 0; who[m] >= n; j++) if (who[0] != j && who[1] != j && who[2] != j) who[m] = j;  // and the push of one that is gone goes to another
  const int32_t tip = ((k_[3] - 26) * 256) / 230;
  want = tip - ((tip * (256 - tip) * 88) >> 16);  // how far the boxes are to tip over, 256 for 45 degrees, in even steps of the angle
  tick_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; tick_ >= SLICE; tick_ -= SLICE) {
    if (rest_) rest_--;
    if (hold) hold--;
    if (still) still--;
    if (hush) hush--;
    for (int32_t i = 0; i < dots; i++) if (thrown[i]) {
      const int32_t w = thrown[i], u = x_[i] + (w == 1 ? 1 : w == 3 ? -1 : 0), v = y_[i] + (w == 2 ? 1 : w == 4 ? -1 : 0);
      if (edge(u, v) || met(i, u, v, dots) >= 0) { thrown[i] = 0; if (!flung()) cut = ALL, rest_ = 0; } else x_[i] = u, y_[i] = v;
    }
    for (int32_t m = 0; m < PUSHES && flown(m); m++) {
      if ((ax[m] += size(vx[m])) >= LED) ax[m] -= LED, push(m, sign(vx[m]), 0);
      if ((ay[m] += size(vy[m])) >= LED) ay[m] -= LED, push(m, 0, sign(vy[m]));
    }
  }
}

static void span(int32_t n, int32_t a, int32_t b) {  // the box round two others
  int32_t *const o = box + n * 4, *const p = box + a * 4, *const q = box + b * 4;
  for (int32_t z = 0; z < 4; z += 2) o[z] = least(p[z], q[z]), o[z + 1] = most(p[z + 1], q[z + 1]);
}

static void join() {  // the boxes that came apart are gone, and of what is left the two nearest go into one box, until there are as many as K2 says
  const int32_t last = made;  // near is how much lies between two and how far it is round both
  int32_t left = 0, held = 0;  // how many lie loose, and the dots that are in a box already, from the last one made back
  made = N;
  for (int32_t i = N; i < last; i++) if (!(has[i] & cut)) {  // a box none of them is in stays as it is
    const int32_t n = to_[i] = made++, a = pair[i * 2], b = pair[i * 2 + 1];
    pair[n * 2] = a < N ? a : to_[a], pair[n * 2 + 1] = b < N ? b : to_[b], has[n] = has[i], flat[n] = flat[i], span(n, pair[n * 2], pair[n * 2 + 1]);
  }
  for (int32_t i = made - 1; i >= 0; i--) if (!(held & has[i]) && (i >= N || i < dots)) live[left++] = i, held |= has[i];
  rest_ = REST + (most(0, k_[2]) >> (cut == ALL ? 0 : 2)), cut = 0, turn_ = 0;  // the fuller a box, the longer it holds
  for (; left > loose; left--) {
    int32_t best = 1 << 30, one = 0, two = 0;
    for (int32_t i = 1; i < left; i++) {
      const int32_t* const p = box + live[i] * 4;
      for (int32_t j = 0; j < i; j++) {
        const int32_t* const q = box + live[j] * 4;
        const int32_t x = most(p[0], q[0]) - least(p[1], q[1]), y = most(p[2], q[2]) - least(p[3], q[3]);
        const int32_t w = most(p[1], q[1]) - least(p[0], q[0]), h = most(p[3], q[3]) - least(p[2], q[2]);
        const int32_t at = clip(1024 + ((least(p[2], q[2]) + most(p[3], q[3])) * 3 >> 1), 0, 2048) >> 1;  // the ruler goes from one end to the other down the panel
        const int32_t far = pick(RULE, at) * (most(0, x) + w) + pick(RULE, 1024 - at) * (most(0, y) + h);
        if (far < best) best = far, one = i, two = j;
      }
    }
    const int32_t n = made++, a = pair[n * 2] = live[one], b = pair[n * 2 + 1] = live[two];
    has[n] = has[a] | has[b], span(n, a, b), live[two] = n, live[one] = live[left - 1];
    flat[n] = clip((box[n * 4 + 1] - box[n * 4] - box[n * 4 + 3] + box[n * 4 + 2]) >> 1, -160, 160);  // how far below the middle its line lies, and it stays there for as long as the box lasts, whatever becomes of its shape
  }
}

static inline int32_t under(int32_t a, int32_t b) { return a >= 0 ? a / b : -((b - 1 - a) / b); }  // divided and rounded down

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const bool fly = flung();
  if (want != lean && !still) lean = want, still = REST;
  int32_t len = 256, held = 0;
  while (len * len < 65536 + lean * lean) len++;
  const int32_t a = 65536 / len, b = (lean * 256) / len;  // the frame the boxes stand in is turned: this much of one LED across goes across in it, and this much goes down
  for (int32_t i = 0; i < N; i++) {  // a box is its left, right, top and bottom in that frame, in eighths of an LED
    int32_t* const o = box + i * 4;
    const int32_t x = x_[i] - 32, y = y_[i] - 64, u = (x * a - y * b) >> 5, v = (y * a + x * b) >> 5;
    o[0] = u - 12, o[1] = u + 12, o[2] = v - 12, o[3] = v + 12;
  }
  if (turn_ && !hold) hold = REST, cut = ALL, rest_ = 0;
  if (cut && !rest_ && (turn_ || (!fly && !(burst && hush)))) {
    join();
    if (!fly && burst) burst = 0, hush = 2 * REST;  // and what a tap pulled apart is tied again once every dot has landed
  } else for (int32_t i = N; i < made; i++) span(i, pair[i * 2], pair[i * 2 + 1]);  // the boxes there are go along with what is in them
  const int32_t spare = most(0, -k_[2]), few = (spare * (128 + spare)) / 192, out = few & 255, more = burst ? 0 : most(0, k_[2]), full = 1024 - more, fall = 176 - ((more * 60) >> 8);  // over a whole plane the light is spread thinner and falls less from one end to the other
  const int32_t up = (k_[0] * 683) >> 8;  // how far K1 has every line up, in eighths of an LED
  struct Strung { int32_t left, across, line, down, edge, gap; };
  static Strung strung[MOST];
  memset(on_, 255, sizeof on_);
  for (int32_t i = made - 1; i >= N; i--) {  // a box is always made after the ones inside it, so the last goes on first
    if (burst && (held & has[i])) continue;  // and after a tap, until they are tied again, only the outermost ones are strung
    held |= has[i];
    const int32_t* const o = box + i * 4;
    const int32_t w = o[1] - o[0] + 1, h = o[3] - o[2] + 1, area = (w * h) >> 6;
    const int32_t apart = burst || area >= 4096 ? 3 : area < 724 && lean < 80 ? 1 : 2;  // a thread every two, four or eight LEDs, never every two on the slant, and every eight after a tap
    const int32_t line = most(o[2], flat[i] - up);
    strung[i] = {o[0], w, line, most(1, o[3] - line + 1), 256 + (more << apart), 8 + apart + (few >> 8)};
    const int32_t l = o[0] * 32, r = o[1] * 32 + 31, t = o[2] * 32, m = o[3] * 32 + 31;
    const int32_t top = most(0, 64 + under(t * a - r * b, 65536)), low = least(H_ - 1, 65 + under(m * a - l * b, 65536));
    for (int32_t y = top; y <= low; y++) {
      const int32_t v = y - 64;
      int32_t from = most(-32, -under(-l - v * b, a)), to = least(31, under(r + v * b, a));
      if (b) from = most(from, -under(v * a - t, b)), to = least(to, under(m - v * a, b));
      else if (v * a < t || v * a > m) continue;
      if (from <= to) memset(on_ + y * W_ + from + 32, (int)i, (size_t)(to - from + 1));
    }
  }
  for (int32_t i = 0; i < dots; i++) {  // a dot is one LED, and one that flies has a thread of five behind it, lying the way it goes most
    const int32_t w = thrown[i], p = who[0] == i ? 0 : who[1] == i ? 1 : who[2] == i ? 2 : -1, m = w || !flown(p) ? -1 : p;
    const int32_t u = w ? (w == 1) - (w == 3) : m < 0 ? 0 : vx[m], v = w ? (w == 2) - (w == 4) : m < 0 ? 0 : vy[m];
    const int32_t dx = size(u) > size(v) ? sign(u) : 0, dy = dx ? 0 : sign(v);
    for (int32_t q = 0, x = x_[i], y = y_[i]; q < (dx || dy ? 5 : 1) && x >= 0 && y >= 0 && x < W_ && y < H_; q++, x -= dx, y -= dy) on_[y * W_ + x] = 254;
  }
  const uint8_t* at = on_;
  for (int32_t y = 0; y < H_; y++) {
    int32_t u = -32 * a - (y - 64) * b, v = (y - 64) * a - 32 * b;
    for (int32_t x = 0; x < W_; x++, u += a, v += b) {
      const int32_t i = *at++;
      uint32_t c = i == 254 ? 0xffffffu : 0u;
      if (i < 254) {
        const Strung& s = strung[i];
        const bool wide = (v >> 5) < s.line;
        const int32_t p = wide ? v : u, m = p & ((1 << s.gap) - 1), edge = s.edge - m;
        if (m < 256 || edge > 0) {
          int32_t lit = ((255 - (wide ? (((u >> 5) - s.left) * fall) / s.across : (((v >> 5) - s.line) * fall) / s.down)) * full) >> 10;  // the light comes in from the left or from the top
          if (m >= 256 && edge < 256) lit = (lit * edge) >> 8;  // the thread gets thicker bit by bit
          if ((p >> s.gap) & 1) lit = (lit * (256 - out)) >> 8;  // every other one is on its way out
          c = ink[(wide ? 0 : 256) + lit];
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace NearestPair
