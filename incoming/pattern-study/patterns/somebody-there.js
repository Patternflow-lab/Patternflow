// ===== Patternflow pattern =====
// Title:   Somebody There
// Family:  biomotion
// Idea:    Thirteen small lamps sit on the joints of a dancer nobody can see, so while they hold still they are scattered dots, and the moment they move there is somebody there, kicking, spinning and turning cartwheels, and what the lamps leave in the air is the shape of the dance.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Gunnar Johansson's point-light people (1973), pattern round 661
// Round:   661
// ===============================
// @matrix 64x128
// @knobs Body=-1..1, Cast=1..6, Daring=-1..1, Wake=-1..1
//
// Knob 1: Body. How much of a person there is. Turned down, the lamps drift off the joints until there are only
//         lights going about; in the middle an arm or a leg shows while it moves; turned up, the whole body is lit and
//         stays lit when it stops.
// Knob 2: Cast. How many dance, one to six: one alone over a wet floor, a pair sole to sole, and then more of them,
//         mirrored, on the floor, the ceiling and the walls.
// Knob 3: Daring. What they dance: slow stances and swaying at one end, walks, kicks and star jumps in the middle, and
//         splits, headspins and cartwheels at the other.
// Knob 4: Wake. How much of the dance stays in the air: nothing, then the lines the lamps drew, then whole arms and legs
//         printed one beside the next, the way a strobe catches them.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const STEP = 1966; // how much of a beat goes by in one, in 65536ths: 108 beats a minute
const NL = 13; // lamps to a dancer: the head, then right and left of shoulders, elbows, hands, hips, knees and feet
const MOST = 6; // dancers
const LONG = 200; // ticks a wake lasts at the most
const CH = 22; // numbers to a pose
// The figures, a few poses each. A pose is how far the hips are turned, rolled and pitched, how the chest bends, leans
// and twists on them, the nod, how far off the floor, and then for each arm how high, which way round, how bent at the
// elbow and which way that points, and for each leg how high, which way round and how bent at the knee. 3 degrees to one.
const KEYS = [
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
];
// poses, whether they are danced again in the mirror, beats, how daring, what goes right round (1 the dancer on the
// spot, 2 over sideways, 3 over backwards, 4 nothing, but it goes somewhere), how many times, from and to where in the figure, and the pose to be caught in
const MOVES = [
  [4, 1, 8, -4, 0, 0, 0, 0, 2], // breathe
  [8, 0, 4, -3, 0, 0, 0, 0, 2], // armwave
  [4, 1, 4, -2, 0, 0, 0, 0, 3], // sway
  [8, 0, 2, -2, 0, 0, 0, 0, 2], // hula
  [8, 0, 8, -1, 0, 0, 0, 0, 7], // circles
  [4, 1, 2, -1, 4, 0, 0, 256, 4], // walk
  [4, 1, 8, 0, 0, 0, 0, 0, 1], // lunge
  [2, 1, 2, 0, 0, 0, 0, 0, 2], // twist
  [8, 0, 4, 0, 0, 0, 0, 0, 4], // charleston
  [4, 1, 4, 1, 0, 0, 0, 0, 2], // kicks
  [4, 1, 2, 1, 4, 0, 0, 256, 4], // run
  [4, 1, 4, 1, 0, 0, 0, 0, 1], // skater
  [8, 0, 8, 1, 1, 3, 30, 200, 4], // pirouette
  [8, 0, 8, 0, 0, 0, 0, 0, 4], // arabesque
  [8, 0, 4, 2, 0, 0, 0, 0, 2], // starjump
  [8, 0, 4, 2, 1, 1, 46, 160, 3], // airturn
  [8, 0, 4, 3, 4, 0, 0, 256, 2], // leap
  [8, 0, 8, 3, 0, 0, 0, 0, 2], // handstand
  [8, 0, 8, 4, 1, 4, 50, 205, 3], // headspin
  [8, 0, 4, 4, 2, 0, 0, 256, 4], // cartwheel
  [8, 0, 4, 4, 3, -1, 26, 142, 1], // backflip
];
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sn = (a) => SIN[a & 1023], cs = (a) => SIN[(a + 256) & 1023];
// every pose of every figure written out, in 4096ths of a turn, and the lift in 4096ths of a dancer
const FROM = [], POSE = [];
{
  let at = 0;
  for (const m of MOVES) {
    FROM.push(POSE.length);
    for (let r = 0; r <= m[1]; r++)
      for (let i = 0; i < m[0]; i++)
        for (let c = 0; c < CH; c++) {
          let j = c, z = 1;
          if (r) {
            if (c === 1 || c === 4 || c === 5) z = -1;
            else if (c >= 16) j = c < 19 ? c + 3 : c - 3;
            else if (c >= 8) j = c < 12 ? c + 4 : c - 4;
          }
          const v = KEYS[at + i * CH + j] * z;
          POSE.push(c === 7 ? v * 40 : (v * 2185) >> 6);
        }
    at += m[0] * CH;
  }
}
const FADE = new Int32Array(65); // how a lamp's light falls off, by the square of the way out
for (let i = 0; i < 65; i++) FADE[i] = ((64 - i) * (64 - i)) >> 4;
const OUT = new Int32Array(65);
for (let i = 0; i < 65; i++) OUT[i] = Math.floor(Math.sqrt((4096 - i * i) * 16));

// head, shoulders, elbows, hands, hips, knees, feet
const SUITS = [
  [0xffe0a0, 0xff9030, 0xff5a20, 0xff2050, 0xffb040, 0xc030ff, 0x5a40ff],
  [0xd0fff0, 0x30e0c0, 0x20c0ff, 0x30ff70, 0x20d0d0, 0x2080ff, 0xc0ff20],
  [0xfff0d0, 0xff60b0, 0xff30a0, 0xffd020, 0xff80c0, 0x8040ff, 0x20e0ff],
  [0xf0ffe0, 0x90e030, 0xffe020, 0xff7010, 0xb0e040, 0x20d080, 0x10b0ff],
  [0xe0e8ff, 0x7090ff, 0xb050ff, 0xff40d0, 0x60a0ff, 0x30d0ff, 0xffa020],
  [0xffe8e0, 0xff5040, 0xffa020, 0xfff040, 0xff4070, 0xff30c0, 0x40ffb0],
];
const KIND = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6];
const BONES = [1, 2, 0, 7, 8, 0, 1, 7, 1, 2, 8, 1, 7, 9, 1, 8, 10, 1, 9, 11, 0, 10, 12, 0, 1, 3, 2, 2, 4, 2, 3, 5, 3, 4, 6, 3];
// where they stand: the spot, across and down, how tall, which side is their floor (1 the bottom, -1 the top, 2 the
// left, -2 the right), whose steps, mirrored, which suit
const STAGE = [
  [
    [[32, 113, 77, 1, 0, 0, 0]],
    [[32, 13, 77, -1, 0, 0, 0]],
    [[3, 64, 62, 2, 0, 0, 0]],
  ],
  [
    [[32, 64, 50, 1, 0, 0, 0], [32, 64, 50, -1, 1, 0, 1]],
    [[32, 60, 50, 1, 0, 0, 0], [32, 122, 50, 1, 1, 0, 1]],
    [[27, 119, 72, 1, 0, 0, 0], [47, 40, 34, 1, 1, 1, 1]],
    [[32, 8, 50, -1, 0, 0, 0], [32, 120, 50, 1, 1, 0, 1]],
    [[37, 9, 72, -1, 0, 0, 0], [17, 118, 38, 1, 1, 1, 1]],
    [[3, 34, 58, 2, 0, 0, 0], [60, 94, 58, -2, 1, 0, 1]],
    [[3, 33, 56, 2, 0, 0, 0], [3, 95, 56, 2, 1, 1, 1]],
  ],
  [
    [[32, 59, 52, 1, 1, 0, 1], [18, 119, 52, 1, 0, 0, 0], [46, 119, 52, 1, 0, 1, 0]],
    [[17, 58, 46, 1, 0, 0, 0], [47, 58, 46, 1, 0, 1, 0], [32, 121, 52, 1, 1, 0, 1]],
    [[32, 42, 36, 1, 0, 0, 0], [32, 82, 36, 1, 1, 0, 1], [32, 122, 36, 1, 0, 1, 0]],
    [[32, 64, 48, 1, 1, 0, 1], [17, 64, 48, -1, 0, 0, 0], [47, 64, 48, -1, 0, 1, 0]],
    [[32, 9, 38, -1, 0, 0, 0], [3, 64, 54, 2, 1, 0, 1], [32, 119, 38, 1, 0, 0, 0]],
  ],
  [
    [[17, 64, 48, 1, 0, 0, 0], [47, 64, 48, 1, 0, 1, 1], [17, 64, 48, -1, 1, 0, 1], [47, 64, 48, -1, 1, 1, 0]],
    [[17, 58, 46, 1, 0, 0, 0], [47, 58, 46, 1, 0, 1, 0], [17, 121, 46, 1, 1, 0, 1], [47, 121, 46, 1, 1, 1, 1]],
    [[32, 9, 44, -1, 0, 0, 0], [32, 119, 44, 1, 0, 0, 0], [3, 64, 29, 2, 1, 0, 1], [60, 64, 29, -2, 1, 0, 1]],
    [[32, 44, 38, 1, 1, 0, 1], [15, 84, 38, 1, 0, 0, 0], [49, 84, 38, 1, 0, 1, 0], [32, 123, 38, 1, 1, 0, 1]],
  ],
  [
    [[32, 82, 40, 1, 1, 0, 1], [15, 42, 38, 1, 0, 0, 0], [49, 42, 38, 1, 0, 1, 0], [15, 122, 38, 1, 0, 0, 0], [49, 122, 38, 1, 0, 1, 0]],
    [[32, 122, 64, 1, 1, 0, 1], [12, 46, 30, 1, 0, 0, 0], [52, 46, 30, 1, 0, 1, 0], [11, 82, 28, 1, 0, 0, 0], [53, 82, 28, 1, 0, 1, 0]],
  ],
  [
    [[16, 42, 38, 1, 0, 0, 0], [48, 42, 38, 1, 0, 1, 0], [16, 82, 38, 1, 1, 0, 1], [48, 82, 38, 1, 1, 1, 1], [16, 122, 38, 1, 0, 0, 0], [48, 122, 38, 1, 0, 1, 0]],
    [[3, 22, 29, 2, 0, 0, 0], [60, 22, 29, -2, 0, 0, 0], [3, 64, 29, 2, 1, 0, 1], [60, 64, 29, -2, 1, 0, 1], [3, 106, 29, 2, 0, 1, 0], [60, 106, 29, -2, 0, 1, 0]],
    [[13, 64, 44, 1, 0, 0, 0], [32, 64, 44, 1, 1, 0, 1], [51, 64, 44, 1, 0, 1, 0], [13, 64, 44, -1, 0, 0, 0], [32, 64, 44, -1, 1, 0, 1], [51, 64, 44, -1, 0, 1, 0]],
  ],
];

function newVoice() {
  return { a: 0, b: 0, pa: 0, pb: 0, ma: 0, mb: 0, k: 256, ex: [0, 0, 0], tr: [0, 0, 0], ox: 0, foot: -1, fx: 0, base: 0, lift: 0, top: 0, face: 0, aim: 0, J: new Int32Array(NL * 3) };
}
function newState() {
  return {
    rs: 1, t: 0, acc: 0, k1: 0, k3: 0, k4: 0, want: 2, n: 0, lay: 0, stay: 2, move: false, init: false,
    V: [newVoice(), newVoice()], left: 0, catchAt: -1, back: false, hold: 0, last: [-1, -1, -1], view: 0,
    D: [], air: new Uint32Array(N),
    str: 0, loose: 0, act: 0, seed: 0, suit: [0, 1], old: [0, 1], dye: 256, ramp: new Uint32Array(15 * 64),
    ring: [], hit: [-1, -1], hot: [0, 0], buf: new Uint32Array(N),
  };
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}

// the pose a figure is in, ph into it in 65536ths of a beat, drawn smoothly through the ones written down
function pose(P, which, ph, mir) {
  const m = MOVES[which], n = m[0] << m[1], from = FROM[which], u = tdiv((ph >> 8) * n, m[2]), i = u >> 8, t = u & 255;
  const a = from + ((i + n - 1) % n) * CH, b = from + (i % n) * CH, c = from + ((i + 1) % n) * CH, d = from + ((i + 2) % n) * CH;
  for (let q = 0; q < CH; q++) {
    let j = q, z = 1;
    if (mir) {
      if (q < 2 || q === 4 || q === 5) z = -1;
      else if (q >= 16) j = q < 19 ? q + 3 : q - 3;
      else if (q >= 8) j = q < 12 ? q + 4 : q - 4;
    }
    const p0 = POSE[a + j], p1 = POSE[b + j], p2 = POSE[c + j], p3 = POSE[d + j];
    P[q] = z * (p1 + (((p2 - p0 + (((2 * p0 - 5 * p1 + 4 * p2 - p3 + (((3 * p1 - p0 - 3 * p2 + p3) * t) >> 8)) * t) >> 8)) * t) >> 9));
  }
}
// how far round it has gone, 1024 to the turn
function round(which, ph, mir) {
  const m = MOVES[which], pr = tdiv(ph, m[2] * 16);
  if (!m[4] || m[4] === 4) return 0;
  if (m[4] === 2) return (mir ? -pr : pr) >> 2;
  const w = clip(tdiv((pr - m[6] * 16) * 64, m[7] - m[6]), 0, 1024), e = (((w * w) >> 10) * (3072 - 2 * w)) >> 10;
  return m[5] * (mir && m[4] === 1 ? -e : e);
}

const LEFT = new Int32Array(LONG);
const P = new Int32Array(CH), Q = new Int32Array(CH), R = new Int32Array(3), L = new Int32Array(6);
function turned(x, y, z, a, b, c) {
  let k = cs(a), s = sn(a), t = (y * k - z * s) >> 14;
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
function limb(sd, e, p, f, r, one, two, knee) {
  const se = sn(e), ce = cs(e), sp = sn(p), cp = cs(p), sf = sn(f), cf = cs(f);
  const dx = sd * ((se * cp) >> 14), dz = (se * sp) >> 14, ax = sd * ((ce * cp) >> 14), az = (ce * sp) >> 14;
  let ux = -ax, uy = -se, uz = -az;
  if (!knee) {
    const sr = sn(r), cr = cs(r);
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
function step(s, v, go) {
  if (go) {
    v.pa += STEP;
    v.pb += STEP;
    v.face += clip(v.aim - v.face, -2, 2);
    if (v.k < 256) v.k = Math.min(v.k + 9, 256);
    for (let i = 0; i < 3; i++) v.ex[i] -= tdiv(v.ex[i], 9) + (v.ex[i] > 0 ? 1 : v.ex[i] < 0 ? -1 : 0);
  }
  const m = MOVES[v.b], len = m[2] * 65536;
  pose(P, v.b, v.pb % len, v.mb);
  if (v.k < 256) {
    const e = (v.k * v.k * (768 - 2 * v.k)) >> 16;
    pose(Q, v.a, v.pa % (MOVES[v.a][2] * 65536), v.ma);
    for (let c = 0; c < CH; c++) P[c] = Q[c] + (((P[c] - Q[c]) * e) >> 8);
  }
  const go2 = round(v.b, v.pb % len, v.mb);
  v.tr[0] = m[4] === 1 ? go2 : 0;
  v.tr[1] = m[4] === 2 ? go2 : 0;
  v.tr[2] = m[4] === 3 ? go2 : 0;
  const yaw = (P[0] >> 2) + v.tr[0] + v.ex[0] + v.face + s.view, roll = (P[1] >> 2) + v.tr[1] + v.ex[1], pitch = (P[2] >> 2) + v.tr[2] + v.ex[2];
  const bend = P[3] >> 2, side = P[4] >> 2, twist = P[5] >> 2, nod = P[6] >> 2, J = v.J;
  const put = (j) => {
    J[j * 3] = R[0];
    J[j * 3 + 1] = R[1];
    J[j * 3 + 2] = R[2];
  };
  const chest = (j, x, y, z) => {
    turned(x, y, z, bend, side, twist);
    turned(R[0], R[1], R[2], pitch, roll, yaw);
    put(j);
  };
  const hips = (j, x, y, z) => {
    turned(x, y, z, pitch, roll, yaw);
    put(j);
  };
  chest(0, 0, 1190 + ((560 * cs(nod)) >> 14), (560 * sn(nod)) >> 14);
  for (let q = 0; q < 2; q++) {
    const sd = q ? -1 : 1, a = 8 + q * 4, l = 16 + q * 3;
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
  let lo = J[1] - 330, on = 0;
  for (const j of [11, 12, 5, 6, 9, 10])
    if (J[j * 3 + 1] < lo) {
      lo = J[j * 3 + 1];
      on = j;
    }
  const lift = Math.max(P[7], 0), x = J[on * 3];
  v.base = lo - 170;
  // and what it stands on stays where it is, so the rest of it moves
  if (go) {
    if (on === v.foot && lift < 80) v.ox += clip(v.fx - x, -300, 300);
    v.ox = m[4] === 4 ? clip(v.ox, -1050, 1050) : clip(v.ox - (v.ox >> 4), -800, 800);
    v.top = Math.max(v.top, lift);
  }
  v.foot = on;
  v.fx = x;
  const came = v.lift > 90 && lift <= 90 && v.top > 300;
  v.lift = lift;
  if (came) v.top = 0;
  return came;
}

// the next figure, as daring as the knob asks and not one of the last few. The first is the most daring there
// is, and after the lamps have been loose the most daring of six, but no turn on the spot, narrow half the time.
function choose(s, first) {
  let c = 0, best = -99;
  for (let i = 0, n = 0; i < 80 && n < (!first ? 1 : s.init ? 6 : 40); i++) {
    const q = rnd(s, MOVES.length), d = MOVES[q][3];
    if (iabs(d * 64 - s.k3 - 35) > 105 || (first && MOVES[q][4] === 1) || (i < 40 && s.last.includes(q))) continue;
    n++;
    if (d > best) {
      best = d;
      c = q;
    }
  }
  s.last = [s.last[1], s.last[2], c];
  return c;
}
function start(s, v, c, mir) {
  for (let i = 0; i < 3; i++) v.ex[i] = ((v.ex[i] + v.tr[i] + 512) & 1023) - 512;
  v.a = v.b;
  v.pa = v.pb;
  v.ma = v.mb;
  v.b = c;
  v.pb = 0;
  v.mb = mir;
  v.k = 0;
  v.aim = rnd(s, 161) - 80;
}
function suits(s) {
  const a = rnd(s, 36);
  s.old = s.suit;
  s.suit = [a, (a + 1 + rnd(s, 35)) % 36];
  s.dye = 0;
}
function phrase(s, first) {
  // whoever has gone off somewhere comes back the same way
  const [v, w] = s.V, back = !first && !s.back && MOVES[v.b][4] === 4, c = back ? v.b : choose(s, first), mir = back ? 1 - v.mb : rnd(s, 2), beats = MOVES[c][2];
  s.back = back;
  s.left = (MOVES[c][4] === 4 ? 4 : first || beats === 8 || rnd(s, 3) ? 8 : 4) * 65536;
  // every other phrase or so they take up new places
  if (!first && --s.stay <= 0) {
    s.stay = 1 + rnd(s, 2);
    const m = STAGE[s.n - 1].length;
    s.lay = (s.lay + 1 + rnd(s, m - 1)) % m;
    s.move = true;
    suits(s);
  }
  start(s, v, c, mir);
  // the other side mostly does the same, and now and then has ideas of its own
  if (!first && !back && rnd(s, 10) < 3) start(s, w, choose(s, false), rnd(s, 2));
  else start(s, w, c, mir);
  s.catchAt = !first && rnd(s, 5) < 2 ? s.left - tdiv(MOVES[c][8] * beats * 65536, MOVES[c][0] << MOVES[c][1]) : -1;
}

// What the lamps leave in the air, a word to a LED: the tick it was lit, how brightly, and in which colour. A new
// stroke goes over an old one only where it is brighter than what is left of it.
function stroke(s, x, y, r, c, a) {
  const inv = tdiv(4194304, r * r);
  r = (r * 7) >> 3;
  const x0 = Math.max((x - r + 32) >> 6, 0), x1 = Math.min((x + r - 32) >> 6, W - 1), y0 = Math.max((y - r + 32) >> 6, 0), y1 = Math.min((y + r - 32) >> 6, H - 1);
  const rr = r * r, { air } = s, now = s.t & 65535;
  for (let j = y0; j <= y1; j++) {
    const dy = j * 64 + 32 - y, d0 = dy * dy;
    for (let i = x0, dx = x0 * 64 + 32 - x; i <= x1; i++, dx += 64) {
      const d = d0 + dx * dx;
      if (d >= rr) continue;
      const v = air[j * W + i], l = (FADE[(d * inv) >> 16] * a) >> 8, age = (now - (v >>> 16)) & 65535;
      if (l * LONG >= ((v >> 8) & 255) * (LONG - age)) air[j * W + i] = ((now << 16) | (l << 8) | c) >>> 0;
    }
  }
}
function along(s, x, y, X, Y, r, c, q, a) {
  const dx = X - x, dy = Y - y, n = tdiv(Math.max(iabs(dx), iabs(dy)) * 4, r * 3) + 1;
  for (let o = 1; o <= n; o++) stroke(s, x + tdiv(dx * o, n), y + tdiv(dy * o, n), r, o * 2 < n ? c : q, a);
}

// the lamps where they are now, in 64ths of a LED
function place(s, fresh) {
  for (let i = 0; i < s.n; i++) {
    const d = s.D[i], v = s.V[d.v], thin = 90 + tdiv(d.S, 60) + ((Math.max(s.k4, 0) * tdiv(d.S, 40)) >> 8);
    for (let j = 0; j < NL; j++) {
      const g = d.mir && j ? ((j - 1) ^ 1) + 1 : j, z = v.J[g * 3 + 2];
      const X = ((v.J[g * 3] + v.ox) * (d.mir ? -d.S : d.S)) >> 12, Y = ((v.J[g * 3 + 1] - v.base + ((v.lift * d.hop) >> 8) - (z >> 3)) * d.S) >> 12;
      let x = d.X + X * d.fx + Y * d.hx, y = d.Y + X * d.fy + Y * d.hy;
      const m = i * NL + j, far = clip(s.loose * 2 - ((m * 37) & 255), 0, 256), e = Math.max((far * far * (768 - 2 * far)) >> 16, s.str);
      if (e) {
        const tx = (2 << 6) + ((((m * 49471 + s.seed) & 65535) * 60) >> 10), ty = (4 << 6) + ((((m * 37345 + s.seed * 3) & 65535) * 120) >> 10);
        const rest = (d.S * REST[j]) >> 8;
        // on a bow, half of them one way round and half the other
        const u = tx - d.X - rest * d.hx, w = ty - d.Y - rest * d.hy, bow = (sn(far * 2) * (m & 1 ? 110 : -110)) >> 14;
        x += ((u + ((sn(s.t * 3 + m * 77) * far) >> 14)) * e - w * bow) >> 8;
        y += ((w + ((sn(s.t * 2 + m * 131) * far) >> 14)) * e + u * bow) >> 8;
      }
      if (fresh) {
        d.off[j * 2] = d.at[j * 2] - x;
        d.off[j * 2 + 1] = d.at[j * 2 + 1] - y;
      }
      x += d.off[j * 2];
      y += d.off[j * 2 + 1];
      d.off[j * 2] -= tdiv(d.off[j * 2], 10);
      d.off[j * 2 + 1] -= tdiv(d.off[j * 2 + 1], 10);
      const run = clip(tdiv((iabs(x - d.at[j * 2]) + iabs(y - d.at[j * 2 + 1])) * 8000, d.S) - 12, 0, 220);
      d.go[j] += (run - d.go[j]) >> (run > d.go[j] ? 2 : 4);
      const u = d.pen[j * 2], w = d.pen[j * 2 + 1];
      if (Math.max(iabs(x - u), iabs(y - w)) >= 48) {
        along(s, u, w, x, y, thin, d.c * 7 + KIND[j], d.c * 7 + KIND[j], (MUCH[KIND[j]] * (512 - s.loose)) >> 9);
        d.pen[j * 2] = x;
        d.pen[j * 2 + 1] = y;
      }
      d.at[j * 2] = x;
      d.at[j * 2 + 1] = y;
      d.z[j] = z;
    }
    // what moves can leave more than a line: whole arms and legs, one print every twelve ticks and
    // every eighteen when there are six of them, that stay put and fade
    const every = 12 + Math.max(s.n - 3, 0) * 2;
    if (s.k4 > 24 && (s.t + i * 3) % every === 0)
      for (let b = 0; b < BONES.length; b += 3) {
        const p = BONES[b], q = BONES[b + 1], x = d.at[p * 2], y = d.at[p * 2 + 1], X = d.at[q * 2], Y = d.at[q * 2 + 1];
        const a = ((d.go[p] + d.go[q]) * s.k4 * apart(x, y, X, Y, d.S)) >> 16;
        if (a > 24) along(s, x, y, X, Y, thin, d.c * 7 + KIND[p], d.c * 7 + KIND[q], Math.min(a, 255));
      }
  }
}
const MUCH = [90, 110, 190, 255, 90, 190, 255]; // how much of a wake each leaves
const REST = [242, 212, 212, 170, 170, 130, 130, 136, 136, 74, 74, 12, 12]; // how high each hangs on somebody standing, 256 to the top
function stage(s) {
  const was = s.n, old = s.D;
  s.n = s.want;
  // the same places never quite twice: nearer or farther, a little to one side
  const zoom = 200 + rnd(s, 84), dx = (rnd(s, 13) - 6) * 64, dy = (rnd(s, 13) - 6) * 64;
  s.D = STAGE[s.n - 1][s.lay].map((g, i) => {
    const src = was ? old[i % was] : null;
    return { X: 2048 + (g[0] - 32) * (zoom >> 2) + dx, Y: 4096 + (g[1] - 64) * (zoom >> 2) + dy, S: g[2] * (zoom >> 2), up: g[3], fx: iabs(g[3]) & 1, fy: iabs(g[3]) >> 1, hx: g[3] & 1 ? 0 : g[3] >> 1, hy: g[3] & 1 ? -g[3] : 0, v: g[4], mir: g[5], c: g[6], hop: s.n === 1 ? 230 : s.n === 2 || s.n === 4 ? 150 : 190, off: new Int32Array(NL * 2), at: src ? src.at.slice() : new Int32Array(NL * 2), pen: src ? src.pen.slice() : new Int32Array(NL * 2), z: new Int32Array(NL), go: src ? src.go.slice() : new Int32Array(NL) };
  });
  return was > 0;
}
// one of the six suits with its red, green and blue in one of six orders
const shade = (q, c) => {
  const v = SUITS[q % 6][c], o = tdiv(q, 6), e = [v >> 16, (v >> 8) & 255, v & 255], a = o % 3, b = (a + 1 + (o > 2 ? 1 : 0)) % 3;
  return (e[a] << 16) | (e[b] << 8) | e[3 - a - b];
};
function dye(s) {
  for (let g = 0; g < 2; g++)
    for (let c = 0; c < 7; c++) {
      const a = shade(s.old[g], c), b = shade(s.suit[g], c), k = s.dye;
      const m = (h) => ((a >> h) & 255) + (((((b >> h) & 255) - ((a >> h) & 255)) * k) >> 8), r = m(16), q = m(8), u = m(0);
      for (let l = 0; l < 64; l++) s.ramp[(g * 7 + c) * 64 + l] = (tdiv(r * l, 63) << 20) | (tdiv(q * l, 63) << 10) | tdiv(u * l, 63);
    }
  for (let l = 0; l < 64; l++) s.ramp[14 * 64 + l] = tdiv(255 * l, 63) * 0x100401;
}

function tick(s) {
  s.t++;
  s.view = (sn(tdiv(s.t * 7, 13)) * 42 + sn(tdiv(s.t * 5, 23)) * 34) >> 14;
  const goal = Math.max(-s.k1, 0);
  s.str += clip(goal - s.str, -8, 8);
  let go = true, fresh = false;
  // now and then the lamps come loose, wander off, and are somebody else when they come back
  if (--s.act <= 0) {
    if (s.act === 0) s.seed = rnd(s, 65536);
    s.loose = clip(s.act > -230 ? s.loose + 3 : s.loose - 3, 0, 256);
    go = false;
    if (s.act === -200) {
      suits(s);
      phrase(s, true);
    }
    if (s.act < -230 && !s.loose) s.act = 2000 + rnd(s, 1200);
  }
  if (s.dye < 256) {
    s.dye = Math.min(s.dye + 4, 256);
    dye(s);
  }
  // or everybody stops dead where they are, and there is nobody
  if (s.hold) {
    s.hold--;
    go = false;
  }
  if (go) {
    s.left -= STEP;
    if (s.catchAt >= 0 && s.left <= s.catchAt) {
      s.hold = 44 + rnd(s, 24);
      s.catchAt = -1;
    }
    // a walk that has come to the edge turns round on the next beat
    const v = s.V[0], edge = MOVES[v.b][4] === 4 && iabs(v.ox) >= 1050 && v.pb > 65536 && s.left % 65536 < STEP;
    if (s.left <= 0 || edge) phrase(s, false);
  }
  for (let i = 0; i < 2; i++) {
    if (s.hit[i] >= 0 && ++s.hit[i] > 60) s.hit[i] = -1;
    const top = s.V[i].top;
    if (step(s, s.V[i], go)) {
      s.hit[i] = 0;
      s.hot[i] = clip(top >> 2, 60, 256);
      for (const d of s.D) {
        if (d.v !== i) continue;
        const X = ((s.V[i].J[s.V[i].foot * 3] + s.V[i].ox) * (d.mir ? -d.S : d.S)) >> 12;
        s.ring.push({ x: d.X + X * d.fx, y: d.Y + X * d.fy, w: d.fy, r: 0, a: s.hot[i], S: d.S, c: d.c });
      }
      while (s.ring.length > 12) s.ring.shift();
    }
  }
  for (const r of s.ring) r.r++;
  if (s.ring.length && s.ring[0].r > 45) s.ring.shift();
  if (s.want !== s.n) {
    s.lay = 0;
    s.move = true;
  }
  if (s.move) fresh = stage(s);
  s.move = false;
  place(s, fresh);
}

export function setup() {}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  s.want = (kn(kv[1], 256, 1536) + 128) >> 8;
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.seed = rnd(s, 65536);
    s.t = rnd(s, 30000);
    suits(s);
    suits(s);
    s.act = 1500 + rnd(s, 1200);
    s.str = Math.max(-s.k1, 0);
    dye(s);
    phrase(s, true);
    s.V[0].k = s.V[1].k = 256;
    for (let i = 0; i < 60; i++) {
      tick(s);
      if (!i) s.air.fill(0);
    }
    s.init = true;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a soft round light laid on the panel, x, y and r in 64ths of a LED. The last eighth of the way out no LED would show
function spot(buf, ramp, x, y, r, c, a) {
  const inv = tdiv(4194304, r * r);
  r = (r * 7) >> 3;
  const x0 = Math.max((x - r + 32) >> 6, 0), x1 = Math.min((x + r - 32) >> 6, W - 1), y0 = Math.max((y - r + 32) >> 6, 0), y1 = Math.min((y + r - 32) >> 6, H - 1);
  if (x0 > x1 || y0 > y1 || a <= 0) return;
  const rr = r * r, at = c * 64;
  for (let j = y0; j <= y1; j++) {
    const dy = j * 64 + 32 - y, d0 = dy * dy;
    for (let i = x0, dx = x0 * 64 + 32 - x; i <= x1; i++, dx += 64) {
      const d = d0 + dx * dx;
      if (d >= rr) continue;
      const v = buf[j * W + i] + ramp[at + ((FADE[(d * inv) >> 16] * a) >> 10)], m = v & 0x10040100;
      buf[j * W + i] = (v | (m - (m >>> 8))) & 0x0ff3fcff;
    }
  }
}

// how whole a limb is, 256 or less the more its lamps have come apart
function apart(x, y, X, Y, S) {
  return clip(tdiv((S * 7 - Math.max(iabs(X - x), iabs(Y - y)) * 16) * 128, S), 0, 256);
}
// light laid along a limb, going over from the colour of one end to the colour of the other. It shows where it is
// brighter than what is there, a colour at a time, so limbs that cross do not burn out to white.
function bone(buf, ramp, x, y, X, Y, r, c, q, a) {
  const inv = tdiv(4194304, r * r);
  r = (r * 7) >> 3;
  const dx = X - x, dy = Y - y, len = Math.floor(Math.sqrt(dx * dx + dy * dy)) + 1, ux = tdiv(dx * 4096, len), uy = tdiv(dy * 4096, len);
  const y0 = Math.max((Math.min(y, Y) - r + 32) >> 6, 0), y1 = Math.min((Math.max(y, Y) + r - 32) >> 6, H - 1);
  const xa = Math.max((Math.min(x, X) - r + 32) >> 6, 0), xb = Math.min((Math.max(x, X) + r - 32) >> 6, W - 1);
  const rr = r * r, il = tdiv(65536, len), C = c * 64, Q0 = q * 64;
  for (let j = y0; j <= y1; j++) {
    const py = j * 64 + 32 - y;
    let x0 = xa, x1 = xb;
    // only the part of the row that is near enough to the line
    if (iabs(uy) > 400) {
      const m = tdiv(py * ux, uy), w = tdiv(r * 4096, iabs(uy));
      x0 = Math.max(x0, (x + m - w + 32) >> 6);
      x1 = Math.min(x1, (x + m + w - 32) >> 6);
    }
    let px = x0 * 64 + 32 - x, u = px * ux + py * uy, v = px * uy - py * ux;
    for (let i = x0; i <= x1; i++, u += ux * 64, v += uy * 64) {
      const e = v >> 12, f = u >> 12, o = f < 0 ? f : f > len ? f - len : 0, d = e * e + o * o;
      if (d >= rr) continue;
      const l = (FADE[(d * inv) >> 16] * a) >> 10, k = (l * clip((f * il) >> 10, 0, 64)) >> 6;
      const g = buf[j * W + i], n = ramp[C + l - k] + ramp[Q0 + k], t = ((g | 0x10040100) - n) & 0x10040100, m = t - (t >>> 8);
      buf[j * W + i] = (g & m) | (n & ~m);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { buf, ramp, air } = s, now = s.t & 65535;
  // how much of a wake is left at every age. The more of them dance, the sooner it goes, or they would drown in it.
  const long = 4 + (s.k4 < 0 ? ((s.k4 + 256) * 70) >> 8 : 70 + ((s.k4 * (126 - Math.max(s.n - 2, 0) * 24)) >> 8)), stay = clip(s.k4, 0, 256);
  for (let q = 0; q < LONG; q++) {
    const f = Math.max(256 - tdiv(q * 256, long), 0), g = (f * f) >> 8;
    LEFT[q] = g + ((((f * 3) >> 2) - g) * stay >> 8);
  }
  for (let p = 0; p < N; p++) {
    const v = air[p];
    buf[p] = 0;
    if (!v) continue;
    const age = (now - (v >>> 16)) & 65535;
    if (age < LONG) buf[p] = ramp[(v & 255) * 64 + ((LEFT[age] * ((v >> 8) & 255)) >> 10)];
    else air[p] = 0;
  }
  for (const r of s.ring) {
    const R0 = (r.S * (6 + r.r)) >> 6, a = (r.a * (45 - r.r)) >> 6;
    if (R0 < 64) continue;
    for (let i = -R0; i <= R0; i += 80) {
      const y = (OUT[tdiv(iabs(i) * 64, R0)] * (R0 >> 2)) >> 8;
      if (r.w) {
        spot(buf, ramp, r.x + y, r.y + i, 100, r.c * 7 + 6, a);
        spot(buf, ramp, r.x - y, r.y + i, 100, r.c * 7 + 6, a);
        continue;
      }
      spot(buf, ramp, r.x + i, r.y + y, 100, r.c * 7 + 6, a);
      spot(buf, ramp, r.x + i, r.y - y, 100, r.c * 7 + 6, a);
    }
  }
  for (let i = 0; i < s.n; i++) {
    const d = s.D[i], S = d.S;
    const h = s.hit[d.v], glow = Math.max(s.k1, 0), lit = clip(256 + s.k1 * 4, 0, 256), wide = 90 + tdiv(S, 60) + ((glow * tdiv(S, 21)) >> 8);
    if (glow || lit || h >= 0)
      for (let b = 0; b < BONES.length; b += 3) {
        const p = BONES[b], q = BONES[b + 1], w = h < 0 ? 0 : clip(256 - iabs(h * 24 - BONES[b + 2] * 120 - 90) * 2, 0, 256);
        const x = d.at[p * 2], y = d.at[p * 2 + 1], X = d.at[q * 2], Y = d.at[q * 2 + 1];
        // the bars across the shoulders and the hips go as the body fills out and covers them
        const a = (Math.min(((glow * 170) >> 8) + ((w * s.hot[d.v]) >> 8) + (((d.go[p] + d.go[q]) * lit) >> 8), 255) * (b < 6 ? Math.max(256 - glow * 2, 0) : 256) * apart(x, y, X, Y, S)) >> 16;
        if (a > 8) bone(buf, ramp, x, y, X, Y, wide, d.c * 7 + KIND[p], d.c * 7 + KIND[q], a);
      }
    for (let j = 0; j < NL; j++) {
      const x = d.at[j * 2], y = d.at[j * 2 + 1], c = d.c * 7 + KIND[j], z = 256 + clip(d.z[j] >> 4, -90, 90) + clip(80 - d.go[j], 0, 80), r = j ? ((130 + tdiv(S * 3, 64)) * (z - ((glow * 3) >> 3))) >> 8 : ((190 + tdiv(S * 3, 64) + ((glow * (S >> 5)) >> 8)) * z) >> 8;
      if (s.n === 1 && d.up === 1 && y < d.Y) spot(buf, ramp, x, d.Y * 2 - y + 60, r, c, clip(110 - ((d.Y - y) >> 4), 0, 110));
      spot(buf, ramp, x, y, r, c, Math.min((200 * z) >> 8, 255));
      spot(buf, ramp, x, y, (r * 7) >> 4, 14, Math.min((255 * z) >> 8, 255));
    }
  }
  for (let p = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, buf[p] >> 20, (buf[p] >> 10) & 255, buf[p] & 255);
}
