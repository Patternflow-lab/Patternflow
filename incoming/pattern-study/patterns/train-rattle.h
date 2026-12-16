// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Train Rattle
// Author:  patternflow-lab
// Lineage: train-rattling as Dakin, McCrossan, Hare, Montgomerie and Amador Kane filmed it (2016), the eyespots holding nearly still while the barbs round them shake at about 26 Hz; the angle-dependent structural colour of peacock barbules; original, pattern round 542
// Twin:    incoming/pattern-study/patterns/train-rattle.js (the JavaScript is the source of truth)
//
// The device's copy of Train Rattle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A third of the LEDs are shaded a frame, on
// a lattice where an LED's four neighbours belong to the other two thirds,
// into a 16 KB index buffer taken from PFMem in setup(); then every LED is read
// out of it through the palette, and one left black is skipped because
// setFrame() has cleared the panel. Facing within 60 degrees of out, the angle
// and distance are read every fourth LED across and stepped between: a
// multiply for the ratio across over up, an arctangent and a secant read and a
// read of the cup's remap. A shaded LED on the fan then costs a read of the
// frame's sheen table, two multiplies to find its row and eye and about five
// more for how far inside the eye it lies; in the barbs, two multiplies of a
// hash for the glitter and a sine read for the ripple. The colour is one read
// of a 19 x 64 palette packed a word a colour. Each frame builds the eye rows
// (up to 7 x 24 eyes, a few hashes and sines each), a 52 x 40 sheen table and
// a 160-step edge table; the 1600-step remap for the cup is rebuilt only when
// the cup moves. No libm call runs after setup(), nothing is allocated after
// it, and the statics come to about 28 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace TrainRattle {
const char* NAME = "Train Rattle";
const char* const KNOB_LABELS[4] = {"Fan", "Eyes", "Shiver", "Cup"};
constexpr bool ABSOLUTE_READY = true;

float fanK = 0.0f, eyesK = 2.0f, shiverK = 0.0f, cupK = 0.06f;  // where the Lab opens them

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
static constexpr int32_t W = 64, H = 128;
static constexpr int32_t PX0 = 32 * 256;
static constexpr int32_t PY0 = 134 * 256;
static constexpr int32_t RMAXQ = 150 * 256;
static constexpr int ROWS = 18;
static constexpr int32_t DARK = ROWS * 64;

static int16_t SIN[1024];
static int16_t ATN[1345];
static int32_t SEC[1345];
static int32_t INVR[160];
static uint8_t RING[64];
static uint8_t LOBE[257];
static uint32_t PAL[(ROWS + 1) * 64];  // r | g << 8 | b << 16; the last row is the dark
static uint8_t G[52 * 40];
static uint16_t RINV[1600];
static int32_t EDGE[160];
static int32_t RJ[8], EJ[8], IEU[8], IEV[8], OJ[8], DJ[8], IDJ[8], NJM[8], SH[8];
static int32_t NR[65], NP[65];
static uint16_t* IDX = nullptr;  // each LED's palette index, kept for the frame it is not drawn
static uint32_t fr = 0;
static int32_t PE[8 * 24], VC[8 * 24], TIN[8 * 24], EYL[8 * 24], BJT[8 * 24], BPH[8 * 24];
static int32_t PA[52], SA[40], CA[40];
static uint8_t CHV[256];
static int32_t cacheCup = 9999;
static bool tabled = false;

static const int32_t NROWS[5] = {3, 4, 5, 6, 7};

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t turnOf(int32_t r) { return (r * 163) >> 12; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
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

static void tables() {
  tabled = true;
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  int64_t acc = 0;
  for (int32_t i = 0; i <= 1024; i++) {
    ATN[i] = (int16_t)(acc >> 12);
    SEC[i] = isqrt(16777216 + i * i * 256);
    const int64_t d = 262144 + (int64_t)(2 * i + 1) * (2 * i + 1);
    acc += 17179869184LL / d;
  }
  acc -= 17179869184LL / (262144 + 2049LL * 2049);
  for (int32_t k = 0; k <= 320; k++) {
    ATN[1024 + k] = (int16_t)(acc >> 12);
    const int32_t m = 64 + k;
    SEC[1024 + k] = isqrt(65536 + m * m * 256) << 4;
    acc += 1073741824LL / (1024 + (int64_t)(2 * m + 1) * (2 * m + 1));
  }
  for (int32_t q = 0; q < 160; q++) INVR[q] = 16777216 / (q * 256 + 128);
  for (int32_t k = 0; k < 64; k++) RING[k] = (uint8_t)(k < 15 ? 1 : k < 28 ? 2 : k < 41 ? 3 : k < 54 ? 4 : 5);
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i - 150;
    LOBE[i] = (uint8_t)(x <= 0 ? 18 : 18 + (x * x * 45) / 11236);
  }
  static const int16_t K[ROWS][3][3] = {
      {{14, 8, 34}, {46, 14, 112}, {40, 34, 168}},
      {{14, 20, 62}, {70, 40, 226}, {26, 104, 255}},
      {{10, 48, 44}, {20, 132, 240}, {36, 232, 196}},
      {{62, 30, 12}, {168, 168, 40}, {236, 122, 30}},
      {{36, 50, 12}, {40, 196, 112}, {178, 232, 44}},
      {{40, 24, 10}, {118, 126, 40}, {204, 110, 40}},
      {{8, 14, 6}, {16, 58, 52}, {54, 92, 24}},
      {{16, 26, 10}, {24, 104, 84}, {92, 150, 36}},
      {{24, 38, 14}, {34, 146, 106}, {132, 196, 50}},
      {{32, 48, 16}, {44, 182, 120}, {176, 226, 66}},
      {{38, 34, 24}, {100, 104, 88}, {196, 180, 120}},
      {{22, 18, 8}, {30, 96, 70}, {120, 104, 30}},
      {{38, 32, 10}, {56, 150, 88}, {196, 156, 44}},
      {{20, 10, 6}, {70, 40, 20}, {128, 70, 30}},
      {{34, 18, 8}, {110, 64, 30}, {176, 102, 44}},
      {{16, 14, 12}, {50, 44, 38}, {86, 74, 60}},
      {{28, 24, 20}, {84, 74, 62}, {132, 116, 94}},
      {{44, 40, 34}, {126, 118, 102}, {190, 180, 160}},
  };
  for (int r = 0; r < ROWS; r++) {
    for (int32_t l = 0; l < 64; l++) {
      int32_t c[3];
      for (int ch = 0; ch < 3; ch++) {
        const int32_t d = K[r][0][ch], m = K[r][1][ch], s = K[r][2][ch];
        // the JavaScript floors these quotients; (m - d) * l can be negative
        const int32_t num = l < 32 ? (m - d) * l : (s - m) * (l - 32);
        const int32_t den = l < 32 ? 32 : 31;
        int32_t q = num / den;
        if (num % den != 0 && num < 0) q -= 1;
        c[ch] = (l < 32 ? d : m) + q;
      }
      PAL[r * 64 + l] = (uint32_t)c[0] | ((uint32_t)c[1] << 8) | ((uint32_t)c[2] << 16);
    }
  }
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

static uint32_t fhash(int32_t j, int32_t i) {
  uint32_t h = (uint32_t)(j + 1) * 374761393u + (uint32_t)(i + 7) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static int init = 0;
static int32_t k1 = 0, k3 = 0, k4 = 15, ni = 2;
static uint32_t ms = 0;
static int32_t urem = 0;
static int32_t th = 0, thT = 0, thV = 0, back = 0, backFrom = 0, side = 1;
static uint32_t turnAt = 0, cloudAt = 0, ratAt = 0;
static int32_t backAt = 0;
static int32_t sun = 256, sunT = 256;
static int32_t pos = 0, posT = 0, zm = 256, zmT = 256, lift = 0, liftT = 0;
static uint32_t stepAt = 0;
static int32_t az = -25600, azT = -25600, el = 23040, elT = 23040;
static uint32_t skyAt = 0;
static int32_t rat = 0, ratOn = 0, ph = 0;
static int32_t sp = 0, sc = 0, sw = 256;

static void reset() {
  init = 0;
  fr = 0;
  cacheCup = 9999;
  ms = 0;
  urem = 0;
  th = thT = thV = 0;
  back = 0;
  backFrom = 0;
  side = 1;
  turnAt = cloudAt = ratAt = 0;
  backAt = 0;
  sun = sunT = 256;
  pos = posT = 0;
  zm = zmT = 256;
  lift = liftT = 0;
  stepAt = 0;
  az = azT = -25600;
  el = elT = 23040;
  skyAt = 0;
  rat = ratOn = 0;
  sp = sc = 0;
  sw = 256;
  ph = 0;
}

static void step(int32_t us) {
  urem += us;
  const int32_t dms = urem / 1000;
  urem -= dms * 1000;
  if (dms <= 0) return;
  ms += (uint32_t)dms;
  const uint32_t t = ms;

  if (t >= turnAt) {
    if (back) {
      back = 0;
      const int32_t on = rndi(2);
      const int32_t j = rndi(200) - 100;
      thT = backFrom + (on ? side * 262144 : 0) + j * 256;
      turnAt = t + 7000 + (uint32_t)rndi(9000);
    } else if ((int32_t)t - backAt > 150000 && rndi(4) == 0) {
      back = 1;
      backAt = (int32_t)t;
      side = rndi(2) ? 1 : -1;
      backFrom = ((th + 131072) >> 18) * 262144;
      thT = backFrom + side * ((512 + rndi(60) - 30) << 8);
      turnAt = t + 5000 + (uint32_t)rndi(5000);
    } else {
      thT = ((((th + 131072) >> 18) * 1024) + rndi(240) - 120) * 256;
      turnAt = t + 6000 + (uint32_t)rndi(12000);
    }
  }
  if (t >= stepAt) {
    posT = (rndi(37) - 18) * 256;
    zmT = 200 + rndi(113);
    liftT = (rndi(17) - 8) * 256;
    stepAt = t + 4000 + (uint32_t)rndi(6000);
  }
  {
    const int32_t d = posT - pos;
    const int32_t m = (d * dms) >> 11;
    const int32_t lim = (dms * 307) / 1000 + 1;
    pos += m > lim ? lim : m < -lim ? -lim : m;
    const int32_t dz = zmT - zm;
    const int32_t mz = (dz * dms) >> 9;
    const int32_t limz = (dms * 25) / 1000 + 1;
    zm += mz > limz ? limz : mz < -limz ? -limz : mz;
    const int32_t dl = liftT - lift;
    const int32_t ml = (dl * dms) >> 11;
    lift += ml > lim ? lim : ml < -lim ? -lim : ml;
  }
  {
    int32_t v = ((thT - th) * 3) >> 3;
    const int32_t vmax = 90 * 256;
    if (v > vmax) v = vmax;
    if (v < -vmax) v = -vmax;
    thV += ((v - thV) * (dms > 200 ? 200 : dms)) >> 8;
    th += ((thV >> 4) * dms) >> 6;
  }

  if (t >= cloudAt) {
    if (sunT == 256) {
      sunT = 150 + rndi(50);
      cloudAt = t + 9000 + (uint32_t)rndi(16000);
    } else {
      sunT = 256;
      cloudAt = t + 25000 + (uint32_t)rndi(45000);
    }
  }
  {
    const int32_t d = sunT - sun;
    int32_t m = (dms * 70) / 1000;
    if (m < 1) m = 1;
    sun += d > m ? m : d < -m ? -m : d;
  }
  if (t >= skyAt) {
    azT = (-170 + rndi(140)) * 256;
    elT = (60 + rndi(70)) * 256;
    skyAt = t + 15000 + (uint32_t)rndi(20000);
  }
  {
    const int32_t lim = (dms * 1280) / 1000 + 1;
    int32_t m = ((azT - az) * dms) >> 12;
    az += m > lim ? lim : m < -lim ? -lim : m;
    m = ((elT - el) * dms) >> 12;
    el += m > lim ? lim : m < -lim ? -lim : m;
  }

  if (k3 <= -230) {
    ratOn = 0;
  } else if (k3 >= 230) {
    ratOn = 1;
  } else if (t >= ratAt) {
    if (ratOn) {
      ratOn = 0;
      sp = sc;
      sc = (sc + 1) & 1023;
      sw = 0;
      const int32_t gap = 9000 - ((k3 + 256) * 30);
      ratAt = t + (uint32_t)(gap < 1500 ? 1500 : gap) + (uint32_t)rndi(5000);
    } else {
      ratOn = 1;
      ratAt = t + 1200 + (uint32_t)rndi(1600) + (uint32_t)((k3 + 256) * 4);
    }
  }
  {
    const int32_t tgt = ratOn ? 256 : 0;
    const int32_t d = tgt - rat;
    int32_t m = ((ratOn ? 1700 : 640) * dms) / 1000;
    if (m < 1) m = 1;
    rat += d > m ? m : d < -m ? -m : d;
  }
  if (sw < 256) {
    sw += (dms * 256) / 1200 + 1;
    if (sw > 256) sw = 256;
  }
  ph = (ph + dms * 2884) & 262143;
}

static void start() {
  th = (rndi(160) - 80) * 256;
  thT = (rndi(240) - 120) * 256;
  turnAt = 3000 + (uint32_t)rndi(5000);
  backAt = -100000 + rndi(60000);
  cloudAt = 20000 + (uint32_t)rndi(40000);
  ratAt = 1500 + (uint32_t)rndi(2500);
  skyAt = 10000 + (uint32_t)rndi(15000);
  stepAt = 5000 + (uint32_t)rndi(5000);
}

void setup() {
  if (!tabled) tables();
  if (!IDX) IDX = (uint16_t*)PFMem::alloc(64 * 128 * sizeof(uint16_t));
  reset();
}

static int32_t knob256(float v) { return v < -1.0f ? -256 : v > 1.0f ? 256 : PFMath::ifloor(v * 256.0f); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &eyesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shiverK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cupK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(fanK);
  k3 = knob256(shiverK);
  k4 = knob256(cupK);
  int32_t n = PFMath::ifloor(eyesK + 0.5f);
  ni = n < 0 ? 0 : n > 4 ? 4 : n;
  if (!init) {
    init = 1;
    start();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!IDX || !init) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = ms;

  int32_t spread = k1 < 0 ? 5147 + ((k1 * 3716) >> 8) : 5147 + ((k1 * 1430) >> 8);
  spread += (spread * (sinq((int32_t)(((t % 23000) * 1024) / 23000)) + sinq((int32_t)(((t % 37000) * 1024) / 37000)))) >> 19;

  const int32_t shv = (k3 + 256) >> 1;
  const int32_t amp = (rat * (96 + ((shv * 160) >> 8))) >> 8;
  const int32_t ampS = (amp * sun) >> 8;
  const int32_t blur = (rat * (120 + ((shv * 136) >> 8))) >> 8;
  const int32_t phs = ph >> 8;
  const int32_t tips = (sinq((phs * 3) & 1023) * rat) >> 14;
  const int32_t spk = (((rat * (64 + shv)) >> 8) * sun) >> 8;
  const uint32_t sm = fr * 2654435761u;
  const int32_t FRT = 119439 + ((rat * shv) >> 8) * 774;

  const int32_t nr = NROWS[ni];
  int32_t wq = 256;
  if (spread < 5147) {
    wq = 1317632 / spread;
    if (wq > 640) wq = 640;
  }
  const int32_t R0 = 30 * 256, RL = 100 * 256;
  const int32_t dR = (RL - R0) / (nr - 1);
  const int32_t IDR = 16777216 / dR;
  for (int32_t j = 0; j < nr; j++) {
    RJ[j] = R0 + j * dR;
    const int32_t E = (dR * (92 + (j * 16) / (nr - 1))) >> 8;
    EJ[j] = E;
    IEU[j] = ((16777216 / E) * wq) >> 8;
    IEV[j] = 14589796 / E;
    SH[j] = -((E * 300) >> 8);
    const int32_t n = (2 * 5147 * RJ[j]) / ((E * 10 * 4096) >> 2);
    NJM[j] = (n < 2 ? 2 : n) - 1;
    DJ[j] = (2 * spread) / (NJM[j] + 1);
    IDJ[j] = 1048576 / DJ[j];
    OJ[j] = -spread + ((DJ[j] * (2 + (j & 1))) >> 2);
    for (int32_t i = 0; i <= NJM[j]; i++) {
      const uint32_t h = fhash(j, i);
      const int32_t e = j * 24 + i;
      const uint32_t ha = fhash(j + 16 * sp, i), hb = fhash(j + 16 * sc, i);
      const int32_t ox = (((int32_t)(ha & 255) - 128) * (256 - sw) + ((int32_t)(hb & 255) - 128) * sw) >> 8;
      const int32_t oy = (((int32_t)((ha >> 8) & 255) - 128) * (256 - sw) + ((int32_t)((hb >> 8) & 255) - 128) * sw) >> 8;
      const int32_t qp = (int32_t)(((((t & 1048575u) * (400 + ((h >> 10) & 511))) >> 10) + (h >> 2)) & 1023);
      const int32_t qa = shv + ((rat * shv) >> 9);
      const int32_t qx = (sinq(qp) * qa) >> 14, qy = (sinq((qp + 256 + (int32_t)((h >> 3) & 255)) & 1023) * qa) >> 14;
      PE[e] = OJ[j] + i * DJ[j] + ((ox * DJ[j]) >> 10) + ((qx * DJ[j]) >> 12);
      VC[e] = RJ[j] + ((oy * E) >> 12) + ((qy * E) >> 12);
      TIN[e] = (h >> 24) > 6 ? 65536 : 0;
      const int32_t fl = (sinq((int32_t)(((((t & 1048575u) * (64 + ((h >> 20) & 63))) >> 10) + (h >> 4)) & 1023)) * 40) >> 14;
      const int32_t jit = (int32_t)((h >> 16) & 31) - 16;
      EYL[e] = (((jit >> 1) + fl + ((sinq((phs + (int32_t)(h & 1023)) & 1023) * amp) >> 20)) * sun) >> 8;
      BJT[e] = (jit * sun) >> 8;
      BPH[e] = phs + (int32_t)(h & 1023);
    }
  }
  const int32_t RF = RJ[nr - 1] + ((EJ[nr - 1] * 665) >> 8);
  const int32_t RT = RJ[nr - 1] + ((EJ[nr - 1] * 333) >> 8);
  const int32_t RB = R0 - ((dR * 150) >> 8);

  const int32_t cupF = k4 > 0 ? (k4 * 102) >> 8 : (k4 * 24) >> 8;
  if (cupF != cacheCup) {
    cacheCup = cupF;
    int32_t r = 0;
    for (int32_t q = 0; q < 1600; q++) {
      const int32_t want = q * 32;
      while (r < RMAXQ) {
        const int32_t rho = r + ((((r >> 4) * (r >> 4)) / 72 * cupF) >> 8);
        if (rho >= want) break;
        r += 32;
      }
      RINV[q] = (uint16_t)r;
    }
  }
  const int32_t lean = k4 < 0 ? -k4 : 0;
  const int32_t vs = 256 + ((lean * 36) >> 8);

  const int32_t thI = (th >> 8) & 1023;
  const int32_t cth = cosq(thI), sth = sinq(thI);
  const bool backside = cth < 0;
  int32_t ac = cth < 0 ? -cth : cth;
  if (ac < 512) ac = 512;
  const int32_t hs = (((256 << 14) / ac) * zm) >> 8;
  const int32_t vz = (vs * zm) >> 8;
  const int32_t sway = (sinq((int32_t)(((t % 17000) * 1024) / 17000)) * 2) >> 6;
  const int32_t px = PX0 + sway + pos;

  const int32_t azs = az >> 8, els = el >> 8;
  const int32_t sx = (sinq(azs) * cosq(els)) >> 14, sy = sinq(els), sz = (cosq(azs) * cosq(els)) >> 14;
  const int32_t zz = sz + 16384;
  const int32_t hl = isqrt(sx * sx + sy * sy + zz * zz);
  const int32_t hx = (sx * 16384) / hl, hy = (sy * 16384) / hl, hz = (zz * 16384) / hl;

  const int32_t tiltF = k4 > 0 ? (k4 * 100) >> 8 : 0;
  const int32_t beta = (lean * 130) >> 8;
  const int32_t cb = cosq(beta), sb = sinq(beta);
  const int32_t A1 = (sth * hz - cth * hx) >> 14;
  const int32_t A2 = (((sb * sth) >> 14) * hx - cb * hy + ((sb * cth) >> 14) * hz) >> 14;
  const int32_t QC = (((cb * sth) >> 14) * hx + sb * hy + ((cb * cth) >> 14) * hz) >> 14;
  for (int32_t a = 0; a < 52; a++) {
    const int32_t pt = turnOf(a * 256 + 128 - 6656);
    PA[a] = (sinq(pt) * A1 + cosq(pt) * A2) >> 14;
  }
  for (int32_t k = 0; k < 40; k++) {
    const int32_t al = (tiltF * (k * 4 + 2)) / 60;
    SA[k] = sinq(al);
    CA[k] = cosq(al);
  }
  for (int32_t a = 0; a < 52; a++) {
    const int32_t P = PA[a];
    for (int32_t k = 0; k < 40; k++) {
      int32_t g = (SA[k] * P + CA[k] * QC) >> 14;
      if (backside) g = -g;
      g >>= 6;
      G[a * 40 + k] = (uint8_t)((LOBE[g < 0 ? 0 : g > 256 ? 256 : g] * sun) >> 8);
    }
  }

  const int32_t EL = EJ[nr - 1];
  for (int32_t q = 0; q < 160; q++) EDGE[q] = spread + ((EL * INVR[q]) >> 12);

  for (int32_t pq = 0; pq < 256; pq++) {
    int32_t b = pq < 128 ? pq * 2 : (255 - pq) * 2;
    b = b + (((128 - b) * blur) >> 8);
    CHV[pq] = (uint8_t)(6 + (b >> 6));
  }

  const int32_t IBK = 5242880 / (2 * spread);
  const int32_t X0 = ((128 - px) * hs) >> 8;
  const int32_t OL = OJ[nr - 1], IDL = IDJ[nr - 1];

  auto shade = [&](int32_t r, int32_t phi, int32_t p) -> int32_t {
    const int32_t a = phi < 0 ? -phi : phi;
    if (a > EDGE[r >> 8]) return DARK;
    const int32_t gl = G[((phi + 6656) >> 8) * 40 + (r >> 10)];
    int32_t row, lv;
    if (backside) {
      if (r > RF + 1024) return DARK;
      const int32_t f = ((phi + spread) * IBK) >> 14;
      const int32_t fr4 = f & 15;
      const int32_t fi = f >> 4;
      const uint32_t fh = fhash(9, fi);
      row = (fr4 == 7 || fr4 == 8) ? 17 : (fi & 1) ? 15 : 16;
      if (r > RF - 2048) row = 15;
      lv = (((16 + ((int32_t)(fh & 15) - 8)) * sun) >> 8) + ((gl * 3) >> 2);
    } else if (r < RB) {
      const int32_t sr = (r >> 8) % 3;
      const int32_t sa = (((phi * r) >> 12) >> 8) + ((r >> 8) / 3) * 2;
      row = (sr == 0 || (sa & 3) == 0) ? 13 : 14;
      lv = (gl * 3) >> 2;
      if (r < RB - 2560) lv = (lv * (r - RB + 5120 > 0 ? r - RB + 5120 : 0)) / 2560;
    } else if (r > RT) {
      const int32_t fp = (phi - OL) * IDL;
      const int32_t fq = (fp >> 11) & 511;
      const int32_t off = fq < 256 ? fq : 511 - fq;
      const int32_t tip = RF - ((off * off) >> 6) + tips;
      if (r > tip) return DARK;
      const uint32_t fh = fhash(11, fp >> 20);
      row = (tip - r < 384 || ((((tip - r) * 85) >> 16) & 1)) ? 12 : 11;
      lv = gl + ((((int32_t)(fh & 15) - 8) * sun) >> 8);
    } else {
      int32_t j = ((((r - R0) * IDR) >> 16) + 128) >> 8;
      j = j < 0 ? 0 : j >= nr ? nr - 1 : j;
      int32_t i = ((phi - OJ[j]) * IDJ[j] + 524288) >> 20;
      i = i < 0 ? 0 : i > NJM[j] ? NJM[j] : i;
      const int32_t e = j * 24 + i;
      const int32_t rq = r >> 4;
      const int32_t u = ((phi - PE[e]) * rq) >> 8;
      const int32_t v = r - VC[e];
      const int32_t un = (u * IEU[j]) >> 16, vn = (v * IEV[j]) >> 16;
      const int32_t d2 = un * un + vn * vn;
      if (d2 < TIN[e]) {
        const int32_t k2 = d2 >> 10;
        row = RING[k2];
        if (k2 < 11) {
          const int32_t aun = un < 0 ? -un : un;
          const int32_t hx2 = aun - 30, hy2 = vn - 10;
          if (hx2 * hx2 + hy2 * hy2 < 4900 && !(aun < 22 && vn < -30)) row = 0;
        }
        lv = gl + EYL[e];
      } else {
        const int32_t au = u < 0 ? -u : u;
        bool shaft = au < 115 && v < SH[j];
        if (!shaft && j + 1 < nr) {
          int32_t i1 = ((phi - OJ[j + 1]) * IDJ[j + 1] + 524288) >> 20;
          i1 = i1 < 0 ? 0 : i1 > NJM[j + 1] ? NJM[j + 1] : i1;
          const int32_t su = ((phi - PE[(j + 1) * 24 + i1]) * rq) >> 8;
          shaft = su < 115 && su > -115;
        }
        if (shaft) {
          row = 10;
        } else {
          row = CHV[((((v * 205 - au * 170) >> 8) * 85) >> 8) & 255];
          if (d2 < FRT) row = row < 8 ? 8 : 9;
        }
        const uint32_t g0 = ((uint32_t)p ^ sm) * 2246822507u;
        const int32_t hh = (int32_t)(((g0 ^ (g0 >> 15)) * 739982445u) >> 27);
        lv = gl + BJT[e] + ((sinq((BPH[e] - (v >> 5)) & 1023) * ampS) >> 18) + (((hh - 16) * spk) >> 8);
      }
    }
    return row * 64 + (lv < 0 ? 0 : lv > 63 ? 63 : lv);
  };

  const int32_t SH2 = hs <= 512 ? 2 : 0;
  const int32_t S = 1 << SH2, NN = 64 >> SH2;
  const bool full = fr == 0;
  const int32_t third = (int32_t)(fr % 3);
  fr++;

  for (int32_t y = 0; y < H; y++) {
    uint16_t* const ix = IDX + y * W;
    const int32_t x0 = full ? 0 : (third + y) % 3, dx = full ? 1 : 3;
    const int32_t Ys = ((PY0 + lift - y * 256 - 128) * vz) >> 8;
    const int32_t iY = 16777216 / Ys;
    for (int32_t n = 0; n <= NN; n++) {
      const int32_t X = X0 + n * S * hs;
      const bool neg = X < 0;
      const int32_t ax = neg ? -X : X;
      if (ax >= RMAXQ) {
        NR[n] = RMAXQ;
        NP[n] = 0;
        continue;
      }
      int32_t ti = ((ax >> 4) * iY) >> 12;
      if (ti >= 1024) {
        ti = 1024 + ((ti - 1024) >> 4);
        if (ti > 1344) ti = 1344;
      }
      const int32_t qi = (Ys * SEC[ti]) >> 17;
      NR[n] = qi >= 1600 ? RMAXQ : RINV[qi];
      NP[n] = neg ? -ATN[ti] : ATN[ti];
    }
    for (int32_t x = x0; x < W; x += dx) {
      const int32_t n = x >> SH2, k = x & (S - 1);
      ix[x] = (uint16_t)shade(NR[n] + (((NR[n + 1] - NR[n]) * k) >> SH2), NP[n] + (((NP[n + 1] - NP[n]) * k) >> SH2), y * W + x);
    }
    for (int32_t x = 0; x < W; x++) {
      const uint32_t q = ix[x];
      if (q == (uint32_t)DARK) continue;  // setFrame left the panel black
      const uint32_t c = PAL[q];
      PFCanvas::setPixel(x, y, (uint8_t)(c & 255), (uint8_t)((c >> 8) & 255), (uint8_t)((c >> 16) & 255));
    }
  }
  PFCanvas::present();
}
}  // namespace TrainRattle
