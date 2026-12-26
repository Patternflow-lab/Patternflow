// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Out of Step
// Author:  patternflow-lab
// Lineage: original, pattern round 721; each skin is a closed net of patches that keep their own light, laid on the panel in threads, so its outline brightens by itself, and the way each patch is turned tells the outside from the inside
// Twin:    incoming/pattern-study/patterns/out-of-step.js (the JavaScript is the source of truth)
//
// The device's copy of Out of Step, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The creature is a net of 855 corners, each two sines and a turn. Its 792
// patches are laid down in threads about an LED apart that run down the body.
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

namespace OutOfStep {
const char* NAME = "Out of Step";
const char* const KNOB_LABELS[4] = {"Lean", "Open", "Length", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, EW = W_ + 4, EH = H_ + 4;  // microseconds, 60 ticks a second; the light is gathered with two LEDs to spare on every side
constexpr int32_t NU = 32, NV = 13, NB = 5, ROW_ = NU + 1, NET = ROW_ * (NV + 1), FULL = 2048;  // each creature is a net of patches: how many round it, how many from its crown to its tips, and how many of those are the bell
constexpr uint32_t GO[14] = {8544762u, 4785067u, 6835810u, 4557206u, 2392533u, 740000u, 1010000u, 7310000u, 5230000u, 6120000u, 4010000u, 2030000u, 860000u, 640000u};  // seven slow waves for each of the two, the beat, the sway, the ripple, the roll, the tilt, and the drift across and up: how fast each turns, 4294967296ths of a turn in a tick
constexpr uint32_t FROM[14] = {2485445000u, 2078766000u, 1128965000u, 752973000u, 1038880000u, 3067950000u, 282981000u, 2596494000u, 1904828000u, 622661000u, 3160363000u, 1220698000u, 3844049000u, 832064000u};  // and where it starts
constexpr int32_t SIZE[2] = {182, 140}, GLOW[2] = {226, 170}, CX[2] = {6528, 11904}, CY[2] = {12160, 24704};  // how large each of the two is and how much light it has, 256ths, and the place it drifts about, 256ths of an LED
constexpr int32_t THREADS = 170;  // how close the threads lie, 256ths of one to an LED
constexpr uint32_t FACE[5][5] = {  // what a level of light looks like on the outside, for five places of the last knob
  {0x000000, 0x0c3a1c, 0x24954c, 0x68d88c, 0xc6f2cc},
  {0x000000, 0x0c3050, 0x1f78a0, 0x5cbccc, 0xc8eeee},
  {0x000000, 0x11185a, 0x2b50ac, 0x5fa1d6, 0xb8dbee},
  {0x000000, 0x34105a, 0x7a2cb4, 0xb868de, 0xe6c4f4},
  {0x000000, 0x50101c, 0xb8303c, 0xe8705c, 0xf8c8a8},
};
constexpr uint32_t LINING[5][5] = {  // and on the inside
  {0x000000, 0x0c3440, 0x1c88a0, 0x5cccd4, 0xc4f0ee},
  {0x000000, 0x3a1450, 0x8a3ca8, 0xc884d0, 0xf0d0ec},
  {0x000000, 0x4a1a30, 0xb04a68, 0xe49a94, 0xf8dcc8},
  {0x000000, 0x541238, 0xc23c70, 0xec84a0, 0xfad4d8},
  {0x000000, 0x50280c, 0xb8662a, 0xeea858, 0xfae0b0},
};

float leanK = 0.0f, openK = 2.0f, lengthK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static uint16_t *face = nullptr, *lining = nullptr;
static uint32_t *one = nullptr, *two = nullptr;
static int32_t *netX = nullptr, *netY = nullptr, *netL = nullptr;
static int16_t SIN[1025], LAMP[257], VEIL[257], LEVEL[FULL];
static int32_t k_[4], want[4], acc = 0, hue = -1000;
static int16_t co[ROW_], si[ROW_], arm[ROW_], len[ROW_], lit[ROW_];
static uint32_t ph[14];
static int32_t PART[65], OVER[512], TAP[32];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t far(int32_t a, int32_t b) {  // how long a side is, near enough
  const int32_t p = a < 0 ? -a : a, q = b < 0 ? -b : b;
  return p > q ? p + ((q * 3) >> 3) : q + ((p * 3) >> 3);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
// The colours of 1024 levels of light, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    uint32_t c = 0;
    int32_t top = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | (uint32_t)v, top = imax(top, v);
    }
    C[i] = top > 12 ? c : 0;  // under what the panel shows
  }
}

void setup() {
  if (!face) face = (uint16_t*)PFMem::alloc(EW * EH * sizeof(uint16_t));
  if (face && !lining) lining = (uint16_t*)PFMem::alloc(EW * EH * sizeof(uint16_t));
  if (lining && !one) one = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (one && !two) two = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (two && !netX) netX = (int32_t*)PFMem::alloc(NET * 3 * sizeof(int32_t));
  if (!netX) return;
  netY = netX + NET, netL = netY + NET;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  uint32_t a = 16777216, b = 16777216;
  for (int32_t i = 0; i < FULL; i++) {  // light saturates the way film does, a quick part and a slow one, 1023rds
    LEVEL[i] = (int16_t)((757ull * (16777216u - a) + 266ull * (16777216u - b)) / 16777216u);
    if (i >= 20) a = (uint32_t)(((uint64_t)a * 65026) / 65536), b = (uint32_t)(((uint64_t)b * 65472) / 65536);
  }
  for (int32_t i = 0; i < 257; i++) {
    LAMP[i] = (int16_t)(52 + ((((i * i) >> 8) * 170 + i * 34) >> 8));  // it is lit from one side: from its shaded side to its lit one, 256ths
    const int32_t u = clip(imax(0, i - 51) * 256 / 90, 0, 256);
    VEIL[i] = (int16_t)(256 - ((u * u * (768 - 2 * u)) >> 16));  // how much of the outside shows through the inside, by the inside's share of the light
  }
  for (int32_t i = 0; i < 65; i++) PART[i] = 65536 / imax(1, i);  // one over a number of threads, 65536ths
  for (int32_t i = 0; i < 512; i++) OVER[i] = 16777216 / (i + 512);  // and one over 512 to 1023, 16777216ths
  for (int32_t i = 0; i < 32; i++) TAP[i] = ((2 * i + 1) * (2 * i + 1)) >> 5;  // how much of a thread falls on the LED beside its own, by how near it runs, 256ths
  for (int32_t i = 0; i < ROW_; i++) {  // round it: where each corner of a ring stands, how much of an arm it is, how long that arm is, and how much light falls on it
    const int32_t h = (i * 65536) / NU, c = (sin14(8 * h + 16384) + 16384) >> 7;
    co[i] = (int16_t)sin14(h + 16384), si[i] = (int16_t)sin14(h), arm[i] = (int16_t)(256 - ((c * c * (768 - 2 * c)) >> 16));
    len[i] = (int16_t)(256 + ((sin14(3 * h + 10430) * 31 + sin14(5 * h) * 20) >> 14)), lit[i] = LAMP[clip(128 + ((sin14(h + 12734) * 141) >> 14), 0, 256)];
  }
  first = true, acc = 0, hue = -1000;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 14; i++) ph[i] += GO[i];
}

void update(float dt, const InputFrame& input) {
  if (!netX) return;
  static float* const knob[4] = {&leanK, &openK, &lengthK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < 14; i++) ph[i] = FROM[i] + (hash(seed + i) >> 5);  // near the pose it opens best in, never quite the same
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline void add(uint16_t& to, int32_t v) { to = (uint16_t)imin(65535, to + v); }
// One thread of it, laid along the way it runs furthest: an LED at a time, each shared with the LEDs on both sides of it.
static void thread(uint16_t* to, int32_t along, int32_t over, int32_t most, int32_t wide, int32_t p, int32_t q, int32_t pl, int32_t p1, int32_t q1, int32_t ql, int32_t light) {
  const int32_t run = p1 - p;
  if (run < 65536) {  // shorter than an LED, so all of it falls in one place, on the four LEDs round it
    const int32_t u = p + (run >> 1), v = (q + q1) >> 1, m = u >> 16, n = v >> 16;
    if (m < 0 || n < 0 || m >= most || n > wide + 1) return;
    uint16_t* const o = to + m * along + n * over;
    const int32_t e = (light * ((pl + ql) >> 1)) >> 8, right = (e >> 4) * ((u >> 12) & 15), left = e - right, f = (v >> 12) & 15, a = (left >> 4) * f, b = (right >> 4) * f;
    add(o[0], left - a), add(o[along], right - b);
    add(o[over], a), add(o[along + over], b);
    return;
  }
  const int32_t reach = run >> 5, s = 22 - __builtin_clz((uint32_t)reach), inv = OVER[(reach >> s) - 512];  // one over its length
  const int32_t e = ((light >> 2) * inv) >> (11 + s);  // the light on one LED of it, 8192ths
  if (e * imax(pl, ql) < 190000) return;  // too dim to see
  const int32_t slope = (((q1 - q) >> 8) * inv) >> (5 + s), dw = ((e >> 3) * (((ql - pl) * inv) >> (7 + s))) >> 3;  // how far it leans, and how the light changes along it
  int32_t m = (p + 32768) >> 16, end = (p1 + 32768) >> 16;
  const int32_t off = m * 65536 - p;
  int32_t v = q - 32768 + (((slope >> 4) * (off >> 4)) >> 8), w = e * pl + (((dw >> 4) * (off >> 8)) >> 4), part = (off + 32768) >> 8;  // how much of the first LED it covers, 256ths
  if (m < 0) v -= slope * m, w -= dw * m, m = 0, part = 256;
  const int32_t last = end > most ? 256 : (p1 - end * 65536 + 32768) >> 8;
  if (end > most) end = most;
  for (uint16_t* o = to + m * along; m <= end; m++, o += along, v += slope, w += dw, part = 256) {
    const int32_t n = v >> 16;
    if ((uint32_t)n > (uint32_t)wide) continue;
    const int32_t c = m == end ? last : part, lit = imax(0, w >> 8), all = c == 256 ? lit : (lit * c) >> 8, f = (v >> 11) & 31, a = (all * TAP[31 - f]) >> 8, b = (all * TAP[f]) >> 8;
    uint16_t* const i = o + n * over;
    add(i[0], a), add(i[over], all - a - b), add(i[over * 2], b);
  }
}

void draw() {
  if (!netX) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t few = imax(0, 512 - k_[1]), many = imax(0, k_[1] - 512) >> 1;  // how far they are folded, and how far opened, 256ths
  const int32_t wide = few ? mix(76, 40, few) : mix(76, 116, many), tall = few ? mix(72, 90, few) : mix(72, 50, many), tips = few ? mix(141, 110, few) : mix(141, 330, many);  // how wide a bell is and how tall, quarters of an LED, and how wide the arms are at their tips, 256ths of that
  const int32_t trail = k_[2] < 0 ? mix(76, 28, -k_[2]) : mix(76, 150, k_[2]), high = k_[2] < 0 ? mix(-36, -12, -k_[2]) : mix(-36, -35, k_[2]);  // how far the arms trail, LEDs, and how high the bell hangs
  const int32_t glow = few ? mix(256, 190, few) : mix(256, 360, many), heart = (18480 * glow) >> 8, limb = ((k_[2] < 0 ? mix(15750, 9000, -k_[2]) : mix(15750, 21000, k_[2])) * glow) >> 8;  // the light of one patch of a bell, and of an arm
  memset(face, 0, EW * EH * sizeof(uint16_t));
  memset(lining, 0, EW * EH * sizeof(uint16_t));
  for (int32_t who = 0; who < 2; who++) {
  const uint32_t* at_ = ph + who * 7;
    const int32_t size = SIZE[who];
  const int32_t tilt = ((sin14((int32_t)(at_[4] >> 16)) * 3300) >> 14) + ((k_[0] * 5000) >> 8), ca = (sin14(tilt + 16384) * size) >> 8, sa = (sin14(tilt) * size) >> 8;  // how far it is tipped over
  const int32_t cx = CX[who] + ((sin14((int32_t)(at_[5] >> 16)) * 1700 - sa * 5200) >> 14), cy = CY[who] + ((sin14((int32_t)(at_[6] >> 16)) * 1500) >> 14), beat = sin14((int32_t)(at_[0] >> 16)), rise = (sin14((int32_t)(at_[0] >> 16) - 12500) * 768) >> 14;  // where it has drifted to, and how far the last beat threw it up, 256ths of an LED

 // The net: a bell that narrows as it beats, and from its rim the arms, which feel the beat later the further down they are.
  for (int32_t j = 0, n = 0; j <= NV; j++) {
    const int32_t q = imin(j, NB), w = (((j - q) * 256) / (NV - NB)), bow = ((q * 17314) / NB), c = sin14(bow + 16384), b = sin14(bow);  // how far down the bell this ring is, and how far down the arms, 256ths
    const int32_t late = sin14((int32_t)(at_[0] >> 16) - ((q * 5215) / NB) - ((w * 22946) >> 8)), ring = ((((b * wide) >> 8) * (256 + ((late * (((q * 36) / NB) - ((w * 18) >> 8))) >> 14))) >> 8) * (256 + (((tips - 256) * w) >> 8)) >> 8;  // how wide it is here, 256ths of an LED
    const int32_t down = high * 256 - ((((c * tall) >> 8) * (256 - ((beat * 28) >> 14))) >> 8) - rise, fall = trail * ((w * (232 + ((w * 24) >> 8))) >> 8), lean = 77 - ((38 * w) >> 8);
    const int32_t fade = w ? 256 - ((w * (200 + ((56 * w) >> 8))) >> 8) : (b * 115) >> 14, rim = j == NB ? 400 : j == NB - 1 ? 310 : 256, gap = w ? (imin(256, w * 3) * 243) >> 8 : ((q * 90) / NB);  // how much light it has, and how dark it is between the arms
    const int32_t roll = (int32_t)(at_[3] >> 16) - ((w * 41720) >> 8), sway = (int32_t)(at_[1] >> 16) - ((w * 31290) >> 8), ripple = (int32_t)(at_[2] >> 16) - ((w * 52150) >> 8);
    for (int32_t i = 0; i < ROW_; i++, n++) {
      const int32_t h = ((i * 131072) / NU), r = ring + ((w * sin14(h + roll) * 7) >> 15), v = down + ((fall * len[i] + ((si[i] * r) >> 14) * lean) >> 8);
      const int32_t u = ((co[i] * r) >> 14) + ((w * (sin14(sway + ((si[i] * 3650) >> 14)) * 22 + sin14(h + ripple) * 5)) >> 15);
      netX[n] = cx + ((u * ca - v * sa) >> 14), netY[n] = cy + ((u * sa + v * ca) >> 14);
      netL[n] = (((lit[i] * (256 - ((gap * arm[i]) >> 8))) >> 8) * ((fade * rim) >> 8)) >> 8;
    }
  }
  // The light: it belongs to the patch and not to the LED, laid down in threads about an LED apart, so where the skin turns edge on it is bright.
  for (int32_t j = 0; j < NV; j++) {
    const int32_t light = ((j < NB ? heart : limb) * GLOW[who]) >> 8;
    for (int32_t i = 0; i < NU; i++) {
      const int32_t p = j * ROW_ + i, q = p + ROW_, x0 = netX[p], x1 = netX[q], x2 = netX[p + 1], x3 = netX[q + 1], y0 = netY[p], y1 = netY[q], y2 = netY[p + 1], y3 = netY[q + 1];
      if (imax(imax(netL[p], netL[q]), imax(netL[p + 1], netL[q + 1])) < 18) continue;  // too dim to see
      if ((x0 < 0 && x1 < 0 && x2 < 0 && x3 < 0) || (y0 < 0 && y1 < 0 && y2 < 0 && y3 < 0)) continue;
      if ((x0 > 17152 && x1 > 17152 && x2 > 17152 && x3 > 17152) || (y0 > 33536 && y1 > 33536 && y2 > 33536 && y3 > 33536)) continue;
      const int32_t ux = (x1 - x0 + x3 - x2) >> 1, uy = (y1 - y0 + y3 - y2) >> 1, reach = imax(64, imax(iabs(ux), iabs(uy)));  // one thread down the patch, and how many LEDs it steps over
      const int32_t apart = imax(iabs(ux * (y2 - y0) - uy * (x2 - x0)), iabs(ux * (y3 - y1) - uy * (x3 - x1))) / reach, broad = imax(far(x2 - x0, y2 - y0), far(x3 - x1, y3 - y1));  // how far it is across all the threads, and how broad the patch is
      const int32_t nv = clip(imax((apart * THREADS) >> 16, (broad * 2) / reach) + 1, 1, 64), part = PART[nv];
      const int32_t each = (light * part) >> 13, ex = (x2 - x0 + x3 - x1) >> 1, ey = (y2 - y0 + y3 - y1) >> 1;
      const int32_t ax = ((x2 - x0) * part) >> 8, ay = ((y2 - y0) * part) >> 8, al = ((netL[p + 1] - netL[p]) * part) >> 8;  // from thread to thread along its upper edge, 65536ths
      const int32_t bx = ((x3 - x1) * part) >> 8, by = ((y3 - y1) * part) >> 8, bl = ((netL[q + 1] - netL[q]) * part) >> 8;  // and along its lower one
      int32_t gx = x0 * 256 + (ax >> 1), gy = y0 * 256 + (ay >> 1), gl = netL[p] * 256 + (al >> 1), hx = x1 * 256 + (bx >> 1), hy = y1 * 256 + (by >> 1), hl = netL[q] * 256 + (bl >> 1);
      for (int32_t r = 0; r < nv; r++, gx += ax, gy += ay, gl += al, hx += bx, hy += by, hl += bl) {
        uint16_t* const to = ((hx - gx) >> 8) * ey - ((hy - gy) >> 8) * ex > 0 ? face : lining;  // whether you see the outside of it or the inside
        if (iabs(hx - gx) >= iabs(hy - gy)) {
          if (gx <= hx) thread(to, 1, EW, W_ + 3, H_ + 1, gx, gy, gl >> 8, hx, hy, hl >> 8, each);
          else thread(to, 1, EW, W_ + 3, H_ + 1, hx, hy, hl >> 8, gx, gy, gl >> 8, each);
        } else if (gy <= hy) thread(to, EW, 1, H_ + 3, W_ + 1, gy, gx, gl >> 8, hy, hx, hl >> 8, each);
        else thread(to, EW, 1, H_ + 3, W_ + 1, hy, hx, hl >> 8, gy, gx, gl >> 8, each);
      }
    }
  }
  }
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t u = imin(1023, (k_[3] + 256) * 2), n = u >> 8;
    ramp(one, FACE[n], FACE[n + 1], u & 255), ramp(two, LINING[n], LINING[n + 1], u & 255);
  }
  for (int32_t v = 0; v < H_; v++) {
    const uint16_t *fa = face + (v + 2) * EW + 2, *li = lining + (v + 2) * EW + 2;
    for (int32_t u = 0; u < W_; u++) {
      if (!(fa[u] | li[u])) continue;
      const int32_t a = LEVEL[fa[u] >> 5], b = LEVEL[li[u] >> 5];
      if (a + b < 24) continue;
      uint32_t c = one[a];
      if (b) {
        const uint32_t q = two[b], h = (uint32_t)VEIL[(b * 256) / (a + b)], rb = (((c & 0xff00ffu) * h) >> 8) & 0xff00ffu, gg = (((c & 0xff00u) * h) >> 8) & 0xff00u;  // the inside lies over the outside
        const uint32_t cr = (q & 0xff0000u) + (rb & 0xff0000u), cg = (q & 0xff00u) + gg, cb = (q & 0xffu) + (rb & 0xffu);
        c = (cr < 0xff0000u ? cr : 0xff0000u) | (cg < 0xff00u ? cg : 0xff00u) | (cb < 0xffu ? cb : 0xffu);
      }
      if (c) PFCanvas::setPixel(u, v, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace OutOfStep
