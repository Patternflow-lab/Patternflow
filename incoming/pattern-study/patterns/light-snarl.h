// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Light Snarl
// Author:  patternflow-lab
// Lineage: original, pattern round 558; the eight-function controller of mini-light strings, whose channels feed every second, third or fourth bulb in turn, and the series wiring that puts fifty bulbs on one loop of wire
// Twin:    incoming/pattern-study/patterns/light-snarl.js (the JavaScript is the source of truth)
//
// The device's copy of Light Snarl, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The string runs 30 ticks a second: the
// controller sets up to six channel levels, a pull moves the wire nodes in
// its reach, all 402 nodes ease toward where the lay and the pulls put them,
// and each of the 200 filaments steps toward its drive. The lay of the wire is
// walked again only when Knot turns, and the sprites are built again only
// when Glass turns. A frame clears an int32 frame, marks the wire three
// points a node, then for each lit bulb adds an 11 x 11 pool and a 7 x 7 core
// from tables, so the cost is about 170 table reads per lit bulb whatever the
// knobs. No libm call runs after setup(), nothing is allocated after it, and
// the frame and the wire's six node arrays come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LightSnarl {
const char* NAME = "Light Snarl";
const char* const KNOB_LABELS[4] = {"Knot", "Channels", "Tug", "Glass"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 600;
constexpr int NB = 200;
constexpr int NN = NB * 2 + 2;
constexpr int32_t STEP = 640;
constexpr int SECT = 50;
constexpr int NS = NB / SECT;
constexpr int NT = 64;
static const int32_t CHN[5] = {1, 2, 3, 4, 6};
static const int32_t GLASS[5][3] = {{255, 22, 14}, {255, 132, 8}, {26, 236, 52}, {34, 84, 255}, {236, 36, 186}};
static const int32_t CLEAR[3] = {255, 200, 128};
constexpr int32_t FLICK = 0x2d3593;

float knotK = 0.0f;
float channelsK = 2.0f;
float tugK = 0.0f;
float glassK = 0.06f;

static int32_t SIN[1024];
static int32_t EXPT[1024];
static int32_t FR[321], FG[321], FBL[321];
static int32_t FALL[257];
static bool tabled = false;

static int32_t* FB = nullptr;
static int32_t* LX = nullptr;
static int32_t* LY = nullptr;
static int32_t* DX = nullptr;
static int32_t* DY = nullptr;
static int32_t* PX = nullptr;
static int32_t* PY = nullptr;

static int32_t init = 0, acc = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, lk = -999, gk = -999;
static int8_t TN[NN];
static uint8_t TX[NT], TY[NT], TC[NT];
static int32_t A0 = 0;
static int32_t lv[NB];
static uint8_t dead[NB], pop[NB];
static uint8_t sst[NS];
static int32_t stt[NS], ndead[NS];
static int32_t CL[6], tw[6];
static uint8_t ts[6];
static uint8_t order[7];
static int32_t oi = 7;
static int32_t prog = 2, progT = 300, ph = 0, step = 0;
static int32_t tugT = 120, tugN = 0, tugJ = 0, tugX = 0, tugY = 0, tugW = 1;
static int32_t looseT = 0, burnT = 0;
static int32_t CORE[4 * 49], POOL[121];
static int32_t gr[5], gg[5], gb[5];
static int32_t white = 0, pool = 0;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  EXPT[0] = 65536;
  for (int i = 1; i < 1024; i++) EXPT[i] = (int32_t)(((uint32_t)EXPT[i - 1] * 64519u) >> 16);
  for (int f = 0; f <= 320; f++) {
    const int32_t f2 = (f * f) >> 8, f3 = (f2 * f) >> 8;
    FR[f] = f;
    FG[f] = (f + f2) >> 1;
    FBL[f] = (f2 + f3) >> 1;
  }
  for (int u = 0; u <= 256; u++) {
    const int32_t v = 256 - ((u * u) >> 8);
    FALL[u] = (v * v) >> 8;
  }
  tabled = true;
}

static inline int32_t tgx(int j, int32_t jit, int32_t sp) {
  const int32_t c = TC[j];
  const int32_t x = 8 + ((c & 3) << 4) + (((TX[j] - 128) * jit) >> 7);
  return (32 << 8) + (x - 32) * sp;
}
static inline int32_t tgy(int j, int32_t jit, int32_t sp) {
  const int32_t c = TC[j];
  const int32_t y = 8 + ((c >> 2) << 4) + (((TY[j] - 128) * jit) >> 7);
  return (64 << 8) + (y - 64) * sp;
}

static void lay(int32_t k) {
  const int32_t kp = k > 0 ? k : 0, kn = k < 0 ? -k : 0;
  const int32_t sp = 256 - ((kp * 150) >> 8);
  const int32_t jit = 6 - ((kn * 5) >> 8);
  const int32_t gain = 8 + ((kp * 12) >> 8) - ((kn * 6) >> 8);
  const int32_t reach = 5 + ((kn * 6) >> 8);
  int32_t x = tgx(0, jit, sp), y = tgy(0, jit, sp), a = A0, w = 0;
  int t = 1;
  for (int i = 0; i < NN; i++) {
    LX[i] = x;
    LY[i] = y;
    int32_t tx = tgx(t, jit, sp), ty = tgy(t, jit, sp);
    if (iabs(tx - x) + iabs(ty - y) < (reach << 8)) {
      t = (t + 1) & (NT - 1);
      tx = tgx(t, jit, sp);
      ty = tgy(t, jit, sp);
    }
    const int32_t c = cosq(a >> 6), sn = sinq(a >> 6);
    int32_t cross = ((c * ((ty - y) >> 4)) - (sn * ((tx - x) >> 4))) >> 14;
    if (cross > 160) cross = 160;
    if (cross < -160) cross = -160;
    w = ((w * 230) >> 8) + TN[i] * gain;
    a = (a + w + cross * 24) & 65535;
    x += (cosq(a >> 6) * STEP) >> 14;
    y += (sinq(a >> 6) * STEP) >> 14;
    if (x < 512) x = 512;
    if (x > 15872) x = 15872;
    if (y < 512) y = 512;
    if (y > 32256) y = 32256;
  }
}

static void tour() {
  uint8_t seen[32];
  int32_t c = rndi(32);
  int j = 0;
  for (int lap = 0; lap < 2; lap++) {
    for (int q = 0; q < 32; q++) seen[q] = 0;
    for (int m = 0; m < 32; m++) {
      TC[j++] = (uint8_t)c;
      seen[c] = 1;
      if (m == 31) break;
      const int32_t cx = c & 3, cy = c >> 2;
      int32_t nb[8];
      int nn = 0;
      for (int dy = -1; dy <= 1; dy++)
        for (int dx = -1; dx <= 1; dx++) {
          const int32_t nx = cx + dx, ny = cy + dy;
          if ((dx || dy) && nx >= 0 && nx < 4 && ny >= 0 && ny < 8 && !seen[ny * 4 + nx]) nb[nn++] = ny * 4 + nx;
        }
      if (nn) c = nb[rndi(nn)];
      else {
        int32_t best = 99, bc = 0;
        for (int q = 0; q < 32; q++) {
          if (seen[q]) continue;
          const int32_t d = iabs((q & 3) - cx) + iabs((q >> 2) - cy);
          if (d < best) { best = d; bc = q; }
        }
        c = bc;
      }
    }
  }
}

static void sprites(int32_t g) {
  const int32_t gm = g < 0 ? g + 256 : 256;
  const int32_t gp = g > 0 ? g : 0;
  for (int i = 0; i < 5; i++) {
    const int32_t paint = 256 - ((gp * 60) >> 8);
    gr[i] = (((CLEAR[0] * (256 - gm) + GLASS[i][0] * gm) >> 8) * paint) >> 8;
    gg[i] = (((CLEAR[1] * (256 - gm) + GLASS[i][1] * gm) >> 8) * paint) >> 8;
    gb[i] = (((CLEAR[2] * (256 - gm) + GLASS[i][2] * gm) >> 8) * paint) >> 8;
  }
  white = 120 - ((gp * 120) >> 8);
  pool = 40 + ((gp * 24) >> 8);
  const int32_t sl = 300 + ((gp * 140) >> 8), ss = 190 + ((gp * 200) >> 8);
  const int32_t il = 65536 / sl, is = 65536 / ss;
  for (int o = 0; o < 4; o++) {
    for (int v = -3; v <= 3; v++)
      for (int u = -3; u <= 3; u++) {
        int32_t al, ac;
        if (o == 0) { al = u << 8; ac = v << 8; }
        else if (o == 2) { al = v << 8; ac = u << 8; }
        else if (o == 1) { al = (u + v) * 181; ac = (v - u) * 181; }
        else { al = (v - u) * 181; ac = (u + v) * 181; }
        const int32_t pa = (al * il) >> 8, pc = (ac * is) >> 8;
        const int32_t q = (pa * pa + pc * pc) >> 11;
        CORE[o * 49 + (v + 3) * 7 + u + 3] = q < 1024 ? EXPT[q] >> 8 : 0;
      }
  }
  const int32_t sp = 520 + ((gp * 160) >> 8), ip = 65536 / sp;
  for (int v = -5; v <= 5; v++)
    for (int u = -5; u <= 5; u++) {
      const int32_t pu = ((u << 8) * ip) >> 8, pv = ((v << 8) * ip) >> 8;
      const int32_t q = (pu * pu + pv * pv) >> 11;
      POOL[(v + 5) * 11 + u + 5] = q < 1024 ? EXPT[q] >> 8 : 0;
    }
}

static void shuffle() {
  for (int i = 0; i < 7; i++) order[i] = (uint8_t)i;
  for (int i = 6; i > 0; i--) {
    const int32_t j = rndi(i + 1);
    const uint8_t t = order[i];
    order[i] = order[j];
    order[j] = t;
  }
  oi = 0;
}

static void nextProgram() {
  if (oi >= 7) shuffle();
  prog = order[oi++];
  progT = 240 + rndi(180);
  ph = 0;
  step = 0;
}

static void controller(int32_t n) {
  if (--progT <= 0) nextProgram();
  const int32_t p = prog;
  ph++;
  if (p == 0) {
    for (int c = 0; c < n; c++) CL[c] = 256;
  } else if (p == 1) {
    for (int c = 0; c < n; c++) CL[c] = 24 + ((232 * (16384 + sinq(ph * 9 - (c * 1024) / n))) >> 15);
  } else if (p == 2) {
    if (ph % 8 == 0) step++;
    for (int c = 0; c < n; c++) CL[c] = n == 1 ? ((step & 1) ? 256 : 40) : (step % n == c ? 256 : 0);
  } else if (p == 3) {
    const int32_t v = 40 + ((216 * (16384 - cosq(ph * 6))) >> 15);
    for (int c = 0; c < n; c++) CL[c] = v;
  } else if (p == 4) {
    const int32_t m = ph % 120;
    if (m < 90) {
      if (m % 3 == 0) step++;
      for (int c = 0; c < n; c++) CL[c] = n == 1 ? ((step & 1) ? 256 : 60) : (step % n == c ? 256 : 20);
    } else {
      const int32_t on = (((m - 90) >> 2) & 1) ? 60 : 256;
      for (int c = 0; c < n; c++) CL[c] = on;
    }
  } else if (p == 5) {
    for (int c = 0; c < n; c++) {
      const int32_t v = cosq(ph * 3 - (c * 1024) / n);
      CL[c] = 30 + (v > 0 ? (226 * v) >> 14 : 0);
    }
  } else {
    for (int c = 0; c < n; c++) {
      if (--tw[c] <= 0) {
        ts[c] ^= 1;
        tw[c] = 3 + rndi(18);
      }
      CL[c] = ts[c] ? 256 : 36;
    }
  }
}

static int32_t tugGap(int32_t r) { return ((20 + 40960 / r) * (128 + rndi(256))) / 256; }

static void loosen(int32_t q) {
  if (sst[q] != 0) return;
  sst[q] = 1;
  stt[q] = 90 + rndi(150);
}

static void tick() {
  const int32_t n = CHN[(k2 + 128) >> 8];
  controller(n);

  const int32_t r = k3 + 256;
  if (tugN > 0) {
    tugN--;
    const int32_t j = tugJ, wd = tugW, iw = 65536 / wd;
    const int32_t lo = j - wd < 0 ? 0 : j - wd, hi = j + wd >= NN ? NN - 1 : j + wd;
    for (int32_t i = lo; i <= hi; i++) {
      const int32_t u = ((i < j ? j - i : i - j) * iw) >> 8;
      if (u > 256) continue;
      const int32_t f = FALL[u];
      int32_t dx = DX[i] + ((tugX * f) >> 8), dy = DY[i] + ((tugY * f) >> 8);
      const int32_t x = LX[i] + dx, y = LY[i] + dy;
      if (x < 768) dx += 768 - x;
      if (x > 15616) dx -= x - 15616;
      if (y < 768) dy += 768 - y;
      if (y > 32000) dy -= y - 32000;
      DX[i] = dx;
      DY[i] = dy;
    }
    if (tugN == 0 && rndi(512) < 40 + (r >> 2)) loosen(((j >> 1) >= NB ? NB - 1 : j >> 1) / SECT);
  } else if (r >= 16 && --tugT <= 0) {
    tugT = tugGap(r);
    tugJ = rndi(NN);
    const int32_t a = rndi(1024);
    const int32_t amp = (((10 + rndi(14)) * (64 + r)) / 320) << 8;
    tugN = 30 + rndi(40);
    tugX = ((cosq(a) * (amp >> 6)) / 256) / tugN;
    tugY = ((sinq(a) * (amp >> 6)) / 256) / tugN;
    tugW = 12 + rndi(28);
  }
  for (int i = 0; i < NN; i++) {
    PX[i] += (LX[i] + DX[i] - PX[i]) >> 3;
    PY[i] += (LY[i] + DY[i] - PY[i]) >> 3;
  }

  if (--looseT <= 0) {
    looseT = 2400 + rndi(3600);
    loosen(rndi(NS));
  }
  for (int q = 0; q < NS; q++) {
    if (sst[q] == 1 && --stt[q] <= 0) { sst[q] = 2; stt[q] = 24; }
    else if (sst[q] == 2 && --stt[q] <= 0) sst[q] = 0;
  }
  if (--burnT <= 0) {
    burnT = 1500 + rndi(3000);
    const int32_t b = rndi(NB), q = b / SECT;
    if (ndead[q] >= 5) {
      for (int i = 0; i < SECT; i++) {
        const int32_t d = q * SECT + ((b + i) % SECT);
        if (dead[d]) { dead[d] = 0; ndead[q]--; break; }
      }
    } else if (!dead[b]) {
      pop[b] = 4;
    }
  }

  for (int b = 0; b < NB; b++) {
    const int32_t q = b / SECT;
    int32_t d;
    if (pop[b]) {
      d = 320;
      if (--pop[b] == 0) { dead[b] = 1; ndead[q]++; }
    } else if (dead[b] || sst[q] == 1 || (sst[q] == 2 && !((FLICK >> stt[q]) & 1))) {
      d = 0;
    } else {
      d = CL[b % n];
      d = (d * SECT) / (SECT - ndead[q]);
      if (d > 300) d = 300;
    }
    const int32_t t = d << 4, l = lv[b];
    lv[b] = t > l ? l + (((t - l) * 150) >> 8) : l + (((t - l) * 96) >> 8);
  }
}

static void reset() {
  init = 0; acc = 0;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15; lk = -999; gk = -999;
  A0 = 0;
  for (int i = 0; i < NN; i++) { TN[i] = 0; LX[i] = LY[i] = DX[i] = DY[i] = PX[i] = PY[i] = 0; }
  for (int i = 0; i < NT; i++) { TX[i] = TY[i] = TC[i] = 0; }
  for (int b = 0; b < NB; b++) { lv[b] = 0; dead[b] = 0; pop[b] = 0; }
  for (int q = 0; q < NS; q++) { sst[q] = 0; stt[q] = 0; ndead[q] = 0; }
  for (int c = 0; c < 6; c++) { CL[c] = 0; tw[c] = 0; ts[c] = 0; }
  for (int i = 0; i < 7; i++) order[i] = 0;
  oi = 7;
  prog = 2; progT = 300; ph = 0; step = 0;
  tugT = 120; tugN = 0; tugJ = 0; tugX = 0; tugY = 0; tugW = 1;
  looseT = 0; burnT = 0;
  for (int i = 0; i < NPX * 3; i++) FB[i] = 0;
}

static bool ready() { return FB && LX && LY && DX && DY && PX && PY; }

void setup() {
  if (!FB) FB = (int32_t*)PFMem::alloc(NPX * 3 * sizeof(int32_t));
  if (!LX) LX = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
  if (!LY) LY = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
  if (!DX) DX = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
  if (!DY) DY = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
  if (!PX) PX = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
  if (!PY) PY = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &knotK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &channelsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tugK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &glassK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(knotK, -256, 256);
  k2 = knob256(channelsK, 0, 1024);
  k3 = knob256(tugK, -256, 256);
  k4 = knob256(glassK, -256, 256);
  if (!init) {
    init = 1;
    for (int i = 0; i < NN; i++) TN[i] = (int8_t)((int32_t)(rnd32() >> 24) - 128);
    for (int i = 0; i < NT; i++) {
      TX[i] = (uint8_t)(rnd32() >> 24);
      TY[i] = (uint8_t)(rnd32() >> 24);
    }
    tour();
    A0 = rndi(65536);
    for (int c = 0; c < 6; c++) tw[c] = 1 + rndi(12);
    tugT = k3 + 256 >= 16 ? tugGap(k3 + 256) >> 1 : 1;
    looseT = 1200 + rndi(3600);
    burnT = 600 + rndi(2400);
    lay(k1);
    lk = k1;
    for (int i = 0; i < NN; i++) { PX[i] = LX[i]; PY[i] = LY[i]; }
    for (int t = 0; t < WARM; t++) tick();
    prog = 2; progT = 300; ph = 0; step = 0;
  }
  if (k1 != lk) { lay(k1); lk = k1; }
  if (k4 != gk) { sprites(k4); gk = k4; }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < NPX * 3; i++) FB[i] = 0;

  for (int i = 0; i < NN - 1; i++) {
    const int32_t b = (i - 1) >> 1;
    const int32_t bb = b < 0 ? 0 : b >= NB ? NB - 1 : b;
    const int32_t f = lv[bb] >> 4;
    const int32_t ci = bb % 5;
    const int32_t lr = 3 + ((gr[ci] * f) >> 13), lg = 7 + ((gg[ci] * f) >> 13), lb = 3 + ((gb[ci] * f) >> 13);
    const int32_t x0 = PX[i], y0 = PY[i], x1 = PX[i + 1], y1 = PY[i + 1];
    for (int k = 0; k < 3; k++) {
      const int32_t x = (x0 + ((x1 - x0) * k) / 3 + 128) >> 8, y = (y0 + ((y1 - y0) * k) / 3 + 128) >> 8;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int q = (y * W + x) * 3;
      if (FB[q + 1] < lg) { FB[q] = lr; FB[q + 1] = lg; FB[q + 2] = lb; }
    }
  }

  for (int b = 0; b < NB; b++) {
    const int32_t f = lv[b] >> 4;
    if (f < 3) continue;
    const int n = 2 * b + 1;
    const int32_t bx = (PX[n] + 128) >> 8, by = (PY[n] + 128) >> 8;
    const int32_t ci = b % 5;
    const int32_t er = (gr[ci] * FR[f]) >> 8, eg = (gg[ci] * FG[f]) >> 8, eb = (gb[ci] * FBL[f]) >> 8;
    const int32_t pr = (er * pool) >> 8, pg = (eg * pool) >> 8, pb = (eb * pool) >> 8;
    for (int v = -5; v <= 5; v++) {
      const int32_t y = by + v;
      if (y < 0 || y >= H) continue;
      for (int u = -5; u <= 5; u++) {
        const int32_t x = bx + u;
        if (x < 0 || x >= W) continue;
        const int32_t k = POOL[(v + 5) * 11 + u + 5];
        const int q = (y * W + x) * 3;
        FB[q] += (pr * k) >> 8;
        FB[q + 1] += (pg * k) >> 8;
        FB[q + 2] += (pb * k) >> 8;
      }
    }
    int32_t dx = PX[n + 1] - PX[n - 1], dy = PY[n + 1] - PY[n - 1];
    if (dx < 0) { dx = -dx; dy = -dy; }
    const int32_t ady = dy < 0 ? -dy : dy;
    const int o = ady * 5 < dx * 2 ? 0 : dx * 5 < ady * 2 ? 2 : dy > 0 ? 1 : 3;
    const int32_t fw = (FR[f] * white) >> 8;
    const int32_t cr = er + fw, cg = eg + ((FG[f] * white) >> 8), cb = eb + ((FBL[f] * white) >> 8);
    for (int v = -3; v <= 3; v++) {
      const int32_t y = by + v;
      if (y < 0 || y >= H) continue;
      for (int u = -3; u <= 3; u++) {
        const int32_t x = bx + u;
        if (x < 0 || x >= W) continue;
        const int32_t k = CORE[o * 49 + (v + 3) * 7 + u + 3];
        if (!k) continue;
        const int q = (y * W + x) * 3;
        FB[q] += (cr * k) >> 8;
        FB[q + 1] += (cg * k) >> 8;
        FB[q + 2] += (cb * k) >> 8;
      }
    }
  }

  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int q = (y * W + x) * 3;
      const int32_t r = FB[q], g = FB[q + 1], b = FB[q + 2];
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  PFCanvas::present();
}
}  // namespace LightSnarl
