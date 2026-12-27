// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: One Door Closes
// Author:  patternflow-lab
// Lineage: The saying that when one door closes another opens, the coloured walls of Luis Barragan's houses, and the portals of early 1990s games, where a room is only drawn through the doorway you see it by. Pattern round 739
// Twin:    incoming/pattern-study/patterns/one-door-closes.js (the JavaScript is the source of truth)
//
// The device's copy of One Door Closes, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 6 ms a frame wherever the knobs are. A column of the panel is four
// slices, and each walks on through the doorways, nearest room first, until a
// wall stops it. What is still open to look through only ever narrows, so
// nothing is painted over, and a row of open doors costs little more than a
// shut one.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it. Only the sine table needs 64 bits.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace OneDoorCloses {
const char* NAME = "One Door Closes";
const char* const KNOB_LABELS[4] = {"Open", "Rooms", "Bend", "Paint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, SUB = 4, SEE = 8, RING = 16, PACE = 780;  // a tick is in microseconds, 60 a second; slices to an LED, rooms ahead that are drawn, and how far a tick goes, 65536ths of a room
constexpr int32_t HALF_ = 512, TALL = 1024, THICK = 70, LENS = 819, NEAR_ = 24;  // half as wide as a room is, how far the floor and the ceiling are from the eye, the thickness of a wall, 16 times 51.2 LEDs, and the nearest thing drawn
constexpr int32_t EACH = 6, TONES = 5;
constexpr uint32_t PAINT[EACH * TONES * 4] = {  // the ceiling, the wall ahead, the wall on the left, the one on the right and the floor, six rooms to a set
  0xff9cc8, 0xff3c98, 0xbc1480, 0xff68b0, 0x840c64, 0xfff2a8, 0xffcc28, 0xf08a10, 0xffe060, 0xd84c0c, 0x60b4ff, 0x2060f4, 0x1030ac, 0x3c84ff, 0x101870,
  0xffb888, 0xff6820, 0xd43010, 0xff8c44, 0x981a1c, 0xa4f4e4, 0x1cc0bc, 0x087c98, 0x50dcd0, 0x084870, 0xd4a8ff, 0x8838ec, 0x5018b0, 0xa464ff, 0x300c80,
  0x7fe8e0, 0x14a0a8, 0x086078, 0x30c4c4, 0x063e5c, 0xffc4b0, 0xff6e58, 0xd43c48, 0xff8c70, 0x8c1c48, 0xfffce8, 0xffe8b8, 0xf8b878, 0xfff4d0, 0xe08858,
  0x90c0ff, 0x2c68e8, 0x1438a0, 0x4c8cff, 0x101c68, 0xd8ffe0, 0x78e8b0, 0x28b090, 0xa0f8c8, 0x107078, 0xffe4e8, 0xffa8b8, 0xe87098, 0xffc0cc, 0xb04080,
  0xb8a0ff, 0x5c34e0, 0x34189c, 0x7c54ff, 0x1c0c64, 0xffa0e8, 0xe828b0, 0x980c88, 0xff50c8, 0x5c0868, 0xf8ffb0, 0xb8f038, 0x58b828, 0xd4ff60, 0x207840,
  0xa0ffc8, 0x10b870, 0x087060, 0x3cdc90, 0x064850, 0xc0f0ff, 0x40b8ff, 0x1878d8, 0x70d0ff, 0x10489c, 0xfff0d0, 0xffb070, 0xf07850, 0xffc890, 0xb84060,
  0xffb0a0, 0xf42c28, 0xa81030, 0xff5848, 0x68083c, 0xe890b8, 0x9c1c5c, 0x5c0c4c, 0xc03c74, 0x380840, 0xffecc8, 0xffa850, 0xf07030, 0xffc070, 0xc04030,
  0xffd8dc, 0xff7890, 0xd84070, 0xff98a8, 0x982060, 0xffffff, 0xfff4ec, 0xffccc0, 0xfffaf4, 0xf09c90, 0xd0f4ff, 0x60c8f8, 0x2888d0, 0x8cdcff, 0x1858a0,
};
constexpr uint8_t DEEP[TONES] = {1, 2, 4, 1, 4}, SHARE[TONES] = {160, 160, 100, 160, 0};  // in a room whose door is shut each colour sinks toward a deeper one of that room, and how far, 256ths. A handle keeps its own
constexpr uint8_t KINDS[8] = {0, 1, 2, 0, 1, 3, 1, 4};  // hung on the left, on the right, a pair, one that slides aside and one that goes up

float openK = 0.0f, roomsK = 2.0f, bendK = 0.0f, paintK = 0.06f;  // where the Lab opens them

struct Doors { int32_t wide[RING], off[RING], top[RING], kind[RING], leaf[RING]; };
static Doors door, old_;
static uint32_t seed = 0, cur = 1, ink[EACH * TONES], lit[(SEE + 1) * 4 * TONES], RB[H_], G_[H_];
static int32_t k_[4], want[4], open_[RING], vel[RING], hid[RING], paint[RING], sin_[513], z_[SEE + 1], c_[SEE + 1];
static bool trick[RING];
static int32_t acc = 0, beat = 7000, at_ = 0, ex = 0, from_ = 0, lag = 0, calm = 5, shut = 0, ey = 0, ev = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  uint32_t v = 0;
  for (int32_t q = 16; q >= 0; q -= 8) v = (v << 8) | (uint32_t)mix((int32_t)((a >> q) & 255u), (int32_t)((b >> q) & 255u), t);
  return v;
}
static inline uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

static void build(uint32_t n) {  // room n, the wall at its end and the doorway in it
  const uint32_t i = n & (RING - 1), p = (n - 1) & (RING - 1), pp = (n - 2) & (RING - 1), h = hash(seed + n * 7);
  trick[i] = --calm < 0, hid[i] = open_[i] = vel[i] = 0;
  if (trick[i]) calm = 3 + (int32_t)((h >> 9) & 1u), door.wide[i] = 196 + (int32_t)(h & 15u), door.off[i] = h & 128u ? 240 : -240, door.top[i] = -720 + (int32_t)((h >> 15) & 255u);
  else door.wide[i] = 210 + (int32_t)(h & 127u), door.off[i] = ((h & 128u ? 64 + (int32_t)((h >> 8) & 63u) : -64 - (int32_t)((h >> 8) & 63u)) * (440 - door.wide[i])) >> 7, door.top[i] = -840 + (((int32_t)((h >> 15) & 511u) * 7) >> 3);
  door.kind[i] = KINDS[(h >> 24) & 7u];
  int32_t c = (paint[p] + 1 + (int32_t)((h >> 27) & 3u)) % EACH, l = (int32_t)((h >> 20) % (uint32_t)EACH);
  while (c == paint[p] || c == paint[pp]) c = (c + 1) % EACH;  // neither of the last two rooms
  while (l == c || l == paint[p]) l = (l + 1) % EACH;  // and the door into it is neither this colour nor that of the room before
  paint[i] = c, door.leaf[p] = l;
}
static inline int32_t deep() { return k_[1] < 512 ? 2400 - ((k_[1] * 1150) >> 9) : 1250 - (((k_[1] - 512) * 550) >> 9); }  // how long a room is
static void another(uint32_t i) {  // the door that slammed stays shut, and there is one beside it that nobody had noticed, or a small one in the door itself. If that is the one that slammed, the first opens again
  const int32_t w = door.wide[i], x = door.off[i], t = door.top[i], leaf = door.leaf[i], kind = door.kind[i], room = HALF_ - 50 + (x < 0 ? -x : x) - w, was = hid[i];
  if (was) door.wide[i] = old_.wide[i], door.off[i] = old_.off[i], door.top[i] = old_.top[i], door.leaf[i] = old_.leaf[i], door.kind[i] = old_.kind[i], hid[i] = was > 2 ? was - 2 : was + 2;
  else if (room >= 300) door.wide[i] = least(230, room >> 1), door.off[i] = x > 0 ? door.wide[i] - HALF_ + 30 : HALF_ - 30 - door.wide[i], door.leaf[i] = paint[i], door.top[i] = most(-840, t - 120), door.kind[i] = x > 0 ? 0 : 1, hid[i] = 1;
  else door.wide[i] = (w * 5) >> 3, door.top[i] = t + ((TALL - t) >> 2), door.kind[i] = x > 0 ? 1 : 0, hid[i] = 2;
  old_.wide[i] = w, old_.off[i] = x, old_.top[i] = t, old_.leaf[i] = leaf, old_.kind[i] = kind, open_[i] = vel[i] = 0;
}
static void slam() {  // the door ahead goes shut, and one that is shut already gets a knock
  const uint32_t i = cur & (RING - 1);
  shut = open_[i] > 200 ? 1 : 29, trick[i] = false;
}
static void step() {
  const uint32_t i0 = cur & (RING - 1);
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  if (trick[i0] && !shut && beat > 24000 && open_[i0] > 2600) slam();
  if (shut) {  // you are thrown back a little, stand there, and then the other one opens
    shut++, beat += (13000 - beat) >> 3;
    if (shut == 30 || (open_[i0] == 0 && shut < 30)) shut = 30, ev = 26;  // it hits the frame, and you feel it
    if (shut == 62) another(i0), shut = 0;
  } else beat += PACE;
  ev -= ((ey * 90) >> 8) + ((ev * 40) >> 8), ey += ev;
  const int32_t when = k_[0] < 0 ? -40000 - ((k_[0] * 66000) >> 8) : -40000 - k_[0] * k_[0] * 7, quick = k_[0] < 0 ? 75 - ((k_[0] * 75) >> 8) : 75;  // how far into its room the walk has to be for a door to begin to open, and how quickly it goes from there
  for (int32_t j = 0; j < SEE; j++) {
    const uint32_t i = (cur + (uint32_t)j) & (RING - 1);
    const int32_t on = beat - j * 65536;
    if (j == 0 && shut) { open_[i] = most(0, open_[i] - 200 - shut * 45), vel[i] = 0; continue; }
    const int32_t to = hid[i] ? 4096 : clip(((on - when) * quick) >> 10, 0, 4096);  // and it opens as far as you have come
    vel[i] += ((to - open_[i]) * 15) >> 10, vel[i] -= (vel[i] * 150) >> 10;
    open_[i] = most(0, open_[i] + vel[i]);
  }
  if (beat >= 65536) from_ = door.off[i0], beat -= 65536, cur++, build(cur + SEE);
  const int32_t drag = k_[0] < 0 ? mix(150, 200, -k_[0]) : mix(150, 60, k_[0]), a = ((beat >> 6) + 307) & 1023, turn = (a < 512 ? sin_[a] : -sin_[a - 512]) - sin_[307];  // slow where you come into a room and quick from there on through the door
  const int32_t to = beat + ((((turn * drag) >> 8) * 163) >> 8), close = 65536 - 40632320 / deep();  // nobody walks into a door: you wait in front of it until it is half open
  lag += ((open_[cur & (RING - 1)] < 2000 ? most(0, to - close) : 0) - lag) >> 3;
  at_ = clip(to - lag, 0, 65535);
  const int32_t f = 256 - (at_ >> 8), e = (f * f * (768 - 2 * f)) >> 16;
  ex += ((mix(door.off[cur & (RING - 1)], from_, e) - ex) * 40) >> 8;  // the eye heads for the next doorway
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) { const int32_t v = i * (512 - i); sin_[i] = (int32_t)(((int64_t)v * 65536) / (327680 - v)); }  // Bhaskara's sine, Q14, half a turn in 512
  memset(&door, 0, sizeof(door)), memset(&old_, 0, sizeof(old_)), memset(paint, 0, sizeof(paint));
  cur = 1, acc = 0, beat = 7000, at_ = ex = from_ = lag = shut = ey = ev = 0, calm = 5, first = true;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&openK, &roomsK, &bendK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (uint32_t n = 0; n <= SEE + 1; n++) build(n);
  }
  if (input.btnPressed[0] && !shut) slam();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline int32_t tall(int32_t h, int32_t t) { return 1024 + ((h - ey) * LENS) / t; }  // where a height is seen at a depth, 16ths of an LED from the top
static void span(int32_t a, int32_t b, uint32_t rgb) {  // one slice of a column from a down to b
  if (b <= a) return;
  const uint32_t rb = rgb & 0xff00ff, g = (rgb >> 8) & 255u;
  const int32_t last = (b - 1) >> 4;
  int32_t v = a >> 4;
  if (v == last) { RB[v] += rb * (uint32_t)(b - a), G_[v] += g * (uint32_t)(b - a); return; }
  const uint32_t head = (uint32_t)(v * 16 + 16 - a), tail = (uint32_t)(b - last * 16), rb16 = rb * 16, g16 = g * 16;
  RB[v] += rb * head, G_[v] += g * head;
  while (++v < last) RB[v] += rb16, G_[v] += g16;
  RB[v] += rb * tail, G_[v] += g * tail;
}
static void leafed(int32_t a, int32_t b, int32_t along, int32_t len, int32_t top, int32_t t, int32_t own, int32_t tone) {  // a door, with its handle
  if (along > len - 84 && along < len - 36) {
    const int32_t m = top + ((TALL - top) >> 1), p = clip(tall(m - 40, t), a, b), q = clip(tall(m + 200, t), a, b);
    span(a, p, lit[own + tone]), span(p, q, lit[own]), span(q, b, lit[own + tone]);
  } else span(a, b, lit[own + tone]);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t D = deep(), into = (int32_t)(((uint32_t)at_ * (uint32_t)D) >> 16);  // how long a room is and how far into this one you are
  const int32_t t3 = (most(0, k_[3] - 16) * 16) / 5, set = least(2, t3 >> 8);
  for (int32_t r = 0; r < EACH; r++) {  // one room is painted over after another
    const int32_t f = clip((t3 - set * 256) * 7 - r * 256, 0, 256);
    for (int32_t q = 0; q < TONES; q++) ink[r * TONES + q] = blend(PAINT[(set * EACH + r) * TONES + q], PAINT[(set * EACH + EACH + r) * TONES + q], f);
  }
  for (int32_t j = 0; j <= SEE; j++) z_[j] = j * D - into, c_[j] = (((z_[j] * (z_[j] - 400)) / D) * k_[2] * 3) >> 11;  // where the walls are, and how far aside the bend has taken them
  for (int32_t j = 0; j <= SEE; j++) {  // a room is as light as its door is open
    const uint32_t n = (cur + (uint32_t)j) & (RING - 1), b = (n - 1) & (RING - 1);
    const int32_t of[4] = {paint[n], door.leaf[n], door.leaf[b], old_.leaf[n]};  // the room, the door ahead, the one that was opened into it and the one that has slammed
    for (int32_t m = 0; m < 4; m++) {
      const int32_t l = 4096 - least(4096, open_[m == 2 ? b : n]);
      for (int32_t q = 0; q < TONES; q++) lit[(j * 4 + m) * TONES + q] = blend(ink[of[m] * TONES + q], ink[of[m] * TONES + DEEP[q]], m && !q ? 0 : (l * SHARE[q]) >> 12);
    }
  }
  for (int32_t i = 0; i < W_ * SUB; i++) {
    if (!(i & (SUB - 1))) memset(RB, 0, sizeof(RB)), memset(G_, 0, sizeof(G_));
    const int32_t u = (2 * i + 1 - W_ * SUB) * 10;  // how far aside this slice of the eye goes to each step ahead, Q12
    int32_t y0 = 0, y1 = H_ * 16;  // what is still open to look through
    for (int32_t j = 0; j < SEE && y0 < y1; j++) {
      const uint32_t n = (cur + (uint32_t)j) & (RING - 1), b = (n - 1) & (RING - 1);
      const uint32_t sun = ink[paint[(n + 1) & (RING - 1)] * TONES];
      const int32_t me = j * 4 * TONES, you = me + 4 * TONES, zk = z_[j + 1];
      const int32_t w = door.wide[n], x0 = c_[j + 1] + door.off[n] - ex, kind = door.kind[n], op = least(4096, open_[n]);
      const int32_t slope = ((c_[j + 1] - c_[j]) * 4096) / D, q = u - slope, edge = c_[j + 1] - ((slope * zk) >> 12) - ex;  // the walls either side
      int32_t end = zk, side = 0;
      if (q) { const int32_t t = ((edge + (q > 0 ? HALF_ : -HALF_)) * 4096) / q; if (t < end) end = most(NEAR_, t), side = q > 0 ? 3 : 2; }
      const auto floor_ = [&](int32_t a, int32_t d) {  // the floor from a, further off, down to d, and the light from the next room on it
        if (d <= a) return;
        if (op > 40) {
          const int32_t got = (w * 2 * (kind < 3 ? 4096 - (sin_[256 + (op >> 4)] >> 2) : op)) >> 12, p = (400 * op) >> 12, r = (1500 * op) >> 12;
          const int32_t lo = kind == 0 || kind == 3 ? x0 + w - got : kind == 2 ? x0 - (got >> 1) : x0 - w, hi = kind == 1 ? x0 - w + got : kind == 2 ? x0 + (got >> 1) : x0 + w;
          int32_t ta = most(NEAR_, zk - 200 - ((op * 900) >> 12)), tb = zk;  // it widens as it comes: lo - p (zk - t) <= u t <= hi + r (zk - t)
          const int32_t m1 = u - p, k1 = lo - ((p * zk) >> 12), m2 = u + r, k2 = hi + ((r * zk) >> 12);
          if (m1 > 0) ta = most(ta, (k1 * 4096) / m1); else if (m1 < 0) tb = least(tb, (k1 * 4096) / m1); else if (k1 > 0) tb = 0;
          if (m2 > 0) tb = least(tb, (k2 * 4096) / m2); else if (m2 < 0) ta = most(ta, (k2 * 4096) / m2); else if (k2 < 0) tb = 0;
          if (tb > ta) {
            const int32_t la = clip(tall(TALL, tb), a, d), lb = clip(tall(TALL, ta), a, d);
            span(a, la, lit[me + 4]), span(la, lb, sun), span(lb, d, lit[me + 4]);
            return;
          }
        }
        span(a, d, lit[me + 4]);
      };
      if (door.kind[b] < 3) {  // the door that was opened into this room
        const int32_t kd = door.kind[b], wb = door.wide[b], len = kd == 2 ? wb : wb * 2, ang = (open_[b] * 270) >> 12, sine = sin_[ang], cosine = ang <= 256 ? sin_[256 + ang] : -sin_[ang - 256], hz = z_[j] + THICK;
        for (int32_t m = kd & 1; m <= (kd ? 1 : 0); m++) {  // 0 hangs on the left and 1 on the right
          const int32_t hx = c_[j] + door.off[b] + (m ? wb : -wb) - ex, dx = m ? -cosine : cosine, den = dx - ((u * sine) >> 12);
          if (!den) continue;
          const int32_t along = ((((u * hz) >> 12) - hx) * 16384) / den;
          if (along < 0 || along > len) continue;
          const int32_t t = hz + ((sine * along) >> 14);
          if (t < NEAR_ || t >= end) continue;
          const int32_t a = clip(tall(door.top[b], t), y0, y1), d = clip(tall(TALL, t), y0, y1);
          floor_(d, y1), leafed(a, d, along, len, door.top[b], t, me + 2 * TONES, cosine > 9000 ? 1 : m ? 3 : 2);
          y1 = a;
        }
      }
      const int32_t yc = clip(tall(-TALL, end), y0, y1), yf = clip(tall(TALL, end), y0, y1);
      span(y0, yc, lit[me]), floor_(yf, y1), y0 = yc, y1 = yf;
      if (side) { span(y0, y1, lit[me + side]), y0 = y1; break; }
      const int32_t far = zk + THICK, x = (u * zk) >> 12, X = (u * far) >> 12, mid = c_[j + 1] + old_.off[n] - ex, dw = old_.wide[n];
      const bool mine = x >= x0 - w && x < x0 + w && !(hid[n] == 1 && !open_[n]), gone = (hid[n] == 2 || (hid[n] == 1 && !mine)) && x >= mid - dw && x < mid + dw;  // whether this slice looks into the doorway, or at a door that has slammed
      if (!mine && !gone) { span(y0, y1, lit[me + 1]), y0 = y1; break; }
      const int32_t hole = gone ? mid : x0, hw = gone ? dw : w, head = gone ? old_.top[n] : door.top[n], yl = clip(tall(head, zk), y0, y1);
      span(y0, yl, lit[me + 1]), y0 = yl;
      if (!gone && kind == 3 && x - x0 < w - ((op * w * 2) >> 12)) { span(y0, y1, lit[me + TONES + 1]), y0 = y1; break; }
      if (!gone && kind == 4) { const int32_t y = clip(tall(TALL - (((TALL - head) * op) >> 12), zk), y0, y1); span(y0, y, lit[me + TONES + 1]), y0 = y; }
      if (X < hole - hw || X >= hole + hw) {  // the frame is as thick as the wall and has the colours of the next room
        const bool r = X >= hole + hw;
        const int32_t t = most(NEAR_, ((hole + (r ? hw : -hw)) * 4096) / u), a = clip(tall(head, t), y0, y1), d = clip(tall(TALL, t), y0, y1);
        span(y0, a, lit[you + 2]), span(a, d, lit[you + (r ? 3 : 2)]), span(d, y1, lit[you]), y0 = y1;
        break;
      }
      const int32_t a = clip(tall(head, far), y0, y1), d = clip(tall(TALL, far), y0, y1);
      span(y0, a, lit[you + 2]), span(d, y1, lit[you]), y0 = a, y1 = d;
      if (gone) {
        const int32_t own = me + 3 * TONES;
        if (hid[n] == 2 && open_[n] && X >= x0 - w && X < x0 + w) { const int32_t y = clip(tall(door.top[n], far), y0, y1); span(y0, y, lit[own + 1]), y0 = y; }  // the small door in the big one
        else { leafed(y0, y1, old_.kind[n] == 1 ? mid + dw - X : old_.kind[n] ? 0 : X - mid + dw, dw * 2, head, far, own, 1), y0 = y1; }
      }
    }
    span(y0, y1, 0xfffae8);
    if ((i & (SUB - 1)) == SUB - 1) for (int32_t v = 0, x = i >> 2; v < H_; v++) PFCanvas::setPixel(x, v, (uint8_t)(RB[v] >> 22), (uint8_t)(G_[v] >> 6), (uint8_t)(RB[v] >> 6));
  }
  PFCanvas::present();
}
}  // namespace OneDoorCloses
