// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Light Fountain
// Author:  patternflow-lab
// Lineage: Colladon's light fountain, light carried round the bend of a water jet by total internal reflection (Daniel Colladon, Geneva, 1841, year from memory); a jet pinches into beads and then drops (Joseph Plateau, 1873, and Lord Rayleigh, 1878, years from memory); each parcel of water is drawn at its own age along a parabola, and the bead it carries was set by when it left the nozzle; the drawing original, pattern round 376
// Twin:    incoming/pattern-study/patterns/light-fountain.js (the JavaScript is the source of truth)
//
// The device's copy of Light Fountain, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the kernels and a 24 KB picture from PFMem and runs the
// pool, the lamp history and the pump for five seconds, all integers. A frame
// walks each arch in steps of 1.25 LED: one square root and one division for
// the step, then a 4 by 4 LED core and, every third step, a 7 by 7 LED glow,
// each LED reading one kernel entry and adding three channels. Droplets are
// about thirty four-LED dots a jet, the pool is a 64-column wave stepped every
// 8 ms, and the water's reflection reads each LED under the surface once. No
// libm call runs, nothing is allocated after setup(), and the statics come to
// about 8 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LightFountain {
const char* NAME = "Light Fountain";
const char* const KNOB_LABELS[4] = {"Pressure", "Ripple", "Jets", "Tint"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int WL = 100;
constexpr int NJ = 5;
constexpr int NP = 48;
constexpr int STEP_US = 8000;
constexpr int DS = 20;
constexpr int MAXN = 330;
constexpr int PD = 104;
constexpr int Y0Q = WL * 16;
static const int SC[NJ] = {256, 205, 158, 118, 82};
static const int NXO[NJ] = {3, 7, 11, 15, 19};
static const int SCR[NJ] = {256, 224, 192, 160, 128};

// knobs, opening where the Lab opens them
float pressureK = 0.0f;
float rippleK = 2.0f;
float jetsK = 0.0f;
float gelK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t KC[64];     // the stream's core by squared distance in sixteenths of an LED
uint8_t KW[200];    // the glow where light spills out
uint8_t EXPD[64];   // a droplet's light by time since the break, 64 ms steps
int32_t BETA[17];   // where the stream breaks, as a fraction of the flight in Q8, by Ripple
uint8_t REFL[40];   // the reflection by depth
uint8_t DPT[40];    // how much light is left in the water by depth
int32_t PGX[FRAME_W];  // the light that went into the water, by column
uint8_t LH[128];    // the lamp, every 32 ms
uint8_t SH[128];    // the pump's gulp, the same way
int32_t HW[FRAME_W];  // the pool's surface, Q4 LEDs
int32_t VW[FRAME_W];
int32_t SLP[FRAME_W];
int32_t JH4[NJ], JR[NJ], JT[NJ], JX0[NJ], JW[NJ], LIN[NJ], LHUE[NJ];
int16_t RLO[FRAME_H];
int16_t RHI[FRAME_H];
int32_t PX[NP], PY[NP], PVX[NP], PVY[NP], PL[NP], PK[NP], PR[NP], PG[NP], PB[NP];

static uint8_t* FB = nullptr;  // what the panel gets every frame, from PFMem

bool built = false;
uint32_t tms = 0u, tr = 0u, hs = 0u;
int acc = 0;
int lastHi = 0, pi = 0;
int prK = 128, rpK = 128, jnK = 128, gelI = 15;
int evc = 20000, evt = -1, sg = 0, dip = 0;
static int CR = 0, CG = 0, CB = 0;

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

static int hsh(uint32_t k, int id, uint32_t seed) {
  uint32_t h = (k ^ ((uint32_t)(id + 1) * 0x9e3779b1u) ^ seed) * 0x85ebca6bu;
  h ^= h >> 15;
  h *= 0xc2b2ae35u;
  h ^= h >> 13;
  return (int)(h & 255u);
}

// a value 0..255 that wanders: a new target every seg milliseconds, eased between
static int wander(uint32_t t, int id, int seg, uint32_t seed) {
  const uint32_t k = t / (uint32_t)seg;
  const int f = (int)(((t - k * (uint32_t)seg) * 256u) / (uint32_t)seg);
  const int a = hsh(k, id, seed), b = hsh(k + 1u, id, seed);
  const int sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

static void hsvTo(int h, int s, int v) {
  const int sec = (h >> 8) % 6;
  const int f = h & 255;
  const int p = (v * (255 - s)) >> 8;
  const int q = (v * (255 - ((s * f) >> 8))) >> 8;
  const int t = (v * (255 - ((s * (255 - f)) >> 8))) >> 8;
  if (sec == 0) { CR = v; CG = t; CB = p; }
  else if (sec == 1) { CR = q; CG = v; CB = p; }
  else if (sec == 2) { CR = p; CG = v; CB = t; }
  else if (sec == 3) { CR = p; CG = q; CB = v; }
  else if (sec == 4) { CR = t; CG = p; CB = v; }
  else { CR = v; CG = p; CB = q; }
}

// the colour of the light that left the nozzle at time tl: a gel wheel ping-pongs the hue
static int hueAt(uint32_t tl, int gel, int j) {
  const int rate = 22 + ((gel * gel) >> 8);
  int ph = (int)((tl * (uint32_t)rate) & 131071u) - 65536;
  if (ph < 0) ph = -ph;
  const int span = (gel * gel) >> 6;
  return (112 + ((gel * 1100) >> 8) + ((ph * span) >> 16) + ((j * gel) >> 1)) % 1536;
}

static void build(uint32_t seed) {
  rs = seed | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int i = 0; i < 64; i++) {
    const int v = (255 * 8) / (8 + i);
    KC[i] = (uint8_t)((v * (64 - i)) / 64);
  }
  for (int i = 0; i < 200; i++) {
    const int v = (255 * 40) / (40 + i);
    KW[i] = (uint8_t)((v * (200 - i)) / 200);
  }
  EXPD[0] = 255;
  for (int i = 1; i < 64; i++) EXPD[i] = (uint8_t)((EXPD[i - 1] * 244) >> 8);
  BETA[0] = 819;
  for (int i = 1; i < 17; i++) BETA[i] = (BETA[i - 1] * 53381) >> 16;
  for (int d = 0; d < 40; d++) REFL[d] = (uint8_t)(d < 30 ? 120 - d * 4 : 0);
  for (int d = 0; d < 40; d++) DPT[d] = (uint8_t)((255 * 10) / (10 + d));
}

static int lampNow() {
  int l = 176 + (wander(tms, 3, 1700, hs) >> 2) + (hsh(tms >> 5, 4, hs) >> 4);
  l += (sg * 60) >> 8;
  return l > 255 ? 255 : l;
}

static void histNow() {
  const int hi = (int)((tms >> 5) & 127u);
  while (lastHi != hi) {
    lastHi = (lastHi + 1) & 127;
    LH[lastHi] = (uint8_t)lampNow();
    SH[lastHi] = (uint8_t)sg;
  }
}

// where each arch is: its height and reach, its flight time and how much of it shows, Q4 LEDs
static void geom() {
  const uint32_t t = tms;
  const int dipS = 256 - ((dip * 72) >> 8);
  const int pe = prK + ((prK * (256 - prK)) >> 8);
  const int h0 = 32 + ((64 * pe) >> 8);
  const int r0 = 28 + ((30 * pe) >> 8);
  const int kk = 256 + (((wander(t, 11, 13000, hs) - 128) * 12) >> 7);
  const int tjq = jnK * 4;
  for (int j = 0; j < NJ; j++) {
    int hq = (((h0 * 16 * SC[j]) >> 8) * kk) >> 8;
    hq = (hq * dipS) >> 8;
    hq += ((wander(t, 20 + j, 9000 + 2300 * j, hs) - 128) * hq) >> 11;
    int rq = (((r0 * 16 * SCR[j]) >> 8) * kk) >> 8;
    rq = (rq * dipS) >> 8;
    rq += ((wander(t, 30 + j, 11000 + 1900 * j, hs) - 128) * rq) >> 12;
    JH4[j] = hq * 4;
    JR[j] = rq;
    JT[j] = isqrt(hq) * 105;
    JX0[j] = NXO[j] * 16 + 8;
    int w = tjq - (j - 1) * 256;
    if (j == 0 || w > 256) w = 256;
    JW[j] = w < 0 ? 0 : w;
  }
}

// one 8 ms step: the pool's surface, the spray and the bubbles, and the pump's gulp now and then
static void step() {
  evc -= 8;
  if (evt < 0) {
    sg = 0;
    dip = 0;
    if (evc <= 0) {
      evt = 0;
      evc = 14000 + (int)(rnd() % 26000u);
    }
  } else {
    evt += 8;
    const int f = (evt * 256) / 3600;
    if (f >= 256) {
      evt = -1;
      sg = 0;
      dip = 0;
    } else {
      const int e = (f * (256 - f)) >> 6;
      sg = e > 255 ? 255 : e;
      dip = sg;
    }
  }
  // the pool: a wave on a line, reflecting at both walls, driven where the jets land at the beads' pace
  for (int j = 0; j < NJ; j++) {
    if (JW[j] == 0) continue;
    const int lx = (JX0[j] + JR[j]) >> 4;
    if (lx < 1 || lx > FRAME_W - 2) continue;
    const int ph = (int)((((tms + (uint32_t)(j * 37)) % 240u) * 1092u) >> 8);
    VW[lx] += (SIN[ph & 1023] * ((LIN[j] * JW[j]) >> 12)) >> 14;
  }
  for (int x = 0; x < FRAME_W; x++) {
    const int l = x == 0 ? HW[1] : HW[x - 1];
    const int r = x == FRAME_W - 1 ? HW[FRAME_W - 2] : HW[x + 1];
    VW[x] += ((l + r - 2 * HW[x]) * 10) >> 8;
    VW[x] -= VW[x] >> 7;
  }
  for (int x = 0; x < FRAME_W; x++) {
    HW[x] += VW[x] >> 2;
    HW[x] = HW[x] < -48 ? -48 : HW[x] > 48 ? 48 : HW[x];
  }
  // spray off the landing, bubbles under it
  for (int j = 0; j < NJ; j++) {
    if (JW[j] == 0 || LIN[j] < 12) continue;
    const int lq = JX0[j] + JR[j];
    const int rate = (LIN[j] * JW[j]) >> 11;
    if ((int)(rnd() & 63u) < rate) {
      const int p = pi;
      pi = (pi + 1) % NP;
      PK[p] = 0;
      int a = (int)(rnd() & 255u);
      PX[p] = lq * 16 + ((a - 128) * 3);
      PY[p] = WL * 256 - 256;
      a = (int)(rnd() % 81u);
      PVX[p] = a - 40 + 6;
      a = (int)(rnd() % 40u);
      PVY[p] = -(30 + a);
      PL[p] = 200;
      hsvTo(LHUE[j], 120, 255);
      PR[p] = CR; PG[p] = CG; PB[p] = CB;
    }
    if ((int)(rnd() & 127u) < rate) {
      const int p = pi;
      pi = (pi + 1) % NP;
      PK[p] = 1;
      int a = (int)(rnd() & 255u);
      PX[p] = lq * 16 + ((a - 128) * 4);
      PY[p] = (WL + 2) * 256;
      a = (int)(rnd() % 31u);
      PVX[p] = a - 15;
      a = (int)(rnd() % 30u);
      PVY[p] = 20 + a;
      a = (int)(rnd() % 200u);
      PL[p] = 160 + a;
      hsvTo(LHUE[j], 90, 255);
      PR[p] = CR; PG[p] = CG; PB[p] = CB;
    }
  }
  for (int p = 0; p < NP; p++) {
    if (PL[p] <= 0) continue;
    PL[p]--;
    PX[p] += PVX[p];
    PY[p] += PVY[p];
    if (PK[p] == 0) {
      PVY[p] += 1;
      if (PY[p] > WL * 256 + 128) PL[p] = 0;
    } else {
      PVY[p] -= 1;
      const int a = (int)(rnd() & 3u);
      PVX[p] += a - 1;
      if (PY[p] < (WL + 1) * 256) PL[p] = 0;
    }
  }
}

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!FB) FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  if (!FB) return;
  build(esp_random());
  hs = rnd() & 0xffffu;
  for (int x = 0; x < FRAME_W; x++) {
    HW[x] = 0;
    VW[x] = 0;
  }
  for (int j = 0; j < NJ; j++) {
    LIN[j] = 0;
    LHUE[j] = 0;
  }
  for (int p = 0; p < NP; p++) PL[p] = 0;
  pi = 0;
  tr = 0u;
  acc = 0;
  sg = 0;
  dip = 0;
  evt = -1;
  tms = 20000u + (rnd() % 20000u);
  lastHi = (int)(((tms >> 5) - 1u) & 127u);
  evc = 12000 + (int)(rnd() % 14000u);
  built = true;
  for (int i = 0; i < 128; i++) {
    LH[i] = 200;
    SH[i] = 0;
  }
  for (int i = 0; i < 600; i++) {
    tms += 8u;
    histNow();
    geom();
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pressureK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rippleK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &jetsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gelK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !FB) return;
  prK = PFMath::ifloor((pressureK + 1.0f) * 128.0f);
  rpK = PFMath::ifloor(rippleK * 64.0f);
  jnK = PFMath::ifloor((jetsK + 1.0f) * 128.0f);
  gelI = PFMath::ifloor(gelK * 256.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  tms += ms;
  histNow();
  geom();
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

static void splat(int cx, int cy, int w, int cr, int cg, int cb, const uint8_t* kt, int nk, int rad) {
  if (w <= 0) return;
  int x0 = (cx - rad) >> 4, x1 = (cx + rad) >> 4, y0 = (cy - rad) >> 4, y1 = (cy + rad) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 16 + 8 - cy;
    const int dy2 = dy * dy;
    if (x0 < RLO[y]) RLO[y] = (int16_t)x0;
    if (x1 > RHI[y]) RHI[y] = (int16_t)x1;
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 16 + 8 - cx;
      const int i = (dx * dx + dy2) >> 4;
      if (i >= nk) continue;
      const int v = (kt[i] * w) >> 8;
      if (v == 0) continue;
      const int o = (y * FRAME_W + x) * 3;
      const int r = FB[o] + ((cr * v) >> 8), g = FB[o + 1] + ((cg * v) >> 8), b = FB[o + 2] + ((cb * v) >> 8);
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

// a small bright dot spread over the four LEDs round it
static void dot4(int cx, int cy, int v, int cr, int cg, int cb) {
  if (v <= 0) return;
  const int px = cx - 8, py = cy - 8;
  const int x0 = px >> 4, y0 = py >> 4, fx = px & 15, fy = py & 15;
  for (int k = 0; k < 4; k++) {
    const int qx = x0 + (k & 1), qy = y0 + (k >> 1);
    if (qx < 0 || qx >= FRAME_W || qy < 0 || qy >= FRAME_H) continue;
    const int wgt = (k & 1 ? fx : 16 - fx) * (k >> 1 ? fy : 16 - fy);
    const int o = (qy * FRAME_W + qx) * 3;
    if (qx < RLO[qy]) RLO[qy] = (int16_t)qx;
    if (qx > RHI[qy]) RHI[qy] = (int16_t)qx;
    const int r = FB[o] + ((cr * v * wgt) >> 16), g = FB[o + 1] + ((cg * v * wgt) >> 16), b = FB[o + 2] + ((cb * v * wgt) >> 16);
    FB[o] = (uint8_t)(r > 255 ? 255 : r);
    FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
    FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
  }
}

static void drawJet(int j) {
  const int wj = JW[j];
  if (wj <= 0) return;
  const uint32_t t = tms;
  const int gel = gelI;
  const int T = JT[j], Rq = JR[j], H4 = JH4[j], x0q = JX0[j];
  const int tb0 = (BETA[rpK >> 4] * T) >> 8;
  int uq = 0, cum = 65536, n = 0, In = 0;
  bool broke = false;
  int bx = 0, by = 0;
  while (uq < 65536 && n < MAXN) {
    const int xq = x0q + ((Rq * uq) >> 16);
    const int yq = Y0Q - ((H4 * ((uq * (65536 - uq)) >> 16)) >> 16);
    const int tau = (uq * T) >> 16;
    const uint32_t tl = t - (uint32_t)tau;
    const int hi = (int)((tl >> 5) & 127u);
    const int tb = (tb0 * (256 - ((SH[hi] * 166) >> 8))) >> 8;
    const int r = (tau * 256) / tb;
    hsvTo(hueAt(tl, gel, j), 150 + (gel >> 3), 255);
    if (r >= 256) {
      broke = true;
      bx = xq;
      by = yq;
      break;
    }
    const int A = (r * (r + 256)) >> 9;
    const int idx = (int)((((tl % 240u) * 1092u) >> 8) & 1023u);
    const int bf = 256 + ((SIN[(idx + 256) & 1023] * A) >> 14);
    cum = ((cum >> 4) * (65536 - (64 + ((A * A) >> 7)))) >> 12;
    In = (LH[hi] * (cum >> 8)) >> 8;
    const int w = ((((In * bf) >> 8) * 170 >> 8) * wj) >> 8;
    splat(xq, yq, w, CR, CG, CB, KC, 64, 32);
    if (n % 3 == 0) {
      const int wf = (((((A * In) >> 8) * bf) >> 9) * wj) >> 8;
      splat(xq, yq, wf, CR, CG, CB, KW, 200, 56);
    }
    const int dy = (H4 * (65536 - 2 * uq)) >> 16;
    uq += (DS * 65536) / isqrt(Rq * Rq + dy * dy);
    n++;
  }
  // where the stream ends: a flash where it breaks, or the splash where it lands
  hsvTo(hueAt(t - (uint32_t)(broke ? ((uq * T) >> 16) : T), gel, j), 110, 255);
  LHUE[j] = hueAt(t - (uint32_t)T, gel, j);
  if (broke) {
    splat(bx, by, ((In * 200 >> 8) * wj) >> 8, CR, CG, CB, KW, 200, 56);
    LIN[j] = (In * 150) >> 8;
  } else {
    splat(x0q + Rq, Y0Q, ((In * 230 >> 8) * wj) >> 8, CR, CG, CB, KW, 200, 56);
    LIN[j] = In;
  }
  // droplets: a parcel launched at tk is a droplet once its age passes where it breaks
  const int cumB = cum;
  const uint32_t kmax = t / (uint32_t)PD;
  uint32_t kmin = 0u;
  if (t >= (uint32_t)T) kmin = (t - (uint32_t)T) / (uint32_t)PD;
  for (uint32_t k = kmin; k <= kmax; k++) {
    const uint32_t tk = k * (uint32_t)PD + (uint32_t)(hsh(k, j, hs) % 40);
    if (tk > t) continue;
    const int age = (int)(t - tk);
    if (age >= T) continue;
    const int hi = (int)((tk >> 5) & 127u);
    const int tb = (tb0 * (256 - ((SH[hi] * 166) >> 8))) >> 8;
    if (age < tb) continue;
    const int u16 = (age * 65536) / T;
    const int ex = ((hsh(k, j + 10, hs) - 128) * (age - tb)) >> 13;
    const int ey = ((hsh(k, j + 20, hs) - 128) * (age - tb)) >> 13;
    const int xq = x0q + ((Rq * u16) >> 16) + ex;
    const int yq = Y0Q - ((H4 * ((u16 * (65536 - u16)) >> 16)) >> 16) + ey;
    const int ib = (LH[hi] * (cumB >> 8)) >> 8;
    const int di = (age - tb) >> 6;
    const int v = (((ib * 3 * EXPD[di > 63 ? 63 : di]) >> 9) * wj) >> 8;
    hsvTo(hueAt(tk, gel, j), 120, 255);
    dot4(xq, yq, v, CR, CG, CB);
    // a short tail, so a fast droplet is a streak
    const int u2 = ((age > 40 ? age - 40 : 0) * 65536) / T;
    dot4(x0q + ((Rq * u2) >> 16) + ex, Y0Q - ((H4 * ((u2 * (65536 - u2)) >> 16)) >> 16) + ey, v >> 1, CR, CG, CB);
  }
  // the nozzle
  hsvTo(hueAt(t, gel, j), 110, 255);
  splat(x0q, Y0Q, ((LH[(t >> 5) & 127u] * 180 >> 8) * wj) >> 8, CR, CG, CB, KW, 200, 56);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !FB) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < FRAME_W * FRAME_H * 3; i++) FB[i] = 0;
  for (int y = 0; y < FRAME_H; y++) {
    RLO[y] = FRAME_W;
    RHI[y] = -1;
  }
  for (int j = 0; j < NJ; j++) drawJet(j);
  // spray and bubbles
  for (int p = 0; p < NP; p++) {
    if (PL[p] <= 0) continue;
    int v;
    if (PK[p] == 0) v = PL[p] > 30 ? 150 : PL[p] * 5;
    else v = PL[p] > 40 ? 70 : PL[p] + 30;
    dot4(PX[p] >> 4, PY[p] >> 4, v, PR[p], PG[p], PB[p]);
  }
  // the pool's surface: a thin line that glints where it tilts and glows where the jets land
  for (int x = 0; x < FRAME_W; x++) {
    const int l = x == 0 ? HW[0] : HW[x - 1];
    const int r = x == FRAME_W - 1 ? HW[x] : HW[x + 1];
    SLP[x] = r - l;
  }
  hsvTo(LHUE[0], 110, 255);
  const int sr = CR, sg2 = CG, sb = CB;
  for (int x = 0; x < FRAME_W; x++) {
    int g = 36;
    for (int j = 0; j < NJ; j++) {
      if (JW[j] == 0) continue;
      const int dx = x * 16 + 8 - (JX0[j] + JR[j]);
      g += (((LIN[j] * JW[j]) >> 8) * 24) / (24 + ((dx * dx) >> 7));
    }
    const int sl = SLP[x] < 0 ? -SLP[x] : SLP[x];
    g += sl * 5;
    if (g > 255) g = 255;
    const int yq = WL * 16 + 8 + HW[x];
    const int py = yq - 8;
    const int y0 = py >> 4, fy = py & 15;
    for (int k = 0; k < 2; k++) {
      const int qy = y0 + k;
      if (qy < 0 || qy >= FRAME_H) continue;
      const int wgt = k ? fy : 16 - fy;
      const int o = (qy * FRAME_W + x) * 3;
      if (x < RLO[qy]) RLO[qy] = (int16_t)x;
      if (x > RHI[qy]) RHI[qy] = (int16_t)x;
      const int rr = FB[o] + ((sr * g * wgt) >> 12), gg = FB[o + 1] + ((sg2 * g * wgt) >> 12), bb = FB[o + 2] + ((sb * g * wgt) >> 12);
      FB[o] = (uint8_t)(rr > 255 ? 255 : rr);
      FB[o + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      FB[o + 2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
  // the pool lit from within by the light that went in with the jets, brightest under where they land
  for (int x = 0; x < FRAME_W; x++) {
    int s = 0;
    for (int j = 0; j < NJ; j++) {
      if (JW[j] == 0) continue;
      const int dx = x * 16 + 8 - (JX0[j] + JR[j]);
      s += (((LIN[j] * JW[j]) >> 8) * 1024) / (1024 + ((dx * dx) >> 4));
    }
    PGX[x] = s > 255 ? 255 : s;
  }
  const uint32_t tq = tms >> 2;
  // the teal of the water gives way to the lamp's own colour as Tint rises
  const int gq = ((gelI * gelI) >> 8) > 256 ? 256 : ((gelI * gelI) >> 8);
  const int wr = ((((sr * 64) >> 8) + 20) * (256 - gq) + ((sr * 230) >> 8) * gq) >> 8;
  const int wg = ((((sg2 * 102) >> 8) + 80) * (256 - gq) + ((sg2 * 230) >> 8) * gq) >> 8;
  const int wb = ((((sb * 77) >> 8) + 160) * (256 - gq) + ((sb * 230) >> 8) * gq) >> 8;
  for (int y = WL + 1; y < FRAME_H; y++) {
    const int d = y - WL;
    RLO[y] = 0;
    RHI[y] = FRAME_W - 1;
    for (int x = 0; x < FRAME_W; x++) {
      const int m = 192 + (SIN[(x * 37 + y * 91 + (int)tq) & 1023] >> 8);
      const int v = (((PGX[x] * DPT[d]) >> 8) * 230 >> 8) * m >> 8;
      if (v == 0) continue;
      const int o = (y * FRAME_W + x) * 3;
      const int rr = FB[o] + ((wr * v) >> 8), gg = FB[o + 1] + ((wg * v) >> 8), bb = FB[o + 2] + ((wb * v) >> 8);
      FB[o] = (uint8_t)(rr > 255 ? 255 : rr);
      FB[o + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      FB[o + 2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
  // the arches seen again in the water, tilted and dimmed by the ripples
  for (int y = WL + 1; y < FRAME_H; y++) {
    const int d = y - WL;
    const int m = REFL[d];
    if (m == 0) continue;
    const int sy = 2 * WL - 1 - y;
    if (sy < 0) break;
    RLO[y] = 0;
    RHI[y] = FRAME_W - 1;
    for (int x = 0; x < FRAME_W; x++) {
      const int sx = x + ((SLP[x] * d) >> 7);
      if (sx < 0 || sx >= FRAME_W) continue;
      const int so = (sy * FRAME_W + sx) * 3;
      const int sr2 = FB[so], sg3 = FB[so + 1], sb2 = FB[so + 2];
      if ((sr2 | sg3 | sb2) == 0) continue;
      const int o = (y * FRAME_W + x) * 3;
      const int rr = FB[o] + ((sr2 * m * 140) >> 16), gg = FB[o + 1] + ((sg3 * m * 220) >> 16), bb = FB[o + 2] + ((sb2 * m * 255) >> 16);
      FB[o] = (uint8_t)(rr > 255 ? 255 : rr);
      FB[o + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      FB[o + 2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
  for (int y = 0; y < FRAME_H; y++) {
    int f = (y * FRAME_W + (RLO[y] < 0 ? 0 : RLO[y])) * 3;
    for (int x = RLO[y]; x <= RHI[y]; x++, f += 3) {
      int r = FB[f], g = FB[f + 1], b = FB[f + 2];
      const int m = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (m == 0) continue;
      if (m > 150) {
        int bl = (m - 150) * 3;
        bl = bl > 200 ? 200 : bl;
        r += ((255 - r) * bl) >> 9;
        g += ((255 - g) * bl) >> 9;
        b += ((255 - b) * bl) >> 9;
      }
      PFCanvas::setPixel(x, y, r, g, b);
    }
  }
  PFCanvas::present();
}
}  // namespace LightFountain
