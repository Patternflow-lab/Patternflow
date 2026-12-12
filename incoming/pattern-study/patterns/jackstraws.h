// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Jackstraws
// Author:  patternflow-lab
// Lineage: original, pattern round 439; the table game of jackstraws (pick-up sticks), the order it is played in read as a dependency graph
// Twin:    incoming/pattern-study/patterns/jackstraws.js (the JavaScript is the source of truth)
//
// The device's copy of Jackstraws, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. The resting sticks are kept between frames in a layer of their own:
// which stick owns each LED, its colour, and the shadow of a stick lying on
// it. A frame copies that layer, lays the few sticks in the air and their
// shadows over it row by row (per LED two additions carry the distance across
// and along the rod), and shades only the LEDs those cover, three multiplies
// a channel from a 64-entry shade and highlight table. The layer is drawn
// again only in a frame where a stick lands or is lifted, one or two a second
// while the hand picks and every frame for the second a handful takes to
// land: every resting stick laid over its own band, a 64x64 table of who lies
// on whom saying whether it takes an LED, and every lit LED shaded. By
// twin.ts's estimate that frame costs 4.9 ms at the opening and 13.6 ms with
// every knob at its top; the others 1.5 and 1.9 ms. A stick landing tests
// every resting stick for a crossing in quarter LEDs (64-bit only for the
// near-miss test and for its depth among them). The five buffers (72 KB) are
// allocated once in setup(); setup() builds the sine table; no libm call runs
// after it, and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Jackstraws {
const char* NAME = "Jackstraws";
const char* const KNOB_LABELS[4] = {"Weave", "Length", "Pile", "Lean"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int NMAX = 64;          // stick slots
constexpr uint8_t NONE = 255;
constexpr int32_t TICK = 16667;   // microseconds a step, 60 steps a second
constexpr int WARM = 30;          // steps run before the first frame, half a second
constexpr uint8_t EMPTY = 0;
constexpr uint8_t FALL = 1;
constexpr uint8_t REST = 2;
constexpr uint8_t LIFT = 3;
constexpr int32_t FALL_T = 24;    // steps a stick takes to land, 0.4 s
constexpr int32_t LIFT_T = 40;    // and to be lifted away, 0.67 s
constexpr int32_t RISE = 12;      // steps the hand raises a stick before it pulls it out, 0.2 s
constexpr int32_t HOP_T = 14;     // steps a stick knocked by a yank is in the air, 0.23 s
constexpr int32_t HOP_H = 9;      // and how high it goes, in the steps of a fall
constexpr int32_t FRESH = 240;    // after a knob turns, 4 s of quick dropping and lifting

// the rod's light across its width, 0 the side away from the light to 63 the lit edge, 256ths, and the highlight added to every channel
static const int32_t SHADE[64] = {67, 67, 67, 67, 67, 67, 76, 87, 97, 106, 115, 123, 131, 138, 145, 152, 158, 164, 170, 176, 181, 186, 191, 196, 201, 205, 209, 213, 217, 221, 224, 227, 231, 234, 236, 239, 241, 244, 246, 248, 250, 251, 252, 254, 254, 255, 256, 256, 256, 256, 255, 254, 253, 251, 249, 247, 244, 240, 235, 230, 223, 213, 200, 161};
static const int32_t SPEC[64] = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 5, 7, 11, 15, 21, 28, 36, 46, 56, 66, 75, 84, 90, 95, 96, 95, 91, 84, 74, 64, 53, 42, 32, 23, 15, 10, 6, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0};
// stick colours: vermilion, saffron, green, teal, cobalt, violet, rose, ivory
static const int32_t PAL[24] = {255, 72, 40, 255, 176, 24, 64, 210, 84, 24, 196, 200, 52, 104, 255, 156, 72, 255, 255, 72, 150, 250, 232, 196};
constexpr int32_t IVORY = 7;
// how bright a stick is by the number of sticks lying on it, 256ths
static const int32_t DEPTH[9] = {256, 232, 214, 200, 188, 178, 170, 164, 160};
// half a stick's length in LEDs at nine places on Length
static const int32_t LEN[9] = {6, 8, 11, 15, 21, 27, 34, 42, 52};
// how many sticks the pile keeps at nine places on Pile
static const int32_t COUNT[9] = {12, 16, 20, 24, 28, 34, 40, 47, 54};

static int16_t SIN[4097];  // Q15, 4096 steps a turn and one more

// the sticks
static uint8_t stS[NMAX], c0S[NMAX], c1S[NMAX], patS[NMAX];
// 1 for a stick in the air because a yank knocked it, and how high a stick in the air is this frame
static uint8_t hopS[NMAX];
static int32_t HT[NMAX];
static int32_t animS[NMAX], cxS[NMAX], cyS[NMAX], angS[NMAX], hlS[NMAX], radS[NMAX], uxS[NMAX], uyS[NMAX], lsS[NMAX];
// this frame: brightness, sticks lying on each, and where each is drawn, its offset, radius and the shade step across it, signed by the side that faces the light
static int32_t BR[NMAX], TOPN[NMAX], DXs[NMAX], DYs[NMAX], DRs[NMAX], LSI[NMAX];
// the depth each stick came to lie at, higher on top, the handful it came in, and the sticks one crosses as it lands
static int32_t lvS[NMAX], roundS[NMAX], X[NMAX];
// ON[i * NMAX + j] is 1 when stick i lies on stick j
static uint8_t ON[NMAX * NMAX];
// the resting sticks, drawn again only when one lands or is lifted: which owns an LED, the shadow of its neighbour on it, and its colour
static bool dirty = true;
static uint8_t* BASE = nullptr;
static uint16_t* RS = nullptr;
static uint8_t* RC = nullptr;
// and each frame: the owner once the sticks in the air are laid over them, and the shadows those throw
static uint8_t* ID = nullptr;
static uint16_t* SH = nullptr;

static bool inited = false;
static uint32_t seed = 1;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t p1V = 0, p2V = 8192, p3V = 0, p4V = 0;
static int32_t nt = 28, tickN = 0, liftT = 0, fresh = 0;
// the handful being thrown: its number, sticks left to drop, steps to the next, where it lands and how loosely it splays; steps the table rests before the next; the hand, at the last stick it lifted
static int32_t throwN = 0, throwLeft = 0, throwT = 0, thX = 0, thY = 0, thS = 4, restT = 0, hx = 0, hy = 0;

float weaveK = 0.0f, lengthK = 2.0f, pileK = 0.0f, leanK = 0.06f;  // where the Lab opens them

static inline int32_t sin12(int32_t a) { return SIN[(a & 65535) >> 4] >> 3; }
static inline int32_t cos12(int32_t a) { return sin12(a + 16384); }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }
// three draws summed, about a bell, -3072..3069
static inline int32_t bell() {
  int32_t s = rndInt(2048);
  s += rndInt(2048);
  s += rndInt(2048);
  return s - 3072;
}

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  if (!ID) {
    BASE = (uint8_t*)PFMem::alloc(N);
    RS = (uint16_t*)PFMem::alloc(N * 2);
    RC = (uint8_t*)PFMem::alloc(N * 3);
    ID = (uint8_t*)PFMem::alloc(N);
    SH = (uint16_t*)PFMem::alloc(N * 2);
  }
  for (int i = 0; i < NMAX; i++) stS[i] = EMPTY;
  for (int i = 0; i < NMAX * NMAX; i++) ON[i] = 0;
  inited = false;
  dirty = true;
  tacc = 0;
  tickN = 0;
  fresh = 0;
  throwLeft = 0;
  throwN = 0;
  thY = 0;
}

// a stick's direction, made to point down the panel
static void prep(int i) {
  int32_t a = angS[i] & 65535;
  if (sin12(a) < 0) a = (a + 32768) & 65535;
  angS[i] = a;
  const int32_t ux = cos12(a);
  const int32_t uy = sin12(a);
  uxS[i] = ux;
  uyS[i] = uy;
  // which side of the rod faces the light, up and to the left
  lsS[i] = 4 * ux - 3 * uy > 0 ? 1 : -1;
}

static int32_t lerp9(const int32_t* tab, int32_t t) {
  // t 0..32768 across the nine places, Q12 between them
  const int32_t i = t >> 12;
  if (i >= 8) return tab[8] << 12;
  return (tab[i] << 12) + (tab[i + 1] - tab[i]) * (t & 4095);
}

// a new stick in slot i at (x, y), 256ths of an LED
static void makeStick(int i, int32_t x, int32_t y) {
  cxS[i] = clampI(x, 0, W * 256 - 1);
  cyS[i] = clampI(y, 0, H * 256 - 1);
  // Lean: the way the sticks fall and how far they spread from it
  const int32_t base = k4V >= 0 ? 16384 : 0;
  const int32_t spread = 16384 - ((iabs(k4V) * 15000) >> 12);
  angS[i] = base + rndInt(2 * spread + 1) - spread;
  // Length, and each stick 75% to 125% of it
  const int32_t len = lerp9(LEN, k2V * 2) >> 4;  // 256ths of an LED
  hlS[i] = (len * (192 + rndInt(129))) >> 8;
  radS[i] = 384 + rndInt(128);
  const int32_t c0 = rndInt(8);
  int32_t c1 = rndInt(7);
  if (c1 >= c0) c1++;
  if (c0 != IVORY && rndInt(8) < 5) c1 = IVORY;
  c0S[i] = (uint8_t)c0;
  c1S[i] = (uint8_t)c1;
  patS[i] = (uint8_t)rndInt(4);
  prep(i);
}

// do two sticks touch? Their axes in quarter LEDs, the distance between the segments against the two radii
static bool segPointClose(int32_t px, int32_t py, int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t r2) {
  const int32_t dx = bx - ax;
  const int32_t dy = by - ay;
  const int32_t wx = px - ax;
  const int32_t wy = py - ay;
  const int32_t n = wx * dx + wy * dy;
  const int32_t den = dx * dx + dy * dy;
  if (n <= 0 || den == 0) return wx * wx + wy * wy < r2;
  if (n >= den) {
    const int32_t ex = px - bx;
    const int32_t ey = py - by;
    return ex * ex + ey * ey < r2;
  }
  // |w|^2 - n^2/den < r2, times den
  return (int64_t)(wx * wx + wy * wy) * den - (int64_t)n * n < (int64_t)r2 * den;
}
static void ends(int i, int32_t* e) {
  const int32_t ex = (uxS[i] * hlS[i]) >> 12;
  const int32_t ey = (uyS[i] * hlS[i]) >> 12;
  e[0] = (cxS[i] - ex) >> 6;
  e[1] = (cyS[i] - ey) >> 6;
  e[2] = (cxS[i] + ex) >> 6;
  e[3] = (cyS[i] + ey) >> 6;
}
static bool crosses(int i, int j) {
  int32_t EA[4], EB[4];
  ends(i, EA);
  ends(j, EB);
  const int32_t ax = EA[0], ay = EA[1], bx = EA[2], by = EA[3];
  const int32_t cx = EB[0], cy = EB[1], dx = EB[2], dy = EB[3];
  // boxes first
  const int32_t rr = (radS[i] + radS[j]) >> 6;
  if (imin(ax, bx) - rr > imax(cx, dx) || imin(cx, dx) - rr > imax(ax, bx)) return false;
  if (imin(ay, by) - rr > imax(cy, dy) || imin(cy, dy) - rr > imax(ay, by)) return false;
  // the axes cross
  const int32_t o1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const int32_t o2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const int32_t o3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const int32_t o4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  // or an end of one comes within both radii of the other
  const int32_t r2 = rr * rr;
  return segPointClose(ax, ay, cx, cy, dx, dy, r2) || segPointClose(bx, by, cx, cy, dx, dy, r2) ||
         segPointClose(cx, cy, ax, ay, bx, by, r2) || segPointClose(dx, dy, ax, ay, bx, by, r2);
}

static void clearRel(int i) {
  for (int j = 0; j < NMAX; j++) {
    ON[i * NMAX + j] = 0;
    ON[j * NMAX + i] = 0;
  }
}

static int32_t liveCount() {
  int32_t n = 0;
  for (int i = 0; i < NMAX; i++)
    if (stS[i] == FALL || stS[i] == REST) n++;
  return n;
}

// a stick lands at one depth among the resting sticks it crosses, set by Weave, and a few of the crossings are woven the other way
static void land(int i) {
  dirty = true;
  stS[i] = REST;
  animS[i] = 0;
  hopS[i] = 0;
  int nc = 0;
  int32_t lo = 0;
  int32_t hi = 0;
  for (int j = 0; j < NMAX; j++) {
    if (j == i || stS[j] != REST) continue;
    if (!crosses(i, j)) continue;
    if (nc == 0 || lvS[j] < lo) lo = lvS[j];
    if (nc == 0 || lvS[j] > hi) hi = lvS[j];
    X[nc++] = j;
  }
  // on top of them all at -1, at any depth from 0 up
  const int32_t k1 = k1V;
  const int32_t r = rndInt(65536);
  const int32_t w = k1 < 0 ? r + (((65536 - r) * -k1) >> 12) : r;
  const int32_t L = lo - 1 + (int32_t)(((int64_t)(hi - lo + 2) * w) >> 16);
  lvS[i] = L;
  // the odds a crossing is woven the other way, 65536ths: none at -1, one in 256 at 0, a coin toss at 1
  const int32_t flip = k1 < 0 ? (4096 + k1) >> 4 : 256 + ((32512 * ((k1 * k1) >> 12)) >> 12);
  for (int m = 0; m < nc; m++) {
    const int j = X[m];
    bool over = L > lvS[j];
    if (rndInt(65536) < flip) over = !over;
    if (over) ON[i * NMAX + j] = 1;
    else ON[j * NMAX + i] = 1;
  }
}

static int drop(int32_t x, int32_t y) {
  int i = 0;
  while (i < NMAX && stS[i] != EMPTY) i++;
  if (i >= NMAX) return -1;
  clearRel(i);
  makeStick(i, x, y);
  stS[i] = FALL;
  animS[i] = 0;
  hopS[i] = 0;
  return i;
}
static int32_t onTop(int i) {
  int32_t n = 0;
  for (int j = 0; j < NMAX; j++)
    if (stS[j] == REST && ON[j * NMAX + i]) n++;
  return n;
}

// the hand: a free stick, from the oldest handful first and then the nearest to the last one it lifted, or, when a ring of sticks leaves none free, a yank of the least buried
static void lift() {
  dirty = true;
  int best = -1;
  int32_t bd = 0;
  for (int i = 0; i < NMAX; i++) {
    if (stS[i] != REST || onTop(i) > 0) continue;
    const int32_t dx = (cxS[i] - hx) >> 8;
    const int32_t dy = (cyS[i] - hy) >> 8;
    const int32_t d = dx * dx + dy * dy;
    if (best < 0 || roundS[i] < roundS[best] || (roundS[i] == roundS[best] && d < bd)) {
      best = i;
      bd = d;
    }
  }
  if (best >= 0) {
    hx = cxS[best];
    hy = cyS[best];
    clearRel(best);
    stS[best] = LIFT;
    animS[best] = 0;
    return;
  }
  int yank = -1;
  int32_t yn = 0;
  for (int i = 0; i < NMAX; i++) {
    if (stS[i] != REST) continue;
    const int32_t n = onTop(i);
    if (yank < 0 || n < yn) {
      yank = i;
      yn = n;
    }
  }
  if (yank < 0) return;
  hx = cxS[yank];
  hy = cyS[yank];
  // the sticks lying on it jump
  int moved[NMAX];
  int nm = 0;
  for (int j = 0; j < NMAX; j++)
    if (stS[j] == REST && ON[j * NMAX + yank]) moved[nm++] = j;
  clearRel(yank);
  stS[yank] = LIFT;
  animS[yank] = 0;
  // knocked into the air, a few LEDs over and turned a little; each lands again as any stick does
  for (int m = 0; m < nm; m++) {
    const int j = moved[m];
    cxS[j] = clampI(cxS[j] + ((bell() * 5) >> 4), 0, W * 256 - 1);
    cyS[j] = clampI(cyS[j] + ((bell() * 5) >> 4), 0, H * 256 - 1);
    angS[j] = angS[j] + (bell() >> 2);
    prep(j);
    clearRel(j);
    stS[j] = FALL;
    animS[j] = 0;
    hopS[j] = 1;
  }
}

// a handful: as many sticks as take the pile back to its count, around a place on the table, and the hand goes there
static void startThrow(int32_t n) {
  throwN++;
  throwLeft = nt - n > 1 ? nt - n : 1;
  throwT = 1;
  thX = 4096 + rndInt(8192);
  // the other half of the table from the last handful
  thY = (thY < H * 128 ? H * 128 : 6144) + rndInt(10240);
  thS = 2 + rndInt(5);  // how loosely it splays
  hx = thX;
  hy = thY;
  fresh = 0;
}
// one stick of it: a bundle let go on end splays, so each stick lies across the middle, shifted along itself
static int throwOne() {
  const int32_t x = thX + ((bell() * thS) >> 2);
  const int32_t y = thY + ((bell() * thS) >> 2);
  const int i = drop(x, y);
  if (i >= 0) {
    roundS[i] = throwN;
    const int32_t f = rndInt(2049) - 1024;  // -1..1 of its half length, 1024ths
    const int32_t sh = (hlS[i] * f) >> 10;
    cxS[i] = clampI(cxS[i] + ((uxS[i] * sh) >> 12), 0, W * 256 - 1);
    cyS[i] = clampI(cyS[i] + ((uyS[i] * sh) >> 12), 0, H * 256 - 1);
  }
  return i;
}

static void step() {
  tickN++;
  int32_t falling = 0;
  for (int i = 0; i < NMAX; i++) {
    if (stS[i] == FALL) {
      animS[i]++;
      if (animS[i] >= (hopS[i] ? HOP_T : FALL_T)) land(i);
      else falling++;
    } else if (stS[i] == LIFT) {
      animS[i]++;
      if (animS[i] >= LIFT_T) {
        stS[i] = EMPTY;
        clearRel(i);
      }
    }
  }
  if (fresh > 0) fresh--;
  const int32_t n = liveCount();
  const int32_t low = nt >> 2 > 2 ? nt >> 2 : 2;
  if (throwLeft > 0) {
    throwT--;
    if (throwT <= 0) {
      throwOne();
      throwLeft--;
      throwT = 1 + rndInt(3);
    }
  } else if (falling == 0) {
    if (n <= low) {
      // the table rests a moment, then the next handful
      restT--;
      if (restT <= 0 || fresh > 0) {
        startThrow(n);
        restT = 40 + rndInt(80);
      }
    } else {
      // the hand picks while the handful lies still, quickly after a knob turns
      liftT--;
      if (liftT <= 0) {
        lift();
        liftT = fresh > 0 ? 3 + rndInt(4) : 26 + rndInt(30);
      }
    }
  }
}

static void initWorld() {
  uint32_t s = rnd32();
  seed = s ? s : 1;
  nt = lerp9(COUNT, (k3V + 4096) * 4) >> 12;
  liftT = 50;
  restT = 60;
  // a handful to open on, its middle within two LEDs of the panel's and splayed neither tight nor loose, landed
  startThrow(0);
  thX = 7680 + ((thX - 4096) >> 3);
  thY = 15872 + ((thY - 16384) >> 3);
  thS = 4;
  hx = thX;
  hy = thY;
  while (throwLeft > 0) {
    const int i = throwOne();
    if (i >= 0) land(i);
    throwLeft--;
  }
}

// one stick's rod (mode 0) or, for a stick in the air, its shadow (mode 1), laid over the frame row by row
static void lay(int i, int mode, int32_t ox, int32_t oy, int32_t R, int32_t level, uint8_t* ID) {
  const int32_t hl = hlS[i];
  const int32_t ux = uxS[i];
  const int32_t uy = uyS[i];
  const int32_t cx = cxS[i] + ox;
  const int32_t cy = cyS[i] + oy;
  const int32_t ex = iabs((ux * hl) >> 12);
  const int32_t ey = (uy * hl) >> 12;
  int32_t xmin = (cx - ex - R) >> 8;
  int32_t xmax = (cx + ex + R) >> 8;
  int32_t ymin = (cy - ey - R) >> 8;
  int32_t ymax = (cy + ey + R) >> 8;
  if (xmin < 0) xmin = 0;
  if (xmax > W - 1) xmax = W - 1;
  if (ymin < 0) ymin = 0;
  if (ymax > H - 1) ymax = H - 1;
  const bool steep = uy >= 512;
  const int32_t invs = steep ? (ux << 12) / uy : 0;
  const int32_t hw = steep ? (R << 12) / uy + 16 : 0;
  const int32_t R2 = R * R;
  const bool anim = stS[i] == FALL || stS[i] == LIFT;
  const uint8_t* onRow = ON + i * NMAX;
  const int32_t sx = uy << 8;  // what S and T gain from one LED to the right, before the shift
  const int32_t tx = ux << 8;
  for (int32_t y = ymin; y <= ymax; y++) {
    const int32_t dyc = y * 256 + 128 - cy;
    int32_t xa = xmin;
    int32_t xb = xmax;
    if (steep) {
      const int32_t xc = cx + ((dyc * invs) >> 12);
      const int32_t a = (xc - hw) >> 8;
      const int32_t b = (xc + hw) >> 8;
      if (a > xa) xa = a;
      if (b < xb) xb = b;
    }
    const int32_t dx0 = xa * 256 + 128 - cx;
    int32_t Sf = dx0 * uy - dyc * ux;
    int32_t Tf = dx0 * ux + dyc * uy;
    for (int32_t x = xa; x <= xb; x++, Sf += sx, Tf += tx) {
      const int32_t S = Sf >> 12;
      if (S > R || S < -R) continue;
      const int32_t e = iabs(Tf >> 12) - hl;
      if (e > 0 && (e > R || S * S + e * e > R2)) continue;
      const int p = y * W + x;
      const uint8_t o = ID[p];
      if (mode == 0) {
        // the rod takes the LED when nothing is there or it lies on what is
        if (o != NONE && o != i && !anim) {
          if (stS[o] != REST || !onRow[o]) continue;
        }
        ID[p] = (uint8_t)i;
      } else if (o != NONE && o != i && stS[o] == REST && level < SH[p]) SH[p] = (uint16_t)level;
    }
  }
}

// the colour of stick o at LED (x, y) under a shadow of level sh, as 0xRRGGBB
static uint32_t shade(int o, int32_t x, int32_t y, int32_t sh) {
  const int32_t ux = uxS[o];
  const int32_t uy = uyS[o];
  const int32_t dx = x * 256 + 128 - cxS[o] - DXs[o];
  const int32_t dyc = y * 256 + 128 - cyS[o] - DYs[o];
  // across and along the rod
  const int32_t S = (dx * uy - dyc * ux) >> 12;
  const int32_t T = (dx * ux + dyc * uy) >> 12;
  const int32_t aS = iabs(S);
  const int32_t aT = iabs(T);
  const int32_t hl = hlS[o];
  const int32_t e = aT - hl;
  const int32_t dd = e > 0 ? (aS > e ? aS + (e >> 1) : e + (aS >> 1)) : aS;
  int32_t si = 32 + (((S < 0 ? -dd : dd) * LSI[o]) >> 16);
  if (si < 0) si = 0;
  if (si > 63) si = 63;
  // rings near the ends, a band, two tones, or tipped ends
  const uint8_t pat = patS[o];
  int32_t c = c0S[o];
  if (pat == 0) {
    if ((aT >= hl - 896 && aT < hl - 512) || (aT >= hl - 1536 && aT < hl - 1280)) c = c1S[o];
  } else if (pat == 1) {
    if (aT < 640 || (aT >= 1280 && aT < 1536)) c = c1S[o];
  } else if (pat == 2) {
    if (T >= 0) c = c1S[o];
  } else if (aT >= hl - 384) c = c1S[o];
  const int32_t br = BR[o];
  const int32_t v = (((SHADE[si] * br) >> 8) * sh) >> 8;
  const int32_t sp = (SPEC[si] * br) >> 8;
  const int32_t k = c * 3;
  int32_t r = ((PAL[k] * v) >> 8) + sp;
  int32_t g = ((PAL[k + 1] * v) >> 8) + sp;
  int32_t b = ((PAL[k + 2] * v) >> 8) + sp;
  if (r > 255) r = 255;
  if (g > 255) g = 255;
  if (b > 255) b = 255;
  return ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
}

// the resting sticks drawn once: owners, then each LED's colour under the shadow of a stick lying on it, read one and two LEDs up and to the left
static void bake() {
  for (int p = 0; p < N; p++) BASE[p] = NONE;
  for (int i = 0; i < NMAX; i++)
    if (stS[i] == REST) lay(i, 0, 0, 0, DRs[i], 0, BASE);
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int p = y * W + x;
      const uint8_t o = BASE[p];
      if (o == NONE) continue;
      int32_t rs = 256;
      if (x > 0 && y > 0) {
        const uint8_t q = BASE[p - W - 1];
        if (q != NONE && q != o && ON[q * NMAX + o]) rs = 118;
        else if (y > 1) {
          const uint8_t q2 = BASE[p - 2 * W - 1];
          if (q2 != NONE && q2 != o && ON[q2 * NMAX + o]) rs = 172;
        }
      }
      RS[p] = (uint16_t)rs;
      const uint32_t c = shade(o, x, y, rs);
      RC[p * 3] = (uint8_t)(c >> 16);
      RC[p * 3 + 1] = (uint8_t)((c >> 8) & 255);
      RC[p * 3 + 2] = (uint8_t)(c & 255);
    }
  }
  dirty = false;
}

static void render() {
  if (dirty) {
    for (int i = 0; i < NMAX; i++) TOPN[i] = 0;
    for (int i = 0; i < NMAX; i++) {
      if (stS[i] != REST) continue;
      const uint8_t* row = ON + i * NMAX;
      for (int j = 0; j < NMAX; j++)
        if (row[j] && stS[j] == REST) TOPN[j]++;
    }
  }
  // brightness: by the sticks lying on each, and through a fall or a lift; and where each is drawn
  for (int i = 0; i < NMAX; i++) {
    const uint8_t s = stS[i];
    if (s == EMPTY) continue;
    const int32_t a = animS[i];
    int32_t R = radS[i];
    DXs[i] = 0;
    DYs[i] = 0;
    if (s == REST) {
      const int32_t n = TOPN[i];
      BR[i] = DEPTH[n > 8 ? 8 : n];
    } else if (s == FALL) {
      // how high it is, in the steps of a fall: coming straight down, or on the arc of a hop
      const int32_t h = hopS[i] ? (4 * HOP_H * a * (HOP_T - a)) / (HOP_T * HOP_T) : FALL_T - a;
      HT[i] = h;
      // a little brighter and wider the higher it is; the shadow off to the side says how high
      BR[i] = 256 + (40 * h) / FALL_T;
      R = (R * (256 + (96 * h) / FALL_T)) >> 8;
    } else {
      // raised for a fifth of a second, then pulled out along itself off the nearer edge, about 80 LEDs by the end
      const int32_t h = a < RISE ? a : RISE;
      BR[i] = 256 + h * 8;
      int32_t sl = (a * a * a * 21) >> 6;  // 256ths of an LED
      if ((cxS[i] - W * 128) * uxS[i] + (cyS[i] - H * 128) * uyS[i] < 0) sl = -sl;
      DXs[i] = (uxS[i] * sl) >> 12;
      DYs[i] = (uyS[i] * sl) >> 12;
      R = (R * (256 + h * 4)) >> 8;
    }
    DRs[i] = R;
    LSI[i] = lsS[i] * ((31 << 16) / R);
  }
  if (dirty) bake();
  memcpy(ID, BASE, N);
  for (int p = 0; p < N; p++) SH[p] = 256;
  // falling sticks over the resting ones, and lifted sticks over everything
  for (int i = 0; i < NMAX; i++)
    if (stS[i] == FALL) lay(i, 0, 0, 0, DRs[i], 0, ID);
  for (int i = 0; i < NMAX; i++)
    if (stS[i] == LIFT) lay(i, 0, DXs[i], DYs[i], DRs[i], 0, ID);
  // sticks in the air throw shadows down and to the right, longer and fainter the higher they are
  for (int i = 0; i < NMAX; i++) {
    const uint8_t s = stS[i];
    if (s == FALL) {
      const int32_t h = HT[i];
      lay(i, 1, 230 + h * 40, 330 + h * 56, (radS[i] * (320 + h * 8)) >> 8, 118 + h * 4, ID);
    } else if (s == LIFT) {
      const int32_t h = animS[i] < RISE ? animS[i] : RISE;
      lay(i, 1, DXs[i] + 230 + h * 40, DYs[i] + 330 + h * 56, (radS[i] * (320 + h * 8)) >> 8, 118 + h * 4, ID);
    }
  }
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(weaveK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(lengthK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(pileK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(leanK * 4096.0f), -4096, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &weaveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lengthK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &pileK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &leanK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
    p1V = k1V;
    p2V = k2V;
    p3V = k3V;
    p4V = k4V;
  }
  nt = lerp9(COUNT, (k3V + 4096) * 4) >> 12;
  if (k1V != p1V || k2V != p2V || k3V != p3V || k4V != p4V) fresh = FRESH;
  p1V = k1V;
  p2V = k2V;
  p3V = k3V;
  p4V = k4V;
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  // setFrame() clears the panel for a frame that is not the panel's own shape, so only lit LEDs are written
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  render();
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      const uint8_t o = ID[p];
      if (o == NONE) continue;
      if (stS[o] == REST && SH[p] >= RS[p]) {
        PFCanvas::setPixel(x, y, RC[p * 3], RC[p * 3 + 1], RC[p * 3 + 2]);
      } else {
        // a stick in the air, or the shadow of one, darker than the resting shadow
        const uint32_t c = shade(o, x, y, stS[o] == REST ? SH[p] : 256);
        PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)((c >> 8) & 255), (uint8_t)(c & 255));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Jackstraws
