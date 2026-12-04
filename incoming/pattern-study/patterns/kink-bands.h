// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Kink Bands
// Author:  patternflow-lab
// Lineage: Kink bands in foliated rock (Ramsay 1962 and Paterson and Weiss 1966, years from memory); the band geometry as one simple shear along each boundary, the conveyor and the drawing are original, pattern round 341
// Twin:    incoming/pattern-study/patterns/kink-bands.js (the JavaScript is the source of truth)
//
// The device's copy of Kink Bands, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic. setup() builds a
// half-angle sine and cosine (Q14, 1/8 degree steps), the same for the tilt of
// the stack, a 2048-entry layer profile (colour, layer id and the lit-edge
// flag in one 32-bit word), a glint table and the shimmer phases, 17 KB of
// statics. A band is a simple shear along its boundary, so the layer
// coordinate across and along the layers is piecewise linear in x along a row.
// draw() works out, row by row, the few columns where a band's boundary or
// hinge line crosses the row, keeps the sums that change there (layer
// coordinate, glint coordinate, the shading terms), and the LED loop is two
// additions, one profile read, one glint read and about six multiplies. A band
// that lies wholly above a row costs a compare, one wholly below it a
// constant. The first update runs 90 s of the squeeze (900 steps) in plain
// integer steps. No libm call runs after setup() and nothing is allocated.
// The clocks are 32-bit microsecond integers that wrap by themselves, and a
// start draws eight esp_random() numbers in the order the JavaScript draws
// its Math.random().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace KinkBands {
const char* NAME = "Kink Bands";
const char* const KNOB_LABELS[4] = {"Obliquity", "Foliation", "Seeding", "Rotation"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NB = 16;
constexpr int PRE_STEPS = 900;
constexpr int32_t PRE_US = 100000;
constexpr int32_t VQ = 12885;    // conveyor 3.0 LED/s: (us * VQ) >> 16 is Q16 LED
constexpr int32_t GQ = 3060;     // creep 0.7 LED/s
constexpr int32_t CQ = 24159;    // glints 5.5 LED/s
constexpr int32_t HZ0 = 39322;   // hinge thickness 2.4 LED in Q14

// knobs, opening where the Lab opens them
float obliquity = 0.0f;
float foliation = 2.0f;
float seeding = 1.0f;
float rotation = 0.06f;

int16_t HSIN[241];
int16_t HCOS[241];
int16_t WSIN[89];   // the tilt of the whole stack, Q14, index = degrees times four, up to 22
int16_t WCOS[89];
uint32_t PROF[2048];
uint8_t GL[32 * 128];
int16_t SHS[256];    // pearl shimmer: a sine over 256 steps, a phase and a rate for each of 32 layer ids
int32_t SHR[32];
uint32_t SHP0[32];
uint32_t shp[32];
const int32_t LA[3] = {92, 78, 44};

// state
bool ready = false;
uint8_t act[NB];
int32_t cx[NB], cy[NB], rth[NB], wt[NB], tOp[NB], tWd[NB], age[NB];
int8_t sg[NB];
int32_t gap = 20 * 65536, thr = -10 * 65536, k3q = 1000, lastSg = 1;
uint32_t yacc = 0, clk = 0;
int32_t gd = 0;
int32_t k1q = 0, wf = 1000, ws = 0, wc = 16384, ee = 768, th4 = 100;

// per frame, per visible band
int32_t BMX[NB], BMY[NB], BS0[NB], BW[NB], BHZ[NB], BK[NB], BKY[NB], BKMX[NB], BKYMX[NB], BDF[NB], BPF[NB];
int32_t ZM[NB * 12], ZA[NB * 12];

static inline uint32_t hash32(uint32_t n) {
  n = (n ^ (n >> 16)) * 0x7feb352du;
  n = (n ^ (n >> 15)) * 0x846ca68bu;
  return n ^ (n >> 16);
}

static inline int32_t clampq(int32_t v) { return v < 0 ? 0 : v > 65536 ? 65536 : v; }
static inline int32_t smooth(int32_t a) {
  const int32_t s = (int32_t)(((int64_t)a * a) >> 16);
  return (int32_t)(((int64_t)s * (196608 - 2 * a)) >> 16);
}

void setup() {
  for (int i = 0; i <= 88; i++) {
    const float a = ((float)i / 4.0f) * (3.14159265f / 180.0f);
    WSIN[i] = (int16_t)PFMath::ifloor(sinf(a) * 16384.0f + 0.5f);
    WCOS[i] = (int16_t)PFMath::ifloor(cosf(a) * 16384.0f + 0.5f);
  }
  for (int i = 0; i <= 240; i++) {
    const float a = ((float)i / 8.0f) * (3.14159265f / 180.0f);
    HSIN[i] = (int16_t)PFMath::ifloor(sinf(a) * 16384.0f + 0.5f);
    HCOS[i] = (int16_t)PFMath::ifloor(cosf(a) * 16384.0f + 0.5f);
  }
  static const int BASE[5][3] = {
      {182, 184, 192},  // pearl
      {204, 196, 190},  // cream
      {152, 130, 137},  // rose-grey
      {80, 82, 92},     // graphite
      {158, 168, 184},  // pale blue-grey
  };
  // the layers come from a deck of ten, each with a type and a thickness, shuffled for each ten layers
  static const int DECK[10] = {0, 0, 0, 1, 1, 2, 2, 3, 4, 4};
  static const int DTH[10] = {13, 17, 24, 14, 28, 12, 21, 13, 19, 30};
  int deck[10], dth[10];
  int pos = 0, li = 0;
  while (pos < 2048) {
    if (li % 10 == 0) {
      for (int i = 0; i < 10; i++) {
        deck[i] = DECK[i];
        dth[i] = DTH[i];
      }
      for (int i = 9; i > 0; i--) {
        const int j = (int)(hash32((uint32_t)((li / 10) * 131 + i * 17 + 9)) % (uint32_t)(i + 1));
        const int tmp = deck[i];
        deck[i] = deck[j];
        deck[j] = tmp;
        const int tt = dth[i];
        dth[i] = dth[j];
        dth[j] = tt;
      }
    }
    const uint32_t r3 = hash32((uint32_t)(li * 7 + 3));
    const int type = deck[li % 10];
    int t = dth[li % 10];
    if (pos + t > 2048) t = 2048 - pos;
    const int jit = (int)(r3 % 17u) - 8;
    for (int k = 0; k < t; k++) {
      const int gf = 266 - (((k * 256 / t) * 20) >> 8);
      int seam = 0;
      if (type != 3) seam = k == 0 ? 3 : k == 1 ? 2 : k == 2 ? 1 : 0;
      const int edge = k >= t - 2 ? 210 : 256;
      uint32_t word = 0;
      for (int c = 0; c < 3; c++) {
        int v = BASE[type][c] + jit;
        v = (((v * gf) >> 8) * edge) >> 8;
        word |= (uint32_t)(v < 0 ? 0 : v > 255 ? 255 : v) << (8 * c);
      }
      word |= (uint32_t)((seam << 5) | (li & 31)) << 24;
      PROF[pos + k] = word;
    }
    pos += t;
    li++;
  }
  for (int i = 0; i < 256; i++) SHS[i] = (int16_t)PFMath::ifloor(sinf((float)i * (6.28318531f / 256.0f)) * 16384.0f + 0.5f);
  for (int id = 0; id < 32; id++) {
    const uint32_t h = hash32((uint32_t)(id * 53 + 11));
    SHR[id] = 4295 / (4 + (int32_t)(h % 8u));
    SHP0[id] = hash32((uint32_t)(id * 77 + 3));
    shp[id] = SHP0[id];
  }
  for (int i = 0; i < 32 * 128; i++) GL[i] = 0;
  for (int id = 0; id < 32; id++)
    for (int n = 0; n < 7; n++) {
      const uint32_t h = hash32((uint32_t)(id * 131 + n * 17 + 5));
      const int s = (int)(h % 128u);
      const int len = 3 + (int)((h >> 8) % 5u);
      const int amp = 140 + (int)((h >> 16) % 116u);
      for (int i = 0; i < len; i++) {
        const int d = 2 * i - (len - 1);
        const int v = (amp * (len - (d < 0 ? -d : d))) / len;
        const int p = id * 128 + ((s + i) & 127);
        if (v > GL[p]) GL[p] = (uint8_t)v;
      }
    }
}

// a new band at a weak spot, eight draws always, in the JavaScript's order; the draws also
// fix the gap above it and the row at which the band after it will start
static void nucleate(int slot, int32_t y0) {
  const uint32_t r1 = esp_random(), r2 = esp_random(), r3 = esp_random(), r4 = esp_random();
  const uint32_t r5 = esp_random(), r6 = esp_random(), r7 = esp_random(), r8 = esp_random();
  gap = (int32_t)(((int64_t)20 * 65536 * (int32_t)(700u + r1 % 700u)) / k3q);
  thr = (-22 + (int32_t)(r8 % 30u)) * 65536;
  const int32_t kb = k1q * 1700 > 1000000 ? 1000 : (k1q * 1700) / 1000;
  const int32_t pplus = ((lastSg > 0 ? 200 : 800) * (1000 - kb)) / 1000 + kb;
  act[slot] = 1;
  cx[slot] = (int32_t)(r2 % 64u);
  cy[slot] = y0;
  sg[slot] = (int32_t)(r3 % 1000u) < pplus ? 1 : -1;
  lastSg = sg[slot];
  rth[slot] = 158 + (int32_t)(((r4 >> 24) * 98u) >> 8);
  wt[slot] = 160 + (int32_t)(((r5 >> 24) * 192u) >> 8);
  tOp[slot] = 2500000 + (int32_t)(r6 >> 24) * 17000;
  tWd[slot] = 6000000 + (int32_t)(r7 >> 24) * 40000;
  age[slot] = 0;
}

static void step(int32_t us) {
  const int32_t dy = (int32_t)(((int64_t)us * VQ) >> 16);
  yacc += (uint32_t)dy;
  gd = (int32_t)((uint32_t)gd + (uint32_t)(((int64_t)us * GQ) >> 16));
  clk += (uint32_t)(((int64_t)us * CQ) >> 16);
  for (int i = 0; i < NB; i++)
    if (act[i]) {
      cy[i] += dy;
      age[i] += us;
      if ((cy[i] >> 16) > 182) act[i] = 0;
    }
  for (int i = 0; i < 32; i++) shp[i] += (uint32_t)(us * SHR[i]);
  // the next band starts one gap above the top one, when that gap has come down to its start row
  int slot = -1;
  int32_t top = 2147483647;
  for (int i = 0; i < NB; i++) {
    if (act[i]) top = cy[i] < top ? cy[i] : top;
    else if (slot < 0) slot = i;
  }
  if (slot >= 0) {
    const int32_t yn = top == 2147483647 ? thr : top - gap;
    if (yn >= thr) nucleate(slot, yn);
  }
}

// derive what the knobs mean, and on the first call run the squeeze up to now
static void prepare() {
  const float k1 = obliquity < 0.0f ? 0.0f : obliquity > 1.0f ? 1.0f : obliquity;
  const float k2 = foliation < 1.0f ? 1.0f : foliation > 5.0f ? 5.0f : foliation;
  const float k3 = seeding < 1.0f ? 1.0f : seeding > 2.4f ? 2.4f : seeding;
  const float k4 = rotation < 0.0f ? 0.0f : rotation > 1.0f ? 1.0f : rotation;
  k1q = (int32_t)PFMath::ifloor(k1 * 1000.0f + 0.5f);
  const int32_t k2q = (int32_t)PFMath::ifloor(k2 * 1000.0f + 0.5f);
  k3q = (int32_t)PFMath::ifloor(k3 * 1000.0f + 0.5f);
  const int32_t k4q = (int32_t)PFMath::ifloor(k4 * 1000.0f + 0.5f);
  ee = ((1900 + k2q) * 256 + 500) / 1000;
  th4 = 130 + (110 * k4q + 500) / 1000;
  wf = ((800 + (800 * k4q) / 1000) * (1000 - (450 * k1q) / 1000)) / 1000;
  const int32_t w4 = (88 * k1q) / 1000;
  ws = WSIN[w4];
  wc = WCOS[w4];
  if (!ready) {
    ready = true;
    for (int i = 0; i < PRE_STEPS; i++) step(PRE_US);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &obliquity, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &foliation, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &seeding, 1.0f, 2.4f, 1.4f / 48.0f);
  PFParams::apply(input, 3, &rotation, 0.0f, 1.0f, 1.0f / 48.0f);
  prepare();
  step((int32_t)(dt * 1000000.0f + 0.5f));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) prepare();

  // each band this frame
  const int32_t minor = k1q >= 600 ? 0 : (int32_t)(((int64_t)(600 - k1q) * 65536) / 600);
  int nb = 0;
  for (int b = 0; b < NB; b++) {
    if (!act[b]) continue;
    const int32_t o = smooth(clampq((int32_t)(((int64_t)age[b] * 65536) / tOp[b])));
    const int32_t gw = smooth(clampq((int32_t)(((int64_t)age[b] * 65536) / tWd[b])));
    const int32_t amp = sg[b] > 0 ? 65536 : minor;
    int32_t hi = (int32_t)((((int64_t)((th4 * rth[b]) >> 8)) * o) >> 16);
    hi = (int32_t)(((int64_t)hi * amp) >> 16);
    if (hi < 1) continue;
    const int32_t sh = HSIN[hi], ch = HCOS[hi], sgn = sg[b];
    const int32_t mx0 = sgn * sh, my0 = ch;
    const int32_t kap = 2 * mx0;
    // the band's normal turned with the stack
    const int32_t mx = (wc * mx0 + ws * my0) >> 14, my = (wc * my0 - ws * mx0) >> 14;
    const int32_t ky = (2 * sh * sh) / ch;
    const int32_t wq4 = 64 + (int32_t)(((int64_t)(wt[b] * wf / 1000 - 64) * gw) >> 16);
    const int32_t Wd = wq4 * 1024;
    const int32_t hz = HZ0 * 3 > Wd ? Wd / 3 : HZ0;
    const int n = nb++;
    BMX[n] = mx;
    BMY[n] = my;
    BS0[n] = mx * cx[b] + (int32_t)(((int64_t)my * cy[b]) >> 16) - (Wd >> 1);
    BW[n] = Wd;
    BHZ[n] = hz;
    BK[n] = kap;
    BKY[n] = ky;
    BKMX[n] = (kap * mx) >> 12;
    BKYMX[n] = (ky * mx) >> 12;
    BDF[n] = (int32_t)(((int64_t)kap * Wd) >> 12);
    BPF[n] = (int32_t)(((int64_t)ky * Wd) >> 12);
    // shading: tilt of the layers, and the hinge lines scaled by how far the band has opened
    const int32_t sth = sgn * ((2 * sh * ch) >> 14);
    const int32_t cm1 = -((2 * sh * sh) >> 14);
    const int32_t dsin0 = (ws * cm1 + wc * sth) >> 14;
    const int32_t dsin = dsin0 > 0 ? (dsin0 * 10) >> 4 : dsin0;
    int32_t hs = hi * 683;
    hs = hs > 65536 ? 65536 : hs;
    hs = (int32_t)(((int64_t)hs * o) >> 16);
    hs = (int32_t)(((int64_t)hs * (Wd >= 131072 ? 65536 : (int32_t)(((int64_t)Wd * 65536) / 131072))) >> 16);
    for (int c = 0; c < 3; c++) {
      const int32_t tilt = (dsin * LA[c]) >> 14;
      const int32_t dark = ((c == 0 ? -90 : c == 1 ? -80 : -62) * hs) >> 16;
      const int32_t bright = ((c == 0 ? 72 : c == 1 ? 64 : 52) * hs) >> 16;
      const int32_t darkA = ((c == 0 ? 0 : c == 1 ? 2 : 6) * hs) >> 16;
      const int32_t brightA = ((c == 0 ? 14 : c == 1 ? 12 : 8) * hs) >> 16;
      const int32_t h1 = sgn > 0 ? dark : bright, h3 = sgn > 0 ? bright : dark;
      const int32_t a1 = sgn > 0 ? darkA : brightA, a3 = sgn > 0 ? brightA : darkA;
      ZM[n * 12 + 4 + c] = tilt + h1;
      ZM[n * 12 + 8 + c] = tilt;
      ZM[n * 12 + c] = tilt + h3;
      ZA[n * 12 + 4 + c] = a1;
      ZA[n * 12 + 8 + c] = 0;
      ZA[n * 12 + c] = a3;
    }
  }

  int32_t AN[NB], AU[NB], ZN[NB], CT[NB], CS[NB], CP[NB], CSP[NB];
  int32_t ECOL[72], EK[72], ED[72];
  int32_t TJ[4];
  int32_t msum[3], asum[3];
  const int32_t eeq = ee;
  int32_t SHM[32];
  for (int i = 0; i < 32; i++) SHM[i] = 256 + ((44 * (int32_t)SHS[shp[i] >> 24]) >> 14);
  const int32_t ws4 = ws * 4, wc4 = wc * 4;
  const int32_t bm0 = (ws * LA[0]) >> 15, bm1 = (ws * LA[1]) >> 15, bm2 = (ws * LA[2]) >> 15;
  const int64_t ysin = ((int64_t)yacc * ws) >> 14, ycos = ((int64_t)yacc * wc) >> 14;

  for (int y = 0; y < FRAME_H; y++) {
    int32_t phi0 = 0, psi0 = 0;
    int na = 0;
    for (int n = 0; n < nb; n++) {
      const int32_t ua = BMY[n] * y - BS0[n];
      const int32_t ub = ua + BMX[n] * 63;
      const int32_t lo = ua < ub ? ua : ub, hi = ua < ub ? ub : ua;
      if (hi <= 0) continue;
      if (lo >= BW[n]) {
        phi0 -= BDF[n];
        psi0 += BPF[n];
        continue;
      }
      AN[na] = n;
      AU[na] = ua;
      na++;
    }
    // running sums at column 0
    int32_t A = 0, B = 0, SL = 0, SP = 0;
    msum[0] = 256 + bm0;
    msum[1] = 256 + bm1;
    msum[2] = 256 + bm2;
    asum[0] = asum[1] = asum[2] = 0;
    int ne = 0;
    for (int k = 0; k < na; k++) {
      const int n = AN[k];
      const int32_t ua = AU[k], mx = BMX[n], Wd = BW[n], hz = BHZ[n];
      TJ[0] = 0;
      TJ[1] = hz;
      TJ[2] = Wd - hz;
      TJ[3] = Wd;
      int z = 0;
      for (int j = 0; j < 4; j++)
        if (ua >= TJ[j]) z++;
      ZN[k] = z;
      for (int j = 0; j < 4; j++) {
        const int32_t t = TJ[j];
        int32_t c = 0, d = 0;
        if (mx > 0) {
          if (ua < t) {
            c = (t - ua + mx - 1) / mx;
            d = 1;
          }
        } else if (mx < 0 && ua >= t) {
          c = (ua - t) / (-mx) + 1;
          d = -1;
        }
        if (d != 0 && c <= 63) {
          int p = ne++;
          while (p > 0 && ECOL[p - 1] > c) {
            ECOL[p] = ECOL[p - 1];
            EK[p] = EK[p - 1];
            ED[p] = ED[p - 1];
            p--;
          }
          ECOL[p] = c;
          EK[p] = k;
          ED[p] = d;
        }
      }
      const int32_t cu = ua < 0 ? 0 : ua > Wd ? Wd : ua;
      const int32_t D = (int32_t)(((int64_t)BK[n] * cu) >> 12), Pd = (int32_t)(((int64_t)BKY[n] * cu) >> 12);
      const bool inside = z >= 1 && z <= 3;
      CS[k] = inside ? BKMX[n] : 0;
      CSP[k] = inside ? BKYMX[n] : 0;
      CT[k] = D;
      CP[k] = Pd;
      A += D;
      B += Pd;
      SL += CS[k];
      SP += CSP[k];
      if (inside) {
        const int o = n * 12 + (z == 3 ? 0 : z == 1 ? 4 : 8);
        for (int c = 0; c < 3; c++) {
          msum[c] += ZM[o + c];
          asum[c] += ZA[o + c];
        }
      }
    }
    int cur = 0, e = 0;
    for (;;) {
      const int nextc = e < ne ? ECOL[e] : 64;
      if (nextc > cur) {
        // emit columns cur .. nextc - 1
        const int32_t phi = cur * wc4 - y * ws4 + phi0 - A - SL * cur;
        const int32_t psi = cur * ws4 + y * wc4 + psi0 + B + SP * cur;
        const int32_t dphi = wc4 - SL;
        uint32_t T = (uint32_t)(int32_t)((((int64_t)phi - gd + ysin) * eeq) >> 8);
        const uint32_t dT = (uint32_t)(int32_t)(((int64_t)dphi * eeq) >> 8);
        uint32_t S = (uint32_t)psi - (uint32_t)ycos + clk;
        const uint32_t dS = (uint32_t)(ws4 + SP);
        const int32_t mR = msum[0] < 0 ? 0 : msum[0] > 292 ? 292 : msum[0], mG = msum[1] < 0 ? 0 : msum[1] > 288 ? 288 : msum[1], mB = msum[2] < 0 ? 0 : msum[2] > 278 ? 278 : msum[2];
        const int32_t aR = asum[0], aG = asum[1], aB = asum[2];
        for (int x = cur; x < nextc; x++) {
          const uint32_t w = PROF[(T >> 16) & 2047];
          const uint32_t f = w >> 24;
          const int32_t boost = ((int32_t)GL[((f & 31) << 7) | ((S >> 16) & 127)] * (int32_t)(f >> 5) * 100) >> 10;
          const int32_t m = SHM[f & 31];
          const int32_t r = (((((int32_t)(w & 255) * mR) >> 8) * m) >> 8) + aR + boost;
          const int32_t g = (((((int32_t)((w >> 8) & 255) * mG) >> 8) * m) >> 8) + aG + boost;
          const int32_t b = (((((int32_t)((w >> 16) & 255) * mB) >> 8) * m) >> 8) + aB + boost;
          PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
          T += dT;
          S += dS;
        }
      }
      if (e >= ne) break;
      cur = nextc;
      while (e < ne && ECOL[e] == cur) {
        const int k = EK[e], n = AN[k], dz = ED[e];
        const int z0 = ZN[k], z1 = z0 + dz;
        ZN[k] = z1;
        if (z0 >= 1 && z0 <= 3) {
          const int o = n * 12 + (z0 == 3 ? 0 : z0 == 1 ? 4 : 8);
          for (int c = 0; c < 3; c++) {
            msum[c] -= ZM[o + c];
            asum[c] -= ZA[o + c];
          }
        }
        if (z1 >= 1 && z1 <= 3) {
          const int o = n * 12 + (z1 == 3 ? 0 : z1 == 1 ? 4 : 8);
          for (int c = 0; c < 3; c++) {
            msum[c] += ZM[o + c];
            asum[c] += ZA[o + c];
          }
        }
        const int32_t u = AU[k] + BMX[n] * cur;
        const int32_t cu = u < 0 ? 0 : u > BW[n] ? BW[n] : u;
        const bool ins = z1 >= 1 && z1 <= 3;
        const int32_t s1 = ins ? BKMX[n] : 0, s2 = ins ? BKYMX[n] : 0;
        const int32_t ct = (int32_t)(((int64_t)BK[n] * cu) >> 12) - s1 * cur;
        const int32_t cp = (int32_t)(((int64_t)BKY[n] * cu) >> 12) - s2 * cur;
        A += ct - CT[k];
        B += cp - CP[k];
        SL += s1 - CS[k];
        SP += s2 - CSP[k];
        CT[k] = ct;
        CP[k] = cp;
        CS[k] = s1;
        CSP[k] = s2;
        e++;
      }
    }
  }
  PFCanvas::present();
}
}  // namespace KinkBands
