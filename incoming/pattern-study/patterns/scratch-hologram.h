// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Scratch Hologram
// Author:  patternflow-lab
// Lineage: original, pattern round 565; the hand-drawn scratch hologram, where a point at a depth is cut as a circular arc whose radius grows with the depth and whose glint slides along it as the light or the eye moves (William J. Beaty, hand-drawn holograms, 1995, year from memory)
// Twin:    incoming/pattern-study/patterns/scratch-hologram.js (the JavaScript is the source of truth)
//
// The device's copy of Scratch Hologram, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The strip holds six figures of at most 440
// arcs each, cut again only when a figure comes back at the bottom or Depth
// or Arcs moves. A frame lights each arc once for each lamp whose light it can
// turn toward the eye, as a 4 x 4 splat and a few more along the arc when the
// lamps are large, and then maps the piled light to the LEDs through a table.
// No libm call runs after setup(), nothing is allocated after it, and the
// arcs and the light buffer come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ScratchHologram {
const char* NAME = "Scratch Hologram";
const char* const KNOB_LABELS[4] = {"Depth", "Arcs", "Spread", "Frost"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 150;
constexpr int NFIG = 8;
constexpr int NS = 6;
constexpr int NA = 440;
constexpr int32_t SPD = 13;
static const int32_t DENS[5] = {36, 60, 92, 108, 122};
static const int32_t DW[5] = {290, 274, 256, 236, 220};
static const int32_t FLEN[NFIG] = {330, 220, 230, 175, 520, 288, 240, 200};
static const int32_t TV[12] = {1, 1, 1, 1, -1, -1, -1, 1, -1, -1, -1, 1};
static const int32_t TE[12] = {0, 1, 0, 2, 0, 3, 1, 2, 1, 3, 2, 3};
constexpr int32_t DQ = 51200;
constexpr int32_t KR = 180;
constexpr int32_t SPAN = 700;
constexpr int32_t FADE = 160;
constexpr int32_t STEP = 717;
constexpr int32_t HS = 176;
constexpr int32_t MIX = 120;
constexpr int32_t TORCH = 60;
static const int32_t LR[4] = {255, 60, 255, 255}, LG[4] = {176, 220, 92, 250}, LB[4] = {92, 226, 172, 240};
static const int32_t LI[4] = {235, 205, 205, 255};
static const int32_t LHUE[4] = {0, 85, 170, 40};
static const int32_t LSP[3] = {131, 181, 263};
constexpr int TMN = 4096;

float depthK = 0.0f;
float arcsK = 2.0f;
float spreadK = 0.0f;
float frostK = 0.06f;

static int32_t SIN[1024];
static int32_t AT[257];
static int32_t KER[256];
static int32_t RB[256], GB[256], BB[256];
static uint8_t TM[TMN];
static uint8_t CR[1024], CG[1024], CB[1024];
static bool tabled = false;

static int32_t* AX = nullptr;
static int32_t* AY = nullptr;
static int32_t* ZR = nullptr;
static int32_t* ST = nullptr;
static uint8_t* Q = nullptr;
static uint8_t* HP = nullptr;
static int32_t* ACC = nullptr;

static int32_t init = 0, acc = 0, now = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, cutK1 = -999, cutN = -1;
static int32_t ff[NS], yaw[NS], pit[NS], rol[NS], sc[NS], X0[NS], yy[NS], zo[NS], room[NS], nn[NS];
static uint32_t seed[NS];
static int32_t ph[6], th[4];
static int32_t torchT = 0, tAge = -1, tDir = 1;
static int32_t pt[3];

static inline int32_t sn(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
static inline uint32_t hsh(uint32_t a, uint32_t b) {
  uint32_t h = ((a ^ 0x2545f491u) * 0x9e3779b1u) ^ b;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int r = 0; r <= 256; r++) AT[r] = (512 * r + ((178 * r * (256 - r)) >> 8)) >> 8;
  static const int32_t C3[9] = {1, 2, 1, 2, 4, 2, 1, 2, 1};
  for (int fy = 0; fy < 4; fy++)
    for (int fx = 0; fx < 4; fx++) {
      const int32_t wx[2] = {4 - fx, fx}, wy[2] = {4 - fy, fy};
      for (int v = 0; v < 4; v++)
        for (int u = 0; u < 4; u++) {
          int32_t s = 0;
          for (int j = 0; j < 3; j++)
            for (int i = 0; i < 3; i++) {
              const int du = u - i, dv = v - j;
              if (du < 0 || du > 1 || dv < 0 || dv > 1) continue;
              s += C3[j * 3 + i] * wx[du] * wy[dv];
            }
          KER[(fy * 4 + fx) * 16 + v * 4 + u] = s;
        }
    }
  for (int i = 0; i < 256; i++) {
    const int seg = (i * 6) >> 8, f = (i * 6) & 255;
    int32_t r, g, b;
    switch (seg) {
      case 0: r = 255; g = f; b = 0; break;
      case 1: r = 255 - f; g = 255; b = 0; break;
      case 2: r = 0; g = 255; b = f; break;
      case 3: r = 0; g = 255 - f; b = 255; break;
      case 4: r = f; g = 0; b = 255; break;
      default: r = 255; g = 0; b = 255 - f; break;
    }
    RB[i] = 40 + ((r * 215) >> 8); GB[i] = 40 + ((g * 215) >> 8); BB[i] = 40 + ((b * 215) >> 8);
  }
  for (int k = 0; k < 4; k++)
    for (int i = 0; i < 256; i++) {
      CR[k * 256 + i] = (uint8_t)((LR[k] * (256 - MIX) + RB[i] * MIX) >> 8);
      CG[k * 256 + i] = (uint8_t)((LG[k] * (256 - MIX) + GB[i] * MIX) >> 8);
      CB[k * 256 + i] = (uint8_t)((LB[k] * (256 - MIX) + BB[i] * MIX) >> 8);
    }
  for (int v = 0; v < TMN; v++) { const int32_t o = (300 * v) / (v + 300); TM[v] = (uint8_t)(o > 255 ? 255 : o); }
  tabled = true;
}

// a figure, as point i of n, in Q8 LEDs, z growing away from the eye
static void figPoint(int f, int32_t i, int32_t n, int32_t* out) {
  int32_t x = 0, y = 0, z = 0;
  if (f == 0) {
    const int32_t j = (i * 4) / n, s0 = (j * n + 3) / 4, s1 = ((j + 1) * n + 3) / 4;
    const int32_t a = ((i - s0) * 1024) / (s1 - s0);
    x = (13 * 256 * cs(a)) >> 14; y = (13 * 256 * sn(a)) >> 14; z = (2 * j - 3) * 7 * 256;
  } else if (f == 1) {
    const int32_t a = (i * 2560) / n - 1280;
    x = (14 * 256 * cs(a)) >> 14; y = (14 * 256 * sn(a)) >> 14; z = (a * 16 * 256) / 1024;
  } else if (f == 2) {
    const int32_t m = n >> 1, s = i & 1, v = ((i >> 1) * 4096) / m, a = ((v * 3) >> 3) + s * 512;
    x = (12 * 256 * cs(a)) >> 14; z = (12 * 256 * sn(a)) >> 14; y = -20 * 256 + ((40 * 256 * v) >> 12);
  } else if (f == 3) {
    const int32_t t = (i * 1024) / n;
    x = (7 * 256 * (sn(t) + 2 * sn(2 * t))) >> 14;
    y = (7 * 256 * (cs(t) - 2 * cs(2 * t))) >> 14;
    z = -((9 * 256 * sn(3 * t)) >> 14);
  } else if (f == 4) {
    const int32_t c = (i * 6) / n, s0 = (c * n + 5) / 6, s1 = ((c + 1) * n + 5) / 6;
    const int32_t a = ((i - s0) * 1024) / (s1 - s0);
    if (c < 3) {
      const int32_t p = c * 171, rc = (16 * 256 * cs(a)) >> 14;
      x = (rc * cs(p)) >> 14; z = (rc * sn(p)) >> 14; y = (16 * 256 * sn(a)) >> 14;
    } else {
      const int32_t b = (c - 4) * 150, rc = (16 * 256 * cs(b)) >> 14;
      x = (rc * cs(a)) >> 14; z = (rc * sn(a)) >> 14; y = (16 * 256 * sn(b)) >> 14;
    }
  } else if (f == 5) {
    const int32_t e = (i * 12) / n, s0 = (e * n + 11) / 12, s1 = ((e + 1) * n + 11) / 12;
    const int32_t v = -12 * 256 + ((i - s0) * 24 * 256) / (s1 - s0);
    const int32_t p = (e & 1) ? 12 * 256 : -12 * 256, q = (e & 2) ? 12 * 256 : -12 * 256, ax = e >> 2;
    if (ax == 0) { x = v; y = p; z = q; } else if (ax == 1) { x = p; y = v; z = q; } else { x = p; y = q; z = v; }
  } else if (f == 6) {
    const int32_t e = (i * 6) / n, s0 = (e * n + 5) / 6, s1 = ((e + 1) * n + 5) / 6;
    const int32_t u = ((i - s0) * 256) / (s1 - s0);
    const int32_t a = TE[e * 2], b = TE[e * 2 + 1];
    x = 14 * (TV[a * 3] * (256 - u) + TV[b * 3] * u);
    y = 14 * (TV[a * 3 + 1] * (256 - u) + TV[b * 3 + 1] * u);
    z = 14 * (TV[a * 3 + 2] * (256 - u) + TV[b * 3 + 2] * u);
  } else {
    const int32_t c = (i * 2) / n, s0 = (c * n + 1) / 2, s1 = ((c + 1) * n + 1) / 2;
    const int32_t a = ((i - s0) * 1024) / (s1 - s0);
    if (c == 0) { x = (16 * 256 * cs(a)) >> 14; y = (16 * 256 * sn(a)) >> 14; }
    else { y = (16 * 256 * cs(a)) >> 14; z = (16 * 256 * sn(a)) >> 14; }
  }
  out[0] = x; out[1] = y; out[2] = z;
}

// cut the arcs of figure j for the current Depth and Arcs
static void cut(int j) {
  const int f = ff[j];
  const int32_t s = sc[j];
  const int32_t ls = (FLEN[f] * s) >> 8;
  int32_t n = (ls * DENS[k2 >> 8]) >> 8;
  if (n > NA) n = NA;
  nn[j] = n;
  room[j] = 40 + ls / 12;
  const int32_t cy = cs(yaw[j]), sy = sn(yaw[j]), cp = cs(pit[j]), sp = sn(pit[j]), cr = cs(rol[j]), sr = sn(rol[j]);
  const int32_t z0 = zo[j] + k1 * 32;
  for (int32_t m = 0; m < n; m++) {
    figPoint(f, m, n, pt);
    int32_t x = pt[0], y = pt[1], z = pt[2];
    int32_t t = (x * cr - y * sr) >> 14; y = (x * sr + y * cr) >> 14; x = t;
    t = (y * cp - z * sp) >> 14; z = (y * sp + z * cp) >> 14; y = t;
    t = (x * cy + z * sy) >> 14; z = (z * cy - x * sy) >> 14; x = t;
    x = (x * s) >> 8; y = (y * s) >> 8; z = ((z * s) >> 8) + z0;
    const int32_t pf = (DQ * 256) / (DQ + z);
    const int i = j * NA + m;
    AX[i] = X0[j] + ((x * pf) >> 8);
    AY[i] = (y * pf) >> 8;
    const int32_t zr = (z * KR) >> 8;
    ZR[i] = zr;
    const int32_t ar = zr < 0 ? -zr : zr;
    ST[i] = ar < 64 ? 4096 : (STEP * 256) / ar;
    const uint32_t h = hsh(seed[j], (uint32_t)m);
    Q[i] = (uint8_t)(150 + (h & 105));
    HP[i] = (uint8_t)(((m * 512) / n + (int32_t)(seed[j] >> 24) + (int32_t)((h >> 8) & 31) - 16) & 255);
  }
}

// the next figure on the strip goes into slot j, below the lowest one b
static void spawn(int j, int b) {
  int32_t f = rndi(NFIG - 1);
  if (f >= ff[b]) f++;
  ff[j] = f;
  yaw[j] = rndi(400) - 200;
  pit[j] = rndi(320) - 160;
  rol[j] = rndi(1024);
  sc[j] = 184 + rndi(72);
  X0[j] = (22 << 8) + rndi(20 << 8);
  const int32_t d = (8 + rndi(10)) * 256;
  zo[j] = zo[b] > 0 ? -d : d;
  seed[j] = rnd32() | 1u;
  cut(j);
  yy[j] = yy[b] + ((room[b] + room[j]) << 7);
}

static void tick() {
  now++;
  for (int k = 0; k < 3; k++) ph[k] = (ph[k] + LSP[k]) & 65535;
  ph[3] = (ph[3] + 139) & 65535;
  ph[4] = (ph[4] + 311) & 65535;
  ph[5] = (ph[5] + 37) & 65535;
  const int32_t env = 96 + ((160 * (16384 + sn(ph[5] >> 6))) >> 15);
  const int32_t sway = (((380 * sn(ph[3] >> 6) + 170 * sn(ph[4] >> 6)) >> 14) * env) >> 8;
  const int32_t S = ((k3 + 256) * 440) >> 9;
  for (int k = 0; k < 3; k++) th[k] = sway + (k - 1) * S + ((50 * sn((ph[k] >> 6) + k * 341)) >> 14);
  if (tAge >= 0) {
    tAge++;
    if (tAge > TORCH) tAge = -1;
  } else if (--torchT <= 0) {
    tAge = 0;
    tDir = (rnd32() & 1) ? 1 : -1;
    torchT = 750 + rndi(1350);
  }
  if (tAge >= 0) th[3] = tDir * (-1000 + (tAge * 2000) / TORCH);
  int top = 0, bot = 0;
  for (int j = 0; j < NS; j++) {
    yy[j] -= SPD;
    if (yy[j] < yy[top]) top = j;
    if (yy[j] > yy[bot]) bot = j;
  }
  if (yy[bot] < (H + 72) << 8) spawn(top, bot);
}

static bool ready() { return AX && AY && ZR && ST && Q && HP && ACC; }

static void reset() {
  for (int j = 0; j < NS; j++) {
    ff[j] = 0; yaw[j] = 0; pit[j] = 0; rol[j] = 0; sc[j] = 0; X0[j] = 0; yy[j] = 0; zo[j] = 0; room[j] = 0; nn[j] = 0; seed[j] = 0;
  }
  for (int k = 0; k < 6; k++) ph[k] = 0;
  for (int k = 0; k < 4; k++) th[k] = 0;
  init = 0; acc = 0; now = 0; cutK1 = -999; cutN = -1;
  torchT = 0; tAge = -1; tDir = 1;
}

void setup() {
  if (!AX) AX = (int32_t*)PFMem::alloc(NS * NA * sizeof(int32_t));
  if (!AY) AY = (int32_t*)PFMem::alloc(NS * NA * sizeof(int32_t));
  if (!ZR) ZR = (int32_t*)PFMem::alloc(NS * NA * sizeof(int32_t));
  if (!ST) ST = (int32_t*)PFMem::alloc(NS * NA * sizeof(int32_t));
  if (!Q) Q = (uint8_t*)PFMem::alloc(NS * NA);
  if (!HP) HP = (uint8_t*)PFMem::alloc(NS * NA);
  if (!ACC) ACC = (int32_t*)PFMem::alloc(NPX * 3 * sizeof(int32_t));
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &arcsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &spreadK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &frostK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(depthK, -256, 256);
  k2 = knob256(arcsK, 0, 1024);
  k3 = knob256(spreadK, -256, 256);
  k4 = knob256(frostK, -256, 256);
  if (!init) {
    init = 1;
    ff[0] = 3; yaw[0] = 90; pit[0] = -60; rol[0] = 40; sc[0] = 236; X0[0] = 32 << 8; zo[0] = 14 * 256; seed[0] = 0x1d2c3b4bu;
    ff[1] = 0; yaw[1] = 120; pit[1] = -90; rol[1] = 0; sc[1] = 228; X0[1] = 32 << 8; zo[1] = -14 * 256; seed[1] = 0x5e1f0a37u;
    cutK1 = k1; cutN = k2 >> 8;
    cut(0); cut(1);
    yy[0] = 40 << 8;
    yy[1] = yy[0] + ((room[0] + room[1]) << 7);
    for (int j = 2; j < NS; j++) yy[j] = -(1000 << 8) - j;
    for (int k = 0; k < 6; k++) ph[k] = (int32_t)(rnd32() >> 16);
    torchT = 300 + rndi(900);
    for (int t = 0; t < WARM; t++) tick();
  }
  if (k1 != cutK1 || (k2 >> 8) != cutN) {
    cutK1 = k1; cutN = k2 >> 8;
    for (int j = 0; j < NS; j++) cut(j);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline int32_t lampI(int k) {
  if (k < 3) return LI[k];
  const int32_t e = tAge < 15 ? tAge : TORCH - tAge < 15 ? TORCH - tAge : 15;
  return (LI[3] * e) / 15;
}

// one glint of arc i at angle a, with weight g, added into the light buffer
static inline void splat(int i, int32_t a, int32_t g, int k, int32_t oy) {
  const int32_t zr = ZR[i];
  const int32_t gx = AX[i] + ((zr * sn(a >> 2)) >> 14);
  const int32_t gy = AY[i] - ((zr * (16384 - cs(a >> 2))) >> 14) + oy;
  const int32_t px = gx >> 8, py = gy >> 8;
  if (px < -2 || px > W || py < -2 || py > H) return;
  const int ci = (k << 8) + ((((a * HS) >> 10) + HP[i] + LHUE[k]) & 255);
  const int32_t cr = CR[ci], cg = CG[ci], cb = CB[ci];
  const int kb = (((gy >> 6) & 3) * 4 + ((gx >> 6) & 3)) * 16;
  if (px >= 1 && px <= W - 3 && py >= 1 && py <= H - 3) {
    int32_t* p = ACC + ((py - 1) * W + px - 1) * 3;
    const int32_t* kr = KER + kb;
    for (int v = 0; v < 4; v++, p += (W - 4) * 3) {
      for (int u = 0; u < 4; u++, p += 3) {
        const int32_t w = kr[v * 4 + u] * g;
        p[0] += (w * cr) >> 13; p[1] += (w * cg) >> 13; p[2] += (w * cb) >> 13;
      }
    }
    return;
  }
  for (int v = 0; v < 4; v++) {
    const int32_t y = py - 1 + v;
    if (y < 0 || y >= H) continue;
    for (int u = 0; u < 4; u++) {
      const int32_t x = px - 1 + u;
      if (x < 0 || x >= W) continue;
      const int32_t kk = KER[kb + v * 4 + u];
      if (kk == 0) continue;
      const int32_t w = kk * g;
      int32_t* p = ACC + (y * W + x) * 3;
      p[0] += (w * cr) >> 13; p[1] += (w * cg) >> 13; p[2] += (w * cb) >> 13;
    }
  }
}

// a point of a glint's tail, one LED shared between its four neighbours
static inline void dot(int i, int32_t a, int32_t g, int k, int32_t oy) {
  const int32_t zr = ZR[i];
  const int32_t gx = AX[i] + ((zr * sn(a >> 2)) >> 14);
  const int32_t gy = AY[i] - ((zr * (16384 - cs(a >> 2))) >> 14) + oy;
  const int32_t px = gx >> 8, py = gy >> 8;
  if (px < -1 || px >= W || py < -1 || py >= H) return;
  const int ci = (k << 8) + ((((a * HS) >> 10) + HP[i] + LHUE[k]) & 255);
  const int32_t cr = CR[ci], cg = CG[ci], cb = CB[ci];
  const int32_t fx = (gx >> 4) & 15, fy = (gy >> 4) & 15;
  if (px >= 0 && px < W - 1 && py >= 0 && py < H - 1) {
    int32_t* p = ACC + (py * W + px) * 3;
    const int32_t gl = (16 - fy) * g, gh = fy * g;
    int32_t w = (16 - fx) * gl;
    p[0] += (w * cr) >> 14; p[1] += (w * cg) >> 14; p[2] += (w * cb) >> 14;
    w = fx * gl;
    p[3] += (w * cr) >> 14; p[4] += (w * cg) >> 14; p[5] += (w * cb) >> 14;
    p += W * 3;
    w = (16 - fx) * gh;
    p[0] += (w * cr) >> 14; p[1] += (w * cg) >> 14; p[2] += (w * cb) >> 14;
    w = fx * gh;
    p[3] += (w * cr) >> 14; p[4] += (w * cg) >> 14; p[5] += (w * cb) >> 14;
    return;
  }
  for (int v = 0; v < 2; v++) {
    const int32_t y = py + v;
    if (y < 0 || y >= H) continue;
    const int32_t wy = v ? fy : 16 - fy;
    for (int u = 0; u < 2; u++) {
      const int32_t x = px + u;
      if (x < 0 || x >= W) continue;
      const int32_t w = (u ? fx : 16 - fx) * wy * g;
      int32_t* p = ACC + (y * W + x) * 3;
      p[0] += (w * cr) >> 14; p[1] += (w * cg) >> 14; p[2] += (w * cb) >> 14;
    }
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
  int32_t* a3 = ACC;
  memset(a3, 0, NPX * 3 * sizeof(int32_t));
  const int nl = tAge >= 0 ? 4 : 3;
  const int32_t fr = k4 + 256;
  const int32_t f3 = (((fr * fr) >> 9) * fr) >> 9;
  const int32_t TL = 24 + ((f3 * 376) >> 9);
  const int32_t tmin = TL / 5 + 1;
  const int32_t dw = DW[k2 >> 8];
  const bool sharp = fr < 128;
  for (int j = 0; j < NS; j++) {
    const int32_t oy = yy[j];
    if (oy < -(80 << 8) || oy > (H + 80) << 8) continue;
    const int i0 = j * NA, i1 = i0 + nn[j];
    for (int k = 0; k < nl; k++) {
      const int32_t I = lampI(k);
      if (I == 0) continue;
      const int32_t t = th[k];
      for (int i = i0; i < i1; i++) {
        const int32_t zr = ZR[i], cy = (AY[i] + oy) >> 8, r = (zr < 0 ? -zr : zr) >> 8;
        if (cy + r < -3 || cy - r > H + 3) continue;
        const int32_t a = t - (((AX[i] - 8192) * 480) >> 16);
        const int32_t aa = a < 0 ? -a : a;
        if (aa >= SPAN) continue;
        int32_t g = (((I * Q[i]) >> 8) * dw) >> 8;
        if (aa > SPAN - FADE) g = (g * (SPAN - aa)) / FADE;
        const int32_t step = ST[i] > tmin ? ST[i] : tmin;
        const int32_t ns = TL / step;
        g = (g * 24) / (20 + 11 * ns);
        if (sharp) dot(i, a, g << 1, k, oy);
        else splat(i, a, g, k, oy);
        for (int32_t d = step; d <= TL; d += step) {
          const int32_t gt = (g * (TL - d + 16)) / (TL + 16);
          const int32_t p = a + d, q = a - d;
          if ((p < 0 ? -p : p) < SPAN) dot(i, p, gt, k, oy);
          if ((q < 0 ? -q : q) < SPAN) dot(i, q, gt, k, oy);
        }
      }
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int32_t* p = a3 + (y * W + x) * 3;
      int32_t r = p[0], g = p[1], b = p[2];
      r = r >= TMN ? TMN - 1 : r; g = g >= TMN ? TMN - 1 : g; b = b >= TMN ? TMN - 1 : b;
      PFCanvas::setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace ScratchHologram
