// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Half Under
// Author:  patternflow-lab
// Lineage: original, pattern round 713; strokes of light, each the lit side of a ring larger than the panel, drawn from how far an LED is inside its edge and how far round it is from the light, with a colour that runs along them; new colours and knobs, 26 December
// Twin:    incoming/pattern-study/patterns/half-under.js (the JavaScript is the source of truth)
//
// The device's copy of Half Under, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs and 21 slow angles. A frame has
// one lean and one drift for all the rings, eight divisions, a table of 129
// roots that says how far an edge is from an LED, and for each ring one of 257
// divisions that says how bright and how broad it is so far round from its light. Each ring on show, two at the
// opening, then goes along every row with two sums and two compares an LED, to
// the far side of it. An LED in the band along its edge takes ten look-ups, some
// fifteen multiplies and no division, and goes between two colours. Where
// two rings meet, each of red, green and blue keeps the brighter one. The table
// of colour, four rows of 256, is made again only while the last knob turns.
// Nothing here is a float but the knobs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HalfUnder {
const char* NAME = "Half Under";
const char* const KNOB_LABELS[4] = {"Width", "Arcs", "Curl", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, ONE = 65536;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t N = 5;  // how many strokes there can be
static const uint32_t GO[3] = {1150000, 3000000, 1590000};  // how far each slow angle of a stroke turns in a tick, 2^32 to a turn: the colour, how it slides along, and how it keeps off the others
static const uint32_t ALL[6] = {2800000, 1690000, 650000, 3100000, 2060000, 900000};  // and those they share: the light along them in two, how they lean, how they drift across and down, and the colour
static const uint8_t OPEN_[3 * N] = {212, 34, 28, 180, 119, 81, 1, 205, 134, 107, 34, 187, 213, 120, 240}, BEGIN_[6] = {112, 66, 230, 24, 200, 215};  // where each one opens, 256 to a turn
constexpr int32_t RX = 48, RY = 66;  // a ring from its middle to its edge, across and along, LEDs
constexpr int32_t LEAN = 3129, NOD = 3650;  // how far the rings lean, 65536 to a turn, and how far that goes to and fro
static const int32_t SIDE[N] = {9388, 41722, 41722, 9388, 9388};  // which way each one faces, the same: towards the panel
static const int32_t AWAY[N] = {-1, 1, 1, -1, -1};  // and on which side of the panel its middle is
static const int32_t HUE[N] = {609, 159, 270, 490, 310};  // where the colour of each is on its way from teal to coral, 768 to all of it, and the first two always keep a third of it apart
constexpr int32_t SWING = 7700, SWAY = 3129;  // how far the light goes to and fro along it, in each of its two angles, and it is in the middle of one while it is at the end of the next
static const int32_t CURL[5] = {900, 460, 256, 150, 86};  // by the third knob, five stops: how large the rings are, 256ths
static const int32_t HOME[5][N][2] = {  // and where the middle of each one is, LEDs
  {{-100, -86}, {160, 208}, {176, 218}, {-113, -95}, {-126, -104}},
  {{-32, -20}, {96, 144}, {110, 153}, {-45, -29}, {-58, -38}},
  {{4, 14}, {62, 112}, {75, 121}, {-9, 5}, {-22, -4}},
  {{13, 32}, {49, 97}, {62, 62}, {0, 72}, {-8, 14}},
  {{22, 34}, {41, 94}, {46, 22}, {15, 74}, {48, 58}},
};
static const int32_t CLOSED[5] = {0, 0, 0, 100, 330};  // and the light that goes all the way round it, 1024 to all of it
static const int32_t SLIM[5] = {300, 280, 256, 200, 150};  // and how broad a stroke is beside the open one, 256ths
static const int32_t TURN[5] = {0, 0, 0, 500000, 1300000};  // and how fast the light goes round, 2^32 to a turn in a tick
static const int32_t WIDE[5] = {170, 560, 1440, 2150, 3300};  // by the first knob, five stops: how broad a stroke is, 64ths of an LED
static const int32_t GLOW[5] = {440, 300, 256, 240, 206};  // and how bright, 256ths
static const int32_t ROOM[5] = {300, 256, 196, 150, 118};  // by the second knob, one to five strokes: how broad they are, 256ths, and how large when they are rings
static const int32_t ROUND[5] = {0, 0, 0, 256, 256};  // by the third knob again: how far the colour goes round and comes back, and not on past the far side
static const int32_t LONE[2] = {15, 10};  // and how far one by itself moves in, LEDs
static const uint32_t TINTS[9][4][6] = {  // by the last knob, nine stops: from one end of a stroke to the other in four steps, and in each from the dark to the light
  {{0x000000, 0x073a3a, 0x14705c, 0x23a47c, 0x3fcf96, 0x8ae8b8}, {0x000000, 0x07284a, 0x145c8c, 0x2399b4, 0x3fcac0, 0x8ae6d2}, {0x000000, 0x0c2050, 0x1c4a98, 0x2f7cc8, 0x4aa4dc, 0x86c8ec}, {0x000000, 0x1a1460, 0x33339e, 0x4a55c6, 0x5f7edc, 0x86aeea}},
  {{0x000000, 0x07373e, 0x147771, 0x23a88f, 0x3fcea1, 0x8ae8bf}, {0x000000, 0x0a2250, 0x1b5090, 0x2c85b9, 0x47bcce, 0x89e7e6}, {0x000000, 0x0c1250, 0x1e2d98, 0x334bc2, 0x4f67d6, 0x8692ea}, {0x000000, 0x32115a, 0x61319f, 0x854ccb, 0x945fe0, 0xa984ed}},
  {{0x000000, 0x073342, 0x14747e, 0x23aca4, 0x3fccab, 0x8ae7c5}, {0x000000, 0x0d1c55, 0x234595, 0x3673bd, 0x4ea6d3, 0x88d6e8}, {0x000000, 0x140c51, 0x2e2097, 0x4c36bc, 0x7353d0, 0xae87e7}, {0x000000, 0x470f54, 0x922fa0, 0xcc4fcf, 0xe45fda, 0xf082e4}},
  {{0x000000, 0x072e46, 0x146985, 0x23a7b0, 0x3fcbb6, 0x8ae6cc}, {0x000000, 0x10155a, 0x2b3b9a, 0x4063c2, 0x5791d8, 0x87c2e9}, {0x000000, 0x220c52, 0x4d2296, 0x7739b6, 0xa757ca, 0xde87e4}, {0x000000, 0x4e0c42, 0xa12c7d, 0xd35191, 0xe85e83, 0xf38090}},
  {{0x000000, 0x07284a, 0x145c8c, 0x2399b4, 0x3fcac0, 0x8ae6d2}, {0x000000, 0x1a1460, 0x33339e, 0x4a55c6, 0x5f7edc, 0x86aeea}, {0x000000, 0x300c52, 0x6a2496, 0x9c3cb0, 0xc45ab6, 0xe287b8}, {0x000000, 0x480a26, 0xa22a48, 0xd85a54, 0xec965e, 0xf6c87e}},
  {{0x000000, 0x081148, 0x17288b, 0x294bb7, 0x467bce, 0x8bb6e8}, {0x000000, 0x32115a, 0x5f2e9e, 0x7c47ca, 0x8a5edf, 0x9e84ec}, {0x000000, 0x440d50, 0x95269b, 0xbb3da5, 0xce5897, 0xe7829c}, {0x000000, 0x490c21, 0xa42939, 0xd9644d, 0xec9e5a, 0xf6cd7e}},
  {{0x000000, 0x150945, 0x3b1a89, 0x5d2eba, 0x744dd3, 0xa78beb}, {0x000000, 0x470f54, 0x90299f, 0xc143cd, 0xd85de2, 0xe481ef}, {0x000000, 0x4e0d45, 0x9f287c, 0xc63f7e, 0xd95670, 0xec7f7c}, {0x000000, 0x4a0f1c, 0xa7282a, 0xda6f46, 0xeca655, 0xf6d17f}},
  {{0x000000, 0x280942, 0x6c1c88, 0xb034bd, 0xd454d8, 0xee8ce9}, {0x000000, 0x4e0c42, 0xa0237a, 0xd04095, 0xe55b9f, 0xf27fb2}, {0x000000, 0x4c0e30, 0xa32a57, 0xd13f51, 0xe46753, 0xf19d76}, {0x000000, 0x4b1118, 0xaa3527, 0xdb7d3f, 0xecaf51, 0xf6d680}},
  {{0x000000, 0x3a0a40, 0x861f72, 0xc03a80, 0xdc5c88, 0xf08ca0}, {0x000000, 0x480a26, 0xa01e40, 0xd43c4a, 0xe8685a, 0xf4947c}, {0x000000, 0x4a0e1c, 0xa82c30, 0xdc6440, 0xee9a50, 0xf6c070}, {0x000000, 0x4c1414, 0xac4426, 0xdc8c38, 0xecb84c, 0xf6da80}},
};
static const int32_t STOPS[6] = {0, 31, 87, 148, 204, 255};  // how much light each of those is at

float widthK = 0.0f, arcsK = 2.0f, curlK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static int32_t SIN[1025], REACH[129];  // the sine, and how far it is to the edge from an LED by which way it is from the middle, 64ths of an LED
static uint16_t NIGH[1200];  // one over how far out an LED is
static int16_t DIST[1200], LIT[1025], ALONG[1025], FADE[257], HEART[80];
static uint32_t C[4][256];  // what the last knob makes of the colours, from one end of a stroke to the other
static uint32_t ph[3 * N], all_[6];
static int32_t k_[4], want[4], acc, left_, run_, turn_, last_;
static bool fresh = true;
struct Stroke {
  int32_t on, u, v, c, s, hue;
  uint16_t S[257], T[257];  // how bright it is so far round from its light, and one over how broad it is there
};
static Stroke A[N];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline uint32_t umax(uint32_t a, uint32_t b) { return a > b ? a : b; }
static inline int32_t mul(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 16); }
static inline int32_t m24(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 24); }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + mul(b - a, t); }
static int32_t root(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  for (; b; b >>= 2) {
    if (v >= r + b) v -= r + b, r = (r >> 1) + b;
    else r >>= 1;
  }
  return (int32_t)r;
}
// two colours, t in 256ths
static inline uint32_t blend(uint32_t a, uint32_t b, uint32_t t) {
  return ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >> 8) & 0xff00);
}
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t slow(int32_t i) { return sin16((int32_t)(ph[i] >> 16)); }
static inline int32_t all(int32_t i) { return sin16((int32_t)(all_[i] >> 16)); }

void setup() {
  for (int32_t i = 0; i <= 256; i++) {  // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
    const int32_t x = (int32_t)(((int64_t)105414357 * i) >> 10);
    int32_t t = x, v = x;
    for (int32_t n = 2; n < 14; n += 2) t = -(m24(m24(t, x), x) / (n * (n + 1))), v += t;
    v = (v + 128) >> 8;
    SIN[i] = SIN[512 - i] = v;
    SIN[512 + i] = SIN[1024 - i] = -v;
  }
  SIN[1024] = SIN[512] = 0;
  for (int32_t i = 0; i < 1200; i++) DIST[i] = (int16_t)root((uint32_t)(4 * i + 2) * 4096u), NIGH[i] = (uint16_t)imin(65535, 16777216 / DIST[i]);  // from how far out an LED is, squared, 4096 to the edge, and one over that
  for (int32_t i = 0, a = 32768; i <= 1024; i++) {
    while (a > 0 && sin16(a + 16384) < (i - 512) * 128) a -= 16;
    LIT[i] = (int16_t)((i * root((uint32_t)i * 1024u)) >> 10), ALONG[i] = (int16_t)((a * 840) >> 16);  // how bright a ring is this far round from its light, 1024 at it, and how far the colour has gone by there
  }
  for (int32_t i = 0; i <= 256; i++) FADE[i] = (int16_t)(((256 - i) * root((uint32_t)(256 - i) * 256u)) >> 8);  // across a stroke, from its edge inwards
  for (int32_t i = 0; i < 80; i++) HEART[i] = (int16_t)(i >= 45 ? 256 : i * i * (135 - 2 * i) * 256 / 91125);  // and out softly before the middle of the ring, so a broad one has no corner there
  acc = left_ = run_ = turn_ = 0;
  last_ = -1000000000;
  fresh = true;
}

static void dye() {  // only while the last knob turns
  last_ = k_[3];
  const int32_t to = clip((k_[3] + ONE) * 4, 0, 8 * ONE - 1), n = to >> 16;
  const uint32_t t = (uint32_t)(to & 65535) >> 8;
  for (int32_t side = 0; side < 4; side++) {
    const uint32_t *a = TINTS[n][side], *b = TINTS[n + 1][side];
    for (int32_t i = 0, j = 0; i < 256; i++) {
      if (i > STOPS[j + 1]) j++;
      C[side][i] = blend(blend(a[j], b[j], t), blend(a[j + 1], b[j + 1], t), (uint32_t)(((i - STOPS[j]) * 256) / (STOPS[j + 1] - STOPS[j])));
    }
  }
}
static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 2;
  for (int32_t i = 0; i < 3 * N; i++) ph[i] += GO[i % 3] + (uint32_t)(i / 3) * 23000u;  // each stroke has a pace of its own
  for (int32_t i = 0; i < 6; i++) all_[i] += ALL[i];
  // the light goes round only while they are small rings, and finds its way back when they open
  const int32_t at = clip((k_[2] + ONE) * 2, 0, 4 * ONE - 1), stop = at >> 16, pace = mix(TURN[stop], TURN[stop + 1], at & 65535) >> 16;
  turn_ = (turn_ + pace) & 65535;
  if (pace < 8) turn_ = (turn_ - ((int32_t)(int16_t)turn_ >> 6)) & 65535;
  if (left_ > 0) {
    run_ += ((left_ >> 5) - run_) >> 4;
    left_ = imax(0, left_ - run_);
  } else {
    run_ = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &widthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &arcsK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &curlK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, -1.0f, 1.0f, 2.0f / 48.0f);
  const float kv[4] = {widthK, arcsK, curlK, tintK};
  for (int32_t i = 0; i < 4; i++) want[i] = clip(PFMath::ifloor(kv[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1280 : 256) * 256;
  if (fresh) {
    for (int32_t i = 0; i < 3 * N; i++) ph[i] = ((uint32_t)OPEN_[i] << 24) + (esp_random() >> 6);
    for (int32_t i = 0; i < 6; i++) all_[i] = ((uint32_t)BEGIN_[i] << 24) + (esp_random() >> 6);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    fresh = false;
  }
  if (input.btnPressed[0]) left_ = imin(131072, left_ + ONE);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (last_ != k_[3]) dye();
  const int32_t a1 = clip((k_[0] + ONE) * 2, 0, 4 * ONE - 1), s1 = a1 >> 16, p1 = a1 & 65535, s2 = imin(3, (k_[1] >> 16) - 1), p2 = k_[1] - (s2 + 1) * ONE, a3 = clip((k_[2] + ONE) * 2, 0, 4 * ONE - 1), s3 = a3 >> 16, p3 = a3 & 65535;
  const int32_t many = k_[1] >> 8, lone = s2 ? 0 : ONE - p2, room = mix(ROOM[s2], ROOM[s2 + 1], p2), around = mix(ROUND[s3], ROUND[s3 + 1], p3), size = (mix(CURL[s3], CURL[s3 + 1], p3) * (65536 - around * (256 - imin(256, room)))) >> 16, rx = RX * size, ry = RY * size, closed = mix(CLOSED[s3], CLOSED[s3 + 1], p3);
  const int32_t wide = (((mix(WIDE[s1], WIDE[s1 + 1], p1) * room) >> 8) * mix(SLIM[s3], SLIM[s3 + 1], p3)) >> 8, glow = mix(GLOW[s1], GLOW[s1 + 1], p1);
  // they lean and drift all together, as one sheet, so they never cross. Small rings do it less, and stay on the panel.
  const int32_t calm = 256 - ((around * 176) >> 8), nod = (mul(all(2), NOD) * calm) >> 8, c = sin16(LEAN + nod + 16384), z = sin16(LEAN + nod), cn = sin16(nod + 16384), zn = sin16(nod);
  const int32_t ux = (c * 4096) / rx, uy = (z * 4096) / rx, vx = -((z * 4096) / ry), vy = (c * 4096) / ry;  // what a step across and a step down is on a ring, 2^20 to its edge
  const int32_t goX = 32 * ONE + ((all(3) * calm) >> 8) * 8, goY = 64 * ONE + ((all(4) * calm) >> 8) * 14;
  const int32_t shift = mul(all(5), 80);
  for (int32_t i = 0; i < N; i++) {
    Stroke& q = A[i];
    const int32_t g = i * 3, show = clip(many - i * 256, 0, 256);
    q.on = show;
    if (!show) continue;
    const int32_t off = (AWAY[i] * (ONE + slow(g + 2)) * 3) >> 1, slide = slow(g + 1) * 5;
    const int32_t hx = mix((HOME[s3][i][0] - 32) * ONE, (HOME[s3 + 1][i][0] - 32) * ONE, p3) + ((off * 213 - slide * 141) >> 8), hy = mix((HOME[s3][i][1] - 64) * ONE, (HOME[s3 + 1][i][1] - 64) * ONE, p3) + ((off * 141 + slide * 213) >> 8);
    const int32_t lx = hx + (i ? 0 : lone * LONE[0]), ly = hy + (i ? 0 : lone * LONE[1]), x = goX + mul(lx, cn) - mul(ly, zn), y = goY + mul(lx, zn) + mul(ly, cn);
    q.u = -(int32_t)(((int64_t)(x >> 8) * ux + (int64_t)(y >> 8) * uy) >> 8), q.v = -(int32_t)(((int64_t)(x >> 8) * vx + (int64_t)(y >> 8) * vy) >> 8);
    const int32_t th = SIDE[i] + mul(sin16((int32_t)(all_[0] >> 16) + i * 16384), SWING) + mul(sin16((int32_t)(all_[1] >> 16) + i * 16384), SWAY) + turn_ - left_;
    q.c = sin16(th + 16384) >> 4, q.s = sin16(th) >> 4, q.hue = HUE[i] + mul(slow(g), 90) + shift;
    const int32_t dark = 40 + (((256 - show) * 1300) >> 8), gain = 1048576 / imax(64, 1024 - dark), power = (imin(256, show * 4) * glow) >> 8;  // half a stroke is lit half as far along
    for (int32_t j = 0; j <= 256; j++) {
      const int32_t l = LIT[j * 4], lit = l <= dark ? 0 : imin(1024, ((l - dark) * gain) >> 10), sharp = closed + ((lit * (1024 - closed)) >> 10);
      q.S[j] = (uint16_t)((sharp * power) >> 8), q.T[j] = (uint16_t)(1048576 / imax(17, (wide * (300 + ((((sharp * sharp) >> 10) * 724) >> 10))) >> 10));
    }
  }
  const int32_t ea = 16777216 / (rx >> 2), eb = 16777216 / (ry >> 2);
  for (int32_t i = 0; i <= 128; i++) REACH[i] = 16777216 / imax(1, root((uint32_t)(((int64_t)ea * ea * i + (int64_t)eb * eb * (128 - i)) / 128)));
  // only a band along the edge is ever lit, and these are its two sides, 2^22 to the edge
  const int32_t near1 = 4096 - (wide * 4096) / (rx >> 2) - 8, near2 = imin(4380, 4104 + (47 * 4096) / (rx >> 2)), least = near1 > 200 ? (near1 * near1) >> 2 : 10000, most = (near2 * near2) >> 2;
  const int32_t more = (int32_t)(((int64_t)ux * ux + (int64_t)vx * vx) >> 17);
  uint32_t R[W_];
  for (int32_t y = 0; y < H_; y++) {
    memset(R, 0, sizeof(R));
    for (int32_t n = 0; n < N; n++) {
      const Stroke& q = A[n];
      if (!q.on) continue;
      const int32_t u = q.u + y * uy, v = q.v + y * vy, qc = q.c, qs = q.s, mid = q.hue;
      int32_t e = (int32_t)(((int64_t)u * u + (int64_t)v * v) >> 18), de = (int32_t)((2 * ((int64_t)u * ux + (int64_t)v * vx) + (int64_t)ux * ux + (int64_t)vx * vx) >> 18);  // how far out an LED is, squared, and it goes up by two sums from one to the next
      for (int32_t x = 0; x < W_; x++, e += de, de += more) {
        if (e >= most) {
          if (de > 0) break;  // past it, and going away
          continue;
        }
        if (e < least) continue;
        const int32_t i = e >> 12, d = DIST[i], nigh = NIGH[i], a = (u + x * ux) >> 8, b = (v + x * vx) >> 8;
        const int32_t near = clip((((a * qc + b * qs) >> 12) * nigh) >> 12, -4096, 4096), at = (near + 4096) >> 3;
        const int32_t sharp = q.S[at >> 2];
        if (!sharp) continue;
        const int32_t l = (a * nigh) >> 12, px = ((4096 - d) * REACH[imin(128, (l * l) >> 17)]) >> 12;
        const int32_t over = (px * q.T[at >> 2]) >> 12;
        if (over >= 256 || px < -44) continue;
        int32_t tone = sharp * (d < 2880 ? (FADE[over] * HEART[d >> 6]) >> 8 : FADE[imax(0, over)]);
        tone = px < 45 ? ((tone >> 8) * (((px * 183) >> 6) + 128)) >> 10 : tone >> 10;
        if (tone > 255) tone = 255;
        if (!tone) continue;
        const int32_t side = b * qc - a * qs, on = side < 0 ? -ALONG[at] : ALONG[at], hue = clip(mid + (around ? on + (((((side >> 12) * nigh) >> 17) - on) * around >> 8) : on), 0, 767), f = hue >> 8;
        const uint32_t w = blend(C[f][tone], C[imin(3, f + 1)][tone], (uint32_t)hue & 255);
        const uint32_t o = R[x];
        if (o)
          R[x] = umax(o & 0xff0000, w & 0xff0000) | umax(o & 0xff00, w & 0xff00) | umax(o & 0xff, w & 0xff);
        else
          R[x] = w;
      }
    }
    for (int32_t x = 0; x < W_; x++)
      if (R[x]) PFCanvas::setPixel(x, y, (uint8_t)(R[x] >> 16), (uint8_t)(R[x] >> 8), (uint8_t)R[x]);
  }
  PFCanvas::present();
}
}  // namespace HalfUnder
