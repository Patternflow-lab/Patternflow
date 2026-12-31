// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Secondary Spectrum
// Author:  patternflow-lab
// Lineage: original, pattern round 813, sheet 815. Four thin lamps that rock
//          in depth like seesaws, as a lens shows them. From memory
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
// worked out. All of it is static, 27 KB.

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
constexpr int32_t GLIDE = 41, STIFF = 30;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second. The lamps are stiff and bend a little after K4
constexpr int32_t N = 4, CELL = 4, NX = W / CELL + 1, NY = H / CELL;  // how many lamps, and how far apart the LEDs are at which a lamp is worked out. Between those it runs on straight
constexpr int32_t BEAT = 1900, LAG = 3400, LEAN = 11600, STEEP = 1870;  // how fast the lamps rock, 16384 to there and back in a second, how far each is behind the one before and how far they lean, 65536 to a turn, and how deep a lamp that leans halfway goes, 2048 to as deep as long
constexpr int32_t KNOCK = 175, SHOVE = 1000, SPRING = 66, REST = 5;  // how long a tap pushes the lens, 1024 to a second, how hard, LEDs a second in one second, how hard it is pulled back and how soon it is at rest
constexpr int32_t PLACE[2] = {8, 48}, DEPTH = 5, DRIFT = 14, TURN = 9000, WANDER[2] = {300, 220};  // how far from the left a lamp hangs, LEDs, from and over how many, how far before or behind the middle depth, how far it drifts, how far it turns in the plane of the panel to either side, 65536 to all round, and how fast, at least and how much more at most, 16384 to there and back in a second
constexpr int32_t BOW[2] = {120, 260}, ROUND[4] = {18, 30, 22, 26}, ARM = 56;  // how far a lamp is bent with K4 down, 131072 to one LED round, how large round it is with K4 up, LEDs, and how far from where it hangs it is held while it bends, LEDs. That runs in to nothing on the way up
constexpr int32_t FAR = 44, WIDE[4] = {140, 1210, -280, 490}, SOFT = 2600, GLOW = 160, SLIP = 26, DRAW = 1900, EMPTY = 84, RIM = 480;  // how far K1 sets the lens to either side, LEDs, how fast a lamp widens out of focus, 4096 to an LED for each LED: with K2 down, what each quarter of the way adds and adds again, and what each in the upper half adds again, and up there how much wider a lamp is where it is sharp, 256 to an LED to each side, and how much more light comes in, 256 to as much again, and at last how far in front of its place a pinhole is set, LEDs. That runs in to nothing by the middle of K2, and how far K1 draws the lamps in at either end, 4096 to all the way, and with K1 up how much of the light inside a lamp in front goes out and how much its rim gains
constexpr int32_t NEAR = 1024, BROAD = 1280, WIDEST = 856;  // how many steps the tables for a lamp's round have, how wide a lamp is at least, 256 to an LED, for its light to run straight over four LEDs, and where it is too pale to see, 16 to an LED
constexpr int32_t THIN = 192, LIGHT = 1500, MOST = 1280, TOE = 290, SIDE = 380, TURNS = 2, TINGE = 6;  // how wide a lamp is where it is sharp, 256 to an LED to each side, how bright it is two LEDs wide, the brightest and what is taken off so that the palest go dark, 1024 to one, and how far out of focus it has all its colour, 256 to an LED, and how much further when it is wider where it is sharp, 16 to as much, and how much of that the slats add, 1 to a sixteenth of an LED with K3 up
constexpr int32_t SLATS = 5, SHUT = 176, LIFT = 3000, EVEN = 1700, PART = 64, CLOSE = 2, CALM = 160, FEW = 240;  // how many threads a lamp falls into, how much of the way between them is dark with K3 up, 256 to all, how much brighter that makes them, 256 to as bright again, and how bright any of them gets then, how far that throws the two rims of a lamp apart where it is sharp, 1 to half an LED to each side, how much less it widens out of focus, 4 to all, and how long it takes the threads to blur when K4 swings them past, and to come back, 1024 to a second, and how far K3 is on its way when the second and the fourth thread have gone out, 256 to all
constexpr int32_t BANDS = 42, LEFT = 1, RIGHT = 2, PALE = 4, EDGE = 16, FRONT = 32, BEHIND = 64, DARK = 128;  // how many widths the table for the threads has, and what there is to know about a lamp at one LED: all of it to one side, too pale to see (twice that behind), an edge of it near, in front or behind, and between two threads

float focusK = 0.0f, openK = 2.0f, slatsK = 0.0f, hoopK = 0.06f;  // where the Lab opens them

static int32_t left_[N], top_[N], z_[N], a_[N], bow_[N], hoop_[N], p_[N], rate_[N];  // each lamp: where it hangs, how deep, which way it runs, how it is bent, and how far it has wandered, 16777216 to there and back
static int32_t x_[N], y_[N], c_[N], q_[N], bend_[N], deep_[N], arm_[N], lift_[N];
static int32_t d_[2 * N * NX], w_[2 * N * NX], at_[2 * N * NX], red_[2 * N * NX], green_[2 * N * NX], gauge_[BANDS], m_[W * CELL], g_[W * CELL];
static int16_t wide_[2 * N * NX], band_[WIDEST + 1];
static uint8_t kind_[2 * N * NX];
static int16_t half_[2 * NEAR + 2], over_[2 * NEAR + 2], share_[WIDEST + 1], pale_[WIDEST + 1], rim_[256], dome_[257];
static uint8_t tone_[2048], gate_[BANDS * 128];
static uint32_t seed_;
static int32_t k_[4], on_, part_, shut_, bare_;
static int32_t beat_, tap_, way_, off_, push_, swing_, curl_;  // how far the lamps are on their way there and back, 16777216 to all of it, how long a tap still pushes the lens, which way, how far the lens is from where K1 set it, 65536 to an LED, and how fast that goes, and how fast K4 swings the lamps and how far they have bent after it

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
static int32_t reach(int32_t i, int32_t v) {  // where each knob is on its way, 65536 to all
  return i == 0 ? (v + 65536) >> 1 : i == 1 ? v >> 2 : i == 2 ? v : (int32_t)((uint32_t)most(0, v - 3932) * 65536u / 61604u);
}

void setup() {
  seed_ = esp_random();
  k_[0] = k_[1] = 32768, k_[2] = k_[3] = 0;
  on_ = part_ = tap_ = off_ = push_ = swing_ = curl_ = 0, way_ = 1, bare_ = 0, shut_ = -1;
  for (int32_t i = 0; i < 2 * NEAR + 2; i++) {  // twice over: near the lamp in small steps, and far from it in steps sixteen times as long
    const int32_t far = i > NEAR, r = root((far ? i - NEAR - 1 : i) * 65536) * (far ? 4 : 1);  // 4096 to as far as the lamp
    half_[i] = (int16_t)(16777216 / (4096 + r)), over_[i] = (int16_t)(16777216 / most(r, 820));  // one over one and that, and one over that
  }
  for (int32_t i = 0; i <= WIDEST; i++) share_[i] = (int16_t)(1048576 / most(THIN, i * 16 + 8)), pale_[i] = (int16_t)most(0, least(MOST, LIGHT * 1024 / root(most(THIN, i * 16 + 8) * 2048)) - TOE);  // how much further across it an LED is, and how bright it is, for each width
  for (int32_t i = 0; i < 256; i++) rim_[i] = (int16_t)((least(256, i * 16) * (90 + ((420 * fade(most(0, i - 8) * 128)) >> 16))) >> 8);  // the light across a lamp in front, from its edge in
  for (int32_t i = 0; i <= 256; i++) dome_[i] = (int16_t)((root((65536 - i * i) * 4096) * 358) >> 14);  // and across one behind, from its middle out
  for (int32_t i = 0; i < 2048; i++) tone_[i] = (uint8_t)((255 * (65536 - fade(i * 12)) + 32768) >> 16);  // what an LED makes of its light, so that more of it nears the brightest and does not run into it
  for (int32_t i = 0, n = 0, from = 38; i <= WIDEST; i++) {  // every band is a tenth wider than the one before
    const int32_t w = (most(THIN, i * 16 + 8) * 205) >> 10;
    if (w * 10 > from * 11) from = w, n++;
    band_[i] = (int16_t)(n * 128), gauge_[n] = (from * 67) >> 6;
  }
  int32_t turn = deal(65536);
  beat_ = deal(65536) * 256;
  for (int32_t i = 0; i < N; i++) {
    turn = (turn + 11000 + deal(5200)) & 65535, a_[i] = turn, p_[i] = deal(65536) * 256, rate_[i] = WANDER[0] + deal(WANDER[1]);  // never the way the last one runs
    if (!deal(2)) rate_[i] = -rate_[i];
    left_[i] = PLACE[0] * 16 + deal(PLACE[1] * 16), top_[i] = (i * 256 + 51 + deal(154)) * H / (N * 16), z_[i] = deal(2 * DEPTH * 256) - DEPTH * 256;
    bow_[i] = BOW[0] + deal(BOW[1]);
    if (!deal(2)) bow_[i] = -bow_[i];
    const int32_t to = (H * 8 - top_[i]) * sine((turn + 16384) & 65535) - (W * 8 - left_[i]) * sine(turn);  // which side the middle of the panel is on, so that a hoop closes there
    hoop_[i] = 131072 / ROUND[i] * (to < 0 ? -1 : 1);
    arm_[i] = ((W * 8 - left_[i]) * sine((turn + 16384) & 65535) + (H * 8 - top_[i]) * sine(turn) < 0 ? ARM : -ARM) * 16;  // held at its end away from the middle
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&focusK, &openK, &slatsK, &hoopK};
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  const int32_t was = k_[3];
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = reach(i, PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f)), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  if (t) swing_ += (least(16320, mag(k_[3] - was) * 1024 / t) - swing_) * t / (t + CALM);
  const int32_t to = ((k_[3] >> 2) * (5734 - ((k_[3] * 1638) >> 16))) >> 10;
  curl_ = on_ ? curl_ + (to - curl_) * t / (t + STIFF) : to;
  on_ = 1;
  if (input.btnPressed[1]) tap_ = KNOCK, way_ = k_[0] > 32768 ? -1 : 1;
  for (int32_t n = t; n > 0;) {
    const int32_t h = least(n, 10);
    n -= h;
    if (tap_ > 0) push_ += way_ * SHOVE * 64 * h;
    tap_ = most(0, tap_ - h);
    push_ -= ((off_ >> 10) * SPRING + (push_ >> 10) * REST) * h, off_ += (push_ >> 10) * h;
  }
  beat_ = (beat_ + BEAT * t) & 16777215;
  for (int32_t i = 0; i < N; i++) p_[i] = (p_[i] + rate_[i] * t) & 16777215;
}

static inline int32_t thread(int32_t n) { return mag(((n + 128) & 255) - 128) * 2; }  // how far from the middle of the nearest thread, 256 to halfway to the next
static void nodes(int32_t j, int32_t to, int32_t open, int32_t set, int32_t k2, int32_t lit, int32_t top, int32_t thin, int32_t side, int32_t turn) {  // each lamp at the LEDs of one row of the lattice: how far off it is, 256 to an LED, how wide, less than nothing in front, and if it reaches there, where in its threads that is and how much light falls there
  for (int32_t l = 0, o = to; l < N; l++) {
    const int32_t c = c_[l], q = q_[l], k = bend_[l], y = j * CELL * 16 - y_[l], z = z_[l] + lift_[l] - set, deep = deep_[l];
    for (int32_t i = 0; i < NX; i++, o++) {
      const int32_t x = i * CELL * 16 - x_[l], u = (x * c + y * q) >> 10, v = (y * c - x * q) >> 10, n = ((((x * x + y * y) >> 6) * k) >> 11) - 2 * v;
      const int32_t r = most(0, 4194304 + (((n >> 2) * k) >> 1)), e = r < 16777216 ? (r + 8192) >> 14 : least(2 * NEAR + 1, NEAR + 1 + ((r + 131072) >> 18));  // how far from the middle of its round, times itself, 4194304 to as far as the lamp
      const int32_t dn = (n * half_[e]) >> 12, wn = ((z + ((((u * over_[e]) >> 12) * deep) >> 11)) * open) >> 12, a = mag(dn), b = thin + mag(wn), front = wn < 0;
      d_[o] = dn, w_[o] = wn;
      if (a > b + 128) {
        kind_[o] = (uint8_t)((front ? FRONT : BEHIND) | (dn < 0 ? LEFT : RIGHT) | EDGE);
        continue;
      }
      const int32_t f = least(WIDEST, b >> 4), edge = b < BROAD || b - a < (k2 ? front ? 256 : most(256, (b * (1024 - k2)) >> 13) : front ? BROAD : b >> 3);
      wide_[o] = (int16_t)f, at_[o] = (((dn * share_[f]) >> 12) * SLATS) >> 1;  // 256 from one thread to the next
      const int32_t h = wn <= -side ? 0 : wn >= side ? 512 : 256 + ((wn * turn) >> 10);
      if (!edge) {  // and a little, so that rounding never takes it under nothing
        const int32_t near = h < 512 ? rim_[least(255, (b - a + 128) >> 4)] : 0, away = h ? dome_[least(256, (a * share_[f]) >> 12)] : 0;
        const int32_t lamp = least(top * 16, (pale_[f] * lit * (h ? h < 512 ? (near * (512 - h) + away * h) >> 9 : away : near)) >> 12);
        red_[o] = ((lamp * least(256, 512 - h)) >> 8) + 8, green_[o] = ((lamp * least(256, h)) >> 8) + 8;
      }
      kind_[o] = (uint8_t)((h < 512 ? FRONT : 0) | (h ? BEHIND : 0) | (pale_[f] ? 0 : front ? PALE : PALE * 2) | (edge ? EDGE : 0) | (k2 && b >= BROAD && !gate_[band_[f] + ((at_[o] >> 2) & 127)] ? DARK : 0));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k0 = k_[0] >> 4, k1 = k_[1] >> 4, k3 = curl_ >> 4;
  const int32_t k2 = ((k_[2] >> 8) * (384 - (k_[2] >> 9))) >> 8;  // the first clicks shut the most
  const int32_t more = most(0, k1 - 2048), open = ((WIDE[0] + ((k1 * WIDE[1]) >> 10) + ((((k1 * k1) >> 10) * WIDE[2]) >> 10) + ((((more * more) >> 10) * WIDE[3]) >> 10)) * (1024 - k2 * CLOSE)) >> 10, set = (((k0 - 2048) * (2867 + ((mag(k0 - 2048) * 1229) >> 11)) >> 12) * FAR >> 3) + (off_ >> 8) + ((most(0, 2048 - k1) * SLIP) >> 3), lit = 256 + ((k2 * LIFT) >> 8) + ((more * GLOW) >> 11), top = MOST * 2 - ((k2 * (MOST * 2 - EVEN)) >> 8), thin = THIN + ((k2 * PART) >> 1) + ((more * SOFT) >> 11), side = SIDE + ((((more * SOFT) >> 11) * TURNS) >> 4) + ((k2 * TINGE) >> 4), turn = 262144 / side, blur = swing_ >> 6;  // what light the slats leave is brighter
  if (k2 * 1024 + blur != shut_) {  // how much light each place across a thread lets by, a row for each width
    const int32_t cut = 256 - ((k2 * SHUT) >> 8), keep = clip(((FEW - k2) * 456) >> 8, 0, 256), slack = 128 + most(0, 128 - k2 * 5) + blur;  // how much of the way from the middle of a thread to the next gap is lit, 256 to all
    for (int32_t i = 0; i < BANDS * 128; i++) {
      const int32_t g = clip((((cut - thread((i & 127) * 4)) * gauge_[i >> 7]) >> 8) + slack, 0, 255);
      gate_[i] = most(blur, (i + 32) & 64 ? (g * keep) >> 8 : g);  // the second and the fourth thread go out
    }
    shut_ = k2 * 1024 + blur;
  }
  const int32_t bare = most(0, k0 - 2048) >> 3;  // the farther in front, the more of the light goes to the rim, 256 to all
  if (bare != bare_) {
    for (int32_t i = 0; i < 256; i++) rim_[i] = (least(256, i * 16) * (90 - ((bare * EMPTY) >> 8) + (((420 + ((bare * RIM) >> 8)) * fade(most(0, i - 8) * 128)) >> 16))) >> 8;
    bare_ = bare;
  }
  const int32_t size = 4096 - ((mag(k0 - 2048) * DRAW) >> 11);  // off the middle of K1 the lamps draw in to the middle of the panel
  for (int32_t l = 0; l < N; l++) {
    const int32_t p = p_[l] >> 8, a = a_[l] + ((sine(p) * TURN) >> 14), lean = (sine(((beat_ >> 8) - l * LAG) & 65535) * LEAN) >> 14;
    const int32_t c = sine((a + 16384) & 65535), q = sine(a & 65535), arm = (arm_[l] * (4096 - k3)) >> 12, deep = sine(lean & 65535) * STEEP / sine((lean + 16384) & 65535);  // 16 to an LED
    const int32_t x = left_[l] + ((sine((p * 2) & 65535) * DRIFT) >> 10) + ((arm * c) >> 14) - W * 8, y = top_[l] + ((sine((p + 16384) & 65535) * DRIFT) >> 10) + ((arm * q) >> 14) - H * 8;
    x_[l] = W * 8 + ((x * size) >> 12), y_[l] = H * 8 + ((y * size) >> 12);
    c_[l] = c, q_[l] = q, deep_[l] = deep, lift_[l] = (arm * deep) >> 7, bend_[l] = (bow_[l] + (((hoop_[l] - bow_[l]) * k3) >> 12)) * 4096 / size;
  }
  nodes(0, 0, open, set, k2, lit, top, thin, side, turn);
  for (int32_t j = 0; j < NY; j++) {
    const int32_t up = (j & 1) * N * NX, down = N * NX - up;
    nodes(j + 1, down, open, set, k2, lit, top, thin, side, turn);
    memset(m_, 0, sizeof(m_)), memset(g_, 0, sizeof(g_));
    for (int32_t l = 0; l < N; l++) {
      for (int32_t left = 0, o = up + l * NX, n = down + l * NX; left < W; left += CELL, o++, n++) {  // four LEDs by four at once
        const int32_t all = kind_[o] & kind_[o + 1] & kind_[n] & kind_[n + 1], any = kind_[o] | kind_[o + 1] | kind_[n] | kind_[n + 1];
        if (all & (LEFT | RIGHT | PALE | PALE * 2)) continue;  // it does not reach here, or is too pale to see
        if (all & (FRONT | BEHIND)) {
          const int32_t t0 = at_[o], t1 = at_[o + 1], t2 = at_[n], t3 = at_[n + 1];
          if (all & DARK && ((t0 ^ t1) | (t0 ^ t2) | (t0 ^ t3)) >> 8 == 0) continue;  // all of it lies between two threads
          if (!(any & EDGE)) {  // it is wide here and no edge of it is near
            const int32_t row = band_[(wide_[o] + wide_[n + 1]) >> 1];
            for (int32_t c = 0; c < 2; c++) {  // both colours, where it turns from one to the other
              if (!(any & (c ? BEHIND : FRONT))) continue;
              int32_t* const on = c ? g_ : m_;
              const int32_t* const glow = c ? green_ : red_;
              const int32_t p0 = glow[o], p1 = glow[o + 1], p2 = (glow[n] - p0) >> 2, p3 = (glow[n + 1] - p1) >> 2;
              for (int32_t f = 0, x = left; f < CELL; f++, x += W) {
                const int32_t p = p0 + p2 * f, by = (p1 + p3 * f - p) >> 2, t = t0 * 4 + (t2 - t0) * f, dt = (t1 * 4 + (t3 - t1) * f - t) >> 2;
                if (k2) {
                  on[x] += (p * gate_[row + ((t >> 4) & 127)]) >> 12, on[x + 1] += ((p + by) * gate_[row + (((t + dt) >> 4) & 127)]) >> 12;
                  on[x + 2] += ((p + 2 * by) * gate_[row + (((t + 2 * dt) >> 4) & 127)]) >> 12, on[x + 3] += ((p + 3 * by) * gate_[row + (((t + 3 * dt) >> 4) & 127)]) >> 12;
                } else on[x] += p >> 4, on[x + 1] += (p + by) >> 4, on[x + 2] += (p + 2 * by) >> 4, on[x + 3] += (p + 3 * by) >> 4;
              }
            }
            continue;
          }
        }
        const int32_t da = d_[o], db = d_[o + 1], dc = d_[n] - da, de = d_[n + 1] - db, wa = w_[o], wb = w_[o + 1], wc = w_[n] - wa, we = w_[n + 1] - wb;
        for (int32_t f = 0; f < CELL; f++) {
          int32_t d = da * 4 + dc * f, w = wa * 4 + wc * f;  // 1024 to an LED from here
          const int32_t dd = (db * 4 + de * f - d) >> 2, dw = (wb * 4 + we * f - w) >> 2;
          for (int32_t x = f * W + left, n = CELL; n; n--, x++, d += dd, w += dw) {
            const int32_t a = mag(d) >> 2, b = thin + (mag(w) >> 2), e = b - a + 128;
            if (e <= 0) continue;
            const int32_t at = least(WIDEST, b >> 4), over = (a * share_[at]) >> 12, by = k2 ? gate_[band_[at] + (((over * SLATS) >> 3) & 127)] : 256;
            if (!by) continue;  // between two threads
            int32_t i = pale_[at] * lit;
            const int32_t h = w <= -4 * side ? -256 : w >= 4 * side ? 256 : (w * turn) >> 12, away = (dome_[least(256, over)] * least(256, e)) >> 8, near = rim_[least(255, e >> 4)];
            i = least(top, ((i >> 4) * (h <= -256 ? near : h >= 256 ? away : (near * (256 - h) + away * (256 + h)) >> 9)) >> 12);
            i = (i * by) >> 8;
            const int32_t both = 256 - mag(h);
            if (h < 256) m_[x] += (i * (h < 0 ? 256 : both)) >> 8;
            if (h > -256) g_[x] += (i * (h > 0 ? 256 : both)) >> 8;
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
