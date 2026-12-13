// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Edgewise
// Author:  patternflow-lab
// Lineage: original, pattern round 444; edge-following and gradient self-assembly from programmable self-assembly in a thousand-robot swarm (Michael Rubenstein, Alejandro Cornejo and Radhika Nagpal, 2014)
// Twin:    incoming/pattern-study/patterns/edgewise.js (the JavaScript is the source of truth)
//
// The device's copy of Edgewise, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. The robots stand on a lattice of 571 cells, a few bytes a cell, and
// at most sixteen walk at once. A step moves the walkers; one that reaches a
// cell looks at its six neighbours, and one about to stop floods the free
// cells once (571 cells, six neighbours each) to be sure it shuts no empty
// cell of the shape in. Sending a robot off floods once more and walks the
// still robots only when the one it picks joins two of them. A new shape
// grows its scale by a sixteenth until it no longer fits 96 robots, at most
// 24 tries, each a flood that stops at 97 cells and tests a cell against at
// most five capsules with a few 64-bit multiplies. setup() runs 1200 steps
// before the first frame, 0.17 ms on the PC that measured Origin at 0.078 ms,
// so about 20 ms on the board, and the panel opens on a crowd already at
// work. A frame clears 24 KB, draws the faint plan and the fading trails as
// small discs, lays a halo of 10 by 10 LEDs under each built robot and a disc
// of 6 by 6 over each robot, about 30000 LED blends. The lattice's
// neighbours, the halo and the disc and the frame are allocated once in
// setup(), which also builds the sine and smoothstep tables; no libm call
// runs after it, and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Edgewise {
const char* NAME = "Edgewise";
const char* const KNOB_LABELS[4] = {"Branch", "Stream", "Layers", "Pace"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int NI = 16;           // cells a row (odd rows have 15)
constexpr int NJ = 36;           // rows
constexpr int NC = NI * NJ;
constexpr int32_t ROBOTS = 96;
constexpr int MAXW = 16;
constexpr int32_t PH_BUILD = 0;
constexpr int32_t PH_BLOOM = 1;
constexpr int32_t PH_HOLD = 2;
constexpr int32_t PH_TURN = 3;
constexpr int32_t HOLD = 100;
constexpr int32_t STALL = 240 * 256;  // cells walked, in 1/256, without a robot stopping before a shape is called done
constexpr int32_t TURN = 70;
constexpr int32_t BLOOM_STEP = 4;  // ticks a layer as the finished shape lights up
constexpr int32_t PERIOD = 18;     // layers a turn of the palette

// three colours a shape runs through, layer by layer, and back
static const int32_t PAL[72] = {
    255, 214, 110, 255, 84,  120, 150, 76,  255, 120, 255, 214, 60,  168, 255, 120, 84,  255,
    255, 128, 84,  255, 60,  168, 96,  128, 255, 196, 255, 110, 60,  222, 168, 50,  140, 255,
    150, 205, 255, 204, 120, 255, 255, 90,  160, 100, 255, 150, 255, 246, 120, 255, 120, 70,
    255, 110, 200, 255, 200, 96,  120, 236, 255, 240, 240, 255, 120, 180, 255, 255, 120, 220,
};
constexpr int32_t NPAL = 8;
static const int32_t WALK[3] = {255, 244, 214};
static const int32_t CROWD[3] = {10, 14, 26};
constexpr int32_t CROWD_MIX = 128;
constexpr int32_t TRAIL = 6;   // how fast the glow a walker leaves behind fades, in 1/256 a step
constexpr int32_t GHOST = 64;  // how bright the shape's plan shows before robots fill it, out of 256

// walk speed in 1/256 cell a tick, at Pace -1, -0.75, ... 1
static const int32_t SPD[10] = {24, 28, 33, 38, 44, 52, 61, 72, 85, 85};

// lattice: cell centres in 1/256 LED, neighbours in the order E, NE, NW, W, SW, SE
static int32_t XQ[NC];
static int32_t YQ[NC];
static uint8_t VALID[NC];
static uint8_t INNER[NC];   // not on the panel's edge, where a robot may stand
static int16_t* NB = nullptr;
static uint8_t* DISC = nullptr;  // a disc 3.5 LEDs across, 6 by 6, by where its centre falls in eighths
static uint8_t* HALO = nullptr;  // a halo 8.4 LEDs across, 10 by 10
static uint8_t* OUT = nullptr;   // the finished frame
static int16_t EASE[257];        // smoothstep in 1/256
static int16_t SIN[4096];        // Q14, 4096 steps a turn

static uint32_t seed = 1;
static uint32_t rs = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t tick = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 0;
static uint8_t kind[NC];  // 0 free, 1 crowd, 2 built, 3 a walker
static uint8_t grad[NC];  // layers from the seed
static uint8_t mark[NC];  // 1 built in this shape, 2 fading into the crowd
static uint8_t cr[NC], cg[NC], cb[NC];
static int32_t born[NC];  // the tick a robot stopped
static uint8_t target[NC];
static uint8_t plan[NC];   // steps from the seed inside the shape, the layer a robot will take there
static uint8_t trail[NC];  // the glow where a walker has just been
static uint8_t outF[NC];  // free and reachable from the panel's edge
static int16_t order[NC];
static uint8_t seen[NC];
static int32_t nw = 0;
static int32_t wc[MAXW], wp[MAXW], wd[MAXW], wf[MAXW], ws[MAXW], ww[MAXW], wr[MAXW], wg[MAXW], wb[MAXW];
static int32_t phase = PH_BUILD, pt = 0, gen = 0, pal = 0;
static int32_t seedCell = 0, a0 = 1024, ax = 0, ay = 0;
static uint32_t shape = 1;
static int32_t shapeK = 0, left = 0, crowd = 0, cool = 0, still = 0, maxG = 0;

// the shape: a spine from the seed to the far side of the free ground and arms off it, as
// capsules in 1/16 LED
constexpr int CAP = 8;
static int32_t CA[CAP * 5];  // ax, ay, bx, by, r

float branchK = 0.0f, streamK = 2.0f, layersK = 0.0f, paceK = 0.06f;  // where the Lab opens them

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
static inline uint32_t nextS() {
  uint32_t s = rs;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  rs = s;
  return s;
}
static inline int32_t rndS(int32_t n) { return (int32_t)(((nextS() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t sin14(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cos14(int32_t a) { return SIN[(a + 1024) & 4095]; }
static inline bool isStill(uint8_t k) { return k == 1 || k == 2; }

// the direction of (dx, dy) in 4096ths of a turn, by walking the sine table
static int32_t angleOf(int32_t dx, int32_t dy) {
  int32_t best = 0;
  int32_t bv = -2147483647;
  for (int32_t a = 0; a < 4096; a += 16) {
    const int32_t v = cos14(a) * dx + sin14(a) * dy;
    if (v > bv) {
      bv = v;
      best = a;
    }
  }
  return best;
}

void setup() {
  for (int j = 0; j < NJ; j++) {
    for (int i = 0; i < NI; i++) {
      const int c = j * NI + i;
      const int odd = j & 1;
      VALID[c] = odd && i == NI - 1 ? 0 : 1;
      XQ[c] = (2 + 4 * i + 2 * odd) * 256;
      YQ[c] = 640 + j * 896;
    }
  }
  if (!NB) {
    NB = (int16_t*)PFMem::alloc(NC * 6 * sizeof(int16_t));
    DISC = (uint8_t*)PFMem::alloc(64 * 36);
    HALO = (uint8_t*)PFMem::alloc(64 * 100);
    OUT = (uint8_t*)PFMem::alloc(N * 3);
  }
  {
    auto at = [](int i, int j) -> int16_t {
      return (i < 0 || j < 0 || i >= NI || j >= NJ || !VALID[j * NI + i]) ? (int16_t)-1 : (int16_t)(j * NI + i);
    };
    for (int j = 0; j < NJ; j++) {
      for (int i = 0; i < NI; i++) {
        const int c = j * NI + i;
        const int o = j & 1;
        NB[c * 6] = at(i + 1, j);
        NB[c * 6 + 1] = at(i + o, j - 1);
        NB[c * 6 + 2] = at(i - 1 + o, j - 1);
        NB[c * 6 + 3] = at(i - 1, j);
        NB[c * 6 + 4] = at(i - 1 + o, j + 1);
        NB[c * 6 + 5] = at(i + o, j + 1);
      }
    }
    for (int c = 0; c < NC; c++) {
      INNER[c] = VALID[c];
      for (int d = 0; d < 6; d++)
        if (NB[c * 6 + d] < 0) INNER[c] = 0;
    }
  }
  {
    const int32_t R2 = 56 * 56;
    const int32_t H2 = 134 * 134;
    const int32_t HN = (H2 * H2) / 256;
    for (int fy = 0; fy < 8; fy++) {
      for (int fx = 0; fx < 8; fx++) {
        const int s = fy * 8 + fx;
        for (int py = 0; py < 6; py++) {
          for (int px = 0; px < 6; px++) {
            int32_t n = 0;
            for (int sy = 0; sy < 4; sy++) {
              for (int sx = 0; sx < 4; sx++) {
                const int32_t dx = (px - 2) * 32 + 4 + 8 * sx - fx * 4;
                const int32_t dy = (py - 2) * 32 + 4 + 8 * sy - fy * 4;
                if (dx * dx + dy * dy < R2) n++;
              }
            }
            DISC[s * 36 + py * 6 + px] = (uint8_t)(n * 16 > 255 ? 255 : n * 16);
          }
        }
        for (int py = 0; py < 10; py++) {
          for (int px = 0; px < 10; px++) {
            int32_t v = 0;
            for (int sy = 0; sy < 4; sy++) {
              for (int sx = 0; sx < 4; sx++) {
                const int32_t dx = (px - 4) * 32 + 4 + 8 * sx - fx * 4;
                const int32_t dy = (py - 4) * 32 + 4 + 8 * sy - fy * 4;
                const int32_t q = H2 - dx * dx - dy * dy;
                if (q > 0) v += (q * q) / HN;
              }
            }
            v >>= 4;
            HALO[s * 100 + py * 10 + px] = (uint8_t)(v > 255 ? 255 : v);
          }
        }
      }
    }
  }
  for (int32_t i = 0; i <= 256; i++) EASE[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 512) / 1024;
      SIN[i] = (int16_t)(v > 16384 ? 16384 : v);
    }
    for (int j = 1; j < 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
  for (int c = 0; c < NC; c++) {
    kind[c] = 0;
    grad[c] = 0;
    mark[c] = 0;
    cr[c] = 0;
    cg[c] = 0;
    cb[c] = 0;
    born[c] = 0;
    target[c] = 0;
    plan[c] = 0;
    trail[c] = 0;
    outF[c] = 0;
    order[c] = 0;
    seen[c] = 0;
  }
  seed = 1;
  rs = 1;
  inited = false;
  tacc = 0;
  tick = 0;
  nw = 0;
  phase = PH_BUILD;
  pt = 0;
  gen = 0;
  pal = 0;
  seedCell = 0;
  a0 = 1024;
  ax = 0;
  ay = 0;
  shape = 1;
  shapeK = 0;
  left = 0;
  crowd = 0;
  cool = 0;
  still = 0;
  maxG = 0;
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(branchK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(streamK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(layersK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(paceK * 4096.0f), -4096, 4096);
}

static inline int32_t walkers() { return 3 + ((k2V * 13 + 8192) >> 14); }
static int32_t speed() {
  const int32_t u = k4V + 4096;
  const int32_t i = u >> 10;
  const int32_t f = u & 1023;
  return SPD[i] + (((SPD[i + 1] - SPD[i]) * f) >> 10);
}
// how many layers past its own a walker lets itself run before it stops, 0 to 3
static inline int32_t slack() { return ((4096 - k3V) * 3) >> 13; }

// the colour of layer g in palette p
static void layerColour(int32_t p, int32_t g, int32_t* rgb) {
  const int32_t ph = (((g % PERIOD) * 3 * 4096) / PERIOD);
  const int32_t k = ph >> 12;
  const int32_t f = ph & 4095;
  const int32_t a = p * 9 + k * 3;
  const int32_t b = p * 9 + (k == 2 ? 0 : k * 3 + 3);
  for (int c = 0; c < 3; c++) {
    int32_t v = PAL[a + c] + (((PAL[b + c] - PAL[a + c]) * f) >> 12);
    if (g & 1) v = (v * 212) >> 8;
    rgb[c] = v;
  }
}

static bool touches(int n) {
  for (int d = 0; d < 6; d++) {
    const int m = NB[n * 6 + d];
    if (m >= 0 && isStill(kind[m])) return true;
  }
  return false;
}

// free cells reachable from the panel's edge, walkers counting as free
static void flood() {
  int h = 0;
  int t = 0;
  for (int c = 0; c < NC; c++) outF[c] = 0;
  for (int c = 0; c < NC; c++) {
    if (!VALID[c] || (kind[c] != 0 && kind[c] != 3)) continue;
    bool edge = false;
    for (int d = 0; d < 6; d++)
      if (NB[c * 6 + d] < 0) edge = true;
    if (edge) {
      outF[c] = 1;
      order[t++] = (int16_t)c;
    }
  }
  while (h < t) {
    const int c = order[h++];
    for (int d = 0; d < 6; d++) {
      const int n = NB[c * 6 + d];
      if (n >= 0 && !outF[n] && (kind[n] == 0 || kind[n] == 3)) {
        outF[n] = 1;
        order[t++] = (int16_t)n;
      }
    }
  }
}
static bool onEdge(int c) {
  for (int d = 0; d < 6; d++) {
    const int n = NB[c * 6 + d];
    if (n >= 0 && outF[n]) return true;
  }
  return false;
}

static inline void capsule(int n, int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t r) {
  CA[n * 5] = x0;
  CA[n * 5 + 1] = y0;
  CA[n * 5 + 2] = x1;
  CA[n * 5 + 3] = y1;
  CA[n * 5 + 4] = r;
}
// exact in whole numbers, the long products in 64 bits
static bool inCapsule(int n, int32_t px, int32_t py) {
  const int32_t x0 = CA[n * 5];
  const int32_t y0 = CA[n * 5 + 1];
  const int32_t dx = CA[n * 5 + 2] - x0;
  const int32_t dy = CA[n * 5 + 3] - y0;
  const int64_t r2 = (int64_t)CA[n * 5 + 4] * CA[n * 5 + 4];
  const int32_t vx = px - x0;
  const int32_t vy = py - y0;
  const int64_t t = (int64_t)vx * dx + (int64_t)vy * dy;
  if (t <= 0) return (int64_t)vx * vx + (int64_t)vy * vy <= r2;
  const int64_t l2 = (int64_t)dx * dx + (int64_t)dy * dy;
  if (t >= l2) {
    const int64_t ex = vx - dx;
    const int64_t ey = vy - dy;
    return ex * ex + ey * ey <= r2;
  }
  const int64_t c = (int64_t)vx * dy - (int64_t)vy * dx;
  return c * c <= r2 * l2;
}

static int buildCapsules(int32_t scale) {
  rs = shape;
  const int32_t bb = (shapeK + 4096) >> 1;
  const int32_t arms = (bb * 4 + 2048) >> 12;  // 0 to 4
  // the shape grows to hold its robots by its width when it is a lobe and by its arms' length
  // when it is branched, so thin arms stay thin
  const int32_t wsc = 256 + (((scale - 256) * (4096 - bb)) >> 12);
  const int32_t half = (((208 - ((136 * bb) >> 12)) * wsc) >> 8) + rndS(16);
  const int32_t sx = XQ[seedCell] >> 4;
  const int32_t sy = YQ[seedCell] >> 4;
  const int32_t ex = ax;
  const int32_t ey = ay;
  // the spine, from the seed to the far side of the free ground
  capsule(0, sx, sy, ex, ey, half);
  int n = 1;
  const int32_t pair = rndS(2);
  const int32_t lean = rndS(3) * 200;
  const int32_t flip = rndS(2) * 2 - 1;
  const int32_t slots = pair ? (arms + 1) >> 1 : arms;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t tj = rndS(25) - 12;
    const int32_t len = ((288 + rndS(160)) * scale) >> 8;
    const int32_t rr = (half * (200 + rndS(48))) >> 8;
    if (i >= arms) continue;
    // the arms come off the spine at even steps, in pairs or by turns from side to side
    const int32_t slot = pair ? i >> 1 : i;
    const int32_t t = 64 + ((slot + 1) * 192) / (slots + 1) + tj;
    const int32_t side = (i & 1) ? flip : -flip;
    const int32_t ox = sx + (((ex - sx) * t) >> 8);
    const int32_t oy = sy + (((ey - sy) * t) >> 8);
    const int32_t a = a0 + side * (1024 - lean);
    capsule(n++, ox, oy, ox + ((cos14(a) * len) >> 14), oy + ((sin14(a) * len) >> 14), rr);
  }
  return n;
}

// the cells of the shape at one scale, reachable from the seed, as many as fit plus one
static int32_t fill(int32_t scale) {
  const int caps = buildCapsules(scale);
  for (int c = 0; c < NC; c++) seen[c] = 0;
  int32_t h = 0;
  int32_t t = 0;
  order[t++] = (int16_t)seedCell;
  seen[seedCell] = 1;
  plan[seedCell] = 0;
  while (h < t && t <= ROBOTS) {
    const int c = order[h++];
    for (int d = 0; d < 6 && t <= ROBOTS; d++) {
      const int n = NB[c * 6 + d];
      if (n < 0 || seen[n] || kind[n] == 1 || !INNER[n]) continue;
      seen[n] = 1;
      // a cell beside the crowd is left out, but for the seed's own neighbours: the shape
      // stands one cell off the crowd and joins it only at the seed
      bool crowded = false;
      bool bySeed = false;
      for (int e = 0; e < 6; e++) {
        const int m = NB[n * 6 + e];
        if (m < 0) continue;
        if (kind[m] == 1) crowded = true;
        if (m == seedCell) bySeed = true;
      }
      if (crowded && !bySeed) continue;
      const int32_t px = XQ[n] >> 4;
      const int32_t py = YQ[n] >> 4;
      bool inside = false;
      for (int k = 0; k < caps && !inside; k++) inside = inCapsule(k, px, py);
      if (inside) {
        plan[n] = (uint8_t)(plan[c] + 1);
        order[t++] = (int16_t)n;
      }
    }
  }
  return t;
}

// mark the cells of the shape: the whole shape at the largest scale that still has a robot for
// every cell
static void makeTarget() {
  int32_t scale = 96;
  int32_t good = 96;
  for (int attempt = 0; attempt < 24; attempt++) {
    if (fill(scale) > ROBOTS) break;
    good = scale;
    scale = (scale * 17) >> 4;
  }
  int32_t count = fill(good);
  if (count > ROBOTS) count = ROBOTS;
  for (int c = 0; c < NC; c++) target[c] = 0;
  left = 0;
  for (int32_t k = 0; k < count; k++) {
    target[order[k]] = 1;
    if (kind[order[k]] != 2) left++;
  }
}

// whether the still robots round c still hang together without it: a walk over still robots from
// one of its neighbours that reaches the others
static bool holds(int c) {
  int32_t runs = 0;
  int first = -1;
  for (int d = 0; d < 6; d++) {
    const int n = NB[c * 6 + d];
    const int p = NB[c * 6 + ((d + 5) % 6)];
    if (n >= 0 && isStill(kind[n]) && !(p >= 0 && isStill(kind[p]))) {
      runs++;
      if (first < 0) first = n;
    }
  }
  if (runs <= 1) return true;
  for (int k = 0; k < NC; k++) seen[k] = 0;
  seen[c] = 1;
  seen[first] = 1;
  int32_t want = 0;
  for (int d = 0; d < 6; d++) {
    const int n = NB[c * 6 + d];
    if (n >= 0 && isStill(kind[n]) && n != first) want++;
  }
  int h = 0;
  int t = 0;
  order[t++] = (int16_t)first;
  while (h < t && want > 0) {
    const int a = order[h++];
    for (int d = 0; d < 6; d++) {
      const int n = NB[a * 6 + d];
      if (n < 0 || seen[n] || !isStill(kind[n])) continue;
      seen[n] = 1;
      order[t++] = (int16_t)n;
      for (int e = 0; e < 6; e++)
        if (NB[c * 6 + e] == n) want--;
    }
  }
  return want == 0;
}

static bool launch() {
  flood();
  const int32_t sx = XQ[seedCell] >> 8;
  const int32_t sy = YQ[seedCell] >> 8;
  // the farthest robot from the seed that can leave without splitting the group
  int32_t best = -1;
  int pick = -1;
  for (int c = 0; c < NC; c++) {
    if (kind[c] != 1 || !onEdge(c)) continue;
    const int32_t dx = (XQ[c] >> 8) - sx;
    const int32_t dy = (YQ[c] >> 8) - sy;
    const int32_t v = dx * dx + dy * dy + (int32_t)(((uint32_t)(c * 977) + (uint32_t)tick) * 40503u >> 26);
    if (v > best && holds(c)) {
      best = v;
      pick = c;
    }
  }
  if (pick < 0) return false;
  int dir = -1;
  for (int d = 0; d < 6 && dir < 0; d++) {
    const int n = NB[pick * 6 + d];
    const int l = NB[pick * 6 + ((d + 1) % 6)];
    if (n >= 0 && outF[n] && l >= 0 && isStill(kind[l])) dir = d;
  }
  for (int d = 0; d < 6 && dir < 0; d++) {
    const int n = NB[pick * 6 + d];
    if (n >= 0 && outF[n]) dir = d;
  }
  if (dir < 0) return false;
  const int w = nw++;
  wc[w] = pick;
  wp[w] = pick;
  wd[w] = dir;
  wf[w] = 256;
  ws[w] = 0;
  ww[w] = 0;
  wr[w] = cr[pick];
  wg[w] = cg[pick];
  wb[w] = cb[pick];
  kind[pick] = 3;
  crowd--;
  return true;
}

// whether a robot stopping at c would shut some of the shape's empty cells off from the walkers
static bool seals(int c) {
  kind[c] = 2;
  flood();
  kind[c] = 3;
  for (int n = 0; n < NC; n++)
    if (target[n] && kind[n] == 0 && !outF[n]) return true;
  return false;
}

static void settle(int c, int32_t g) {
  int32_t rgb[3];
  kind[c] = 2;
  grad[c] = (uint8_t)g;
  mark[c] = 1;
  born[c] = tick;
  layerColour(pal, g, rgb);
  cr[c] = (uint8_t)rgb[0];
  cg[c] = (uint8_t)rgb[1];
  cb[c] = (uint8_t)rgb[2];
  if (g > maxG) maxG = g;
  if (target[c]) left--;
  still = 0;
}

static void drop(int w) {
  for (int k = w; k < nw - 1; k++) {
    wc[k] = wc[k + 1];
    wp[k] = wp[k + 1];
    wd[k] = wd[k + 1];
    wf[k] = wf[k + 1];
    ws[k] = ws[k + 1];
    ww[k] = ww[k + 1];
    wr[k] = wr[k + 1];
    wg[k] = wg[k + 1];
    wb[k] = wb[k + 1];
  }
  nw--;
}

// a walker that has reached its cell looks for the next: left hand on the group
static void decide(int w) {
  const int c = wc[w];
  int32_t g = 255;
  for (int d = 0; d < 6; d++) {
    const int n = NB[c * 6 + d];
    if (n >= 0 && kind[n] == 2 && grad[n] + 1 < g) g = grad[n] + 1;
  }
  // sweep from the left: the first open cell with a still robot just to its left
  int go = -1;
  int gd = 0;
  bool wait = false;
  for (int k = 2; k >= -3; k--) {
    const int dd = (wd[w] + k + 6) % 6;
    const int n = NB[c * 6 + dd];
    if (n < 0 || isStill(kind[n])) continue;
    const int l = NB[c * 6 + ((dd + 1) % 6)];
    if (l < 0 || !isStill(kind[l])) continue;
    if (kind[n] == 3) {
      if (ww[w] < 24) {
        wait = true;
        break;
      }
      continue;
    }
    go = n;
    gd = dd;
    break;
  }
  // the robot it was keeping to has left: any open cell beside the group
  for (int k = 2; k >= -3 && go < 0 && !wait; k--) {
    const int dd = (wd[w] + k + 6) % 6;
    const int n = NB[c * 6 + dd];
    if (n >= 0 && kind[n] == 0 && touches(n)) {
      go = n;
      gd = dd;
    }
  }
  // out of touch with the group altogether: head for the seed until it is met again
  const bool lost = !touches(c);
  if (go < 0 && !wait && lost) {
    const int32_t sx = XQ[seedCell] >> 8;
    const int32_t sy = YQ[seedCell] >> 8;
    int32_t bd = ((XQ[c] >> 8) - sx) * ((XQ[c] >> 8) - sx) + ((YQ[c] >> 8) - sy) * ((YQ[c] >> 8) - sy);
    for (int d = 0; d < 6; d++) {
      const int n = NB[c * 6 + d];
      if (n < 0 || kind[n] != 0) continue;
      const int32_t dx = (XQ[n] >> 8) - sx;
      const int32_t dy = (YQ[n] >> 8) - sy;
      if (dx * dx + dy * dy < bd) {
        bd = dx * dx + dy * dy;
        go = n;
        gd = d;
      }
    }
  }
  if (target[c] && g < 255 && ws[w] > 0) {
    bool stop = go >= 0 && !target[go];
    const int32_t s = slack();
    if (!stop && go >= 0) {
      for (int d = 0; d < 6; d++) {
        const int m = NB[go * 6 + d];
        if (m >= 0 && kind[m] == 2 && grad[m] >= g + s) stop = true;
      }
    }
    // a walker that has gone round long enough takes any place by the shape
    if ((stop || ww[w] > 120 || ws[w] > 100) && !seals(c)) {
      settle(c, g);
      drop(w);
      return;
    }
  }
  if (go < 0) {
    if (ww[w] < 1000) ww[w]++;
    if (ww[w] > 300 && !lost) {
      kind[c] = 1;
      cr[c] = (uint8_t)wr[w];
      cg[c] = (uint8_t)wg[w];
      cb[c] = (uint8_t)wb[w];
      mark[c] = 0;
      crowd++;
      drop(w);
    }
    return;
  }
  kind[c] = 0;
  kind[go] = 3;
  trail[c] = 255;
  wp[w] = c;
  wc[w] = go;
  wd[w] = gd;
  wf[w] = 0;
  ws[w]++;
  ww[w] = 0;
}

static void newShape() {
  gen++;
  int32_t n = 0;
  for (int c = 0; c < NC; c++) {
    mark[c] = 0;
    if (kind[c] == 1) n++;
  }
  // the new shape runs from the crowd towards some point of the panel's far third
  int32_t cy = 0;
  for (int c = 0; c < NC; c++)
    if (kind[c] == 1) cy += YQ[c] >> 8;
  const bool top = cy < n * 64;
  ax = 224 + rndInt(577);
  ay = top ? 1832 - rndInt(481) : 216 + rndInt(481);
  const int32_t lx = ax >> 4;
  const int32_t ly = ay >> 4;
  flood();
  int32_t best = 2147483647;
  int pick = -1;
  for (int c = 0; c < NC; c++) {
    if (kind[c] != 1 || !onEdge(c)) continue;
    const int32_t dx = (XQ[c] >> 8) - lx;
    const int32_t dy = (YQ[c] >> 8) - ly;
    const int32_t v = (dx * dx + dy * dy) * 16 + (int32_t)(((uint32_t)c * 2654435761u) >> 28);
    if (v < best) {
      best = v;
      pick = c;
    }
  }
  for (int c = 0; c < NC && pick < 0; c++)
    if (kind[c] == 1) pick = c;
  a0 = angleOf(ax - (XQ[pick] >> 4), ay - (YQ[pick] >> 4));
  pal = (pal + 1 + rndInt(NPAL - 1)) % NPAL;
  shape = nextR() | 1;
  shapeK = k1V;
  crowd = n - 1;
  maxG = 0;
  seedCell = pick;
  settle(pick, 0);
  makeTarget();
  phase = PH_BUILD;
  pt = 0;
  cool = 0;
  still = 0;
}

static void step() {
  tick++;
  for (int c = 0; c < NC; c++) trail[c] = (uint8_t)(trail[c] > TRAIL ? trail[c] - TRAIL : 0);
  if (phase == PH_BUILD) {
    if (abs(k1V - shapeK) > 256) {
      shapeK = k1V;
      makeTarget();
    }
    const int32_t spd = speed();
    for (int w = 0; w < nw;) {
      const int32_t before = nw;
      wf[w] += spd;
      if (wf[w] >= 256) {
        wf[w] = 256;
        decide(w);
      }
      if (nw == before) w++;
    }
    if (cool > 0) cool--;
    if (cool == 0 && nw < walkers() && left > nw && crowd > 0) {
      cool = launch() ? (256 * 3 + spd - 1) / spd : 30;
    }
    still += spd;
    if ((left <= 0 || crowd <= 0 || still > STALL) && nw == 0) {
      phase = PH_BLOOM;
      pt = 0;
    } else if (still > STALL) {
      // nobody has stopped for a long walk: the walkers join the crowd where they are
      while (nw > 0) {
        const int c = wc[0];
        kind[c] = 1;
        cr[c] = (uint8_t)wr[0];
        cg[c] = (uint8_t)wg[0];
        cb[c] = (uint8_t)wb[0];
        crowd++;
        drop(0);
      }
    }
  } else if (phase == PH_BLOOM) {
    pt++;
    if (pt >= (maxG + 6) * BLOOM_STEP) {
      phase = PH_HOLD;
      pt = 0;
    }
  } else if (phase == PH_HOLD) {
    pt++;
    if (pt >= HOLD) {
      for (int c = 0; c < NC; c++) {
        if (kind[c] == 2) {
          kind[c] = 1;
          mark[c] = 2;
        }
      }
      phase = PH_TURN;
      pt = 0;
    }
  } else {
    pt++;
    if (pt >= TURN) newShape();
  }
}

static void initWorld() {
  seed = (rnd32() | 1u);
  // the first crowd: a round heap in the top half, coloured as if it had been built
  const int32_t i0 = 6 + rndInt(4);
  const int32_t j0 = 6 + rndInt(3);
  const int s0 = j0 * NI + i0;
  pal = rndInt(NPAL);
  for (int c = 0; c < NC; c++) seen[c] = 0;
  int32_t h = 0;
  int32_t t = 0;
  order[t++] = (int16_t)s0;
  seen[s0] = 1;
  uint8_t* lay = grad;
  for (int c = 0; c < NC; c++) lay[c] = 0;
  while (h < t && t < ROBOTS) {
    const int c = order[h++];
    for (int d = 0; d < 6 && t < ROBOTS; d++) {
      const int n = NB[c * 6 + d];
      if (n < 0 || seen[n] || !INNER[n]) continue;
      seen[n] = 1;
      lay[n] = (uint8_t)(lay[c] + 1);
      order[t++] = (int16_t)n;
    }
  }
  for (int32_t k = 0; k < t; k++) {
    const int c = order[k];
    int32_t rgb[3];
    kind[c] = 1;
    layerColour(pal, lay[c], rgb);
    cr[c] = (uint8_t)rgb[0];
    cg[c] = (uint8_t)rgb[1];
    cb[c] = (uint8_t)rgb[2];
  }
  newShape();
  // twenty seconds of work before the first frame
  for (int i = 0; i < 1200; i++) step();
}

static void blendDisc(int32_t xq, int32_t yq, int32_t r, int32_t g, int32_t b) {
  const int32_t bx = (xq >> 8) - 2;
  const int32_t by = (yq >> 8) - 2;
  const int32_t s = (((yq >> 5) & 7) * 8 + ((xq >> 5) & 7)) * 36;
  for (int py = 0; py < 6; py++) {
    const int32_t y = by + py;
    if (y < 0 || y >= H) continue;
    for (int px = 0; px < 6; px++) {
      const int32_t x = bx + px;
      if (x < 0 || x >= W) continue;
      const int32_t a = DISC[s + py * 6 + px];
      if (a == 0) continue;
      const int32_t p = (y * W + x) * 3;
      OUT[p] = (uint8_t)(OUT[p] + (((r - OUT[p]) * a) >> 8));
      OUT[p + 1] = (uint8_t)(OUT[p + 1] + (((g - OUT[p + 1]) * a) >> 8));
      OUT[p + 2] = (uint8_t)(OUT[p + 2] + (((b - OUT[p + 2]) * a) >> 8));
    }
  }
}
static void addHalo(int32_t xq, int32_t yq, int32_t r, int32_t g, int32_t b) {
  const int32_t bx = (xq >> 8) - 4;
  const int32_t by = (yq >> 8) - 4;
  const int32_t s = (((yq >> 5) & 7) * 8 + ((xq >> 5) & 7)) * 100;
  for (int py = 0; py < 10; py++) {
    const int32_t y = by + py;
    if (y < 0 || y >= H) continue;
    for (int px = 0; px < 10; px++) {
      const int32_t x = bx + px;
      if (x < 0 || x >= W) continue;
      const int32_t a = HALO[s + py * 10 + px];
      if (a == 0) continue;
      const int32_t p = (y * W + x) * 3;
      const int32_t vr = OUT[p] + ((r * a) >> 8);
      const int32_t vg = OUT[p + 1] + ((g * a) >> 8);
      const int32_t vb = OUT[p + 2] + ((b * a) >> 8);
      OUT[p] = (uint8_t)(vr > 255 ? 255 : vr);
      OUT[p + 1] = (uint8_t)(vg > 255 ? 255 : vg);
      OUT[p + 2] = (uint8_t)(vb > 255 ? 255 : vb);
    }
  }
}

static void render() {
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
  const int32_t bloom = phase == PH_BLOOM ? pt * 64 : -100000;  // the lit layer, in 1/256
  const int32_t fade = phase == PH_TURN ? (pt * 256) / TURN : 256;
  // halos under the built shape and the walkers
  for (int c = 0; c < NC; c++) {
    if (kind[c] != 2 && !(kind[c] == 1 && mark[c] == 2)) continue;
    int32_t k = 40;
    if (kind[c] == 1) k = (40 * (256 - fade)) >> 8;
    if (bloom > -100000) {
      const int32_t d = abs(grad[c] * 256 - bloom);
      if (d < 768) k += (768 - d) >> 3;
    }
    addHalo(XQ[c], YQ[c], (cr[c] * k) >> 8, (cg[c] * k) >> 8, (cb[c] * k) >> 8);
  }
  for (int w = 0; w < nw; w++) {
    const int32_t e = EASE[wf[w] > 256 ? 256 : wf[w]];
    const int a = wp[w];
    const int b = wc[w];
    const int32_t x = XQ[a] + (((XQ[b] - XQ[a]) * e) >> 8);
    const int32_t y = YQ[a] + (((YQ[b] - YQ[a]) * e) >> 8);
    addHalo(x, y, 120, 108, 86);
  }
  // the shape the robots carry in mind, faint in the colours its layers will take
  if (phase == PH_BUILD) {
    int32_t rgb[3];
    for (int c = 0; c < NC; c++) {
      if (!target[c] || kind[c] != 0) continue;
      layerColour(pal, plan[c], rgb);
      blendDisc(XQ[c], YQ[c], (rgb[0] * GHOST) >> 8, (rgb[1] * GHOST) >> 8, (rgb[2] * GHOST) >> 8);
    }
  }
  // where the walkers have just been: a fading glow along the edge
  for (int c = 0; c < NC; c++) {
    const int32_t v = trail[c];
    if (v == 0 || kind[c] != 0) continue;
    const int32_t a = (v * v) >> 8;
    blendDisc(XQ[c], YQ[c], (WALK[0] * a) >> 8, (WALK[1] * a) >> 8, (WALK[2] * a) >> 8);
  }
  for (int c = 0; c < NC; c++) {
    const uint8_t k = kind[c];
    if (k == 1) {
      // the resting crowd: a little of its colour over slate
      int32_t r = CROWD[0] + ((cr[c] * CROWD_MIX) >> 8);
      int32_t g = CROWD[1] + ((cg[c] * CROWD_MIX) >> 8);
      int32_t b = CROWD[2] + ((cb[c] * CROWD_MIX) >> 8);
      if (mark[c] == 2) {
        r = cr[c] + (((r - cr[c]) * fade) >> 8);
        g = cg[c] + (((g - cg[c]) * fade) >> 8);
        b = cb[c] + (((b - cb[c]) * fade) >> 8);
      }
      blendDisc(XQ[c], YQ[c], r, g, b);
    } else if (k == 2) {
      int32_t r = cr[c];
      int32_t g = cg[c];
      int32_t b = cb[c];
      const int32_t age = tick - born[c];
      int32_t wv = age < 30 ? (30 - age) * 8 : 0;
      if (bloom > -100000) {
        const int32_t d = abs(grad[c] * 256 - bloom);
        if (d < 512) wv += (512 - d) >> 2;
      }
      if (wv > 0) {
        if (wv > 255) wv = 255;
        r += ((255 - r) * wv) >> 8;
        g += ((255 - g) * wv) >> 8;
        b += ((255 - b) * wv) >> 8;
      }
      blendDisc(XQ[c], YQ[c], r, g, b);
    }
  }
  for (int w = 0; w < nw; w++) {
    const int32_t e = EASE[wf[w] > 256 ? 256 : wf[w]];
    const int a = wp[w];
    const int b = wc[w];
    const int32_t x = XQ[a] + (((XQ[b] - XQ[a]) * e) >> 8);
    const int32_t y = YQ[a] + (((YQ[b] - YQ[a]) * e) >> 8);
    blendDisc(x, y, WALK[0], WALK[1], WALK[2]);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &branchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &streamK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &layersK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &paceK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
  render();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = (row + x) * 3;
      PFCanvas::setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Edgewise
