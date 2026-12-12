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
// LEDs. A frame lays each stick (up to 64) row by row over its own band: per
// row one multiply finds where the axis crosses it, and per LED in the band
// four multiplies give the distance across and along the rod, then a 64x64
// table of who lies on whom says whether it takes the LED. Shadows are a
// second such pass, and the last pass over the 8192 LEDs reads a 64-entry
// shade and highlight table and the 8-colour palette, three multiplies a
// channel. A stick landing tests every resting stick for a crossing in
// quarter LEDs (64-bit only for the near-miss test). The owner, shade, colour
// and shadow buffers (40 KB) are allocated once in setup(); setup() builds
// the sine table; no libm call runs after it, and nothing is allocated after it.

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
constexpr int WARM = 600;         // steps run before the first frame, 10 s
constexpr uint8_t EMPTY = 0;
constexpr uint8_t FALL = 1;
constexpr uint8_t REST = 2;
constexpr uint8_t LIFT = 3;
constexpr int32_t FALL_T = 24;    // steps a stick takes to land, 0.4 s
constexpr int32_t LIFT_T = 40;    // and to be lifted away, 0.67 s
constexpr int32_t FRESH = 240;    // after a knob turns, 4 s of quick dropping and lifting

// the rod's light across its width, 0 the side away from the light to 63 the lit edge, 256ths, and the highlight added to every channel
static const int32_t SHADE[64] = {67, 67, 67, 67, 67, 67, 76, 87, 97, 106, 115, 123, 131, 138, 145, 152, 158, 164, 170, 176, 181, 186, 191, 196, 201, 205, 209, 213, 217, 221, 224, 227, 231, 234, 236, 239, 241, 244, 246, 248, 250, 251, 252, 254, 254, 255, 256, 256, 256, 256, 255, 254, 253, 251, 249, 247, 244, 240, 235, 230, 223, 213, 200, 161};
static const int32_t SPEC[64] = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 5, 7, 11, 15, 21, 28, 36, 46, 56, 66, 75, 84, 90, 95, 96, 95, 91, 84, 74, 64, 53, 42, 32, 23, 15, 10, 6, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0};
// stick colours: vermilion, saffron, green, teal, cobalt, violet, rose, ivory
static const int32_t PAL[24] = {255, 72, 40, 255, 176, 24, 64, 210, 84, 24, 196, 200, 52, 104, 255, 156, 72, 255, 255, 72, 150, 250, 232, 196};
constexpr int32_t IVORY = 7;
// how bright a stick is by the number of sticks lying on it, 256ths
static const int32_t DEPTH[9] = {256, 212, 182, 160, 142, 128, 118, 110, 104};
// half a stick's length in LEDs at nine places on Length
static const int32_t LEN[9] = {5, 7, 10, 14, 18, 24, 31, 40, 50};
// how many sticks the pile keeps at nine places on Pile
static const int32_t COUNT[9] = {12, 16, 20, 24, 28, 34, 40, 47, 54};

static int16_t SIN[4097];  // Q15, 4096 steps a turn and one more

// the sticks
static uint8_t stS[NMAX], c0S[NMAX], c1S[NMAX], patS[NMAX];
static int32_t animS[NMAX], cxS[NMAX], cyS[NMAX], angS[NMAX], hlS[NMAX], radS[NMAX], uxS[NMAX], uyS[NMAX], lsS[NMAX], BR[NMAX];
// ON[i * NMAX + j] is 1 when stick i lies on stick j
static uint8_t ON[NMAX * NMAX];
// per-frame buffers: which stick owns an LED, where on its rod, its colour, and the shadow on it
static uint8_t* ID = nullptr;
static uint8_t* SI = nullptr;
static uint8_t* CI = nullptr;
static uint16_t* SH = nullptr;

static bool inited = false;
static uint32_t seed = 1;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t p1V = 0, p2V = 8192, p4V = 0;
static int32_t nt = 28, tickN = 0, dropT = 0, liftT = 0, spillGap = 0, spillLeft = 0, spillT = 0, spX = 0, spY = 0, fresh = 0;
static int32_t hx = 8192, hy = 16384;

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
    ID = (uint8_t*)PFMem::alloc(N);
    SI = (uint8_t*)PFMem::alloc(N);
    CI = (uint8_t*)PFMem::alloc(N);
    SH = (uint16_t*)PFMem::alloc(N * 2);
  }
  for (int i = 0; i < NMAX; i++) stS[i] = EMPTY;
  for (int i = 0; i < NMAX * NMAX; i++) ON[i] = 0;
  inited = false;
  tacc = 0;
  tickN = 0;
  fresh = 0;
  spillLeft = 0;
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

// a stick lands: over or under each resting stick it crosses, by Weave
static void land(int i) {
  stS[i] = REST;
  animS[i] = 0;
  const int32_t under = (k1V + 4096) * 8;  // 0..65536, the odds of slipping under
  for (int j = 0; j < NMAX; j++) {
    if (j == i || stS[j] != REST) continue;
    if (!crosses(i, j)) continue;
    if (rndInt(65536) < under) ON[j * NMAX + i] = 1;
    else ON[i * NMAX + j] = 1;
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
  return i;
}
// a stick dropped anywhere on the table: the draws in the JavaScript's order
static int dropAnywhere() {
  const int32_t x = 512 + rndInt(15360);
  const int32_t y = 512 + rndInt(31744);
  return drop(x, y);
}

static int32_t onTop(int i) {
  int32_t n = 0;
  for (int j = 0; j < NMAX; j++)
    if (stS[j] == REST && ON[j * NMAX + i]) n++;
  return n;
}

// the hand: the free stick nearest the last one lifted, or, when none is free, a yank
static void lift() {
  int best = -1;
  int32_t bd = 0;
  for (int i = 0; i < NMAX; i++) {
    if (stS[i] != REST || onTop(i) > 0) continue;
    const int32_t dx = (cxS[i] - hx) >> 8;
    const int32_t dy = (cyS[i] - hy) >> 8;
    const int32_t d = dx * dx + dy * dy;
    if (best < 0 || d < bd) {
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
  // nothing is free: yank the least buried stick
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
  // the sticks lying on it jump
  int moved[NMAX];
  int nm = 0;
  for (int j = 0; j < NMAX; j++)
    if (stS[j] == REST && ON[j * NMAX + yank]) moved[nm++] = j;
  hx = cxS[yank];
  hy = cyS[yank];
  clearRel(yank);
  stS[yank] = LIFT;
  animS[yank] = 0;
  for (int m = 0; m < nm; m++) {
    const int j = moved[m];
    cxS[j] = clampI(cxS[j] + ((bell() * 3) >> 4), 0, W * 256 - 1);
    cyS[j] = clampI(cyS[j] + ((bell() * 3) >> 4), 0, H * 256 - 1);
    angS[j] = angS[j] + (bell() >> 3);
    prep(j);
    for (int k = 0; k < NMAX; k++) {
      if (k == j || stS[k] != REST) continue;
      if (!crosses(j, k)) {
        ON[j * NMAX + k] = 0;
        ON[k * NMAX + j] = 0;
      } else if (!ON[j * NMAX + k] && !ON[k * NMAX + j]) ON[j * NMAX + k] = 1;
    }
  }
}

static void step() {
  tickN++;
  for (int i = 0; i < NMAX; i++) {
    if (stS[i] == FALL) {
      animS[i]++;
      if (animS[i] >= FALL_T) land(i);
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
  // a handful dropped at once
  if (spillLeft > 0) {
    spillT--;
    if (spillT <= 0) {
      const int32_t x = spX + ((bell() * 3) >> 2);
      const int32_t y = spY + ((bell() * 3) >> 2);
      drop(x, y);
      spillLeft--;
      spillT = 5 + rndInt(5);
    }
  } else {
    spillGap--;
    if (spillGap <= 0) {
      spillLeft = 5 + rndInt(5);
      spillT = 1;
      spX = 2560 + rndInt(11264);
      spY = 3072 + rndInt(26624);
      spillGap = 2400 + rndInt(3000);
    }
  }
  dropT--;
  if (dropT <= 0) {
    if (n < nt + 2) dropAnywhere();
    dropT = fresh > 0 ? 6 + rndInt(8) : 30 + rndInt(36);
  }
  liftT--;
  if (liftT <= 0) {
    if (n > nt - 2) lift();
    liftT = fresh > 0 ? 6 + rndInt(8) : n > nt + 3 ? 14 + rndInt(12) : 30 + rndInt(36);
  }
}

static void initWorld() {
  uint32_t s = rnd32();
  seed = s ? s : 1;
  nt = lerp9(COUNT, (k3V + 4096) * 4) >> 12;
  spillGap = 1200 + rndInt(3000);
  dropT = 1;
  liftT = 20;
  // a pile to open on: its count of sticks dropped and landed in turn
  for (int32_t k = 0; k < nt; k++) {
    const int i = dropAnywhere();
    if (i >= 0) land(i);
  }
  hx = cxS[0];
  hy = cyS[0];
}

// one stick's rod (mode 0), or its shadow (mode 1), laid over the frame
static void lay(int i, int32_t ox, int32_t oy, int32_t scale, int mode, int32_t level) {
  const int32_t R = (radS[i] * scale) >> 8;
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
  const int32_t hw = steep ? (R << 12) / uy + 256 : 0;
  const int32_t R2 = R * R;
  const int32_t idx = (31 << 16) / R;
  const int32_t ls = lsS[i];
  const int32_t hl15 = hl - 384;  // the end tips
  const int32_t ring1a = hl - 896;
  const int32_t ring1b = hl - 512;
  const int32_t ring2a = hl - 1536;
  const int32_t ring2b = hl - 1280;
  const uint8_t pat = patS[i];
  const uint8_t c0 = c0S[i];
  const uint8_t c1 = c1S[i];
  const bool anim = stS[i] == FALL || stS[i] == LIFT;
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
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t dx = x * 256 + 128 - cx;
      const int32_t S = (dx * uy - dyc * ux) >> 12;
      const int32_t aS = iabs(S);
      if (aS > R) continue;
      const int32_t T = (dx * ux + dyc * uy) >> 12;
      const int32_t aT = iabs(T);
      const int32_t e = aT - hl;
      int32_t dd = aS;
      if (e > 0) {
        if (e > R || S * S + e * e > R2) continue;
        dd = aS > e ? aS + (e >> 1) : e + (aS >> 1);
      }
      const int p = y * W + x;
      const uint8_t o = ID[p];
      if (mode == 0) {
        // the rod: it takes the LED when nothing is there or it lies on what is
        if (o != NONE && o != i) {
          const bool oAnim = stS[o] == FALL || stS[o] == LIFT;
          if (!anim && (oAnim || !ON[i * NMAX + o])) continue;
        }
        ID[p] = (uint8_t)i;
        int32_t si = 32 + (((S < 0 ? -dd : dd) * ls * idx) >> 16);
        if (si < 0) si = 0;
        if (si > 63) si = 63;
        SI[p] = (uint8_t)si;
        uint8_t c = c0;
        if (pat == 0) {
          if ((aT >= ring1a && aT < ring1b) || (aT >= ring2a && aT < ring2b)) c = c1;
        } else if (pat == 1) {
          if (aT < 640 || (aT >= 1280 && aT < 1536)) c = c1;
        } else if (pat == 2) {
          if (T >= 0) c = c1;
        } else if (aT >= hl15) c = c1;
        CI[p] = c;
      } else if (o != NONE && o != i) {
        // the shadow: it falls on a stick this one lies on
        if (anim ? stS[o] == REST : ON[i * NMAX + o] != 0) {
          if (level < SH[p]) SH[p] = (uint16_t)level;
        }
      }
    }
  }
}

static void render() {
  for (int p = 0; p < N; p++) {
    ID[p] = NONE;
    SH[p] = 256;
  }
  // brightness: by the sticks lying on each, and through a fall or a lift
  for (int i = 0; i < NMAX; i++) {
    const uint8_t s = stS[i];
    if (s == EMPTY) continue;
    const int32_t a = animS[i];
    if (s == REST) {
      const int32_t n = onTop(i);
      BR[i] = DEPTH[n > 8 ? 8 : n];
    } else if (s == FALL) BR[i] = 90 + (166 * a) / FALL_T;
    else BR[i] = a < 16 ? 256 + a * 6 : 352 - ((a - 16) * 352) / (LIFT_T - 16);
  }
  for (int i = 0; i < NMAX; i++) {
    const uint8_t s = stS[i];
    if (s == REST) lay(i, 0, 0, 256, 0, 0);
    else if (s == FALL) lay(i, 0, 0, 512 - (256 * animS[i]) / FALL_T, 0, 0);
  }
  // lifted sticks over everything, rising and sliding out along themselves
  for (int i = 0; i < NMAX; i++) {
    if (stS[i] != LIFT) continue;
    const int32_t a = animS[i];
    const int32_t sl = ((a * a) >> 2) * 3;  // 256ths of an LED
    lay(i, (uxS[i] * sl) >> 12, (uyS[i] * sl) >> 12, 256 + a * 3, 0, 0);
  }
  // shadows, down and to the right, longer and fainter the higher the stick
  for (int i = 0; i < NMAX; i++) {
    const uint8_t s = stS[i];
    if (s == REST) lay(i, 230, 330, 320, 1, 118);
    else if (s == FALL) {
      const int32_t h = FALL_T - animS[i];
      lay(i, 230 + h * 40, 330 + h * 56, 320 + h * 8, 1, 118 + h * 4);
    } else if (s == LIFT) {
      const int32_t a = animS[i];
      const int32_t sl = ((a * a) >> 2) * 3;
      lay(i, ((uxS[i] * sl) >> 12) + 230 + a * 30, ((uyS[i] * sl) >> 12) + 330 + a * 42, 320 + a * 6, 1, 118 + a * 3);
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
    p4V = k4V;
  }
  nt = lerp9(COUNT, (k3V + 4096) * 4) >> 12;
  if (k1V != p1V || k2V != p2V || k4V != p4V) fresh = FRESH;
  p1V = k1V;
  p2V = k2V;
  p4V = k4V;
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  render();
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = row + x;
      const uint8_t o = ID[p];
      if (o == NONE) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      const int32_t si = SI[p];
      const int32_t v = (((SHADE[si] * BR[o]) >> 8) * SH[p]) >> 8;
      const int32_t sp = (SPEC[si] * BR[o]) >> 8;
      const int32_t c = CI[p] * 3;
      int32_t r = ((PAL[c] * v) >> 8) + sp;
      int32_t g = ((PAL[c + 1] * v) >> 8) + sp;
      int32_t b = ((PAL[c + 2] * v) >> 8) + sp;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace Jackstraws
