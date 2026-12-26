// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Go with the Flow
// Author:  patternflow-lab
// Lineage: original, pattern round 722; a bell that is brightest where it is seen edge on, and arms that repeat its beat later the further down they are
// Twin:    incoming/pattern-study/patterns/go-with-the-flow.js (the JavaScript is the source of truth)
//
// The device's copy of Go with the Flow, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Only the LEDs a jellyfish covers are touched. An arm asks once
// every 4 rows where its middle is and how wide it is, and fills between. The
// bell is the dear part: an LED of it turns with the lean, then asks tables for
// the outline, the ribs, the hem and the glow inside, so nothing is divided
// and no root is taken for an LED, and a row starts and ends where the leaning
// dome does. The beat and the way it swam are worked out
// once a jellyfish for each of those places, because every strand repeats them. Nothing here is a float but the knobs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace GoWithTheFlow {
const char* NAME = "Go with the Flow";
const char* const KNOB_LABELS[4] = {"Current", "Company", "Trail", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, LAST = 120, NODES = 64;  // microseconds, 60 ticks a second; ticks a fright lasts; places along an arm, one every 4 LEDs
constexpr uint32_t GO[6] = {9684000u, 1840000u, 1259000u, 4067000u, 8716000u, 4842000u}, FROM[6] = {0u, 0u, 0u, 0u, 0u, 0u};  // slow clocks, 4294967296ths of a turn in a tick: the beat, how far across they are, how they lean, how the arms curl, how the arms turn edge on, and how the threads curl
constexpr int32_t SIZE[5] = {3456, 2560, 1664, 1984, 1408}, BRIGHT[5] = {270, 224, 176, 216, 190};  // half the width of each of five bells, 128ths of an LED, and how brightly it is lit, 256ths
constexpr uint32_t CLIMB[5] = {742000u, 742000u, 742000u, 627000u, 519000u}, AT[5] = {1638334464u, 444006400u, 2801664000u, 1247477760u, 862453760u};  // how fast each climbs, 4294967296ths of its way in a tick, and where on it each starts
constexpr int32_t ACROSS[5] = {-8, 12, 21, 20, -21}, SEED[5] = {9001, 30011, 51007, 17011, 40009};  // where it climbs, LEDs from the middle, and what sets it apart from the others
constexpr int32_t SIDE[3] = {128, -128, 32};  // which side of the middle it climbs on, one time after another
constexpr uint32_t PAIR[7][2][5] = {  // what a level of light looks like going up, the bells and then the arms, for seven places of the last knob
  {{0x000000, 0x162953, 0x267797, 0x4cc2bd, 0xa4eadc}, {0x000000, 0x1b1436, 0x483e7f, 0x8b7fbf, 0xd6ccee}},
  {{0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff}, {0x000000, 0x0a1c46, 0x1c5398, 0x3ea0c8, 0xb6eae8}},
  {{0x000000, 0x12365e, 0x256faf, 0x4daad6, 0x9fdaeb}, {0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1}},
  {{0x000000, 0x1b1436, 0x483e7f, 0x8b7fbf, 0xd6ccee}, {0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc}},
  {{0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1}, {0x000000, 0x33180c, 0x8c542a, 0xd6a45d, 0xf5e4ba}},
  {{0x000000, 0x45141f, 0xa9552d, 0xe0a65c, 0xf1d9a2}, {0x000000, 0x3a0f34, 0x852c63, 0xbe567b, 0xe097a6}},
  {{0x000000, 0x430b18, 0x9a2337, 0xcd5c4d, 0xe0a174}, {0x000000, 0x45141f, 0xa9552d, 0xe0a65c, 0xf1d9a2}},
};

float currentK = 0.0f, companyK = 2.0f, trailK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static uint8_t *bell = nullptr, *arms = nullptr;
static int32_t ROUND[257], WIDER[257], HEM[257], RIB[257], FADE[256], CORE[161], EDGE[1024], BAND[363], beat[NODES], path_[NODES];
static uint32_t one[256], two[256];
static int16_t SIN[1025];
static int32_t k_[4], want[4], acc = 0, hue = -1000, ring = 999, lap[5];
static uint32_t ph[6], up[5];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t ease(int32_t u) { return (u * u * (768 - 2 * u)) >> 16; }  // 0 to 256, slow at both ends
static inline int32_t over(int32_t v, int32_t a, int32_t b) { return ease(v <= a ? 0 : imin(256, ((v - a) * 256) / (b - a))); }  // how far v is from a to b, eased
static inline int32_t three(int32_t a, int32_t b, int32_t c, int32_t k) { return k < 0 ? mix(b, a, -k) : mix(b, c, k); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 4096; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}
static inline int32_t times(int32_t a, int32_t b) { return (int32_t)((uint32_t)a * (uint32_t)b); }  // for an angle, which may go round
static inline int32_t shut(int32_t b) { return (16384 - sin14(b - ((sin14(b) * 7301) >> 14) + 16384)) >> 7; }  // how far a bell is closed at a place in its beat, 0 to 256: quick to close and slow to open

// The colours of 256 levels of light, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 256; i++) {
    const int32_t n = i >> 6, f = (i & 63) * 4;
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
  if (!bell) bell = (uint8_t*)PFMem::alloc(W_ * H_);
  if (bell && !arms) arms = (uint8_t*)PFMem::alloc(W_ * H_);
  if (!arms) return;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0, e = 65536; i < 256; i++) FADE[i] = e >> 8, e = (int32_t)(((int64_t)e * 63520) >> 16);  // 256 halved again and again, 32 steps to every 2.718th part
  for (int32_t i = 0, a = 0; i < 257; i++) {  // by how far out on the bell a place is, 256ths: the outline, one over it, the hem with its lobes, and the ribs
    while (a < 16384 && sin14(a) < i * 64) a += 16;  // the angle round the bell, 65536ths of a turn
    const int32_t r = root(65536 - i * i), c = 128 + (sin14(a * 10 + 16384) >> 7);
    ROUND[i] = r, WIDER[i] = imin(65535, 65536 / imax(1, r)), HEM[i] = (r * (256 + ((sin14(a * 12 + 16384) * 26) >> 14))) >> 8, RIB[i] = (c * c * c) >> 16;
  }
  for (int32_t i = 0; i < 161; i++) CORE[i] = ((256 - over(root(i * 512), 26, 269)) * 159) >> 8;  // the glow in the middle, by the square of the distance
  for (int32_t i = -512; i < 512; i++) EDGE[i & 1023] = ((256 - over(iabs(i), 90, 294)) * (184 + (i >> 2))) >> 8;  // an arm from edge to edge, one brighter than the other
  for (int32_t i = 0; i < 363; i++) BAND[i] = FADE[imin(255, (i * i) >> 9)];  // a soft band by how far off it is
  first = true, acc = 0, hue = -1000, ring = 999;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 6; i++) ph[i] += GO[i];
  for (int32_t i = 0; i < 5; i++) {
    const uint32_t was = up[i];
    up[i] += CLIMB[i];
    if (up[i] < was) lap[i] = (lap[i] + 1) % 3;  // out at the top, in again from below
  }
  if (ring < 999) ring++;
}

void update(float dt, const InputFrame& input) {
  if (!arms) return;
  static float* const knob[4] = {&currentK, &companyK, &trailK, &hueK};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = i == 1 ? 0.0f : -1.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 6; i++) ph[i] = FROM[i] + (esp_random() >> 5);  // near the pose it opens best in, never quite the same
    for (int32_t i = 0; i < 5; i++) up[i] = AT[i], lap[i] = 0;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) ring = 0;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// One jellyfish: its arms and threads, and then its bell over them.
static void jellyfish(int32_t j, int32_t bright) {
  const int32_t S = SIZE[j], inv = (16777216 / S);
  const int32_t age = ring, scare = age < LAST ? (age < 10 ? age * 25 : 256 - over(age, 24, LAST)) : 0;  // how frightened it is, 256ths
  const int32_t now = ((int32_t)(ph[0] >> 16) + SEED[j] * 3), pul = imax(shut(now), scare), reach = (S * three(230, 930, 1640, k_[2])) >> 8, f = (int32_t)(up[j] >> 16);
  const int32_t lean = ((sin14(((int32_t)(ph[2] >> 16) + SEED[j] * 7)) * 3129) >> 14) + ((k_[0] * 5200) >> 8), si = sin14(lean), co = sin14(lean + 16384), away = ((si * 205) >> 8) + k_[0] * 26;  // and how far the arms are swept to one side for every LED down
  const int32_t way = 16384 + ((S * 1331) >> 8), cy = 16384 + ((S * 307) >> 8) - (int32_t)(((uint32_t)f * (uint32_t)way) >> 16) - ((((S * 26) >> 8) * sin14(now - 12500)) >> 14) - ((S * scare) >> 9);  // it climbs, and a little more with every beat
  if (f > 60000) bright = (bright * (65535 - f)) >> 13;
  const int32_t sway = ((int32_t)(ph[1] >> 16) + SEED[j] * 5), wander = (S * 77) >> 8, cx = 4096 + ACROSS[j] * SIDE[lap[j]] + ((wander * sin14(sway)) >> 14) + ((k_[0] * 700) >> 8);
  const int32_t R = (S * (266 - ((pul * 61) >> 8))) >> 8, D = (S * (205 + ((pul * 67) >> 8))) >> 8, hem = (S * (51 + ((pul * 26) >> 8))) >> 8;  // half the bell's width, its height, and how far its near edge hangs down
  const int32_t iR = (16777216 / R), iD = (16777216 / D), iE = (16777216 / (154 + ((S * 44) >> 8))), iL = (2097152 * 7 / S), iG = (4194304 * 14 / S), iB = (4194304 * 26 / S), lip = (S * 36) >> 8, rear = (hem * 205) >> 8, low = ((hem * 282) >> 8) + 128, tall = -D - 128, soft = 154 + ((S * 44) >> 8), middle = (D * 102) >> 8, deep = (D * 106) >> 8, broad = (S * 103) >> 8, slim = (S * 55) >> 8, inner = imin(248, ((166 + ((pul * 90) >> 8)) * bright) >> 8);
  const int32_t full = three(30, 52, 78, k_[2]), wave = (6141440 / S), here = (wander * sin14(sway)) >> 14, high = imax(0, (-cy - S) >> 9);
  for (int32_t n = high; n < NODES && n * 512 < 16896 + S - cy; n++) {  // the beat and the way it swam, later the further down, asked every 4 LEDs
    const int32_t d = n * wave;
    beat[n] = imax(shut(now - d), scare), path_[n] = cx - here + ((wander * sin14(sway - ((d * 49) >> 8))) >> 14) - ((n * away) >> 5);
  }
  const auto glow = [age](int32_t d) -> int32_t {   // the light a fright sends down the arms
    if (age >= LAST) return 0;
    const int32_t g = iabs(d - age * 200) >> 3;
    return g < 256 ? (FADE[imin(255, (g * g) >> 9)] * (LAST - age)) >> 6 : 0;
  };
  for (int32_t i = 0; i < 4; i++) {  // the arms
    const int32_t L = (reach * (205 + ((SEED[j] * (i + 3)) & 63))) >> 8, iS = (16777216 / L), base = ((R * (i * 2 - 3)) * 40) >> 8, from = cy + ((base * si) >> 14), turn = ((int32_t)(ph[4] >> 16) + SEED[j] * 11) - i * 23989, curl = ((int32_t)(ph[3] >> 16) + SEED[j] * 9) - i * 19817, side = i & 1 ? 128 : -128;
    int32_t c0 = 0, w0 = 0, i0 = 0, l0 = 0;
    for (int32_t n = imax(0, -from >> 9), was = 0; n < NODES; n++, was = 1) {
      const int32_t d = n * 512, t = imin(256, (d * iS) >> 16), a = n * inv;  // how far down, in 256ths of the way and in 32768ths of half a bell
      const int32_t w = 90 + ((((S * (full - ((t * (full - 9)) >> 8))) >> 8) * (192 + ((sin14((times(a, 54238) >> 15) - turn) * 115) >> 14))) >> 8), iW = (65536 / w);  // half its width, which turns edge on and back
      const int32_t c = path_[n] + ((((base * (256 - ((beat[n] * 77) >> 8))) >> 8) * (256 - ((t * 90) >> 8))) >> 8) + ((((S * (26 + ((t * 87) >> 8))) >> 8) * sin14((times(a, 16166) >> 15) - curl)) >> 14);
      int32_t l = (((bright * 190) >> 8) * (256 - t) * imin(256, 85 + t * 11)) >> 16;
      l = imin(248, l + ((l * glow(d)) >> 8));
      if (was) for (int32_t y = imax(0, (from + d - 385) >> 7), last = imin(H_ - 1, (from + d - 1) >> 7); y <= last; y++) {
        const int32_t f = y * 128 - from - d + 512, mid = c0 + (((c - c0) * f) >> 9), half = ((w0 + (((w - w0) * f) >> 9)) * 294) >> 8, thin = i0 + (((iW - i0) * f) >> 9), light = l0 + (((l - l0) * f) >> 9);
        const int32_t x0 = imax(0, (mid - half + 127) >> 7), end = imin(W_ - 1, (mid + half) >> 7), go = side * thin;
        for (int32_t x = x0, p = y * W_ + x0, m = ((x0 * 128 - mid) >> 1) * (go >> 6); x <= end; x++, p++, m += go) arms[p] = (uint8_t)(arms[p] + (((255 - arms[p]) * ((light * EDGE[(m >> 8) & 1023]) >> 8)) >> 8));  // light on light, never past full
      }
      if (t > 250 || from + d > 16384) break;
      c0 = c, w0 = w, i0 = iW, l0 = l;
    }
  }
  for (int32_t i = 0; i < 4; i++) {  // the threads round the hem
    const int32_t L = (reach * (269 + ((SEED[j] * (i + 7)) & 63))) >> 8, iS = (16777216 / L), base = (S * sin14((i * 2 - 3) * 4096)) >> 14, from = cy + ((base * si) >> 14), curl = ((int32_t)(ph[5] >> 16) + SEED[j] * 13) - i * 22946;
    int32_t c0 = 0, l0 = 0;
    for (int32_t n = imax(0, -from >> 9), was = 0; n < NODES; n++, was = 1) {
      const int32_t d = n * 512, t = imin(256, (d * iS) >> 16);
      const int32_t c = path_[n] + ((((base * (256 - ((beat[n] * 61) >> 8))) >> 8) * (256 - ((t * 56) >> 8))) >> 8) + ((((S * t) >> 10) * sin14(((t * 62584) >> 8) - curl)) >> 14);
      int32_t l = (bright * 102 * (256 - t)) >> 16;
      l = imin(200, l + ((l * glow(d)) >> 8));
      if (was) for (int32_t y = imax(0, (from + d - 385) >> 7), last = imin(H_ - 1, (from + d - 1) >> 7); y <= last; y++) {
        const int32_t f = y * 128 - from - d + 512, mid = c0 + (((c - c0) * f) >> 9), light = l0 + (((l - l0) * f) >> 9);
        for (int32_t x = imax(0, (mid - 32) >> 7), end = imin(W_ - 1, (mid + 160) >> 7); x <= end; x++) { const int32_t m = imax(0, 160 - iabs(x * 128 - mid)), p = y * W_ + x; bell[p] = (uint8_t)(bell[p] + (((255 - bell[p]) * ((light * m) >> 7)) >> 8)); }
      }
      if (t > 250 || from + d > 16384) break;
      c0 = c, l0 = l;
    }
  }
  const int32_t ac = (D * co) >> 14, as = (R * iabs(si)) >> 14, tip = root(ac * ac + as * as), reachX = ((R * D) / tip) + 256, slope = ((((co * si) >> 14) * ((R * R - D * D) >> 8)) / ((tip * tip) >> 8)) | 0, iT = (16777216 / (tip + 160));  // the dome as an ellipse that leans: how high it goes, how wide, and which way its middle runs
  const int32_t least = (cx - ((R * 290) >> 8)) >> 7, most = (cx + ((R * 290) >> 8)) >> 7;
  for (int32_t y = imax(0, (cy - tip - 128) >> 7), end = imin(H_ - 1, (cy + as + low + 127) >> 7); y <= end; y++) {
    const int32_t dy = y * 128 - cy;
    int32_t x0 = least, x1 = most;
    if (dy < -as - 128) { const int32_t m = cx + ((dy * slope) >> 14), w = (reachX * ROUND[imin(256, (-dy * iT) >> 16)]) >> 8; x0 = imax(x0, (m - w) >> 7), x1 = imin(x1, (m + w + 127) >> 7); }
    x0 = imax(0, x0), x1 = imin(W_ - 1, x1);
    for (int32_t x = x0, along = (x0 * 128 - cx) * co + dy * si, fall = dy * co - (x0 * 128 - cx) * si; x <= x1; x++, along += co * 128, fall -= si * 128) {
      const int32_t v = fall >> 14;  // down from the hem line
      if (v > low || v < tall) continue;
      const int32_t u = iabs(along >> 14), q = (u * iR) >> 16;  // out from the axis
      if (q > 286) continue;
      const int32_t c = imin(256, q), r = ROUND[c], up = v + ((D * r) >> 8), down = ((hem * HEM[c]) >> 8) - v;
      if (up < -128 || down < -128) continue;
      const int32_t h = v < 0 ? imin(256, (-v * iD) >> 16) : 0, within = imin(up, ((R * ROUND[h]) >> 8) - u + 128);
      if (within < -128) continue;
      int32_t e = down + 154 < soft ? ease(((down + 154) * iE) >> 16) : 256;
      if (within < 320) e = (e * ease(((within + 128) * 146) >> 8)) >> 8;
      int32_t l = 33 + ((FADE[imin(255, (imax(0, within) * iL) >> 16)] * 107) >> 8) + (h >> 3) + ((RIB[imin(256, (c * WIDER[h]) >> 8)] * (256 - h) * 56) >> 16);  // thin all over, thick where it is seen edge on, and ribbed
      const int32_t near = iabs(down - lip), far = iabs(v + ((rear * r) >> 8)), p = y * W_ + x;  // the hem in front and behind
      if (near < broad) l += (BAND[(near * iG) >> 16] * 102) >> 8;
      if (far < slim) l += (BAND[(far * iB) >> 16] * 56) >> 8;
      l = (e * l) >> 8;
      int32_t o = bell[p], z = arms[p];
      if (o | z) { const int32_t thru = 256 - ((e * 150) >> 8); o = (o * thru) >> 8, z = (z * thru) >> 8; }  // it hides some of what is behind it
      bell[p] = (uint8_t)(o + (((255 - o) * imin(248, (l * bright) >> 8)) >> 8));
      if (q < 150 && iabs(v + middle) < deep) {  // the glow inside
        const int32_t a = (q * 492) >> 8, b = (iabs(v + middle) * iD * 11) >> 18, m = (a * a + b * b) >> 9;
        if (m < 161) z += ((255 - z) * ((CORE[m] * inner) >> 8)) >> 8;
      }
      arms[p] = (uint8_t)z;
    }
  }
}

void draw() {
  if (!arms) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t u = imin(1535, (k_[3] + 256) * 3), c = u >> 8;
    ramp(one, PAIR[c][0], PAIR[c + 1][0], u & 255), ramp(two, PAIR[c][1], PAIR[c + 1][1], u & 255);
  }
  memset(bell, 0, W_ * H_), memset(arms, 0, W_ * H_);
  const int32_t many = 256 + k_[1];  // 256ths of a jellyfish
  for (int32_t j = 4; j >= 0; j--) {
    const int32_t there = clip(many - j * 256, 0, 256);
    if (there) jellyfish(j, (BRIGHT[j] * there) >> 8);
  }
  for (int32_t w = 0; w < W_ * H_; w += 4) {  // four LEDs at a time, for most are dark
    uint32_t A, B;
    memcpy(&A, arms + w, 4), memcpy(&B, bell + w, 4);
    if (!(A | B)) continue;
    for (int32_t p = w; p < w + 4; p++) {
      if (!(arms[p] | bell[p])) continue;
      uint32_t c = one[bell[p]];
      const uint32_t z = two[arms[p]];
      if (c && z) {
        const uint32_t r = c >> 16, g = (c >> 8) & 255, b = c & 255, R = z >> 16, G = (z >> 8) & 255, B = z & 255;
        c = ((r + R - ((r * R) >> 8)) << 16) | ((g + G - ((g * G) >> 8)) << 8) | (b + B - ((b * B) >> 8));
      } else {
        c |= z;
      }
      if (c) PFCanvas::setPixel(p & 63, p >> 6, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace GoWithTheFlow
