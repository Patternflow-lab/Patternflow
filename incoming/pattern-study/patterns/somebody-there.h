// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Somebody There
// Author:  patternflow-lab
// Lineage: Gunnar Johansson's point-light people (1973), pattern round 661
// Twin:    incoming/pattern-study/patterns/somebody-there.js (the JavaScript is the source of truth)
// Round:   661
//
// The device's copy of Somebody There, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 76 KB in one piece from the heap: the frame, what the lamps have left in
// the air, and every pose written out with its mirror. PFMem takes PSRAM first. A wake is drawn once, as the lamp goes
// by, and each LED of it fades by its own age when the frame is put together, so a long wake costs what a short one
// does. A limb is one pass over the LEDs near it. setFrame() has put every LED out, so the dark ones are left alone.
// No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SomebodyThere {
const char* NAME = "Somebody There";
const char* const KNOB_LABELS[4] = {"Body", "Cast", "Daring", "Wake"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t STEP = 1966;   // how much of a beat goes by in one, in 65536ths: 108 beats a minute
constexpr int32_t NL = 13;       // lamps to a dancer: the head, then right and left of shoulders, elbows, hands, hips, knees and feet
constexpr int32_t MOST = 6;      // dancers
constexpr int32_t LONG = 200;    // ticks a wake lasts at the most
constexpr int32_t CH = 22;       // numbers to a pose
// The figures, a few poses each. A pose is how far the hips are turned, rolled and pitched, how the chest bends, leans
// and twists on them, the nod, how far off the floor, and then for each arm how high, which way round, how bent at the
// elbow and which way that points, and for each leg how high, which way round and how bent at the knee. 3 degrees to one.
static const int8_t KEYS[] = {
    // breathe
    0, 0, 0, 1, 0, 0, 0, 0, 12, 17, 11, 20, 12, 17, 11, 20, 9, 10, 13, 9, 10, 13, 0, 0, 0, 0, 3, 3, 0, 0, 28, 7, 5, 13, 23, 23, 17, 10, 13, 10, 25, 13, 0, 1,
    0, 0, 0, -1, 5, 5, 0, 0, 39, 0, 2, 7, 28, 13, 13, 7, 16, 9, 31, 16, 0, 0, 0, 0, 0, -3, 0, 0, 0, 0, 53, 7, 9, 0, 53, 7, 9, 0, 7, 7, 5, 7, 7, 5,
    // armwave
    0, 0, 0, 0, -1, 0, 0, 0, 33, 8, 13, 0, 23, 8, -3, 0, 8, 7, 2, 8, 7, 18, 0, 0, 0, 0, -2, 0, 0, 0, 26, 8, 6, 0, 27, 8, 8, 0, 8, 7, 2, 8, 7, 18,
    0, 0, 0, 0, -1, 0, 0, 0, 22, 8, -4, 0, 34, 8, 14, 0, 8, 7, 6, 8, 7, 14, 0, 0, 0, 0, 0, 0, 0, 0, 23, 8, -12, 0, 39, 8, 12, 0, 8, 7, 13, 8, 7, 7,
    0, 0, 0, 0, 1, 0, 0, 0, 28, 8, -13, 0, 39, 8, 3, 0, 8, 7, 18, 8, 7, 2, 0, 0, 0, 0, 2, 0, 0, 0, 35, 8, -6, 0, 34, 8, -8, 0, 8, 7, 18, 8, 7, 2,
    0, 0, 0, 0, 1, 0, 0, 0, 39, 8, 4, 0, 28, 8, -14, 0, 8, 7, 14, 8, 7, 6, 0, 0, 0, 0, 0, 0, 0, 0, 38, 8, 12, 0, 23, 8, -12, 0, 8, 7, 7, 8, 7, 13,
    // sway
    0, 0, 0, 0, 4, 5, 0, 0, 13, 17, 20, 30, 28, 3, 13, 13, 10, 0, 0, 9, 10, 18, 0, 0, 0, 3, 1, 0, 0, 0, 12, 20, 23, 30, 18, 17, 20, 27, 8, 7, 11, 8, 7, 11,
    0, 0, 0, 0, -4, -5, 0, 0, 30, 3, 10, 13, 12, 23, 23, 30, 9, 10, 17, 10, 0, 1, 0, 0, 0, 0, -6, -5, 0, 0, 37, 0, 7, 10, 10, 27, 27, 30, 9, 10, 21, 11, 0, 0,
    // hula
    0, 0, -4, 5, 0, 0, 0, 0, 49, 10, 21, 0, 49, 10, 21, 0, 8, 7, 9, 8, 7, 9, 0, -3, -3, 4, 6, 0, 0, 0, 51, 10, 21, 0, 47, 10, 21, 0, 6, 7, 13, 10, 7, 4,
    0, -4, 0, 0, 8, 0, 0, 0, 51, 10, 21, 0, 46, 10, 21, 0, 5, 7, 15, 11, 7, 2, 0, -3, 3, -4, 6, 0, 0, 0, 51, 10, 21, 0, 47, 10, 21, 0, 6, 7, 13, 10, 7, 4,
    0, 0, 4, -5, 0, 0, 0, 0, 49, 10, 21, 0, 49, 10, 21, 0, 8, 7, 9, 8, 7, 9, 0, 3, 3, -4, -6, 0, 0, 0, 47, 10, 21, 0, 51, 10, 21, 0, 10, 7, 4, 6, 7, 13,
    0, 4, 0, 0, -8, 0, 0, 0, 46, 10, 21, 0, 51, 10, 21, 0, 11, 7, 2, 5, 7, 15, 0, 3, -3, 4, -6, 0, 0, 0, 47, 10, 21, 0, 51, 10, 21, 0, 10, 7, 4, 6, 7, 13,
    // circles
    0, 0, 0, -5, 0, 0, 0, 0, 51, 5, 4, 20, 51, 5, 4, 20, 9, 7, 7, 9, 7, 7, 0, -2, 0, -3, 14, 0, 0, 0, 53, 5, 4, 20, 42, 5, 4, 20, 13, 7, 16, 6, 7, 8,
    0, -3, 0, 3, 19, 0, 0, 0, 47, 5, 4, 20, 31, 5, 4, 20, 14, 7, 22, 5, 7, 11, 0, -2, 0, 8, 14, 0, 0, 0, 37, 5, 4, 20, 26, 5, 4, 20, 13, 7, 21, 6, 7, 13,
    0, 0, 0, 10, 0, 0, 0, 0, 28, 5, 4, 20, 28, 5, 4, 20, 9, 7, 14, 9, 7, 14, 0, 2, 0, 8, -14, 0, 0, 0, 26, 5, 4, 20, 37, 5, 4, 20, 6, 7, 13, 13, 7, 21,
    0, 3, 0, 3, -19, 0, 0, 0, 31, 5, 4, 20, 47, 5, 4, 20, 5, 7, 11, 14, 7, 22, 0, 2, 0, -3, -14, 0, 0, 0, 42, 5, 4, 20, 53, 5, 4, 20, 6, 7, 8, 13, 7, 16,
    // walk
    21, 0, 0, 1, 0, -3, 0, 0, -9, 30, 4, 0, 9, 30, 9, 0, 9, 30, 1, -7, 30, 4, 21, 0, 0, 1, 0, -2, 0, 0, -5, 30, 5, 0, 5, 30, 7, 0, 6, 30, 5, -5, 30, 15,
    21, 0, 0, 1, 0, 0, 0, 0, 0, 30, 5, 0, 0, 30, 6, 0, 1, 30, 2, 5, 30, 21, 21, 0, 0, 1, 0, 2, 0, 0, 5, 30, 7, 0, -5, 30, 5, 0, -4, 30, 1, 10, 30, 12,
    // lunge
    0, 0, 0, 1, 4, 0, 0, 0, 43, 0, 1, 0, 18, 0, 1, 0, 21, 4, 29, 17, 0, 0, 0, 0, 0, 3, 8, 0, 0, 0, 39, 0, 0, 0, 21, 0, 0, 0, 23, 4, 32, 18, 0, 0,
    0, 0, 0, 5, 2, 0, 0, 0, 20, 23, 7, 30, 20, 23, 7, 30, 13, 7, 17, 12, 7, 13, 0, 0, 0, -1, -1, 0, 0, 0, 50, 13, 7, 13, 40, 13, 7, 13, 7, 3, 5, 10, 3, 8,
    // twist
    0, 0, 0, 0, 3, 13, 0, 0, 21, 10, 21, 30, 17, 13, 23, 30, 10, 20, 21, 7, 3, 11, 0, 0, 0, 5, 0, 7, 0, 0, 19, 10, 22, 30, 19, 10, 22, 30, 11, 13, 24, 11, 13, 24,
    // charleston
    19, 0, 0, 1, 0, 0, 0, 0, -7, 27, 10, 0, 13, 27, 13, 0, 1, 27, 5, 2, 27, 8, 19, 0, 0, -2, 0, 0, 0, 0, -17, 25, 7, 0, 23, 27, 7, 0, 1, 27, 3, 28, 29, 1,
    19, 0, 0, 1, 0, 0, 0, 0, 0, 27, 13, 0, 0, 27, 13, 0, 2, 27, 8, 3, 27, 10, 19, 0, 0, 4, 0, 0, 0, 0, 13, 27, 13, 0, -10, 25, 7, 0, 3, 27, 7, -8, 27, 7,
    19, 0, 0, 7, 0, 0, 0, 0, 25, 27, 7, 0, -18, 25, 3, 0, -24, 29, 5, 7, 27, 11, 19, 0, 0, 3, 0, 0, 0, 0, 10, 27, 13, 0, -7, 27, 10, 0, -3, 27, 13, 3, 27, 7,
    19, 0, 0, 1, 0, 0, 0, 0, -3, 27, 13, 0, 10, 27, 13, 0, 11, 27, 20, 1, 27, 3, 19, 0, 0, 1, 0, 0, 0, 0, -7, 27, 10, 0, 15, 27, 13, 0, 5, 27, 11, 1, 27, 4,
    // kicks
    13, 0, 0, 3, 0, 0, 0, 0, 23, 5, 7, 30, 23, 5, 7, 30, 2, 20, 9, 3, 20, 11, 13, 0, 0, -1, 0, 0, 0, 0, 27, 3, 5, 30, 28, 3, 5, 30, 1, 20, 1, 19, 27, 23,
    13, 0, -2, -5, 0, 0, 0, 0, 32, 2, 3, 30, 33, 2, 3, 30, 0, 20, 0, 41, 27, 1, 13, 0, 0, -1, 0, 0, 0, 0, 28, 3, 5, 30, 28, 3, 5, 30, 1, 20, 2, 20, 27, 10,
    // run
    25, 0, 0, 5, 0, -5, 0, 5, -21, 30, 27, 0, 15, 30, 33, 0, 24, 30, 26, -10, 30, 3, 25, 0, 0, 5, 0, -3, 0, 2, -13, 30, 28, 0, 10, 30, 32, 0, 17, 30, 12, -7, 30, 25,
    25, 0, 0, 5, 0, 0, 0, 0, -3, 30, 30, 0, 0, 30, 30, 0, 8, 30, 9, 3, 30, 39, 25, 0, 0, 5, 0, 3, 0, 1, 10, 30, 32, 0, -13, 30, 28, 0, -2, 30, 5, 16, 30, 35,
    // skater
    0, 0, 0, 9, 7, 8, 0, 0, 10, 30, 10, 0, 32, 7, 5, 0, 9, 7, 17, -15, 20, 13, 0, 0, 0, 10, 9, 10, 0, 0, 7, 30, 13, 0, 35, 3, 3, 0, 11, 7, 21, -17, 17, 15,
    0, 0, 0, 5, 2, 0, 0, 6, 17, 20, 10, 0, 23, 17, 7, 0, 13, 0, 3, 5, 7, 13, 0, 0, 0, 5, -4, -5, 0, 8, 27, 10, 7, 0, 15, 27, 10, 0, 13, 0, 7, 11, 3, 7,
    // pirouette
    0, 0, 0, 1, 0, 0, 0, 0, 18, 27, 13, 30, 27, 2, 3, 30, 8, 20, 19, -5, 27, 10, 0, 0, 0, 0, 0, 0, 0, 0, 25, 20, 17, 30, 27, 10, 13, 30, 1, 0, 0, 22, 10, 39,
    0, 0, 0, -1, 0, 0, 0, 0, 40, 20, 20, 13, 40, 20, 20, 13, 0, 0, 0, 23, 8, 42, 0, 0, 0, -2, 0, 0, 0, 0, 53, 13, 15, 0, 53, 13, 15, 0, 0, 0, 0, 23, 8, 42,
    0, 0, 0, -2, 0, 0, 0, 0, 55, 13, 13, 0, 55, 13, 13, 0, 0, 0, 0, 23, 8, 42, 0, 0, 0, -1, 0, 0, 0, 0, 50, 13, 13, 0, 50, 13, 13, 0, 0, 0, 0, 23, 8, 41,
    0, 0, 0, 1, 0, 0, 0, 0, 33, 10, 7, 20, 33, 10, 7, 20, 1, 3, 2, 17, 13, 27, 0, 0, 0, 3, 0, 0, 0, 0, 27, 3, 3, 30, 27, 3, 3, 30, 9, 17, 17, 7, 13, 16,
    // arabesque
    21, 0, 0, 1, 0, 0, 0, 0, 19, 10, 7, 0, 19, 10, 7, 0, 4, 30, 8, 1, 30, 5, 21, 0, 0, -3, 0, 0, 0, 0, 53, 23, 3, 0, 40, 3, 3, 0, 0, 30, 0, -8, 30, 3,
    21, 0, 9, 4, 0, 0, 0, 0, 42, 27, 0, 0, 3, 20, 0, 0, 9, 30, 0, -21, 30, 1, 21, 0, 13, 4, 0, 0, 0, 0, 40, 28, 0, 0, -5, 28, 0, 0, 13, 30, 0, -25, 30, 0,
    21, 0, 14, 4, 0, 0, 0, 0, 39, 28, 0, 0, -7, 28, 0, 0, 14, 30, 0, -29, 30, 0, 21, 0, 10, 3, 0, 0, 0, 0, 41, 23, 0, 0, 10, 13, 0, 0, 10, 30, 1, -20, 30, 3,
    21, 0, 0, 1, 0, 0, 0, 0, 35, 7, 5, 0, 37, 0, 2, 0, 5, 30, 9, -5, 30, 10, 21, 0, 0, 3, 0, 0, 0, 0, 23, 7, 7, 0, 28, 0, 2, 0, 9, 30, 17, 6, 30, 15,
    // starjump
    0, 0, 2, 11, 0, 0, 3, 0, 10, 23, 10, 30, 10, 23, 10, 30, 21, 18, 36, 21, 18, 36, 0, 0, 0, 2, 0, 0, 0, 6, 30, 7, 3, 20, 30, 7, 3, 20, 7, 7, 7, 7, 7, 7,
    0, 0, 0, -3, 0, 0, 0, 26, 49, 2, 0, 0, 49, 2, 0, 0, 15, 0, 0, 15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 33, 3, 3, 20, 33, 3, 3, 20, 7, 3, 5, 7, 3, 5,
    0, 0, 2, 11, 0, 0, 3, 0, 10, 23, 10, 30, 10, 23, 10, 30, 21, 18, 36, 21, 18, 36, 0, 0, 0, 2, 0, 0, 0, 8, 50, 13, 3, 20, 50, 13, 3, 20, 3, 13, 7, 3, 13, 7,
    0, 0, 0, -9, 0, 0, 0, 27, 57, 10, 0, 0, 57, 10, 0, 0, -9, 30, 20, -9, 30, 20, 0, 0, 0, 0, 0, 0, 0, 7, 37, 13, 3, 20, 37, 13, 3, 20, 3, 13, 5, 3, 13, 5,
    // airturn
    0, 0, 0, 7, 0, 0, 0, 0, 17, 20, 13, 30, 30, 0, 3, 0, 17, 17, 30, 17, 17, 30, 0, 0, 0, 3, 0, 0, 0, 0, 23, 23, 13, 30, 23, 13, 10, 30, 13, 13, 23, 13, 13, 23,
    0, 0, 0, -1, 0, 0, 0, 14, 50, 13, 10, 0, 50, 13, 10, 0, 2, 3, 0, 2, 3, 0, 0, 0, 0, -2, 0, 0, 0, 28, 55, 13, 7, 0, 55, 13, 7, 0, 1, 0, 0, 13, 10, 29,
    0, 0, 0, -1, 0, 0, 0, 13, 43, 7, 3, 0, 43, 7, 3, 0, 5, 0, 0, 7, 3, 7, 0, 0, 0, 5, 0, 0, 0, 0, 30, 3, 2, 0, 30, 3, 2, 0, 15, 10, 27, 15, 10, 27,
    0, 0, 0, 1, 0, 0, 0, 0, 37, 3, 2, 0, 23, 3, 2, 0, 3, 3, 4, 15, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 23, 13, 7, 20, 27, 3, 3, 0, 11, 13, 20, 11, 7, 17,
    // leap
    25, 0, 0, 4, 0, 0, 0, 0, -13, 30, 3, 0, -13, 30, 3, 0, 13, 30, 25, -2, 30, 13, 25, 0, 0, 1, 0, 0, 0, 9, 13, 30, 3, 0, 17, 13, 3, 0, 21, 30, 10, -11, 30, 5,
    25, 0, 0, -3, 0, 0, 0, 26, 33, 28, 0, 0, 33, -7, 0, 0, 30, 30, 0, -27, 30, 1, 25, 0, 0, 0, 0, 0, 0, 12, 30, 23, 2, 0, 30, -2, 2, 0, 18, 30, 2, -20, 30, 8,
    25, 0, 0, 5, 0, 0, 0, 0, 10, 23, 3, 0, 13, 3, 3, 0, 13, 30, 21, -10, 30, 20, 25, 0, 0, 1, 0, 0, 0, 0, -3, 30, 3, 0, 10, 20, 3, 0, -5, 30, 5, 13, 30, 20,
    25, 0, 0, 1, 0, 0, 0, 0, -8, 30, 4, 0, 8, 30, 9, 0, -7, 30, 10, 6, 30, 3, 25, 0, 0, 2, 0, 0, 0, 0, 0, 30, 5, 0, -7, 30, 6, 0, 9, 30, 23, 0, 30, 7,
    // handstand
    0, 0, 0, 0, 0, 0, 0, 0, 50, 3, 0, 0, 50, 3, 0, 0, 3, 0, 0, 10, 0, 0, 0, 28, 0, 0, 0, 0, 0, 0, 57, 0, 0, 0, 57, 0, 0, 0, 5, 0, 3, 23, 0, 0,
    0, 60, 0, 0, 0, 0, 0, 0, 57, 0, 0, 0, 57, 0, 0, 0, 22, 0, 0, 22, 0, 0, 0, 61, 0, 0, 0, 0, 0, 0, 57, 0, 0, 0, 57, 0, 0, 0, 20, 30, 0, -20, 30, 0,
    0, 60, 0, 0, 0, 0, 0, 0, 57, 0, 0, 0, 57, 0, 0, 0, 1, 0, 0, 13, 7, 30, 0, 59, 0, 0, 0, 0, 0, 0, 57, 0, 0, 0, 57, 0, 0, 0, 24, 0, 0, 24, 0, 0,
    0, 29, 0, 0, 0, 0, 0, 0, 57, 0, 0, 0, 57, 0, 0, 0, 5, 0, 3, 25, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 53, 0, 0, 0, 53, 0, 0, 0, 5, 0, 5, 13, 0, 0,
    // headspin
    0, 0, 7, 20, 0, 0, 0, 0, 40, 20, 7, 0, 40, 20, 7, 0, 20, 17, 33, 20, 17, 33, 0, 50, 0, 0, 0, 0, 7, 0, 40, 13, 23, 30, 40, 13, 23, 30, 20, 20, 27, 13, 13, 17,
    0, 60, 0, 0, 0, 0, 0, 0, 39, 13, 25, 30, 39, 13, 25, 30, 21, 0, 0, 21, 0, 0, 0, 60, 0, 0, 0, 0, 0, 0, 39, 13, 25, 30, 39, 13, 25, 30, 26, 0, 0, 26, 0, 0,
    0, 60, 0, 0, 0, 0, 0, 0, 20, 7, 10, 30, 20, 7, 10, 30, 19, 10, 23, 19, 10, 23, 0, 60, 0, 0, 0, 0, 0, 0, 39, 13, 25, 30, 39, 13, 25, 30, 28, 0, 0, 28, 0, 0,
    0, 53, 0, 0, 0, 0, 7, 0, 40, 13, 23, 30, 40, 13, 23, 30, 17, 17, 23, 20, 20, 30, 0, 13, 0, 17, 0, 0, 0, 0, 40, 20, 7, 0, 40, 20, 7, 0, 23, 13, 30, 13, 13, 30,
    // cartwheel
    0, 0, 0, 0, 0, 0, 0, 0, 52, 0, 1, 0, 52, 0, 1, 0, 17, 0, 0, 17, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 52, 0, 1, 0, 52, 0, 1, 0, 20, 0, 0, 13, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 52, 0, 1, 0, 52, 0, 1, 0, 17, 0, 0, 17, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 52, 0, 1, 0, 52, 0, 1, 0, 13, 0, 0, 20, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 52, 0, 1, 0, 52, 0, 1, 0, 17, 0, 0, 17, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 52, 0, 1, 0, 52, 0, 1, 0, 20, 0, 0, 13, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 52, 0, 1, 0, 52, 0, 1, 0, 17, 0, 0, 17, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 52, 0, 1, 0, 52, 0, 1, 0, 13, 0, 0, 20, 0, 0,
    // backflip
    24, 0, 0, 9, 0, 0, 0, 0, -15, 30, 2, 0, -15, 30, 2, 0, 22, 30, 32, 22, 30, 32, 24, 0, 0, -3, 0, 0, 0, 12, 50, 29, 2, 0, 50, 29, 2, 0, 1, 30, 2, 1, 30, 2,
    24, 0, 0, 7, 0, 0, 0, 30, 27, 30, 10, 0, 27, 30, 10, 0, 33, 30, 37, 33, 30, 37, 24, 0, 0, 10, 0, 0, 0, 32, 20, 30, 13, 0, 20, 30, 13, 0, 37, 30, 41, 37, 30, 41,
    24, 0, 0, 4, 0, 0, 0, 16, 30, 30, 3, 0, 30, 30, 3, 0, 20, 30, 20, 20, 30, 20, 24, 0, 0, 7, 0, 0, 0, 0, 23, 30, 3, 0, 23, 30, 3, 0, 19, 30, 28, 19, 30, 28,
    24, 0, 0, 2, 0, 0, 0, 0, 13, 27, 3, 0, 13, 27, 3, 0, 5, 30, 7, 5, 30, 7, 24, 0, 0, 1, 0, 0, 0, 0, 20, 29, 2, 0, 20, 29, 2, 0, 1, 30, 2, 1, 30, 2,
};
// poses, whether they are danced again in the mirror, beats, how daring, what goes right round (1 the dancer on the
// spot, 2 over sideways, 3 over backwards, 4 nothing, but it goes somewhere), how many times, from and to where in the figure, and the pose to be caught in
struct Move {
  int16_t n, twice, beats, dare, spin, times, from, to, peak;
};
static const Move MOVES[] = {
    {4, 1, 8, -4, 0, 0, 0, 0, 2},  // breathe
    {8, 0, 4, -3, 0, 0, 0, 0, 2},  // armwave
    {4, 1, 4, -2, 0, 0, 0, 0, 3},  // sway
    {8, 0, 2, -2, 0, 0, 0, 0, 2},  // hula
    {8, 0, 8, -1, 0, 0, 0, 0, 7},  // circles
    {4, 1, 2, -1, 4, 0, 0, 256, 4},  // walk
    {4, 1, 8, 0, 0, 0, 0, 0, 1},  // lunge
    {2, 1, 2, 0, 0, 0, 0, 0, 2},  // twist
    {8, 0, 4, 0, 0, 0, 0, 0, 4},  // charleston
    {4, 1, 4, 1, 0, 0, 0, 0, 2},  // kicks
    {4, 1, 2, 1, 4, 0, 0, 256, 4},  // run
    {4, 1, 4, 1, 0, 0, 0, 0, 1},  // skater
    {8, 0, 8, 1, 1, 3, 30, 200, 4},  // pirouette
    {8, 0, 8, 0, 0, 0, 0, 0, 4},  // arabesque
    {8, 0, 4, 2, 0, 0, 0, 0, 2},  // starjump
    {8, 0, 4, 2, 1, 1, 46, 160, 3},  // airturn
    {8, 0, 4, 3, 4, 0, 0, 256, 2},  // leap
    {8, 0, 8, 3, 0, 0, 0, 0, 2},  // handstand
    {8, 0, 8, 4, 1, 4, 50, 205, 3},  // headspin
    {8, 0, 4, 4, 2, 0, 0, 256, 4},  // cartwheel
    {8, 0, 4, 4, 3, -1, 26, 142, 1},  // backflip
};
constexpr int32_t NMOVE = sizeof MOVES / sizeof MOVES[0];
constexpr int32_t KEPT = 2 * (int32_t)(sizeof KEYS);  // room for every pose and its mirror
static int16_t SINE[1024], FROM[NMOVE];
static int16_t* POSE = nullptr;
static uint16_t FADE[65], OUT[65];

// head, shoulders, elbows, hands, hips, knees, feet
static const uint32_t SUITS[6][7] = {
    {0xffe0a0, 0xff9030, 0xff5a20, 0xff2050, 0xffb040, 0xc030ff, 0x5a40ff},
    {0xd0fff0, 0x30e0c0, 0x20c0ff, 0x30ff70, 0x20d0d0, 0x2080ff, 0xc0ff20},
    {0xfff0d0, 0xff60b0, 0xff30a0, 0xffd020, 0xff80c0, 0x8040ff, 0x20e0ff},
    {0xf0ffe0, 0x90e030, 0xffe020, 0xff7010, 0xb0e040, 0x20d080, 0x10b0ff},
    {0xe0e8ff, 0x7090ff, 0xb050ff, 0xff40d0, 0x60a0ff, 0x30d0ff, 0xffa020},
    {0xffe8e0, 0xff5040, 0xffa020, 0xfff040, 0xff4070, 0xff30c0, 0x40ffb0},
};
static const int8_t KIND[NL] = {0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6};
constexpr int32_t NBONE = 12;
static const int8_t BONES[NBONE][3] = {{1, 2, 0}, {7, 8, 0}, {1, 7, 1}, {2, 8, 1}, {7, 9, 1}, {8, 10, 1}, {9, 11, 0}, {10, 12, 0}, {1, 3, 2}, {2, 4, 2}, {3, 5, 3}, {4, 6, 3}};
// where they stand: the spot, across and down, how tall, which side is their floor (1 the bottom, -1 the top, 2 the
// left, -2 the right), whose steps, mirrored, which suit
struct Spot {
  int8_t x, y, tall, up, v, mir, c;
};
static const int8_t LAYS[MOST] = {3, 7, 5, 4, 2, 3};
static const Spot STAGE[76] = {
    {32, 113, 77, 1, 0, 0, 0},
    {32, 13, 77, -1, 0, 0, 0},
    {3, 64, 62, 2, 0, 0, 0},
    {32, 64, 50, 1, 0, 0, 0}, {32, 64, 50, -1, 1, 0, 1},
    {32, 60, 50, 1, 0, 0, 0}, {32, 122, 50, 1, 1, 0, 1},
    {27, 119, 72, 1, 0, 0, 0}, {47, 40, 34, 1, 1, 1, 1},
    {32, 8, 50, -1, 0, 0, 0}, {32, 120, 50, 1, 1, 0, 1},
    {37, 9, 72, -1, 0, 0, 0}, {17, 118, 38, 1, 1, 1, 1},
    {3, 34, 58, 2, 0, 0, 0}, {60, 94, 58, -2, 1, 0, 1},
    {3, 33, 56, 2, 0, 0, 0}, {3, 95, 56, 2, 1, 1, 1},
    {32, 59, 52, 1, 1, 0, 1}, {18, 119, 52, 1, 0, 0, 0}, {46, 119, 52, 1, 0, 1, 0},
    {17, 58, 46, 1, 0, 0, 0}, {47, 58, 46, 1, 0, 1, 0}, {32, 121, 52, 1, 1, 0, 1},
    {32, 42, 36, 1, 0, 0, 0}, {32, 82, 36, 1, 1, 0, 1}, {32, 122, 36, 1, 0, 1, 0},
    {32, 64, 48, 1, 1, 0, 1}, {17, 64, 48, -1, 0, 0, 0}, {47, 64, 48, -1, 0, 1, 0},
    {32, 9, 38, -1, 0, 0, 0}, {3, 64, 54, 2, 1, 0, 1}, {32, 119, 38, 1, 0, 0, 0},
    {17, 64, 48, 1, 0, 0, 0}, {47, 64, 48, 1, 0, 1, 1}, {17, 64, 48, -1, 1, 0, 1}, {47, 64, 48, -1, 1, 1, 0},
    {17, 58, 46, 1, 0, 0, 0}, {47, 58, 46, 1, 0, 1, 0}, {17, 121, 46, 1, 1, 0, 1}, {47, 121, 46, 1, 1, 1, 1},
    {32, 9, 44, -1, 0, 0, 0}, {32, 119, 44, 1, 0, 0, 0}, {3, 64, 29, 2, 1, 0, 1}, {60, 64, 29, -2, 1, 0, 1},
    {32, 44, 38, 1, 1, 0, 1}, {15, 84, 38, 1, 0, 0, 0}, {49, 84, 38, 1, 0, 1, 0}, {32, 123, 38, 1, 1, 0, 1},
    {32, 82, 40, 1, 1, 0, 1}, {15, 42, 38, 1, 0, 0, 0}, {49, 42, 38, 1, 0, 1, 0}, {15, 122, 38, 1, 0, 0, 0}, {49, 122, 38, 1, 0, 1, 0},
    {32, 122, 64, 1, 1, 0, 1}, {12, 46, 30, 1, 0, 0, 0}, {52, 46, 30, 1, 0, 1, 0}, {11, 82, 28, 1, 0, 0, 0}, {53, 82, 28, 1, 0, 1, 0},
    {16, 42, 38, 1, 0, 0, 0}, {48, 42, 38, 1, 0, 1, 0}, {16, 82, 38, 1, 1, 0, 1}, {48, 82, 38, 1, 1, 1, 1}, {16, 122, 38, 1, 0, 0, 0}, {48, 122, 38, 1, 0, 1, 0},
    {3, 22, 29, 2, 0, 0, 0}, {60, 22, 29, -2, 0, 0, 0}, {3, 64, 29, 2, 1, 0, 1}, {60, 64, 29, -2, 1, 0, 1}, {3, 106, 29, 2, 0, 1, 0}, {60, 106, 29, -2, 0, 1, 0},
    {13, 64, 44, 1, 0, 0, 0}, {32, 64, 44, 1, 1, 0, 1}, {51, 64, 44, 1, 0, 1, 0}, {13, 64, 44, -1, 0, 0, 0}, {32, 64, 44, -1, 1, 0, 1}, {51, 64, 44, -1, 0, 1, 0},
};
static const uint8_t MUCH[7] = {90, 110, 190, 255, 90, 190, 255};  // how much of a wake each leaves
static const uint8_t REST[NL] = {242, 212, 212, 170, 170, 130, 130, 136, 136, 74, 74, 12, 12};  // how high each hangs on somebody standing, 256 to the top

float bodyK = 0.0f, castK = 2.0f, daringK = 0.0f, wakeK = 0.06f;  // where the Lab opens them

struct Voice {
  int32_t a, b, pa, pb, ma, mb, k, ex[3], tr[3], ox, foot, fx, base, lift, top, face, aim, J[NL * 3];
};
struct Dancer {
  int32_t X, Y, S, up, fx, fy, hx, hy, v, mir, c, hop, off[NL * 2], at[NL * 2], pen[NL * 2], z[NL], go[NL];
};
struct Ring {
  int32_t x, y, w, r, a, S, c;
};
static Voice V[2];
static Dancer D[MOST];
static Ring ring[16];
static uint32_t* BUF = nullptr;
static uint32_t* air = nullptr;
static uint32_t ramp[15 * 64], rs;
static int32_t tt, acc, k1, k3, k4, want, nd, lay, stay, left, catchAt, hold, last[3], view;
static int32_t str, loose, act, seed, suit[2], old[2], dyed, nring, hit[2], hot[2];
static bool init, moved, came;
static int32_t P[CH], Q[CH], R[3], L[6], LEFT[LONG];

static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t sn(int32_t a) { return SINE[a & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[(a + 256) & 1023]; }
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }
static int32_t root(int32_t v) {
  int32_t o = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(o + b) * (o + b) <= v) o += b;
  return o;
}
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}

void setup() {
  if (BUF) return;
  BUF = (uint32_t*)PFMem::alloc(N * 4 * 2 + KEPT * 2);
  if (!BUF) return;
  air = BUF + N;
  POSE = (int16_t*)(air + N);
  memset(air, 0, N * 4);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  // every pose of every figure written out, in 4096ths of a turn, and the lift in 4096ths of a dancer
  int32_t at = 0, to = 0;
  for (int32_t w = 0; w < NMOVE; w++) {
    const Move& m = MOVES[w];
    FROM[w] = (int16_t)to;
    for (int32_t r = 0; r <= m.twice; r++)
      for (int32_t i = 0; i < m.n; i++)
        for (int32_t c = 0; c < CH; c++) {
          int32_t j = c, z = 1;
          if (r) {
            if (c == 1 || c == 4 || c == 5) z = -1;
            else if (c >= 16) j = c < 19 ? c + 3 : c - 3;
            else if (c >= 8) j = c < 12 ? c + 4 : c - 4;
          }
          const int32_t v = KEYS[at + i * CH + j] * z;
          POSE[to++] = (int16_t)(c == 7 ? v * 40 : (v * 2185) >> 6);
        }
    at += m.n * CH;
  }
  for (int32_t i = 0; i < 65; i++) FADE[i] = (uint16_t)(((64 - i) * (64 - i)) >> 4);
  for (int32_t i = 0; i < 65; i++) OUT[i] = (uint16_t)root((4096 - i * i) * 16);
}

// the pose a figure is in, ph into it in 65536ths of a beat, drawn smoothly through the ones written down
static void pose(int32_t* out, int32_t which, int32_t ph, int32_t mir) {
  const Move& m = MOVES[which];
  const int32_t n = m.n << m.twice, u = (ph >> 8) * n / m.beats, i = u >> 8, t = u & 255;
  const int16_t* from = POSE + FROM[which];
  const int16_t *a = from + ((i + n - 1) % n) * CH, *b = from + (i % n) * CH, *c = from + ((i + 1) % n) * CH, *d = from + ((i + 2) % n) * CH;
  for (int32_t q = 0; q < CH; q++) {
    int32_t j = q, z = 1;
    if (mir) {
      if (q < 2 || q == 4 || q == 5) z = -1;
      else if (q >= 16) j = q < 19 ? q + 3 : q - 3;
      else if (q >= 8) j = q < 12 ? q + 4 : q - 4;
    }
    const int32_t p0 = a[j], p1 = b[j], p2 = c[j], p3 = d[j];
    out[q] = z * (p1 + (((p2 - p0 + (((2 * p0 - 5 * p1 + 4 * p2 - p3 + (((3 * p1 - p0 - 3 * p2 + p3) * t) >> 8)) * t) >> 8)) * t) >> 9));
  }
}
// how far round it has gone, 1024 to the turn
static int32_t rounds(int32_t which, int32_t ph, int32_t mir) {
  const Move& m = MOVES[which];
  const int32_t pr = ph / (m.beats * 16);
  if (!m.spin || m.spin == 4) return 0;
  if (m.spin == 2) return (mir ? -pr : pr) >> 2;
  const int32_t w = clip((pr - m.from * 16) * 64 / (m.to - m.from), 0, 1024), e = (((w * w) >> 10) * (3072 - 2 * w)) >> 10;
  return m.times * (mir && m.spin == 1 ? -e : e);
}

static void turned(int32_t x, int32_t y, int32_t z, int32_t a, int32_t b, int32_t c) {
  int32_t k = cs(a), s = sn(a), t = (y * k - z * s) >> 14;
  z = (y * s + z * k) >> 14;
  y = t;
  k = cs(b);
  s = sn(b);
  t = (x * k + y * s) >> 14;
  y = (y * k - x * s) >> 14;
  k = cs(c);
  s = sn(c);
  R[0] = (t * k + z * s) >> 14;
  R[1] = y;
  R[2] = (z * k - t * s) >> 14;
}
// an arm or a leg: where its middle joint and its end are from where it hangs, one long and then two
static void limb(int32_t sd, int32_t e, int32_t p, int32_t f, int32_t r, int32_t one, int32_t two, bool knee) {
  const int32_t se = sn(e), ce = cs(e), sp = sn(p), cp = cs(p), sf = sn(f), cf = cs(f);
  const int32_t dx = sd * ((se * cp) >> 14), dz = (se * sp) >> 14, ax = sd * ((ce * cp) >> 14), az = (ce * sp) >> 14;
  int32_t ux = -ax, uy = -se, uz = -az;
  if (!knee) {
    const int32_t sr = sn(r), cr = cs(r);
    ux = (cr * ax - sr * sd * sp) >> 14;
    uy = (cr * se) >> 14;
    uz = (cr * az + sr * cp) >> 14;
  }
  L[0] = (dx * one) >> 14;
  L[1] = (-ce * one) >> 14;
  L[2] = (dz * one) >> 14;
  L[3] = L[0] + ((((dx * cf + ux * sf) >> 14) * two) >> 14);
  L[4] = L[1] + ((((-ce * cf + uy * sf) >> 14) * two) >> 14);
  L[5] = L[2] + ((((dz * cf + uz * sf) >> 14) * two) >> 14);
}

// one tick of one set of steps: the pose, the joints, and where the floor is under them
static bool step(Voice& v, bool go) {
  if (go) {
    v.pa += STEP;
    v.pb += STEP;
    v.face += clip(v.aim - v.face, -2, 2);
    if (v.k < 256) v.k = imin(v.k + 9, 256);
    for (int32_t i = 0; i < 3; i++) v.ex[i] -= v.ex[i] / 9 + (v.ex[i] > 0 ? 1 : v.ex[i] < 0 ? -1 : 0);
  }
  const Move& m = MOVES[v.b];
  const int32_t len = m.beats * 65536;
  pose(P, v.b, v.pb % len, v.mb);
  if (v.k < 256) {
    const int32_t e = (v.k * v.k * (768 - 2 * v.k)) >> 16;
    pose(Q, v.a, v.pa % (MOVES[v.a].beats * 65536), v.ma);
    for (int32_t c = 0; c < CH; c++) P[c] = Q[c] + (((P[c] - Q[c]) * e) >> 8);
  }
  const int32_t gone = rounds(v.b, v.pb % len, v.mb);
  v.tr[0] = m.spin == 1 ? gone : 0;
  v.tr[1] = m.spin == 2 ? gone : 0;
  v.tr[2] = m.spin == 3 ? gone : 0;
  const int32_t yaw = (P[0] >> 2) + v.tr[0] + v.ex[0] + v.face + view, roll = (P[1] >> 2) + v.tr[1] + v.ex[1], pitch = (P[2] >> 2) + v.tr[2] + v.ex[2];
  const int32_t bend = P[3] >> 2, side = P[4] >> 2, twist = P[5] >> 2, nod = P[6] >> 2;
  int32_t* J = v.J;
  const auto hips = [&](int32_t j, int32_t x, int32_t y, int32_t z) {
    turned(x, y, z, pitch, roll, yaw);
    J[j * 3] = R[0];
    J[j * 3 + 1] = R[1];
    J[j * 3 + 2] = R[2];
  };
  const auto chest = [&](int32_t j, int32_t x, int32_t y, int32_t z) {
    turned(x, y, z, bend, side, twist);
    hips(j, R[0], R[1], R[2]);
  };
  chest(0, 0, 1190 + ((560 * cs(nod)) >> 14), (560 * sn(nod)) >> 14);
  for (int32_t q = 0; q < 2; q++) {
    const int32_t sd = q ? -1 : 1, a = 8 + q * 4, l = 16 + q * 3;
    limb(sd, P[a] >> 2, P[a + 1] >> 2, P[a + 2] >> 2, P[a + 3] >> 2, 700, 740, false);
    chest(1 + q, sd * 455, 1190, 0);
    chest(3 + q, sd * 455 + L[0], 1190 + L[1], L[2]);
    chest(5 + q, sd * 455 + L[3], 1190 + L[4], L[5]);
    limb(sd, P[l] >> 2, P[l + 1] >> 2, P[l + 2] >> 2, 0, 1010, 1010, true);
    hips(7 + q, sd * 230, 0, 0);
    hips(9 + q, sd * 230 + L[0], L[1], L[2]);
    hips(11 + q, sd * 230 + L[3], L[4], L[5]);
  }
  // it stands on whatever is lowest
  static const int8_t ENDS[6] = {11, 12, 5, 6, 9, 10};
  int32_t lo = J[1] - 330, on = 0;
  for (const int8_t j : ENDS)
    if (J[j * 3 + 1] < lo) {
      lo = J[j * 3 + 1];
      on = j;
    }
  const int32_t lift = imax(P[7], 0), x = J[on * 3];
  v.base = lo - 170;
  // and what it stands on stays where it is, so the rest of it moves
  if (go) {
    if (on == v.foot && lift < 80) v.ox += clip(v.fx - x, -300, 300);
    v.ox = m.spin == 4 ? clip(v.ox, -1050, 1050) : clip(v.ox - (v.ox >> 4), -800, 800);
    v.top = imax(v.top, lift);
  }
  v.foot = on;
  v.fx = x;
  const bool came = v.lift > 90 && lift <= 90 && v.top > 300;
  v.lift = lift;
  if (came) v.top = 0;
  return came;
}

// the next figure, as daring as the knob asks and not one of the last few. The first is the most daring there
// is, and after the lamps have been loose the most daring of six, but no turn on the spot, narrow half the time.
static int32_t choose(bool first) {
  int32_t c = 0, best = -99;
  for (int32_t i = 0, n = 0; i < 80 && n < (!first ? 1 : init ? 6 : 40); i++) {
    const int32_t q = rnd(NMOVE), d = MOVES[q].dare;
    if (iabs(d * 64 - k3 - 35) > 105 || (first && MOVES[q].spin == 1) || (i < 40 && (q == last[0] || q == last[1] || q == last[2]))) continue;
    n++;
    if (d > best) {
      best = d;
      c = q;
    }
  }
  last[0] = last[1];
  last[1] = last[2];
  last[2] = c;
  return c;
}
static void start(Voice& v, int32_t c, int32_t mir) {
  for (int32_t i = 0; i < 3; i++) v.ex[i] = ((v.ex[i] + v.tr[i] + 512) & 1023) - 512;
  v.a = v.b;
  v.pa = v.pb;
  v.ma = v.mb;
  v.b = c;
  v.pb = 0;
  v.mb = mir;
  v.k = 0;
  v.aim = rnd(161) - 80;
}
static void suits() {
  const int32_t a = rnd(36);
  old[0] = suit[0];
  old[1] = suit[1];
  suit[0] = a;
  suit[1] = (a + 1 + rnd(35)) % 36;
  dyed = 0;
}
static void phrase(bool first) {
  // whoever has gone off somewhere comes back the same way
  const bool back = !first && !came && MOVES[V[0].b].spin == 4;
  const int32_t c = back ? V[0].b : choose(first), mir = back ? 1 - V[0].mb : rnd(2), beats = MOVES[c].beats;
  came = back;
  left = (MOVES[c].spin == 4 ? 4 : first || beats == 8 || rnd(3) ? 8 : 4) * 65536;
  // every other phrase or so they take up new places
  if (!first && --stay <= 0) {
    stay = 1 + rnd(2);
    const int32_t m = LAYS[nd - 1];
    lay = (lay + 1 + rnd(m - 1)) % m;
    moved = true;
    suits();
  }
  start(V[0], c, mir);
  // the other side mostly does the same, and now and then has ideas of its own
  if (!first && !back && rnd(10) < 3) {
    const int32_t c2 = choose(false), mir2 = rnd(2);
    start(V[1], c2, mir2);
  } else start(V[1], c, mir);
  catchAt = !first && rnd(5) < 2 ? left - MOVES[c].peak * beats * 65536 / (MOVES[c].n << MOVES[c].twice) : -1;
}

// What the lamps leave in the air, a word to a LED: the tick it was lit, how brightly, and in which colour. A new
// stroke goes over an old one only where it is brighter than what is left of it.
static void stroke(int32_t x, int32_t y, int32_t r, uint32_t c, int32_t a) {
  const int32_t inv = 4194304 / (r * r);
  r = (r * 7) >> 3;
  const int32_t x0 = imax((x - r + 32) >> 6, 0), x1 = imin((x + r - 32) >> 6, W - 1), y0 = imax((y - r + 32) >> 6, 0), y1 = imin((y + r - 32) >> 6, H - 1);
  const int32_t rr = r * r;
  const uint32_t now = (uint32_t)tt & 65535;
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t dy = j * 64 + 32 - y, d0 = dy * dy;
    uint32_t* p = air + j * W;
    for (int32_t i = x0, dx = x0 * 64 + 32 - x; i <= x1; i++, dx += 64) {
      const int32_t d = d0 + dx * dx;
      if (d >= rr) continue;
      const uint32_t v = p[i];
      const int32_t l = (FADE[(d * inv) >> 16] * a) >> 8, age = (int32_t)((now - (v >> 16)) & 65535);
      if (l * LONG >= (int32_t)((v >> 8) & 255) * (LONG - age)) p[i] = (now << 16) | ((uint32_t)l << 8) | c;
    }
  }
}
static void along(int32_t x, int32_t y, int32_t X, int32_t Y, int32_t r, int32_t c, int32_t q, int32_t a) {
  const int32_t dx = X - x, dy = Y - y, n = imax(iabs(dx), iabs(dy)) * 4 / (r * 3) + 1;
  for (int32_t o = 1; o <= n; o++) stroke(x + dx * o / n, y + dy * o / n, r, (uint32_t)(o * 2 < n ? c : q), a);
}
// how whole a limb is, 256 or less the more its lamps have come apart
static int32_t apart(int32_t x, int32_t y, int32_t X, int32_t Y, int32_t S) { return clip((S * 7 - imax(iabs(X - x), iabs(Y - y)) * 16) * 128 / S, 0, 256); }

// the lamps where they are now, in 64ths of a LED
static void place(bool fresh) {
  for (int32_t i = 0; i < nd; i++) {
    Dancer& d = D[i];
    const Voice& v = V[d.v];
    const int32_t thin = 90 + d.S / 60 + ((imax(k4, 0) * (d.S / 40)) >> 8);
    for (int32_t j = 0; j < NL; j++) {
      const int32_t g = d.mir && j ? ((j - 1) ^ 1) + 1 : j, z = v.J[g * 3 + 2];
      const int32_t X = ((v.J[g * 3] + v.ox) * (d.mir ? -d.S : d.S)) >> 12, Y = ((v.J[g * 3 + 1] - v.base + ((v.lift * d.hop) >> 8) - (z >> 3)) * d.S) >> 12;
      int32_t x = d.X + X * d.fx + Y * d.hx, y = d.Y + X * d.fy + Y * d.hy;
      const int32_t m = i * NL + j, far = clip(loose * 2 - ((m * 37) & 255), 0, 256), e = imax((far * far * (768 - 2 * far)) >> 16, str);
      if (e) {
        const int32_t tx = (2 << 6) + ((((m * 49471 + seed) & 65535) * 60) >> 10), ty = (4 << 6) + ((((m * 37345 + seed * 3) & 65535) * 120) >> 10);
        const int32_t rest = (d.S * REST[j]) >> 8;
        // on a bow, half of them one way round and half the other
        const int32_t u = tx - d.X - rest * d.hx, w = ty - d.Y - rest * d.hy, bow = (sn(far * 2) * (m & 1 ? 110 : -110)) >> 14;
        x += ((u + ((sn(tt * 3 + m * 77) * far) >> 14)) * e - w * bow) >> 8;
        y += ((w + ((sn(tt * 2 + m * 131) * far) >> 14)) * e + u * bow) >> 8;
      }
      int32_t &ox = d.off[j * 2], &oy = d.off[j * 2 + 1], &px = d.at[j * 2], &py = d.at[j * 2 + 1];
      if (fresh) {
        ox = px - x;
        oy = py - y;
      }
      x += ox;
      y += oy;
      ox -= ox / 10;
      oy -= oy / 10;
      const int32_t run = clip((iabs(x - px) + iabs(y - py)) * 8000 / d.S - 12, 0, 220);
      d.go[j] += (run - d.go[j]) >> (run > d.go[j] ? 2 : 4);
      int32_t &u = d.pen[j * 2], &w = d.pen[j * 2 + 1];
      if (imax(iabs(x - u), iabs(y - w)) >= 48) {
        along(u, w, x, y, thin, d.c * 7 + KIND[j], d.c * 7 + KIND[j], (MUCH[KIND[j]] * (512 - loose)) >> 9);
        u = x;
        w = y;
      }
      px = x;
      py = y;
      d.z[j] = z;
    }
    // what moves can leave more than a line: whole arms and legs, one print every twelve ticks and
    // every eighteen when there are six of them, that stay put and fade
    const int32_t every = 12 + imax(nd - 3, 0) * 2;
    if (k4 > 24 && (tt + i * 3) % every == 0)
      for (int32_t b = 0; b < NBONE; b++) {
        const int32_t p = BONES[b][0], q = BONES[b][1], x = d.at[p * 2], y = d.at[p * 2 + 1], X = d.at[q * 2], Y = d.at[q * 2 + 1];
        const int32_t a = ((d.go[p] + d.go[q]) * k4 * apart(x, y, X, Y, d.S)) >> 16;
        if (a > 24) along(x, y, X, Y, thin, d.c * 7 + KIND[p], d.c * 7 + KIND[q], imin(a, 255));
      }
  }
}
static bool stage() {
  const int32_t was = nd;
  nd = want;
  // the same places never quite twice: nearer or farther, a little to one side
  const int32_t zoom = 200 + rnd(84);
  const int32_t dx = (rnd(13) - 6) * 64;
  const int32_t dy = (rnd(13) - 6) * 64;
  int32_t from = 0;
  for (int32_t i = 1; i < nd; i++) from += LAYS[i - 1] * i;
  for (int32_t i = nd - 1; i >= 0; i--) {
    const Spot& g = STAGE[from + lay * nd + i];
    Dancer& d = D[i];
    if (was && i >= was) {
      memcpy(d.at, D[i % was].at, sizeof d.at);
      memcpy(d.pen, D[i % was].pen, sizeof d.pen);
      memcpy(d.go, D[i % was].go, sizeof d.go);
    }
    d.X = 2048 + (g.x - 32) * (zoom >> 2) + dx;
    d.Y = 4096 + (g.y - 64) * (zoom >> 2) + dy;
    d.S = g.tall * (zoom >> 2);
    d.up = g.up;
    d.fx = iabs(g.up) & 1;
    d.fy = iabs(g.up) >> 1;
    d.hx = g.up & 1 ? 0 : g.up >> 1;
    d.hy = g.up & 1 ? -g.up : 0;
    d.v = g.v;
    d.mir = g.mir;
    d.c = g.c;
    d.hop = nd == 1 ? 230 : nd == 2 || nd == 4 ? 150 : 190;
    memset(d.off, 0, sizeof d.off);
    memset(d.z, 0, sizeof d.z);
  }
  return was > 0;
}
// one of the six suits with its red, green and blue in one of six orders
static uint32_t shade(int32_t q, int32_t c) {
  const uint32_t v = SUITS[q % 6][c], e[3] = {v >> 16, (v >> 8) & 255, v & 255};
  const int32_t o = q / 6, a = o % 3, b = (a + 1 + (o > 2 ? 1 : 0)) % 3;
  return (e[a] << 16) | (e[b] << 8) | e[3 - a - b];
}
static void dye() {
  for (int32_t g = 0; g < 2; g++)
    for (int32_t c = 0; c < 7; c++) {
      const uint32_t a = shade(old[g], c), b = shade(suit[g], c);
      const auto m = [&](int32_t h) {
        const int32_t f = (int32_t)((a >> h) & 255);
        return f + ((((int32_t)((b >> h) & 255) - f) * dyed) >> 8);
      };
      const int32_t r = m(16), q = m(8), u = m(0);
      uint32_t* to = ramp + (g * 7 + c) * 64;
      for (int32_t l = 0; l < 64; l++) to[l] = ((uint32_t)(r * l / 63) << 20) | ((uint32_t)(q * l / 63) << 10) | (uint32_t)(u * l / 63);
    }
  for (int32_t l = 0; l < 64; l++) ramp[14 * 64 + l] = (uint32_t)(255 * l / 63) * 0x100401u;
}

static void tick() {
  tt++;
  view = (sn(tt * 7 / 13) * 42 + sn(tt * 5 / 23) * 34) >> 14;
  str += clip(imax(-k1, 0) - str, -8, 8);
  bool go = true, fresh = false;
  // now and then the lamps come loose, wander off, and are somebody else when they come back
  if (--act <= 0) {
    if (act == 0) seed = rnd(65536);
    loose = clip(act > -230 ? loose + 3 : loose - 3, 0, 256);
    go = false;
    if (act == -200) {
      suits();
      phrase(true);
    }
    if (act < -230 && !loose) act = 2000 + rnd(1200);
  }
  if (dyed < 256) {
    dyed = imin(dyed + 4, 256);
    dye();
  }
  // or everybody stops dead where they are, and there is nobody
  if (hold) {
    hold--;
    go = false;
  }
  if (go) {
    left -= STEP;
    if (catchAt >= 0 && left <= catchAt) {
      hold = 44 + rnd(24);
      catchAt = -1;
    }
    // a walk that has come to the edge turns round on the next beat
    const Voice& v = V[0];
    const bool edge = MOVES[v.b].spin == 4 && iabs(v.ox) >= 1050 && v.pb > 65536 && left % 65536 < STEP;
    if (left <= 0 || edge) phrase(false);
  }
  for (int32_t i = 0; i < 2; i++) {
    if (hit[i] >= 0 && ++hit[i] > 60) hit[i] = -1;
    const int32_t top = V[i].top;
    if (!step(V[i], go)) continue;
    hit[i] = 0;
    hot[i] = clip(top >> 2, 60, 256);
    for (int32_t j = 0; j < nd; j++) {
      const Dancer& d = D[j];
      if (d.v != i) continue;
      if (nring == 12) memmove(ring, ring + 1, sizeof(Ring) * --nring);
      const int32_t X = ((V[i].J[V[i].foot * 3] + V[i].ox) * (d.mir ? -d.S : d.S)) >> 12;
      ring[nring++] = {d.X + X * d.fx, d.Y + X * d.fy, d.fy, 0, hot[i], d.S, d.c};
    }
  }
  for (int32_t i = 0; i < nring; i++) ring[i].r++;
  if (nring && ring[0].r > 45) memmove(ring, ring + 1, sizeof(Ring) * --nring);
  if (want != nd) {
    lay = 0;
    moved = true;
  }
  if (moved) fresh = stage();
  moved = false;
  place(fresh);
}

void update(float dt, const InputFrame& input) {
  if (!BUF) return;
  PFParams::apply(input, 0, &bodyK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &castK, 1.0f, 6.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &daringK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &wakeK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(bodyK, -256, 256);
  k3 = knob256(daringK, -256, 256);
  k4 = knob256(wakeK, -256, 256);
  want = (knob256(castK, 256, 1536) + 128) >> 8;
  if (!init) {
    rs = esp_random();
    if (!rs) rs = 1;
    memset(V, 0, sizeof V);
    memset(D, 0, sizeof D);
    V[0].foot = V[1].foot = -1;
    last[0] = last[1] = last[2] = -1;
    hit[0] = hit[1] = catchAt = -1;
    stay = 2;
    suit[1] = 1;
    seed = rnd(65536);
    tt = rnd(30000);
    suits();
    suits();
    act = 1500 + rnd(1200);
    str = imax(-k1, 0);
    dye();
    phrase(true);
    V[0].k = V[1].k = 256;
    for (int32_t i = 0; i < 60; i++) {
      tick();
      if (!i) memset(air, 0, N * 4);
    }
    init = true;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// a soft round light laid on the panel, x, y and r in 64ths of a LED. The last eighth of the way out no LED would show
static void spot(int32_t x, int32_t y, int32_t r, int32_t c, int32_t a) {
  const int32_t inv = 4194304 / (r * r);
  r = (r * 7) >> 3;
  const int32_t x0 = imax((x - r + 32) >> 6, 0), x1 = imin((x + r - 32) >> 6, W - 1), y0 = imax((y - r + 32) >> 6, 0), y1 = imin((y + r - 32) >> 6, H - 1);
  if (x0 > x1 || y0 > y1 || a <= 0) return;
  const int32_t rr = r * r;
  const uint32_t* at = ramp + c * 64;
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t dy = j * 64 + 32 - y, d0 = dy * dy;
    uint32_t* p = BUF + j * W;
    for (int32_t i = x0, dx = x0 * 64 + 32 - x; i <= x1; i++, dx += 64) {
      const int32_t d = d0 + dx * dx;
      if (d >= rr) continue;
      const uint32_t v = p[i] + at[(FADE[(d * inv) >> 16] * a) >> 10], m = v & 0x10040100u;
      p[i] = (v | (m - (m >> 8))) & 0x0ff3fcffu;
    }
  }
}
// light laid along a limb, going over from the colour of one end to the colour of the other. It shows where it is
// brighter than what is there, a colour at a time, so limbs that cross do not burn out to white.
static void bone(int32_t x, int32_t y, int32_t X, int32_t Y, int32_t r, int32_t c, int32_t q, int32_t a) {
  const int32_t inv = 4194304 / (r * r);
  r = (r * 7) >> 3;
  const int32_t dx = X - x, dy = Y - y, len = root(dx * dx + dy * dy) + 1, ux = dx * 4096 / len, uy = dy * 4096 / len;
  const int32_t y0 = imax((imin(y, Y) - r + 32) >> 6, 0), y1 = imin((imax(y, Y) + r - 32) >> 6, H - 1);
  const int32_t xa = imax((imin(x, X) - r + 32) >> 6, 0), xb = imin((imax(x, X) + r - 32) >> 6, W - 1);
  const int32_t rr = r * r, il = 65536 / len;
  const uint32_t *C = ramp + c * 64, *Q0 = ramp + q * 64;
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t py = j * 64 + 32 - y;
    int32_t x0 = xa, x1 = xb;
    // only the part of the row that is near enough to the line
    if (iabs(uy) > 400) {
      const int32_t m = py * ux / uy, w = r * 4096 / iabs(uy);
      x0 = imax(x0, (x + m - w + 32) >> 6);
      x1 = imin(x1, (x + m + w - 32) >> 6);
    }
    const int32_t px = x0 * 64 + 32 - x;
    int32_t u = px * ux + py * uy, v = px * uy - py * ux;
    uint32_t* p = BUF + j * W;
    for (int32_t i = x0; i <= x1; i++, u += ux * 64, v += uy * 64) {
      const int32_t e = v >> 12, f = u >> 12, o = f < 0 ? f : f > len ? f - len : 0, d = e * e + o * o;
      if (d >= rr) continue;
      const int32_t l = (FADE[(d * inv) >> 16] * a) >> 10, k = (l * clip((f * il) >> 10, 0, 64)) >> 6;
      const uint32_t g = p[i], n = C[l - k] + Q0[k], t = ((g | 0x10040100u) - n) & 0x10040100u, m = t - (t >> 8);
      p[i] = (g & m) | (n & ~m);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!BUF) {
    PFCanvas::clear();
    PFCanvas::present();
    return;
  }
  const uint32_t now = (uint32_t)tt & 65535;
  // how much of a wake is left at every age. The more of them dance, the sooner it goes, or they would drown in it.
  const int32_t length = 4 + (k4 < 0 ? ((k4 + 256) * 70) >> 8 : 70 + ((k4 * (126 - imax(nd - 2, 0) * 24)) >> 8)), keep = clip(k4, 0, 256);
  for (int32_t q = 0; q < LONG; q++) {
    const int32_t f = imax(256 - q * 256 / length, 0), g = (f * f) >> 8;
    LEFT[q] = g + ((((f * 3) >> 2) - g) * keep >> 8);
  }
  for (int32_t p = 0; p < N; p++) {
    const uint32_t v = air[p];
    BUF[p] = 0;
    if (!v) continue;
    const uint32_t age = (now - (v >> 16)) & 65535;
    if (age < (uint32_t)LONG) BUF[p] = ramp[(v & 255) * 64 + ((uint32_t)(LEFT[age] * (int32_t)((v >> 8) & 255)) >> 10)];
    else air[p] = 0;
  }
  for (int32_t e = 0; e < nring; e++) {
    const Ring& r = ring[e];
    const int32_t R0 = (r.S * (6 + r.r)) >> 6, a = (r.a * (45 - r.r)) >> 6;
    if (R0 < 64) continue;
    for (int32_t i = -R0; i <= R0; i += 80) {
      const int32_t y = (OUT[iabs(i) * 64 / R0] * (R0 >> 2)) >> 8;
      if (r.w) {
        spot(r.x + y, r.y + i, 100, r.c * 7 + 6, a);
        spot(r.x - y, r.y + i, 100, r.c * 7 + 6, a);
        continue;
      }
      spot(r.x + i, r.y + y, 100, r.c * 7 + 6, a);
      spot(r.x + i, r.y - y, 100, r.c * 7 + 6, a);
    }
  }
  for (int32_t i = 0; i < nd; i++) {
    const Dancer& d = D[i];
    const int32_t S = d.S, suitAt = d.c * 7;
    const int32_t h = hit[d.v], glow = imax(k1, 0), lit = clip(256 + k1 * 4, 0, 256), wide = 90 + S / 60 + ((glow * (S / 21)) >> 8);
    if (glow || lit || h >= 0)
      for (int32_t b = 0; b < NBONE; b++) {
        const int32_t p = BONES[b][0], q = BONES[b][1], w = h < 0 ? 0 : clip(256 - iabs(h * 24 - BONES[b][2] * 120 - 90) * 2, 0, 256);
        const int32_t x = d.at[p * 2], y = d.at[p * 2 + 1], X = d.at[q * 2], Y = d.at[q * 2 + 1];
        // the bars across the shoulders and the hips go as the body fills out and covers them
        const int32_t a = (imin(((glow * 170) >> 8) + ((w * hot[d.v]) >> 8) + (((d.go[p] + d.go[q]) * lit) >> 8), 255) * (b < 2 ? imax(256 - glow * 2, 0) : 256) * apart(x, y, X, Y, S)) >> 16;
        if (a > 8) bone(x, y, X, Y, wide, suitAt + KIND[p], suitAt + KIND[q], a);
      }
    for (int32_t j = 0; j < NL; j++) {
      const int32_t x = d.at[j * 2], y = d.at[j * 2 + 1], c = suitAt + KIND[j], z = 256 + clip(d.z[j] >> 4, -90, 90) + clip(80 - d.go[j], 0, 80), r = j ? ((130 + S * 3 / 64) * (z - ((glow * 3) >> 3))) >> 8 : ((190 + S * 3 / 64 + ((glow * (S >> 5)) >> 8)) * z) >> 8;
      if (nd == 1 && d.up == 1 && y < d.Y) spot(x, d.Y * 2 - y + 60, r, c, clip(110 - ((d.Y - y) >> 4), 0, 110));
      spot(x, y, r, c, imin((200 * z) >> 8, 255));
      spot(x, y, (r * 7) >> 4, 14, imin((255 * z) >> 8, 255));
    }
  }
  // setFrame() has put every LED out, so the dark ones need no telling
  const uint32_t* p = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++)
      if (*p) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 20), (uint8_t)(*p >> 10), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace SomebodyThere
