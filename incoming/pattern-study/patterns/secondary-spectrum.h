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
// Cost. How far a lamp is from an LED and how wide it is there would take a
// root and two divisions. Tables made in setup() hold those, and even so only
// every fourth LED both ways is worked out, with the light on it. A square of
// four LEDs by four that a lamp does not reach, or that lies between two of its
// threads, is passed over at once. Where the lamp is wide its light runs
// straight across the square, and only near an edge or a knot is each LED
// worked out. All of it is static, 28 KB.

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
constexpr int32_t NEAR = 1024, BROAD = 1280, WIDEST = 856;  // how many steps the tables for a lamp's round have, how wide a lamp is at least, 256 to an LED, for its light to run straight over four LEDs, and where it is too pale to see, 16 to an LED
constexpr int32_t THIN = 192, LIGHT = 2662, MOST = 1280, TOE = 50, SIDE = 380;  // how wide a lamp is where it is sharp, 256 to an LED to each side, how bright it is one LED wide, the brightest and what is taken off so that the palest go dark, 1024 to one, and how wide it is when it has all its colour
constexpr int32_t SLATS = 4, SHUT = 208, LIFT = 180;  // how many threads a lamp falls into, one of them down its middle and two on its rims, where only what is in front has light, how much of the way between them is dark with K3 up, 256 to all, and how much brighter that makes them
constexpr int32_t BANDS = 42, LEFT = 1, RIGHT = 2, PALE = 4, EDGE = 16, FRONT = 32, BEHIND = 64, DARK = 128;  // how many widths the table for the threads has, and what there is to know about a lamp at one LED: all of it to one side, too pale to see (twice that behind), an edge of it near, in front or behind, and between two threads
constexpr int32_t KNOCK = 175, SHOVE = 1000, SPRING = 66, REST = 5;  // how long a tap pushes the lens, 1024 to a second, how hard, LEDs a second in one second, how hard it is pulled back and how soon it is at rest

float focusK = 0.0f, openK = 2.0f, slatsK = 0.0f, hoopK = 0.06f;  // where the Lab opens them

static int32_t x_[N], y_[N], z_[N], a_[N], bow_[N], hoop_[N], p_[N], rate_[N], wheel_[N];  // each lamp: where, how deep, which way it runs, how it is bent, and how far it has tumbled, 16777216 to a turn
static int32_t c_[N], q_[N], bend_[N], deep_[N], lit_[N];
static int32_t d_[2 * N * NX], w_[2 * N * NX], at_[2 * N * NX], light_[2 * N * NX], gauge_[BANDS], m_[W * CELL], g_[W * CELL];
static int16_t wide_[2 * N * NX], band_[WIDEST + 1];
static uint8_t kind_[2 * N * NX];
static int16_t half_[2 * NEAR + 2], over_[2 * NEAR + 2], share_[WIDEST + 1], pale_[WIDEST + 1], rim_[256], dome_[257];
static uint8_t tone_[2048], gate_[BANDS * 128];
static uint32_t seed_;
static int32_t shut_, k_[4], on_, part_, slot_, turn_, tap_, way_, off_, push_;  // how far the lens is from where K1 set it, 65536 to an LED, and how fast that goes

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
  shut_ = -1, on_ = part_ = slot_ = tap_ = off_ = push_ = 0, way_ = 1;
  for (int32_t i = 0; i < 2 * NEAR + 2; i++) {  // twice over: near the lamp in small steps, and far from it in steps sixteen times as long
    const int32_t far = i > NEAR, r = root((far ? i - NEAR - 1 : i) * 65536) * (far ? 4 : 1);  // 4096 to as far as the lamp
    half_[i] = (int16_t)(16777216 / (4096 + r)), over_[i] = (int16_t)(16777216 / most(r, 820));  // one over one and that, and one over that
  }
  for (int32_t i = 0; i <= WIDEST; i++) share_[i] = (int16_t)(1048576 / most(THIN, i * 16 + 8)), pale_[i] = (int16_t)most(0, least(MOST, LIGHT * 256 / most(THIN, i * 16 + 8)) - TOE);  // how much further across it an LED is, and how bright it is, for each width
  for (int32_t i = 0; i < 256; i++) rim_[i] = (int16_t)((least(256, i * 16) * (90 + ((420 * fade(most(0, i - 8) * 128)) >> 16))) >> 8);  // the light across a lamp in front, from its edge in
  for (int32_t i = 0; i <= 256; i++) dome_[i] = (int16_t)((root((65536 - i * i) * 4096) * 358) >> 14);  // and across one behind, from its middle out
  for (int32_t i = 0; i < 2048; i++) tone_[i] = (uint8_t)((255 * (65536 - fade(i * 12)) + 32768) >> 16);  // what an LED makes of its light, so that more of it nears the brightest and does not run into it
  for (int32_t i = 0, n = 0, from = 38; i <= WIDEST; i++) {  // every band is a tenth wider than the one before
    const int32_t w = (most(THIN, i * 16 + 8) * 205) >> 10;
    if (w * 10 > from * 11) from = w, n++;
    band_[i] = (int16_t)(n * 128), gauge_[n] = (from * 67) >> 6;
  }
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

static inline int32_t thread(int32_t n) { return mag(((n + 128) & 255) - 128) * 2; }  // how far from the middle of the nearest thread, 256 to halfway to the next
static void nodes(int32_t j, int32_t to, int32_t open, int32_t set, int32_t k2) {  // each lamp at the LEDs of one row of the lattice: how far off it is, 256 to an LED, how wide, less than nothing in front, and if it reaches there, where in its threads that is and how much light falls there
  for (int32_t l = 0, o = to; l < N; l++) {
    const int32_t lit = lit_[l], c = c_[l], q = q_[l], k = bend_[l], y = j * CELL * 16 - y_[l], z = z_[l] - set, deep = deep_[l];
    for (int32_t i = 0; i < NX; i++, o++) {
      const int32_t x = i * CELL * 16 - x_[l], u = (x * c + y * q) >> 10, v = (y * c - x * q) >> 10, n = ((((x * x + y * y) >> 6) * k) >> 11) - 2 * v;
      const int32_t r = most(0, 4194304 + (((n >> 2) * k) >> 1)), e = r < 16777216 ? (r + 8192) >> 14 : NEAR + 1 + ((r + 131072) >> 18);  // how far from the middle of its round, times itself, 4194304 to as far as the lamp
      const int32_t dn = (n * half_[e]) >> 12, wn = ((z + ((((u * over_[e]) >> 12) * deep) >> 11)) * open) >> 12, a = mag(dn), b = THIN + mag(wn), front = wn < 0;
      d_[o] = dn, w_[o] = wn;
      if (a > b + 128) {
        kind_[o] = (uint8_t)((front ? FRONT : BEHIND) | (dn < 0 ? LEFT : RIGHT) | EDGE);
        continue;
      }
      const int32_t f = least(WIDEST, b >> 4), edge = b < BROAD || b - a < (k2 ? front ? 256 : most(256, (b * (1024 - k2)) >> 13) : front ? BROAD : b >> 3);
      wide_[o] = (int16_t)f, at_[o] = (((dn * share_[f]) >> 12) * SLATS) >> 1;  // 256 from one thread to the next
      if (!edge) light_[o] = ((pale_[f] * lit * (front ? rim_[least(255, (b - a + 128) >> 4)] : dome_[least(256, (a * share_[f]) >> 12)])) >> 12) + 8;  // and a little, so that rounding never takes it under nothing
      kind_[o] = (uint8_t)((front ? FRONT : BEHIND) | (pale_[f] ? 0 : front ? PALE : PALE * 2) | (edge ? EDGE : 0) | (k2 && b >= BROAD && !gate_[band_[f] + ((at_[o] >> 1) & 127)] ? DARK : 0));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k0 = k_[0] >> 4, k1 = k_[1] >> 4, k2 = k_[2] >> 8, k3 = k_[3] >> 4;
  const int32_t open = ((WIDE[0] + ((k1 * WIDE[1]) >> 10) + ((((k1 * k1) >> 10) * WIDE[2]) >> 10)) * (1024 - k2)) >> 10, set = (((k0 - 2048) * FAR) >> 3) + (off_ >> 8), curl = (k3 * (k3 + 4096)) >> 13;
  if (k2 != shut_) {  // how much light each place across a thread lets by, a row for each width
    const int32_t cut = 256 - ((k2 * SHUT) >> 8), slack = 128 + most(0, 128 - k2 * 4);  // how much of the way from the middle of a thread to the next gap is lit, 256 to all
    for (int32_t i = 0; i < BANDS * 128; i++) gate_[i] = (uint8_t)clip((((cut - thread((i & 127) * 2)) * gauge_[i >> 7]) >> 8) + slack, 0, 255);
    shut_ = k2;
  }
  for (int32_t l = 0; l < N; l++) {
    const int32_t a = a_[l] >> 8, p = (p_[l] >> 8) & 65535, flat = most(1, sine((p + 16384) & 65535)), lit = least(256, (flat * 3) >> 7);
    c_[l] = sine((a + 16384) & 65535), q_[l] = sine(a), deep_[l] = clip(sine(p) * STEEP / flat, -STEEPEST, STEEPEST), lit_[l] = lit + ((lit * k2 * LIFT) >> 16);  // what light the slats leave is brighter
    bend_[l] = bow_[l] + (((hoop_[l] - bow_[l]) * curl) >> 12);
  }
  nodes(0, 0, open, set, k2);
  for (int32_t j = 0; j < NY; j++) {
    const int32_t up = (j & 1) * N * NX, down = N * NX - up;
    nodes(j + 1, down, open, set, k2);
    memset(m_, 0, sizeof(m_)), memset(g_, 0, sizeof(g_));
    for (int32_t l = 0; l < N; l++) {
      const int32_t lit = lit_[l];
      if (!lit) continue;
      for (int32_t left = 0, o = up + l * NX, n = down + l * NX; left < W; left += CELL, o++, n++) {  // four LEDs by four at once
        const int32_t all = kind_[o] & kind_[o + 1] & kind_[n] & kind_[n + 1], any = kind_[o] | kind_[o + 1] | kind_[n] | kind_[n + 1];
        if (all & (LEFT | RIGHT | PALE | PALE * 2)) continue;  // it does not reach here, or is too pale to see
        if (all & (FRONT | BEHIND)) {
          const int32_t t0 = at_[o], t1 = at_[o + 1], t2 = at_[n], t3 = at_[n + 1];
          if (all & DARK && ((t0 ^ t1) | (t0 ^ t2) | (t0 ^ t3)) >> 8 == 0) continue;  // all of it lies between two threads
          if (!(any & EDGE)) {  // it is wide here and no edge of it is near
            int32_t* const on = any & FRONT ? m_ : g_;
            const int32_t p0 = light_[o], p1 = light_[o + 1], p2 = (light_[n] - p0) >> 2, p3 = (light_[n + 1] - p1) >> 2, row = band_[(wide_[o] + wide_[n + 1]) >> 1];
            for (int32_t f = 0, x = left; f < CELL; f++, x += W) {
              const int32_t p = p0 + p2 * f, by = (p1 + p3 * f - p) >> 2, t = t0 * 4 + (t2 - t0) * f, dt = (t1 * 4 + (t3 - t1) * f - t) >> 2;
              if (k2) {
                on[x] += (p * gate_[row + ((t >> 3) & 127)]) >> 12, on[x + 1] += ((p + by) * gate_[row + (((t + dt) >> 3) & 127)]) >> 12;
                on[x + 2] += ((p + 2 * by) * gate_[row + (((t + 2 * dt) >> 3) & 127)]) >> 12, on[x + 3] += ((p + 3 * by) * gate_[row + (((t + 3 * dt) >> 3) & 127)]) >> 12;
              } else on[x] += p >> 4, on[x + 1] += (p + by) >> 4, on[x + 2] += (p + 2 * by) >> 4, on[x + 3] += (p + 3 * by) >> 4;
            }
            continue;
          }
        }
        const int32_t da = d_[o], db = d_[o + 1], dc = d_[n] - da, de = d_[n + 1] - db, wa = w_[o], wb = w_[o + 1], wc = w_[n] - wa, we = w_[n + 1] - wb;
        for (int32_t f = 0; f < CELL; f++) {
          int32_t d = da * 4 + dc * f, w = wa * 4 + wc * f;  // 1024 to an LED from here
          const int32_t dd = (db * 4 + de * f - d) >> 2, dw = (wb * 4 + we * f - w) >> 2;
          for (int32_t x = f * W + left, n = CELL; n; n--, x++, d += dd, w += dw) {
            const int32_t a = mag(d) >> 2, b = THIN + (mag(w) >> 2), e = b - a + 128;
            if (e <= 0) continue;
            const int32_t at = least(WIDEST, b >> 4), over = (a * share_[at]) >> 12;
            int32_t i = (pale_[at] * lit) >> 8;
            if (k2) i = (i * gate_[band_[at] + (((over * SLATS) >> 2) & 127)]) >> 8;
            i = w < 0 ? (i * rim_[least(255, e >> 4)]) >> 8 : (((i * dome_[least(256, over)]) >> 8) * least(256, e)) >> 8;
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
    for (int32_t y = j * CELL, i = 0; i < W * CELL; y++)
      for (int32_t x = 0; x < W; x++, i++) PFCanvas::setPixel(x, y, tone_[least(2047, m_[i] >> 1)], tone_[least(2047, (g_[i] * 29) >> 6)], tone_[least(2047, (m_[i] * 21 + g_[i] * 19) >> 6)]);
  }
  PFCanvas::present();
}
}  // namespace SecondarySpectrum
