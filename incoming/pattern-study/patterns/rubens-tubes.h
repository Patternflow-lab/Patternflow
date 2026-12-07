// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rubens Tubes
// Author:  patternflow-lab
// Lineage: the flame tube that makes a standing sound wave visible, flames burning from holes along a gas pipe and rising where the pressure is high (Heinrich Rubens, 1905); the resonance of a pipe closed at both ends at n half-wavelengths; flame-test colours of sodium, copper, strontium and potassium salts; the drawing original, pattern round 376
// Twin:    incoming/pattern-study/patterns/rubens-tubes.js (the JavaScript is the source of truth)
//
// The device's copy of Rubens Tubes, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() takes one 24 KB picture from PFMem and builds the sine, flame
// width, taper, glow, ember and palette tables, all integers. A frame asks
// each of the 63 flames for its height, draws it row by row over the few LEDs
// it covers from a width table, a taper table and a palette, adds the embers,
// and writes the picture out. The pipe and glow pass is one table read per LED.
// No libm call runs, nothing is allocated after setup(), and the statics come
// to about 11 KB. The clocks are 32-bit integers that wrap by themselves and
// the dynamics step in fixed 8 ms steps.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace RubensTubes {
const char* NAME = "Rubens Tubes";
const char* const KNOB_LABELS[4] = {"Tuning", "Drive", "Wool", "Tint"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NT = 3;
constexpr int NF = 21;
constexpr int NE = 40;
constexpr int BH = 42;
constexpr int YOFF = 2;
constexpr int FBASE = 36;
constexpr int STEP_US = 8000;

// knobs, opening where the Lab opens them
float tuningK = 0.0f;
float driveK = 2.0f;
float woolK = 0.0f;
float saltK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn

static uint8_t* FB = nullptr;  // what the panel gets every frame, from PFMem

uint8_t TAPER[64];
uint8_t HWT[64];
uint16_t INVHW[64];
uint8_t LAT[65];
uint16_t RECIP[600];
uint8_t FALL[32];
uint8_t GAM[256];
uint8_t EMB[256 * 3];
uint8_t PAL[NT * 16 * 32 * 3];
int32_t PH[NT * W];
uint16_t GLC[NT * W];
int32_t EXL[NE];

static const int KER[7] = {1, 3, 6, 8, 6, 3, 1};
static const int RATIO[NT] = {256, 335, 194};
static const int SALT[NT][5][3] = {
    {{96, 206, 255}, {176, 255, 196}, {56, 190, 76}, {22, 120, 58}, {8, 56, 34}},
    {{150, 104, 255}, {255, 160, 150}, {250, 40, 50}, {170, 12, 34}, {76, 4, 20}},
    {{176, 146, 255}, {236, 206, 255}, {170, 108, 255}, {112, 58, 190}, {52, 24, 108}},
};
static const int GAS[5][3] = {{60, 100, 255}, {255, 232, 150}, {255, 150, 32}, {236, 72, 14}, {120, 16, 4}};
static const int PAL_ROWS[6] = {140, 112, 88, 70, 56, 48};

// state
bool built = false;
uint32_t tr = 0u, tms = 0u, seed = 1u;
int acc = 0;
int tuning = 0, drive = 128, wool = 0, salt = 15, palSalt = -1;
int uq = 0;
int32_t hq[NT * NF], tg[NT * NF], env[NT * NF];
uint32_t p1[NT * NF], p2[NT * NF], p3[NT * NF];
int32_t burn[NT * NF], flash[NT * NF], ext[NT * NF];
int32_t ev[NT], evc[NT], front[NT], fdir[NT];
int32_t ex[NE], ey[NE], evx[NE], evy[NE], el[NE];
int32_t gas[NT];
int32_t cg[NT * 8];

static uint32_t rs = 1u;
static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static inline int lerpi(int a, int b, int t) { return a + (((b - a) * t) >> 8); }

static uint32_t hsh(uint32_t k, uint32_t id, uint32_t sd) {
  uint32_t x = (k * 0x9e3779b1u) ^ ((id + 1u) * 0x85ebca6bu) ^ sd;
  x ^= x >> 15;
  x *= 0x2c1b3c6du;
  x ^= x >> 12;
  x *= 0x297a2d39u;
  x ^= x >> 15;
  return x;
}

// a slow value between -256 and 256 that moves to a new random one every seg ms
static int wander(uint32_t t, uint32_t id, uint32_t seg, uint32_t sd) {
  const uint32_t k = t / seg;
  const int f = (int)(((t - k * seg) * 256u) / seg);
  const int a = (int)(hsh(k, id, sd) % 513u) - 256;
  const int b = (int)(hsh(k + 1u, id, sd) % 513u) - 256;
  const int sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

static void build() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 0; i < 256; i++) {
    int r, g, b;
    if (i > 170) {
      const int f = ((i - 170) * 256) / 85;
      r = 255;
      g = lerpi(150, 232, f);
      b = lerpi(40, 150, f);
    } else if (i > 70) {
      const int f = ((i - 70) * 256) / 100;
      r = lerpi(190, 255, f);
      g = lerpi(44, 150, f);
      b = lerpi(8, 40, f);
    } else {
      const int f = (i * 256) / 70;
      r = lerpi(0, 190, f);
      g = lerpi(0, 44, f);
      b = lerpi(0, 8, f);
    }
    const int rr = (r * (96 + (i >> 1))) >> 8;
    EMB[i * 3] = (uint8_t)(rr > 255 ? 255 : rr);
    EMB[i * 3 + 1] = (uint8_t)((g * (96 + (i >> 1))) >> 8);
    EMB[i * 3 + 2] = (uint8_t)((b * (96 + (i >> 1))) >> 8);
  }
  for (int k = 0; k < 64; k++) {
    TAPER[k] = (uint8_t)(k < 22 ? 255 : 255 - (((k - 22) * (k - 22) * 255) / 1764));
    int hw;
    if (k < 8) hw = 17 + ((k * 5) >> 3);
    else hw = 22 - (((k - 8) * (k - 8) * 20) >> 11);
    hw = hw < 5 ? 5 : hw;
    hw = (hw * 295) >> 8;
    HWT[k] = (uint8_t)hw;
    INVHW[k] = (uint16_t)(65536 / hw);
  }
  for (int i = 0; i <= 64; i++) LAT[i] = (uint8_t)((255 * (4096 - i * i)) >> 12);
  for (int i = 1; i < 600; i++) RECIP[i] = (uint16_t)(65536 / i);
  RECIP[0] = 65535;
  for (int d = 0; d < 32; d++) {
    const int s = 32 - d;
    FALL[d] = (uint8_t)((255 * s * s) >> 10);
  }
  for (int i = 0; i < 256; i++) GAM[i] = (uint8_t)((isqrt(i * 255) + i) >> 1);
}

// the palette of every pipe for this Salt, 0 plain gas and 256 all salts
static void palette(int sl) {
  static const int stopsT[5] = {0, 24, 90, 170, 255};
  for (int tb = 0; tb < NT; tb++) {
    int cols[5][3];
    for (int s = 0; s < 5; s++)
      for (int ch = 0; ch < 3; ch++) cols[s][ch] = lerpi(GAS[s][ch], SALT[tb][s][ch], sl);
    for (int ty = 0; ty < 16; ty++) {
      const int t0 = ty * 16 + 8;
      for (int iy = 0; iy < 32; iy++) {
        const int v = iy * 8 + 4;
        // the rim of a flame burns redder than its core
        int t = t0;
        if (t0 >= 16) {
          t = t0 + (((255 - v) * 120) >> 8);
          if (t > 255) t = 255;
        }
        int s = 0;
        while (s < 3 && t > stopsT[s + 1]) s++;
        const int span = stopsT[s + 1] - stopsT[s];
        const int f = ((t - stopsT[s]) * 256) / span;
        int base[3];
        for (int ch = 0; ch < 3; ch++) base[ch] = lerpi(cols[s][ch], cols[s + 1][ch], f);
        const int hot = (v > 200 && t0 >= 16 && t0 < 90) ? ((v - 200) * 3) >> 1 : 0;
        const int o = ((tb * 16 + ty) * 32 + iy) * 3;
        for (int ch = 0; ch < 3; ch++) {
          int c = (base[ch] * v) >> 8;
          c += ((255 - c) * hot) >> 9;
          PAL[o + ch] = (uint8_t)(c > 255 ? 255 : c);
        }
      }
    }
  }
  palSalt = sl;
}

// the standing wave of every pipe for this pitch: the flame heights it asks for
static void retune() {
  int u = 1178 + tuning;
  u += (wander(tms, 1, 9300u, seed) * 220) >> 8;
  u += (wander(tms, 2, 17100u, seed) * 150) >> 8;
  u += (wander(tms, 3, 41000u, seed) * 100) >> 8;
  u = u < 384 ? 384 : u;
  uq = u;
  const int phase = (int)(tms * 187u) >> 8;
  for (int t = 0; t < NT; t++) {
    const int r = RATIO[t] + ((wander(tms, 10 + t, 23000u + 4100u * t, seed) * RATIO[t]) >> 13);
    gas[t] = 185 + (((wander(tms, 20 + t, 19000u + 2300u * t, seed) + 256) * 80) >> 9);
    const int off = (wander(tms, 30 + t, 14000u + 3700u * t, seed) * 220) >> 8;
    const int mix = (wander(tms, 50 + t, 15000u + 3300u * t, seed) + 256) >> 2;
    const int tilt = (wander(tms, 60 + t, 12000u + 2700u * t, seed) * 100) >> 8;
    const int du = wander(tms, 40 + t, 8000u + 2900u * t, seed);
    const int nu = ((u + du) * 256) / r;
    const int sn = SIN[(nu << 1) & 1023] >> 4;
    const int res = (4096 * 330000) / (330000 + sn * sn);
    const int rr = res < 1800 ? 1800 : res;
    for (int j = 0; j < NF; j++) {
      const int pj = (2 + 3 * j) * 16 + 8;
      const int c = SIN[(((nu * (1024 - pj - off)) >> 9) + 256) & 1023];
      const int ac = c < 0 ? -c : c;
      const int c2 = SIN[((((nu + 256) * (1024 - pj - off - (off >> 1))) >> 9) + 256) & 1023];
      const int e1 = (ac * ac) >> 14;
      const int e2 = (c2 * c2) >> 14;
      int stand = (rr * (e1 + (((e2 - e1) * mix) >> 8))) >> 12;
      stand = (stand * (256 + ((tilt * (pj - 512)) >> 9))) >> 8;
      const int ct = SIN[(((nu * pj) >> 9) - phase + 256) & 1023];
      const int trav = 4096 + (((ct + 16384) * 9000) >> 15);
      const int e = (stand * (256 - wool) + trav * wool) >> 8;
      env[t * NF + j] = (e >> 6) > 255 ? 255 : (e >> 6);
    }
  }
  // the draught over each pipe: eight gusts spread along it, each on its own clock
  for (int t = 0; t < NT; t++) {
    for (int k = 0; k < 8; k++) {
      const int n = t * 8 + k;
      cg[n] = 80 + (((wander(tms, 100u + (uint32_t)n, 20000u + (uint32_t)((n * 2111) % 18000), seed) + 256) * 340) >> 9);
    }
  }
  for (int t = 0; t < NT; t++) {
    for (int j = 0; j < NF; j++) {
      const int i = t * NF + j;
      const int g = GAM[env[i] > 255 ? 255 : env[i]];
      const int hmax = 35 * 256;
      const int hmin = 1408;
      // between two gusts, and a small draught of the burner's own
      int pos = (j * 1792) / 20;
      int gk = pos >> 8;
      int gf = pos & 255;
      if (gk > 6) {
        gk = 6;
        gf = 256;
      }
      gf = (gf * gf * (768 - 2 * gf)) >> 16;
      const int fc = lerpi(cg[t * 8 + gk], cg[t * 8 + gk + 1], gf);
      const int fj = 217 + (((wander(tms, 200u + (uint32_t)i, 9000u + (uint32_t)((i * 1237) % 6000), seed) + 256) * 76) >> 9);
      const int dk = drive > 128 ? 256 : drive * 2;
      const int fg = 256 + ((((fc * fj) >> 8) - 256) * dk >> 8);
      int h = hmin + (((((((hmax - hmin) * drive * 5) >> 9) * g) >> 8) * fg) >> 8);
      h = (h * gas[t]) >> 8;
      tg[i] = h;
    }
  }
}

static void step() {
  for (int i = 0; i < NT * NF; i++) {
    hq[i] += (tg[i] - hq[i]) >> 3;
    if (flash[i] > 0) flash[i] -= 4;
  }
  for (int t = 0; t < NT; t++) {
    evc[t] -= 8;
    const int e = ev[t];
    if (e == 0) {
      if (evc[t] <= 0) {
        bool ok = drive > 60;
        for (int u = 0; u < NT; u++)
          if (u != t && ev[u] != 0) ok = false;
        if (ok) {
          ev[t] = 1;
          evc[t] = 760;
          for (int j = 0; j < NF; j++) {
            ext[t * NF + j] = (int)(rnd() % 560u);
            flash[t * NF + j] = 220;
          }
        } else {
          evc[t] = 2000 + (int)(rnd() % 4000u);
        }
      }
    } else if (e == 1) {
      for (int j = 0; j < NF; j++) {
        const int i = t * NF + j;
        if (ext[i] > 0) ext[i] -= 8;
        else if (burn[i] > 0) burn[i] = burn[i] > 24 ? burn[i] - 24 : 0;
      }
      if (evc[t] <= 0) {
        ev[t] = 2;
        evc[t] = 900 + (int)(rnd() % 1500u);
        for (int j = 0; j < NF; j++) burn[t * NF + j] = 0;
      }
    } else if (e == 2) {
      if (evc[t] <= 0) {
        ev[t] = 3;
        fdir[t] = (rnd() & 1u) ? 1 : -1;
        front[t] = fdir[t] > 0 ? -48 : (W + 3) * 16;
      }
    } else {
      front[t] += fdir[t] * 5;
      for (int j = 0; j < NF; j++) {
        const int i = t * NF + j;
        const int cq = (2 + 3 * j) * 16 + 8;
        if (burn[i] == 0 && ((fdir[t] > 0 && cq <= front[t]) || (fdir[t] < 0 && cq >= front[t]))) {
          burn[i] = 255;
          flash[i] = 255;
        }
      }
      if (front[t] < -80 || front[t] > (W + 5) * 16) {
        ev[t] = 0;
        evc[t] = ((22000 + (int)(rnd() % 30000u)) * 500) / (40 + drive);
      }
    }
  }
  for (int t = 0; t < NT; t++) {
    for (int x = 0; x < W; x++) GLC[t * W + x] = 0;
    for (int j = 0; j < NF; j++) {
      const int w = (hq[t * NF + j] * burn[t * NF + j]) >> 12;
      const int cx = 2 + 3 * j;
      for (int k = -3; k <= 3; k++) {
        const int x = cx + k;
        if (x >= 0 && x < W) GLC[t * W + x] = (uint16_t)(GLC[t * W + x] + w * KER[k + 3]);
      }
    }
    if (ev[t] == 3) {
      const int fx = front[t] >> 4;
      for (int k = -6; k <= 6; k++) {
        const int x = fx + k;
        if (x >= 0 && x < W) GLC[t * W + x] = (uint16_t)(GLC[t * W + x] + (7 - (k < 0 ? -k : k)) * 160);
      }
    }
    for (int x = 0; x < W; x++) PH[t * W + x] += ((GLC[t * W + x] >> 2) - PH[t * W + x]) >> 9;
  }
  const int sp = (drive * drive) >> 11;
  for (int t = 0; t < NT; t++) {
    if ((int)(rnd() & 1023u) < sp) {
      const int j = (int)(rnd() % (uint32_t)NF);
      const int i = t * NF + j;
      if (env[i] > 120 && burn[i] > 200) {
        int k = (int)(rnd() % (uint32_t)NE);
        for (int n = 0; n < NE && el[k] > 0; n++) k = k + 1 == NE ? 0 : k + 1;
        if (el[k] == 0) {
          ex[k] = (2 + 3 * j) * 256 + 128;
          ey[k] = (YOFF + t * BH + FBASE - 1) * 256 - hq[i];
          evx[k] = (int)(rnd() % 41u) - 20;
          evy[k] = -(24 + (int)(rnd() % 30u));
          el[k] = 200 + (int)(rnd() % 55u);
          EXL[k] = (int)(rnd() & 1023u);
        }
      }
    }
  }
  for (int k = 0; k < NE; k++) {
    if (el[k] > 0) {
      ex[k] += evx[k];
      ey[k] += evy[k];
      evx[k] += SIN[(EXL[k] + el[k] * 13) & 1023] >> 11;
      el[k] -= 2 + (k & 1);
      if (el[k] < 0 || ey[k] < 0) el[k] = 0;
    }
  }
}

void setup() {
  build();
  if (!FB) FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  if (!FB) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seed = rnd();
  for (int i = 0; i < NT * NF; i++) {
    p1[i] = rnd();
    p2[i] = rnd();
    p3[i] = rnd();
    burn[i] = 255;
    flash[i] = 0;
    ext[i] = 0;
    hq[i] = 0;
  }
  for (int i = 0; i < NT; i++) {
    ev[i] = 0;
    front[i] = 0;
    fdir[i] = 0;
    evc[i] = 6000 + (int)(rnd() % 30000u) + i * 4000;
  }
  for (int k = 0; k < NE; k++) el[k] = 0;
  for (int i = 0; i < NT * W; i++) PH[i] = 0;
  tms = 30000u + (rnd() % 30000u);
  tr = 0u;
  acc = 0;
  tuning = 0;
  drive = 128;
  wool = 0;
  salt = 15;
  built = true;
  palette(15);
  retune();
  for (int i = 0; i < NT * NF; i++) hq[i] = tg[i];
  for (int i = 0; i < 100; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tuningK, -3.0f, 3.0f, 6.0f / 48.0f);
  PFParams::apply(input, 1, &driveK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &woolK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &saltK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  tuning = PFMath::ifloor(tuningK * 256.0f);
  drive = isqrt(PFMath::ifloor(driveK * 64.0f) << 8);
  wool = PFMath::ifloor(woolK * 256.0f);
  salt = PFMath::ifloor(saltK * 256.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  tms += ms;
  for (int i = 0; i < NT * NF; i++) {
    p1[i] += us * (9000u + (uint32_t)(i % 7) * 1500u);
    p2[i] += us * (5000u + (uint32_t)(i % 5) * 900u);
    p3[i] += us * (1500u + (uint32_t)(i % 3) * 700u);
  }
  retune();
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !FB) {
    PFCanvas::present();
    return;
  }
  if (palSalt != salt) palette(salt);

  // ground, pipes and the glow of the flames
  for (int y = 0; y < H; y++) {
    const int yy = y - YOFF;
    const int t = yy < 0 ? 0 : yy >= NT * BH ? NT - 1 : yy / BH;
    const int ry = yy < 0 ? 0 : yy >= NT * BH ? BH - 1 : yy - t * BH;
    for (int x = 0; x < W; x++) {
      const int o = (y * W + x) * 3;
      const int g = GLC[t * W + x] >> 6;
      int r = 4, gg = 2, b = 3;
      if (ry >= FBASE) {
        const int row = ry - FBASE;
        const int pr = PAL_ROWS[row];
        r = pr;
        gg = (pr * 190) >> 8;
        b = (pr * 112) >> 8;
        const int lit = g > 255 ? 255 : g;
        r += (lit * (6 - row)) >> 4;
        gg += (lit * (6 - row)) >> 6;
        const int ht = PH[t * W + x] >> 5;
        r += (ht * (7 - row)) >> 3;
        gg += (ht * (7 - row)) >> 5;
      } else {
        const int dy = FBASE - 1 - ry;
        const int gl = (g * FALL[dy > 31 ? 31 : dy]) >> 11;
        r += gl;
        gg += gl >> 2;
        b += gl >> 5;
      }
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }

  // flames, a little wider the more salt is in them
  const int wf = 1024 + salt + (salt >> 2);
  const int isc = 1048576 / wf;
  for (int t = 0; t < NT; t++) {
    const int yb = YOFF + t * BH + FBASE;
    for (int j = 0; j < NF; j++) {
      const int i = t * NF + j;
      if (burn[i] == 0) continue;
      int h = hq[i];
      const int fl = (SIN[p1[i] >> 22] * 20 + SIN[p2[i] >> 22] * 12) >> 14;
      h += ((h * fl) >> 8);
      h += (h * flash[i]) >> 9;
      h = (h * burn[i]) >> 8;
      if (h < 256) h = 256;
      int hQ4 = h >> 4;
      hQ4 = hQ4 > 540 ? 540 : hQ4;
      const int rec = RECIP[hQ4];
      const int swing = (SIN[p3[i] >> 22] * (24 + ((env[i] * 56) >> 8))) >> 14;
      const int cxQ4 = (2 + 3 * j) * 16 + 8;
      const int rows = (hQ4 >> 4) + 1;
      for (int k = 0; k < rows; k++) {
        const int y = yb - 1 - k;
        if (y < 0) break;
        const int d = k * 16 + 8;
        const int ty = (d * rec) >> 8;
        if (ty > 255) continue;
        const int tt = ty >> 2;
        const int sway = (swing * ((ty * ty) >> 8)) >> 8;
        const int cq = cxQ4 + sway;
        const int hw = (HWT[tt] * wf) >> 10;
        const int inv = (INVHW[tt] * isc) >> 10;
        const int ix = (cq - 16 * 2) >> 4;
        const int tap = TAPER[tt];
        for (int x = ix; x <= ix + 4; x++) {
          if (x < 0 || x >= W) continue;
          int dx = x * 16 + 8 - cq;
          dx = dx < 0 ? -dx : dx;
          if (dx >= hw) continue;
          const int u = (dx * inv) >> 10;
          const int lat = LAT[u > 64 ? 64 : u];
          int I = (lat * tap) >> 8;
          I += I >> 1;
          I += (flash[i] * lat) >> 11;
          I = I > 255 ? 255 : I;
          const int o = (y * W + x) * 3;
          const int po = ((t * 16 + (ty >> 4)) * 32 + (I >> 3)) * 3;
          const int r = FB[o] + PAL[po];
          const int g = FB[o + 1] + PAL[po + 1];
          const int b = FB[o + 2] + PAL[po + 2];
          FB[o] = (uint8_t)(r > 255 ? 255 : r);
          FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
          FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
        }
      }
    }
  }

  // embers, each spread over the four LEDs it sits between
  for (int k = 0; k < NE; k++) {
    if (el[k] == 0) continue;
    const int x0 = ex[k] >> 8;
    const int y0 = ey[k] >> 8;
    const int fx = ex[k] & 255;
    const int fy = ey[k] & 255;
    const int ec = el[k] * 3;
    for (int n = 0; n < 4; n++) {
      const int x = x0 + (n & 1);
      const int y = y0 + (n >> 1);
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int wgt = ((((n & 1) ? fx : 256 - fx)) * (((n >> 1) ? fy : 256 - fy))) >> 8;
      const int o = (y * W + x) * 3;
      const int r = FB[o] + ((EMB[ec] * wgt) >> 8);
      const int g = FB[o + 1] + ((EMB[ec + 1] * wgt) >> 8);
      const int b = FB[o + 2] + ((EMB[ec + 2] * wgt) >> 8);
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }

  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace RubensTubes
