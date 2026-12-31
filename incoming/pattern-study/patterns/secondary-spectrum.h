// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Secondary Spectrum
// Author:  patternflow-lab
// Lineage: original, pattern round 813, sheet 815. Six thin lamps that tumble
//          in depth, as a lens shows them. From memory
// Twin:    incoming/pattern-study/patterns/secondary-spectrum.js (the JavaScript is the source of truth)
//
// The device's copy of Secondary Spectrum, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. How far an LED is from a lamp and how wide the lamp is there takes a
// root and two divisions, so that is worked out at every fourth LED both ways
// and runs on straight between. Four LEDs that a lamp does not reach are passed
// over at once. The rest take one division each and a few looks in tables.
// All of it is static, 7 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SecondarySpectrum {
const char* NAME = "Secondary Spectrum";
const char* const KNOB_LABELS[4] = {"Focus", "Open", "Slats", "Hoop"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t N = 6, CELL = 4, NX = W / CELL + 1, NY = H / CELL;  // how many lamps, and how far apart the LEDs are at which a lamp is worked out. Between those it runs on straight
constexpr int32_t TUMBLE[2] = {420, 330}, WHEEL[2] = {50, 130};  // how fast a lamp goes end over end, 16384 to a turn a second, at least and how much more at most, and how fast it wheels round in the plane of the panel
constexpr int32_t STEEP = 1640, STEEPEST = 28000;  // how deep a lamp that leans halfway goes, 2048 to as deep as long, and the most
constexpr int32_t PLACE[2] = {8, 48}, DEPTH = 13;  // how far from the left it lies, LEDs, from and over how many, and how far before or behind the middle depth
constexpr int32_t BOW[2] = {500, 900}, ROUND[6] = {20, 44, 26, 36, 58, 22};  // how far a lamp is bent with K4 down, 131072 to one LED round, and how large round it is with K4 up, LEDs
constexpr int32_t FAR = 44, WIDE[3] = {210, 290, 36};  // how far K1 sets the lens to either side, LEDs, and how fast a lamp widens out of focus, 4096 to an LED for each LED: with K2 down, and what each quarter of the way adds, and adds again
constexpr int32_t NEAR = 1024, BROAD = 1536, WIDEST = 856;  // how many steps the tables for a lamp's round have, how wide a lamp is at least, 256 to an LED, for its light to run straight over four LEDs, and where it is too pale to see, 16 to an LED
constexpr int32_t THIN = 192, LIGHT = 2662, MOST = 1280, TOE = 50, SIDE = 380;  // how wide a lamp is where it is sharp, 256 to an LED to each side, how bright it is one LED wide, the brightest and what is taken off so that the palest go dark, 1024 to one, and how wide it is when it has all its colour
constexpr int32_t SLATS = 5, SHUT = 208, LIFT = 180;  // how many threads a lamp falls into, how much of the way between them is dark with K3 up, 256 to all, and how much brighter that makes them
constexpr int32_t KNOCK = 175, SHOVE = 1000, SPRING = 66, REST = 5;  // how long a tap pushes the lens, 1024 to a second, how hard, LEDs a second in one second, how hard it is pulled back and how soon it is at rest

float focusK = 0.0f, openK = 2.0f, slatsK = 0.0f, hoopK = 0.06f;  // where the Lab opens them

static int32_t x_[N], y_[N], z_[N], a_[N], bow_[N], hoop_[N], p_[N], rate_[N], wheel_[N];  // each lamp: where, how deep, which way it runs, how it is bent, and how far it has tumbled, 16777216 to a turn
static int32_t c_[N], q_[N], bend_[N], deep_[N], lit_[N];
static int32_t da_[N * NX], db_[N * NX], wa_[N * NX], wb_[N * NX], m_[W * CELL], g_[W * CELL];
static uint8_t ra_[N * NX], rb_[N * NX];
static int16_t half_[2 * NEAR + 2], over_[2 * NEAR + 2], share_[WIDEST + 1], pale_[WIDEST + 1], rim_[256], dome_[257];
static uint8_t tone_[2048];
static uint32_t seed_;
static int32_t k_[4], on_, part_, slot_, turn_, tap_, way_, off_, push_;  // how far the lens is from where K1 set it, 65536 to an LED, and how fast that goes

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t root(int32_t n) {
  int32_t r = 0;
  for (int32_t b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
static int32_t fade(int32_t x) {  // e to the minus x, 4096 to one, 65536 to all
  const int32_t t = (x * 5909) >> 12, f = t & 4095;
  return t >> 12 > 16 ? 0 : (65536 - ((f * (45426 - ((f * (15743 - ((f * (3638 - ((f * 553) >> 12))) >> 12))) >> 12))) >> 12)) >> (t >> 12);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static void place(int32_t i) {  // where a lamp comes back. Never the way the last one ran, and never the height
  const int32_t slot = (slot_ * 5) % N;
  slot_ = (slot_ + 1) % N;
  turn_ = (turn_ + 11000 + deal(5200)) & 65535, a_[i] = turn_ * 256;
  x_[i] = PLACE[0] * 16 + deal(PLACE[1] * 16), y_[i] = (slot * 256 + 51 + deal(154)) * H / (N * 16), z_[i] = deal(2 * DEPTH * 256) - DEPTH * 256;
  bow_[i] = BOW[0] + deal(BOW[1]);
  if (!deal(2)) bow_[i] = -bow_[i];
  const int32_t to = (H * 8 - y_[i]) * sine((turn_ + 16384) & 65535) - (W * 8 - x_[i]) * sine(turn_);  // which side the middle of the panel is on, so that a hoop closes there
  hoop_[i] = 131072 / ROUND[i] * (to < 0 ? -1 : 1);
}
static int32_t reach(int32_t i, int32_t v) {  // where each knob is on its way, 65536 to all
  return i == 0 ? (v + 65536) >> 1 : i == 1 ? v >> 2 : i == 2 ? v : (int32_t)((uint32_t)most(0, v - 3932) * 65536u / 61604u);
}

void setup() {
  seed_ = esp_random();
  k_[0] = k_[1] = 32768, k_[2] = k_[3] = 0;
  on_ = part_ = slot_ = tap_ = off_ = push_ = 0, way_ = 1;
  for (int32_t i = 0; i < 2 * NEAR + 2; i++) {  // twice over: near the lamp in small steps, and far from it in steps sixteen times as long
    const int32_t far = i > NEAR, r = root((far ? i - NEAR - 1 : i) * 65536) * (far ? 4 : 1);  // 4096 to as far as the lamp
    half_[i] = (int16_t)(16777216 / (4096 + r)), over_[i] = (int16_t)(16777216 / most(r, 820));
  }
  for (int32_t i = 0; i <= WIDEST; i++) share_[i] = (int16_t)(1048576 / most(THIN, i * 16 + 8)), pale_[i] = (int16_t)most(0, least(MOST, LIGHT * 256 / most(THIN, i * 16 + 8)) - TOE);
  for (int32_t i = 0; i < 256; i++) rim_[i] = (int16_t)((least(256, i * 16) * (90 + ((420 * fade(most(0, i - 8) * 128)) >> 16))) >> 8);
  for (int32_t i = 0; i <= 256; i++) dome_[i] = (int16_t)((root((65536 - i * i) * 4096) * 358) >> 14);
  for (int32_t i = 0; i < 2048; i++) tone_[i] = (uint8_t)((255 * (65536 - fade(i * 12)) + 32768) >> 16);
  turn_ = deal(65536);
  for (int32_t i = 0; i < N; i++) {
    rate_[i] = (TUMBLE[0] + deal(TUMBLE[1])) * (i & 1 ? 1 : -1), wheel_[i] = WHEEL[0] + deal(WHEEL[1]);
    if (!deal(2)) wheel_[i] = -wheel_[i];
    p_[i] = (i * 256 + 128 + deal(77)) * 32768 / N - 4194304;
    place(i);
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&focusK, &openK, &slatsK, &hoopK};
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = reach(i, PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f)), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  on_ = 1;
  if (input.btnPressed[1]) tap_ = KNOCK, way_ = k_[0] > 32768 ? -1 : 1;
  for (int32_t n = t; n > 0;) {
    const int32_t h = least(n, 10);
    n -= h;
    if (tap_ > 0) push_ += way_ * SHOVE * 64 * h;
    tap_ = most(0, tap_ - h);
    push_ -= ((off_ >> 10) * SPRING + (push_ >> 10) * REST) * h, off_ += (push_ >> 10) * h;
  }
  for (int32_t i = 0; i < N; i++) {
    p_[i] += rate_[i] * t, a_[i] = (a_[i] + wheel_[i] * t) & 16777215;
    if (mag(p_[i]) >= 4194304) p_[i] -= p_[i] < 0 ? -8388608 : 8388608, place(i);  // it points at us and is dark
  }
}

static void nodes(int32_t j, int32_t* d, int32_t* w, uint8_t* out, int32_t open, int32_t set) {  // how far each lamp is from the LEDs of one row of the lattice, 256 to an LED, how wide it is there, less than nothing in front, and whether it reaches there, 0, or lies all to one side, 1 or 2
  for (int32_t l = 0; l < N; l++) {
    if (!lit_[l]) continue;
    const int32_t c = c_[l], q = q_[l], k = bend_[l], y = j * CELL * 16 - y_[l], z = z_[l] - set, deep = deep_[l];
    for (int32_t i = 0; i < NX; i++) {
      const int32_t x = i * CELL * 16 - x_[l], u = (x * c + y * q) >> 10, v = (y * c - x * q) >> 10, n = ((((x * x + y * y) >> 6) * k) >> 11) - 2 * v, o = l * NX + i;
      const int32_t r = most(0, 4194304 + (((n >> 2) * k) >> 1)), at = r < 16777216 ? (r + 8192) >> 14 : NEAR + 1 + ((r + 131072) >> 18);  // how far from the middle of its round, times itself, 4194304 to as far as the lamp
      d[o] = (n * half_[at]) >> 12, w[o] = ((z + ((((u * over_[at]) >> 12) * deep) >> 11)) * open) >> 12;
      out[o] = mag(d[o]) - mag(w[o]) <= THIN + 128 ? 0 : d[o] < 0 ? 1 : 2;
    }
  }
}
static inline int32_t thread(int32_t n) { return mag(((n + 128) & 255) - 128) * 2; }  // how far from the middle of the nearest thread, 256 to halfway to the next

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k0 = k_[0] >> 4, k1 = k_[1] >> 4, k2 = k_[2] >> 8, k3 = k_[3] >> 4;
  const int32_t open = ((WIDE[0] + ((k1 * WIDE[1]) >> 10) + ((((k1 * k1) >> 10) * WIDE[2]) >> 10)) * (1024 - k2)) >> 10, set = (((k0 - 2048) * FAR) >> 3) + (off_ >> 8), curl = (k3 * (k3 + 4096)) >> 13;
  const int32_t cut = 256 - ((k2 * SHUT) >> 8), slack = 128 + most(0, 128 - k2 * 4);  // how much of the way from the middle of a thread to the next gap is lit, 256 to all
  for (int32_t l = 0; l < N; l++) {
    const int32_t a = a_[l] >> 8, p = (p_[l] >> 8) & 65535, flat = most(1, sine((p + 16384) & 65535));
    c_[l] = sine((a + 16384) & 65535), q_[l] = sine(a), deep_[l] = clip(sine(p) * STEEP / flat, -STEEPEST, STEEPEST), lit_[l] = least(256, (flat * 3) >> 7);
    bend_[l] = bow_[l] + (((hoop_[l] - bow_[l]) * curl) >> 12);
  }
  int32_t *d0 = da_, *d1 = db_, *w0 = wa_, *w1 = wb_;
  uint8_t *r0 = ra_, *r1 = rb_;
  nodes(0, d1, w1, r1, open, set);
  for (int32_t j = 0; j < NY; j++) {
    int32_t *const d2 = d0, *const w2 = w0;
    uint8_t* const r2 = r0;
    d0 = d1, d1 = d2, w0 = w1, w1 = w2, r0 = r1, r1 = r2;
    nodes(j + 1, d1, w1, r1, open, set);
    memset(m_, 0, sizeof(m_)), memset(g_, 0, sizeof(g_));
    for (int32_t l = 0; l < N; l++) {
      const int32_t lit = lit_[l], more = lit + ((lit * k2 * LIFT) >> 16);  // and what light the slats leave is brighter
      if (!lit) continue;
      for (int32_t o = l * NX, left = 0; left < W; o++, left += CELL) {  // four LEDs by four at once
        if (r0[o] & r0[o + 1] & r1[o] & r1[o + 1]) continue;  // it does not reach here
        const int32_t da = d0[o], db = d0[o + 1], dc = d1[o], de = d1[o + 1], wa = w0[o], wb = w0[o + 1], wc = w1[o], we = w1[o + 1];
        const int32_t a0 = mag(da), a1 = mag(db), a2 = mag(dc), a3 = mag(de), b0 = THIN + mag(wa), b1 = THIN + mag(wb), b2 = THIN + mag(wc), b3 = THIN + mag(we);
        if (((wa ^ wb) | (wa ^ wc) | (wa ^ we)) >= 0 && least(least(b0, b1), least(b2, b3)) >= BROAD) {  // it is wide here
          const int32_t i0 = least(WIDEST, b0 >> 4), i1 = least(WIDEST, b1 >> 4), i2 = least(WIDEST, b2 >> 4), i3 = least(WIDEST, b3 >> 4);
          if (pale_[i0] + pale_[i1] + pale_[i2] + pale_[i3] == 0) continue;
          const int32_t s0 = (((da * share_[i0]) >> 12) * SLATS) >> 1, s1 = (((db * share_[i1]) >> 12) * SLATS) >> 1, s2 = (((dc * share_[i2]) >> 12) * SLATS) >> 1, s3 = (((de * share_[i3]) >> 12) * SLATS) >> 1;  // 256 from one thread to the next
          if (k2 && ((s0 ^ s1) | (s0 ^ s2) | (s0 ^ s3)) >> 8 == 0 && most(most((cut - thread(s0)) * b0, (cut - thread(s1)) * b1), most((cut - thread(s2)) * b2, (cut - thread(s3)) * b3)) + slack * 1280 <= 0) continue;  // all of it lies between two threads
          if (wa < 0 ? least(least(b0 - a0, b1 - a1), least(b2 - a2, b3 - a3)) >= (k2 ? 256 : BROAD) : least(least(b0 * 7 - a0 * 8, b1 * 7 - a1 * 8), least(b2 * 7 - a2 * 8, b3 * 7 - a3 * 8)) >= 0) {  // and no edge of it is near
            int32_t p0 = pale_[i0] * more, p1 = pale_[i1] * more, p2 = pale_[i2] * more, p3 = pale_[i3] * more;
            if (wa < 0) p0 = (p0 * rim_[least(255, (b0 - a0) >> 4)]) >> 12, p1 = (p1 * rim_[least(255, (b1 - a1) >> 4)]) >> 12, p2 = (p2 * rim_[least(255, (b2 - a2) >> 4)]) >> 12, p3 = (p3 * rim_[least(255, (b3 - a3) >> 4)]) >> 12;
            else p0 = (p0 * dome_[(a0 * share_[i0]) >> 12]) >> 12, p1 = (p1 * dome_[(a1 * share_[i1]) >> 12]) >> 12, p2 = (p2 * dome_[(a2 * share_[i2]) >> 12]) >> 12, p3 = (p3 * dome_[(a3 * share_[i3]) >> 12]) >> 12;
            const int32_t down = (p2 - p0) >> 2, turn = (((p3 - p1) >> 2) - down) >> 2, wide = ((b0 + b3) * 205) >> 11;
            int32_t* const on = wa < 0 ? m_ : g_;
            for (int32_t at = left, by = (p1 - p0) >> 2, f = 0; f < CELL; f++, at += W, p0 += down, by += turn) {
              if (!k2) {
                on[at] += p0 >> 4, on[at + 1] += (p0 + by) >> 4, on[at + 2] += (p0 + 2 * by) >> 4, on[at + 3] += (p0 + 3 * by) >> 4;
                continue;
              }
              int32_t t = s0 * 4 + (s2 - s0) * f;
              const int32_t dt = (s1 * 4 + (s3 - s1) * f - t) >> 2;
              for (int32_t x = at, i = p0; x < at + CELL; x++, t += dt, i += by) on[x] += ((i >> 4) * clip((((cut - thread(t >> 2)) * wide) >> 8) + slack, 0, 256)) >> 8;
            }
            continue;
          }
        }
        for (int32_t f = 0; f < CELL; f++) {
          int32_t d = da * 4 + (dc - da) * f, w = wa * 4 + (wc - wa) * f;  // 1024 to an LED from here
          const int32_t dd = (db * 4 + (de - db) * f - d) >> 2, dw = (wb * 4 + (we - wb) * f - w) >> 2;
          for (int32_t x = f * W + left, n = CELL; n; n--, x++, d += dd, w += dw) {
            const int32_t a = mag(d) >> 2, wide = THIN + (mag(w) >> 2), e = wide - a + 128;
            if (e <= 0) continue;
            const int32_t at = least(WIDEST, wide >> 4);
            int32_t i = (pale_[at] * more) >> 8;
            if (k2)               i = (i * clip(((((cut - thread((((a * share_[at]) >> 12) * SLATS) >> 1)) * wide) >> 8) * 205 >> 10) + slack, 0, 256)) >> 8;
            i = w < 0 ? (i * rim_[least(255, e >> 4)]) >> 8 : (((i * dome_[least(256, (a * share_[at]) >> 12)]) >> 8) * least(256, e)) >> 8;
            if (w <= -4 * SIDE) m_[x] += i;
            else if (w >= 4 * SIDE) g_[x] += i;
            else {
              const int32_t h = (w * 43) >> 8, both = 256 - mag(h);
              m_[x] += (i * (h < 0 ? 256 : both)) >> 8, g_[x] += (i * (h > 0 ? 256 : both)) >> 8;
            }
          }
        }
      }
    }
    for (int32_t i = 0; i < W * CELL; i++) {
      const int32_t p = m_[i], q = g_[i];
      if (p + q == 0) PFCanvas::setPixel(i & 63, j * CELL + (i >> 6), 0, 0, 0);
      else PFCanvas::setPixel(i & 63, j * CELL + (i >> 6), tone_[least(2047, p >> 1)], tone_[least(2047, (q * 29) >> 6)], tone_[least(2047, (p * 17 + q * 19) >> 6)]);
    }
  }
  PFCanvas::present();
}
}  // namespace SecondarySpectrum
