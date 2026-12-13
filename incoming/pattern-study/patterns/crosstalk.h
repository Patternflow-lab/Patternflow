// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Crosstalk
// Author:  patternflow-lab
// Lineage: original, pattern round 448; the photocell street-lamp controller, switching on below one light level and off above a higher one, and the cycling of a lamp whose cell sees its own light
// Twin:    incoming/pattern-study/patterns/crosstalk.js (the JavaScript is the source of truth)
//
// The device's copy of Crosstalk, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step reads every lamp's sensor from a lamp-by-lamp table of how
// much light reaches it (88 by 88, rebuilt only when Reach turns) and moves
// each lamp through strike, warm-up, cooling and dark. A frame stamps each
// lit lamp's pool into a 32 by 64 grid of 2 by 2 LED cells through a
// 4096-entry profile, three multiply-adds a cell, then fills each row of
// LEDs from four cells and adds the cores that touch it, and reads a tone
// table. The cell grid (24 KB), the two pool profiles and the flare's table
// are allocated once in setup(), which also builds the sine, tone and warm-up
// tables. No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Crosstalk {
const char* NAME = "Crosstalk";
const char* const KNOB_LABELS[4] = {"Reach", "Echo", "Warmup", "Gap"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int LW = 32;  // the light on the ground is reckoned in 2 by 2 LED cells
constexpr int LH = 64;
constexpr int LN = LW * LH;
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 600;        // steps run before the first frame: 20 s
constexpr int NLMAX = 88;
constexpr int32_t MIND2 = 20736;  // lamps stand at least 9 LEDs apart: (9 * 16)^2
constexpr int32_t TOP = -224;     // the field runs 14 LEDs past the panel at both ends, in sixteenths of an LED
constexpr int32_t BOT = 2272;
constexpr int32_t DRIFT = 69;     // the field slides down 69/256 of a sixteenth a step, half an LED a second
constexpr int NPROF = 4096;       // the pool profile, by squared distance in LEDs

// a lamp's colour as it warms, 17 stops of red, green, blue out of 255: sodium, then mercury
static const int16_t WCOL[2][51] = {
    {255, 34, 52, 255, 45, 46, 255, 54, 40, 255, 62, 34, 255, 70, 28, 255, 77, 22, 255, 84, 16, 255, 91, 15, 255, 98, 17, 255, 105, 19, 255, 112, 22, 255, 118, 24, 255, 125, 26, 255, 131, 28, 255, 138, 30, 255, 144, 32, 255, 150, 34},
    {30, 60, 255, 32, 78, 250, 35, 95, 245, 38, 112, 240, 40, 130, 235, 48, 148, 230, 55, 165, 225, 62, 182, 220, 70, 200, 215, 90, 209, 221, 110, 218, 228, 130, 226, 234, 150, 235, 240, 160, 238, 244, 170, 240, 248, 180, 242, 251, 190, 245, 255},
};
// the ember of a lamp that has just gone out: deep red, out of 255
static const int32_t EMB[3] = {150, 16, 6};
// the strike: a short blue-white flash over eight steps, out of 256
static const int32_t STRIKE[9] = {0, 30, 70, 120, 170, 210, 240, 200, 120};
// how long a lamp takes to warm, in steps, across Warmup's range in eighths
static const int32_t WT[9] = {12, 18, 26, 38, 54, 78, 112, 162, 240};
// a photocell switches off only after it has read too much light for this many steps running, the delay real ones carry so that headlights and lightning do not put the street out
static const int32_t OFFDLY = 10;

static int16_t SIN[1024];
static uint8_t TONE[2048];
static int16_t WLV[257];

static uint32_t seed = 1;
static int32_t al[NLMAX];
static int32_t dacc = 0;
static int32_t lx[NLMAX], ly[NLMAX], kind[NLMAX], th[NLMAX], sf[NLMAX], pw[NLMAX];
static int32_t on[NLMAX], w[NLMAX], lv[NLMAX], heat[NLMAX], sc[NLMAX], sense[NLMAX], dl[NLMAX];
static uint16_t C[NLMAX * NLMAX];
static uint16_t* prof = nullptr;
static uint16_t* pv = nullptr;
static int32_t rqNow = -1;
static int32_t* LR = nullptr;
static int32_t* LG = nullptr;
static int32_t* LB = nullptr;
static int32_t p1 = 0, p2 = 0, p3 = 0, sky = 0;
static int32_t beam = 0, bang = 0, bpos = 0, bend = 0, bwait = 0;
static int32_t flash = 0, fwait = 0, fx = 0, fy = 0;
// a flare's light on the ground, 4096 at its middle and gone 40 LEDs out, by squared distance in LEDs
static const int32_t FRAD2 = 1600;
static uint16_t* FLT = nullptr;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;

// the cores to draw this frame, and one row of light
static int32_t CR[NLMAX], CG[NLMAX], CB[NLMAX], CX[NLMAX], CY[NLMAX];
static int32_t RR[W], RG[W], RB[W];
static int32_t COL[3];

float reachK = 0.0f, echoK = 2.0f, warmupK = 0.0f, gapK = 0.06f;  // where the Lab opens them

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
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int16_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = (int16_t)(-SIN[j]);
  }
  // light to the LED, 0..2047 to 0..255: straight at first, then bending over so a pile of pools does not clip
  for (int32_t i = 0; i < 2048; i++) TONE[i] = (uint8_t)((i * 255 * 2648) / (2048 * (i + 600)));
  // the warm-up curve, out of 4096, from the strike's dim glow
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t s = (i * i * (768 - 2 * i)) / 256;
    WLV[i] = (int16_t)(410 + (s * 3686) / 65536);
  }
  if (!LR) {
    prof = (uint16_t*)PFMem::alloc(NPROF * sizeof(uint16_t));
    pv = (uint16_t*)PFMem::alloc(NPROF * sizeof(uint16_t));
    LR = (int32_t*)PFMem::alloc(LN * sizeof(int32_t));
    LG = (int32_t*)PFMem::alloc(LN * sizeof(int32_t));
    LB = (int32_t*)PFMem::alloc(LN * sizeof(int32_t));
    FLT = (uint16_t*)PFMem::alloc(FRAD2 * sizeof(uint16_t));
  }
  if (FLT) {
    for (int32_t d = 0; d < FRAD2; d++) {
      const int32_t q = ((FRAD2 - d) * 4096) / FRAD2;
      FLT[d] = (uint16_t)((q * q) >> 12);
    }
  }
}

// a lamp in slot n at (x, y), with its own threshold, echo, strength and colour, dark and cold
static void place(int n, int32_t x, int32_t y) {
  al[n] = 1;
  lx[n] = x;
  ly[n] = y;
  kind[n] = rndInt(100) < 26 ? 1 : 0;
  th[n] = 3480 + rndInt(1232);
  sf[n] = 128 + rndInt(256);
  pw[n] = 210 + rndInt(92);
  on[n] = 0;
  w[n] = 0;
  lv[n] = 0;
  heat[n] = 0;
  sc[n] = 0;
  dl[n] = 0;
}

// no lamp nearer than 9 LEDs to (x, y)
static bool clearAt(int32_t x, int32_t y) {
  for (int j = 0; j < NLMAX; j++) {
    if (!al[j]) continue;
    const int32_t dx = x - lx[j];
    const int32_t dy = y - ly[j];
    if (dx * dx + dy * dy < MIND2) return false;
  }
  return true;
}

static void initWorld() {
  seed = rnd32() | 1u;
  // lamps scattered at random over the whole field, none nearer than 9 LEDs to another
  int n = 0;
  for (int t = 0; t < 5000 && n < NLMAX; t++) {
    const int32_t x = 48 + rndInt(928);
    const int32_t y = TOP + rndInt(BOT - TOP);
    if (!clearAt(x, y)) continue;
    place(n, x, y);
    on[n] = rndInt(2);
    w[n] = rndInt(4096);
    lv[n] = on[n] ? WLV[w[n] >> 4] : 0;
    n++;
  }
  p1 = rndInt(1024) << 8;
  p2 = rndInt(1024) << 8;
  p3 = rndInt(1024) << 8;
  bwait = 90 + rndInt(300);
  fwait = 1500 + rndInt(1800);
}

// how much of lamp j's light reaches lamp i's sensor, both ways, for one lamp
static void couple(int i) {
  for (int j = 0; j < NLMAX; j++) {
    uint16_t c = 0;
    if (j != i && al[i] && al[j]) {
      const int32_t dx = lx[i] - lx[j];
      const int32_t dy = ly[i] - ly[j];
      int32_t d = (dx * dx + dy * dy) >> 8;
      if (d >= NPROF) d = NPROF - 1;
      c = prof[d];
    }
    C[i * NLMAX + j] = c;
    C[j * NLMAX + i] = c;
  }
}

// the light a lamp throws, 4096 at its foot and gone at the reach: (1 - d^2 / r^2)^2, which is what the sensors read
static void setReach() {
  // 10..16..28 LEDs in sixteenths: even the shortest reach still meets the nearest neighbour, nine LEDs off
  const int32_t rq = k1V < 0 ? 256 + ((k1V * 96) >> 12) : 256 + ((k1V * 192) >> 12);
  if (rq == rqNow) return;
  rqNow = rq;
  const int32_t R2 = (rq * rq) >> 8;
  for (int32_t d = 0; d < NPROF; d++) {
    if (d >= R2) {
      prof[d] = 0;
      continue;
    }
    const int32_t q = ((R2 - d) * 4096) / R2;
    prof[d] = (uint16_t)((q * q) >> 12);
  }
  // the eye sees only the bright middle of that light: the cube of it
  for (int32_t d = 0; d < NPROF; d++) {
    const int32_t q = ((int32_t)prof[d] * prof[d]) >> 12;
    pv[d] = (uint16_t)((q * prof[d]) >> 12);
  }
  for (int i = 0; i < NLMAX; i++) couple(i);
}

// a sweep of pale light: how much falls on a point at signed distance d (sixteenths of an LED) from its middle line, out of 4096
static inline int32_t band(int32_t d) {
  if (d < 0) d = -d;
  if (d >= 160) return 0;
  const int32_t u = 160 - d;
  return (u * u * 4) / 25;
}

static void step() {
  // the field slides down; a lamp past the bottom is gone, and a new one is tried in the strip above the top
  dacc += DRIFT;
  while (dacc >= 256) {
    dacc -= 256;
    for (int i = 0; i < NLMAX; i++) {
      if (!al[i]) continue;
      ly[i]++;
      if (ly[i] > BOT) {
        al[i] = 0;
        on[i] = 0;
        lv[i] = 0;
        heat[i] = 0;
        sc[i] = 0;
        dl[i] = 0;
        couple(i);
      }
    }
  }
  for (int i = 0; i < NLMAX; i++) {
    if (al[i]) continue;
    for (int t = 0; t < 3; t++) {
      const int32_t x = 48 + rndInt(928);
      const int32_t y = TOP + rndInt(160);
      if (!clearAt(x, y)) continue;
      place(i, x, y);
      couple(i);
      break;
    }
    break;
  }
  // the sky: three slow swells that never line up
  p1 = (p1 + 157) & 262143;
  p2 = (p2 + 61) & 262143;
  p3 = (p3 + 23) & 262143;
  sky = 1100 + ((SIN[p1 >> 8] * 300 + SIN[p2 >> 8] * 420 + SIN[p3 >> 8] * 260) >> 14);
  // now and then a sweep of light crosses the field
  if (beam) {
    bpos += 14;
    if (bpos > bend) {
      beam = 0;
      bwait = 240 + rndInt(540);
    }
  } else if (--bwait <= 0) {
    beam = 1;
    bang = rndInt(1024);
    const int32_t c = SIN[(bang + 256) & 1023];
    const int32_t s = SIN[bang];
    const int32_t a = (c * 1024) >> 14;
    const int32_t b = (s * 2048) >> 14;
    const int32_t lo = imin(0, a) + imin(0, b);
    const int32_t hi = imax(0, a) + imax(0, b);
    bpos = lo - 200;
    bend = hi + 200;
  }
  if (flash > 0) flash = (flash * 218) >> 8;
  // and more rarely a flare bursts somewhere over the field
  if (--fwait <= 0) {
    flash = 4096;
    fx = 48 + rndInt(928);
    fy = rndInt(2048);
    fwait = 1500 + rndInt(2100);
  }
  // Echo bends upward early, so the middle of the knob already has lamps putting themselves out
  const int32_t k2 = k2V + ((k2V * (16384 - k2V)) >> 14);
  const int32_t gap = 120 + ((k4V * 3900) >> 12);
  // Warmup in eighths of its range, between two stops
  const int32_t wq = k3V + 4096;
  const int32_t wi = wq >> 10;
  const int32_t wf = wq & 1023;
  const int32_t wt = wi >= 8 ? WT[8] : WT[wi] + (((WT[wi + 1] - WT[wi]) * wf) >> 10);
  const int32_t wr = 4096 / wt;
  const int32_t cr = 4096 / (8 + ((wt * 5) >> 3));
  const int32_t bc = SIN[(bang + 256) & 1023];
  const int32_t bs = SIN[bang];
  // what every sensor reads, from the light as it stands
  for (int i = 0; i < NLMAX; i++) {
    if (!al[i]) continue;
    int32_t s = 0;
    const uint16_t* row = C + i * NLMAX;
    for (int j = 0; j < NLMAX; j++) s += (int32_t)row[j] * lv[j];
    s = (s >> 10) + sky;
    s += (((lv[i] * sf[i]) >> 8) * k2) >> 14;
    if (beam) {
      const int32_t d = ((lx[i] * bc + ly[i] * bs) >> 14) - bpos;
      s += band(d) << 1;
    }
    if (flash > 0) {
      const int32_t dx = lx[i] - fx;
      const int32_t dy = ly[i] - fy;
      const int32_t d = (dx * dx + dy * dy) >> 8;
      if (d < FRAD2) s += ((flash * (int32_t)FLT[d]) >> 12) << 1;
    }
    sense[i] = s;
  }
  for (int i = 0; i < NLMAX; i++) {
    if (!al[i]) continue;
    const int32_t s = sense[i];
    if (on[i]) {
      if (s > th[i] + gap) dl[i]++;
      else dl[i] = 0;
      if (dl[i] >= OFFDLY) {
        on[i] = 0;
        sc[i] = 0;
        dl[i] = 0;
        heat[i] = 2048 + (w[i] >> 1);
      } else {
        if (w[i] < 4096) w[i] = imin(4096, w[i] + wr);
        lv[i] = WLV[w[i] >> 4];
        if (sc[i] > 0) sc[i]--;
      }
    } else {
      if (heat[i] > 0) heat[i] = imax(0, heat[i] - ((cr * (192 + (pw[i] >> 2))) >> 8));
      if (s < th[i] && heat[i] == 0) {
        on[i] = 1;
        w[i] = 0;
        sc[i] = 8;
        lv[i] = WLV[0];
      } else {
        lv[i] -= (lv[i] * 90) >> 8;
      }
    }
  }
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(reachK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(echoK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(warmupK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(gapK * 4096.0f), 0, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &echoK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &warmupK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gapK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!LR || !prof || !pv || !FLT) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    setReach();
    for (int k = 0; k < WARM; k++) step();
  }
  setReach();
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

static void lampColour(int i) {
  const int16_t* tab = WCOL[kind[i]];
  const int32_t ww = w[i];
  const int32_t k = ww >> 8;
  const int32_t f = ww & 255;
  const int32_t a = k * 3;
  const int32_t b = k >= 16 ? a : a + 3;
  COL[0] = tab[a] + (((tab[b] - tab[a]) * f) >> 8);
  COL[1] = tab[a + 1] + (((tab[b + 1] - tab[a + 1]) * f) >> 8);
  COL[2] = tab[a + 2] + (((tab[b + 2] - tab[a + 2]) * f) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!LR || !FLT || !inited) {
    PFCanvas::present();
    return;
  }
  memset(LR, 0, LN * sizeof(int32_t));
  memset(LG, 0, LN * sizeof(int32_t));
  memset(LB, 0, LN * sizeof(int32_t));
  const int32_t rb = ((rqNow * 26) >> 10) + 1;  // the box a pool is drawn in, in cells: 0.8 of the reach
  // the pools, cell by cell
  for (int i = 0; i < NLMAX; i++) {
    const int32_t l = lv[i];
    if (l < 16) continue;
    lampColour(i);
    const int32_t e = (l * pw[i]) >> 8;
    const int32_t er = (e * COL[0]) >> 8;
    const int32_t eg = (e * COL[1]) >> 8;
    const int32_t eb = (e * COL[2]) >> 8;
    const int32_t cx = lx[i] >> 5;
    const int32_t cy = ly[i] >> 5;
    const int32_t x0 = imax(0, cx - rb);
    const int32_t x1 = imin(LW - 1, cx + rb);
    const int32_t y0 = imax(0, cy - rb);
    const int32_t y1 = imin(LH - 1, cy + rb);
    const int32_t px = lx[i];
    const int32_t py = ly[i];
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = y * 32 + 16 - py;
      const int32_t dy2 = dy * dy;
      int32_t* rR = LR + y * LW;
      int32_t* rG = LG + y * LW;
      int32_t* rB = LB + y * LW;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = x * 32 + 16 - px;
        const int32_t d = (dx * dx + dy2) >> 8;
        if (d >= NPROF) continue;
        const int32_t p = pv[d];
        rR[x] += (er * p) >> 12;
        rG[x] += (eg * p) >> 12;
        rB[x] += (eb * p) >> 12;
      }
    }
  }
  // the sweep and the flare, pale and cool
  if (beam || flash > 0) {
    const int32_t bc = SIN[(bang + 256) & 1023];
    const int32_t bs = SIN[bang];
    const int32_t fl = flash >> 1;
    for (int32_t y = 0; y < LH; y++) {
      const int32_t row = y * LW;
      const int32_t fdy = y * 32 + 16 - fy;
      for (int32_t x = 0; x < LW; x++) {
        int32_t v = 0;
        if (fl > 0) {
          const int32_t fdx = x * 32 + 16 - fx;
          const int32_t d = (fdx * fdx + fdy * fdy) >> 8;
          if (d < FRAD2) v = (fl * (int32_t)FLT[d]) >> 12;
        }
        if (beam) v += band((((x * 32 + 16) * bc + (y * 32 + 16) * bs) >> 14) - bpos) >> 2;
        if (v == 0) continue;
        LR[row + x] += (v * 150) >> 8;
        LG[row + x] += (v * 180) >> 8;
        LB[row + x] += (v * 255) >> 8;
      }
    }
  }
  // the lamps themselves: a small hot core, the strike's flash, the ember of one that has gone out
  int nc = 0;
  for (int i = 0; i < NLMAX; i++) {
    const int32_t l = lv[i];
    const int32_t ht = on[i] ? 0 : heat[i];
    if (l < 16 && ht == 0) continue;
    lampColour(i);
    const int32_t e = (l * pw[i]) >> 8;
    const int32_t fl = STRIKE[sc[i]];
    CR[nc] = ((e * (COL[0] + 255)) >> 9) + ((fl * 900) >> 8) + ((ht * EMB[0]) >> 9);
    CG[nc] = ((e * (COL[1] + 200)) >> 9) + ((fl * 1000) >> 8) + ((ht * EMB[1]) >> 9);
    CB[nc] = ((e * (COL[2] + 150)) >> 9) + ((fl * 1200) >> 8) + ((ht * EMB[2]) >> 9);
    CX[nc] = lx[i];
    CY[nc] = ly[i];
    nc++;
  }
  // up to LEDs, a row at a time: each LED is 3/4 of its own cell and 1/4 of the next nearest, both ways
  for (int32_t y = 0; y < H; y++) {
    const int32_t cy = y >> 1;
    const int32_t ny = (y & 1) ? imin(LH - 1, cy + 1) : imax(0, cy - 1);
    const int32_t* aR = LR + cy * LW;
    const int32_t* aG = LG + cy * LW;
    const int32_t* aB = LB + cy * LW;
    const int32_t* cR = LR + ny * LW;
    const int32_t* cG = LG + ny * LW;
    const int32_t* cB = LB + ny * LW;
    for (int32_t x = 0; x < W; x++) {
      const int32_t cx = x >> 1;
      const int32_t nx = (x & 1) ? imin(LW - 1, cx + 1) : imax(0, cx - 1);
      RR[x] = (aR[cx] * 9 + aR[nx] * 3 + cR[cx] * 3 + cR[nx]) >> 4;
      RG[x] = (aG[cx] * 9 + aG[nx] * 3 + cG[cx] * 3 + cG[nx]) >> 4;
      RB[x] = (aB[cx] * 9 + aB[nx] * 3 + cB[cx] * 3 + cB[nx]) >> 4;
    }
    const int32_t yc = y * 16 + 8;
    for (int k = 0; k < nc; k++) {
      const int32_t dy = yc - CY[k];
      if (dy > 40 || dy < -40) continue;
      const int32_t px = CX[k];
      const int32_t x0 = imax(0, (px >> 4) - 2);
      const int32_t x1 = imin(W - 1, (px >> 4) + 2);
      const int32_t dy2 = dy * dy;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = x * 16 + 8 - px;
        const int32_t dd = (dx * dx + dy2) >> 4;
        if (dd >= 160) continue;
        const int32_t kk = ((160 - dd) * (160 - dd)) >> 7;
        RR[x] += (CR[k] * kk) >> 5;
        RG[x] += (CG[k] * kk) >> 5;
        RB[x] += (CB[k] * kk) >> 5;
      }
    }
    for (int32_t x = 0; x < W; x++) {
      int32_t r = RR[x] >> 3;
      int32_t g = RG[x] >> 3;
      int32_t b = RB[x] >> 3;
      if (r > 2047) r = 2047;
      if (g > 2047) g = 2047;
      if (b > 2047) b = 2047;
      PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace Crosstalk
