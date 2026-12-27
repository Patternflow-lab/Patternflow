// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: One Good Turn
// Author:  patternflow-lab
// Lineage: original, pattern round 727. Only the way the thread pointed is kept, every eighth of its steps for 68 seconds, and where a line of the fan lies is worked out from that anew for each picture
// Twin:    incoming/pattern-study/patterns/one-good-turn.js (the JavaScript is the source of truth)
//
// The device's copy of One Good Turn, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A step, sixty times a second, moves a handful of angles and every
// eighth one keeps the way the thread points. A line of the fan is worked out
// at 35 places along it and drawn in the 34 straight pieces between them, two
// divides a piece and four multiplies for each of the three or four LEDs its
// light reaches across. There are ten lines at the most. The thread is looked
// for LED by LED with about ten multiplies, and a row goes on from there by as
// many LEDs as the thread cannot have reached. The first frame runs 4096 steps
// to fill the list of angles, two milliseconds. Nothing is a float but the
// knobs, and nothing is allocated after setup(). PFMem gives 16 KB for the light
// of the fan. The sines, the angles and the colours are 9 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OneGoodTurn {
const char* NAME = "One Good Turn";
const char* const KNOB_LABELS[4] = {"Bend", "Echoes", "Spread", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // a tick is in microseconds, 60 a second
constexpr int32_t LOG = 512, EVERY = 8;  // where the thread pointed, kept every 8 ticks
constexpr uint32_t QUARTER = 1073741824;
constexpr int32_t THICK = 770, THIN = 380, FINE = 210, LINE = 400;  // the thread from its middle to its edge, 256ths of an LED, how fine it may get where it is steep, and a line of the fan
constexpr int32_t TURN = 1080000;
constexpr uint32_t ROAM = 1400000, RISE = 900000, GROW = 730000, SWAY = 1310000, LEAN = 940000, DRIFT = 239000;  // about a minute a round, and as slow from side to side and up and down
constexpr uint32_t FANS[5][6] = {  // five fans, dark to bright
  {0x000000, 0x237277, 0x31a888, 0x50d38e, 0x94eaa6, 0xd9f4ca},
  {0x000000, 0x141e8a, 0x183ab5, 0x2469c2, 0x549ed4, 0xb4e1ef},
  {0x000000, 0x362385, 0x553dae, 0x7a50c6, 0xb17fd8, 0xdcbaeb},
  {0x000000, 0x51115b, 0x952864, 0xc63c5f, 0xd4707c, 0xe7b2ad},
  {0x000000, 0x76131d, 0xc03228, 0xc9513b, 0xd88754, 0xeac383},
};
constexpr uint32_t THREADS[5][6] = {  // and the thread each goes with
  {0x000000, 0x4b1c10, 0xb86433, 0xdfa25b, 0xecca8f, 0xf6e8bb},
  {0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be},
  {0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be},
  {0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be},
  {0x000000, 0x1d1651, 0x463aa7, 0x7369cb, 0xa89ede, 0xd8d3f0},
};

float bendK = 0.0f, echoesK = 2.0f, spreadK = 0.0f, hueK = 0.06f;  // where the Lab opens them

// Where the thread is: its middle in 256ths of an LED, the way it points, half its length, 2^26 over that, how far it bends, which end is nearer, where along it it hardly moves, how steep it gets, how much it is curled, where along it it ends, how far from it its light reaches, and how fast the distance to it and the distance along it can change from an LED to the next, both upside down.
struct Pose { int32_t x, y, c, s, reach, inv, bend, near_, rest, steep, curl, end, wide, tame, along; };

static int16_t SIN[1281];
static uint32_t fan[512], thread_[512], log_[LOG];
static uint16_t* light = nullptr;
static uint32_t turn = 0, roam = 0, rise = 0, grow = 0, sway = 0, lean = 0, drift = 0;
static int32_t k_[4], want[4], acc = 0, run_ = 0, rush = 0, rate = TURN, since = 0, beat = 26112, lines = 1536, tick = 0, at = 0, hue = -1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static inline int32_t sine(uint32_t a) {  // Q14, between the steps too
  const uint32_t i = a >> 22;
  return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * (int32_t)((a >> 14) & 255)) >> 6);
}
static inline int32_t cosine(uint32_t a) { return sine(a + QUARTER); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

static inline int32_t slant(const Pose& p, int32_t z) {  // how much longer than its shadow the thread is there, 256ths
  const int32_t a = (iabs(3 * z - 1843) * p.curl) >> 12, b = imin(a, 256);
  return imax(a, 256) + ((b * b * 106) >> 16);
}

struct Look { uint32_t turn; int32_t rate; };
static Look look(int32_t age) {  // which way the thread pointed so many ticks ago, and how fast it was turning
  const int32_t back = age - tick;
  if (back < 0) return {turn - (uint32_t)(((int32_t)(turn - log_[at]) / tick) * age), rate};
  const uint32_t a = log_[(at - (back >> 3)) & (LOG - 1)], b = log_[(at - (back >> 3) - 1) & (LOG - 1)];
  const int32_t r = (int32_t)(a - b) >> 3;
  return {a - (uint32_t)(r * (back & 7)), r};
}

static void place(Pose& p, int32_t age, uint32_t was, int32_t fast) {  // the thread as it lay so many ticks ago, bent the way the knob has it now
  const uint32_t ago = (uint32_t)age, ro = roam - ROAM * ago, ri = rise - RISE * ago, gr = grow - GROW * ago, le = lean - LEAN * ago;
  const uint32_t aim = was + (uint32_t)(k_[0] * (k_[0] < 0 ? 700000 : -660000));  // bending it turns its middle a little too, so the whole fan leans over with the knob
  const int32_t c = cosine(aim), n = sine(aim), bent = k_[0] < 0 ? mix(230, 0, -k_[0]) : mix(230, 720, k_[0]);
  p.c = c, p.s = n;
  p.reach = 20500 + ((sine(gr) * 1200) >> 14);
  p.inv = 67108864 / p.reach;
  p.curl = (bent * (170 + ((sine(le) * 86) >> 14))) >> 8, p.bend = (p.reach * p.curl) >> 8;
  p.x = 8192 + ((sine(ro) * 4200) >> 14), p.y = 16384 + ((sine(ri) * 5200) >> 14);
  p.near_ = (sine(gr) * 62) >> 14;
  const int32_t vx = ((cosine(ro) * 4200) >> 14) * (int32_t)(ROAM >> 10), vy = ((cosine(ri) * 5200) >> 14) * (int32_t)(RISE >> 10);  // how fast its middle goes, in the units of its turning
  p.rest = clip(((((vx >> 9) * n - (vy >> 9) * c) >> 14) * 4096) / ((((fast >> 10) * p.reach) >> 9) + 1), -9000, 9000);
  p.steep = (bent * 23) >> 3, p.end = k_[0] < 0 ? 4200 : mix(4200, 3000, k_[0]);
  p.wide = imax(THICK, (FINE * slant(p, (p.end * p.end) >> 12)) >> 8);
  p.tame = imin(20000, 65536 / ((iabs(n) >> 6) + ((iabs(c) * p.steep) >> 14) + 1)), p.along = 65536 / ((iabs(c) >> 6) + 1);
}

// How far an LED is to one side of the thread, 256ths of an LED, how far along it, 4096 at the end, and the square of that.
struct Spot { int32_t f, u, z; };
static inline Spot side(const Pose& p, int32_t X, int32_t Y) {
  const int32_t u = (X * p.inv) >> 14, w = clip(u, -4300, 4300), z = (w * w) >> 12;
  return {Y - ((((w * (z - 1843)) >> 12) * p.bend) >> 12), u, z};
}
static inline int32_t strong(const Pose& p, int32_t u) { return (ease(clip(((p.end - iabs(u)) * 57) >> 9, 0, 256)) * (194 + ((u * p.near_) >> 12))) >> 8; }  // how strong the thread is there: it thins away to its ends, and one end is nearer
static inline int32_t onward(const Pose& p, int32_t d, int32_t u) {  // how many LEDs of a row the thread cannot have reached from here
  return imax(imax(1, ((d - p.wide) * p.tame) >> 16), ((((iabs(u) - 4300) * p.reach) >> 16) * p.along) >> 12);
}

static void step(int32_t ticks) {
  for (int32_t n = 0; n < ticks; n++) {
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
    run_ -= (run_ + 31) >> 5, rush += (run_ - rush) >> 3;  // a tap
    rate = TURN + sine(sway) * 28 + rush * 65536;  // it nearly stops and then goes on, twice in a round
    turn += (uint32_t)rate;
    roam += ROAM, rise += RISE, grow += GROW, sway += SWAY, lean += LEAN, drift += DRIFT;
    if (++tick == EVERY) tick = 0, at = (at + 1) & (LOG - 1), log_[at] = turn;
    const int32_t t = k_[1] - 256;
    beat = k_[2] < 0 ? mix(26112, 12288, -k_[2]) : mix(26112, 39936, k_[2]);  // ticks from one line to the next, 256ths: 1.7 seconds, 0.8 to 2.6
    lines = t < 256 ? mix(512, 1536, t) : mix(1536, 2432, t - 256);  // how many there are, 256ths: six, two to nine and a half
    since += 256;
    while (since >= beat) since -= beat;
  }
}

void setup() {
  if (!light) light = (uint16_t*)PFMem::alloc(W_ * H_ * sizeof(uint16_t));
  if (!light) return;
  for (int32_t i = 0; i <= 512; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
    if (i <= 256) SIN[i + 1024] = (int16_t)q;
  }
  memset(log_, 0, sizeof(log_));
  first = true, acc = 0, run_ = 0, rush = 0, rate = TURN, since = 0, beat = 26112, lines = 1536, tick = 0, at = 0, hue = -1;
}

void update(float dt, const InputFrame& input) {
  if (!light) return;
  static float* const knob[4] = {&bendK, &echoesK, &spreadK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : i == 3 ? 0 : -256, i == 1 ? 768 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    turn = hash(seed), roam = hash(seed + 1), rise = hash(seed + 2), grow = hash(seed + 3), sway = hash(seed + 4), lean = hash(seed + 5), drift = hash(seed + 6);
    step(LOG * EVERY);  // it has been turning for a while
  }
  if (input.btnPressed[0]) run_ = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t due = acc / TICK;
  if (due) acc -= due * TICK, step(due);
}

static void dye(uint32_t* T, const uint32_t (*all)[6], int32_t t, bool far) {  // 512 amounts of light in the colours the last knob chooses, between two sets. For the thread the stronger light wins there, as the mean of two far colours is grey
  const uint32_t *A = all[t >> 8], *B = all[imin(4, (t >> 8) + 1)];
  const int32_t r = far ? clip(((t & 255) - 96) * 4, 0, 256) : t & 255, a = imin(256, 512 - r * 2), b = imin(256, r * 2);
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    uint32_t c = 0;
    for (int32_t k = 16; k >= 0; k -= 8) {
      const int32_t g = mix((A[n] >> k) & 255, (A[n + 1] >> k) & 255, f), h = mix((B[n] >> k) & 255, (B[n + 1] >> k) & 255, f);
      c = (c << 8) | (uint32_t)(far ? imax((g * a) >> 8, (h * b) >> 8) : mix(g, h, r));
    }
    T[i] = c;
  }
}

static void dash(int32_t x0, int32_t y0, int32_t a0, int32_t x1, int32_t y1, int32_t a1) {  // a short straight piece of a line: along the axis it runs more along it takes every LED once, and across it the three or four its light reaches
  const bool flat = iabs(x1 - x0) >= iabs(y1 - y0), back = flat ? x1 < x0 : y1 < y0;
  if (back) { int32_t t = x0; x0 = x1, x1 = t, t = y0, y0 = y1, y1 = t, t = a0, a0 = a1, a1 = t; }
  const int32_t m0 = flat ? x0 : y0, m1 = flat ? x1 : y1, n0 = flat ? y0 : x0, n1 = flat ? y1 : x1;
  const int32_t from = imax(0, (m0 + 127) >> 8), to = imin(flat ? W_ : H_, (m1 + 127) >> 8), most = flat ? H_ : W_, down = flat ? W_ : 1, along = flat ? 1 : W_;
  if (from >= to) return;
  const int32_t slope = ((n1 - n0) * 4096) / (m1 - m0), gain = ((a1 - a0) * 256) / (m1 - m0), a = iabs(slope) >> 4, longer = 256 + ((a * a * 106) >> 16), over = 65536 / longer, half = (LINE * longer) >> 8;
  for (int32_t m = from; m < to; m++) {
    const int32_t t = m * 256 + 128 - m0, mid = n0 + ((slope * t) >> 12), amp = a0 + ((gain * t) >> 8), first_ = imax(0, (mid - half + 127) >> 8), last = imin(most, (mid + half + 127) >> 8);
    uint16_t* l = light + m * along + first_ * down;
    for (int32_t n = first_; n < last; n++, l += down) {
      const int32_t v = (imin(256, ((half - iabs(n * 256 + 128 - mid)) * over) >> 8) * amp) >> 14;
      if (v > *l) *l = (uint16_t)v;  // where two lines cross the brighter one is seen, so a crossing never burns
    }
  }
}

static void line(const Pose& p, int32_t much, int32_t room) {  // one line of the fan, in 34 pieces
  int32_t x0 = 0, y0 = 0, a0 = 0, dx = 0, dy = 0;
  bool flat = false;
  for (int32_t i = 0; i <= 34; i++) {
    const int32_t u = -p.end + (((p.end * i) * 241) >> 12), z = (u * u) >> 12, X = (u * p.reach) >> 12, Y = (((u * (z - 1843)) >> 12) * p.bend) >> 12;
    const int32_t x = p.x + ((X * p.c - Y * p.s) >> 14), y = p.y + ((X * p.s + Y * p.c) >> 14);
    const int32_t open = clip(((iabs(u - p.rest) * room) >> 12) - 300, 0, 256), a = (strong(p, u) * ((much * open) >> 8)) >> 1;  // near where the thread stood still the lines would run into one, so a line begins where it is an LED and a bit from the one before it
    const bool f = iabs(x - x0) >= iabs(y - y0);
    if (i > 0 && (a > 0 || a0 > 0)) {
      if (i > 1 && f != flat) dash(x0, y0, a0, x0 + dx, y0 + dy, a0), dash(x0 - ((x - x0) >> 1), y0 - ((y - y0) >> 1), a0, x0, y0, a0);  // where it turns from lying to standing both pieces go a little too far, so there is no notch between them
      dash(x0, y0, a0, x, y, a);
    }
    flat = f, dx = (x - x0) >> 1, dy = (y - y0) >> 1;
    x0 = x, y0 = y, a0 = a;
  }
}

void draw() {
  if (!light) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t own = clip(((k_[3] - 15) * 1087) >> 8, 0, 1023), tone = clip(own + ((sine(drift) * 36) >> 14), 0, 1023);  // the first set as far as 0.06, where the knob opens, and the fan drifts a little way to the next and back in five minutes
  if (hue != tone * 1024 + own) hue = tone * 1024 + own, dye(fan, FANS, tone, false), dye(thread_, THREADS, own, true);
  memset(light, 0, W_ * H_ * sizeof(uint16_t));
  Pose p, q;
  place(p, 0, turn, rate);
  uint32_t next = turn;
  const int32_t part = (since * 256) / beat;
  for (int32_t j = 0; j * 256 + part < lines; j++) {
    const int32_t nth = j * 256 + part, age = imax(1, (since + j * beat) >> 8);  // which line this is, 256ths
    const Look was = look(age);
    const int32_t gap = imin(32767, iabs((int32_t)(next - was.turn) >> 16)), room = imin(40000, (((gap * p.reach) >> 10) * 402) >> 12);  // how far it lies from the one before it at the end of the thread, 256ths of an LED
    const int32_t much = (((ease(imin(256, nth)) * imin(256, lines - nth)) >> 8) * mix(256, 120, (nth * 256) / lines)) >> 8;  // it comes up while the thread leaves it, cools to half and goes out
    next = was.turn;
    if (much > 7) place(q, age, was.turn, was.rate), line(q, much, room);
  }
  const uint16_t* l = light;
  for (int32_t y = 0; y < H_; y++, l += W_) {
    const int32_t px = (128 - p.x) * p.c + (y * 256 + 128 - p.y) * p.s, py = (y * 256 + 128 - p.y) * p.c - (128 - p.x) * p.s;
    int32_t hop = 0;  // the next LED of the row the thread could have reached
    for (int32_t x = 0; x < W_; x++) {
      uint32_t c = fan[l[x]];
      if (x >= hop) {
        const Spot o = side(p, (px + x * 256 * p.c) >> 14, (py - x * 256 * p.s) >> 14);
        const int32_t d = iabs(o.f);
        if (d >= p.wide || o.u <= -4300 || o.u >= 4300) hop = x + onward(p, d, o.u);
        else {
          const int32_t g = strong(p, o.u);
          if (g > 0) {  // the thread itself, over the fan and soft at its edge
            const int32_t slow = ease(clip(256 - ((iabs(o.u - p.rest) * 77) >> 10), 0, 256)), thick = imax(mix(THIN, THICK, slow), (FINE * slant(p, o.z)) >> 8);  // the slower it goes the thicker and hotter it burns
            const int32_t e = (ease(clip(((thick - d) * 256) / (thick - 60), 0, 256)) * imin(256, g * 2)) >> 8;
            const uint32_t b = thread_[(mix(205, 256, slow) * g) >> 7];
            c = ((uint32_t)mix(c >> 16, b >> 16, e) << 16) | ((uint32_t)mix((c >> 8) & 255, (b >> 8) & 255, e) << 8) | (uint32_t)mix(c & 255, b & 255, e);
          }
        }
      }
      if (c & 0xf0f0f0u) PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);  // under 16 the panel shows nothing
    }
  }
  PFCanvas::present();
}
}  // namespace OneGoodTurn
