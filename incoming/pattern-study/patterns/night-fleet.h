// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Night Fleet
// Author:  patternflow-lab
// Lineage: drone light shows, a fleet of small lit quadcopters flying choreographed figures in the night sky (since the 2010s, year from memory); the flight model, the figures and the drawing original, pattern round 343
// Twin:    incoming/pattern-study/patterns/night-fleet.js (the JavaScript is the source of truth)
//
// The device's copy of Night Fleet, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic on tables setup()
// builds: a 1024-step sine, an easing, the drone and trail kernels at quarter
// LED offsets and the superformula curves cut into equal arc lengths. A drone
// costs one turn and one 3 by 3 matrix on its figure point (nine multiplies),
// an eased lerp and a bowed arc, then a 5 by 5 splat of byte adds at a quarter
// LED; with the Streak up each of its trail samples costs a 3 by 3 splat more.
// The sky is a 128-row colour table and the frame is one pass over the 8192
// LEDs that adds it to a byte buffer. No libm call runs after setup(), nothing
// is allocated after setup() (the 24 KB frame buffer, the 16 KB of trail
// samples and the 8 KB of flower curves come from PFMem) and the statics come
// to about 22 KB. Every clock is a 32-bit integer in microseconds, and every
// drone's own luck is a hash of its number and a seed drawn once per flight.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NightFleet {
const char* NAME = "Night Fleet";
const char* const KNOB_LABELS[4] = {"Figure", "Fleet", "Relay", "Streak"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NMAX = 200;
constexpr int HIST = 20;
constexpr int LMAX = 18;
constexpr int NEAR = 3;
constexpr int32_t SAMPLE_US = 45000;
constexpr int32_t HOVER_MIN = 3100000;
constexpr int32_t HOVER_SPAN = 3300000;

// knobs, opening where the Lab opens them
float figureK = 1.0f;
float fleetK = 2.0f;
float relayK = 0.0f;
float streakK = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
int16_t EASE[257];   // smoothstep, Q8
int16_t BUMP[257];   // sin(pi e), Q8
int16_t TRAIL_AT[LMAX + 1];
uint8_t BK[16 * 25];  // the drone's blob, 5 by 5 at 16 quarter-LED offsets
uint8_t TK[16 * 9];   // the trail's blob, 3 by 3
uint8_t BG[H * 3];
int16_t* SFX = nullptr;  // the flower curves, 8 of 256 steps of equal arc length, Q12
int16_t* SFY = nullptr;
uint8_t* acc = nullptr;  // the frame as it is added up
int16_t* hxs = nullptr;  // trail samples, HIST by NMAX
int16_t* hys = nullptr;

static const int SFM[8] = {5, 6, 8, 7, 5, 9, 6, 7};
static const float SFN1[8] = {0.7f, 0.7f, 0.7f, 0.4f, 0.5f, 0.7f, 0.4f, 2.0f};
static const float SFN2[8] = {3.0f, 3.0f, 3.0f, 1.5f, 1.2f, 3.0f, 1.5f, 4.0f};
static const int MOOD[36] = {
    255, 205, 140, 255, 238, 205,  // warm white
    255, 168, 52,  255, 226, 132,  // gold
    255, 98,  142, 255, 178, 204,  // rose
    112, 184, 255, 222, 246, 255,  // ice
    152, 112, 255, 216, 188, 255,  // lilac
    72,  228, 170, 192, 255, 226,  // mint
};

// the fleet, one entry a drone
int16_t slot[NMAX];
int32_t fl[NMAX];
int32_t dur[NMAX];
int8_t arc[NMAX];
uint8_t fail[NMAX];
int32_t sX[NMAX], sY[NMAX];
int16_t sL[NMAX];
uint8_t sR[NMAX], sG[NMAX], sB[NMAX];
int32_t dX[NMAX], dY[NMAX];
int16_t dL[NMAX];
uint8_t dR[NMAX], dG[NMAX], dB[NMAX];
uint16_t hx[NMAX], hy[NMAX];
// the figure's points
int16_t PX[NMAX], PY[NMAX], PZ[NMAX];
int8_t PG[NMAX];
uint16_t PW[NMAX];
uint8_t PC[NMAX];
int pal[6];
int32_t M[9];
// scratch for the pairing
int32_t kP[NMAX], kD[NMAX];
int16_t ordP[NMAX], ordD[NMAX], airL[NMAX], gndL[NMAX], selL[NMAX], mvL[NMAX], newSlot[NMAX];
int32_t wt[16], ct[16], remA[16];
int32_t cnt256[256];
int16_t tmpS[NMAX];

bool ready = false, legOn = false, firstLeg = true;
int kind = 0, nFig = 0, nFleet = 96, mood = 5;
int32_t hover = 0, evt = 0;
uint32_t legSeed = 0;
int knobFig = 0, knobN = 0, seenFig = 0, seenN = 0;
int32_t pend = 0;
int relay = 0, trailL = 0;
int cx = 8192, cy = 16384, breath = 256, twNow = 0, wNow = 0, waveAmp = 0;
int y0 = 0, yAmp = 0, yK = 0, t0 = 0, tAmp = 0, tK = 0, r0 = 0, rRate = 0;
int yRate = 0, twMode = 0, twRate = 0, twAmp = 0, twK = 0, wK = 0, bA = 0, bK = 0;
uint32_t yPh = 0, yOs = 0, tOs = 0, rPh = 0, twOs = 0, wPh = 0, bPh = 0, swX = 0, swY = 0;
int32_t twLin = 0;
int32_t tickAcc = 0;
int hp = 0;

int pX = 0, pY = 0, pL = 0;

inline uint32_t rnd32() { return esp_random(); }
inline int rr(int lo, int hi) { return lo + (int)((esp_random() >> 8) % (uint32_t)(hi - lo + 1)); }
inline int sgn31() { return (esp_random() >> 31) ? -1 : 1; }
inline int cosq(int a) { return SIN[(a + 256) & 1023]; }
inline int sinq(int a) { return SIN[a & 1023]; }
inline int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

inline int isqrt(int v) {
  int r = 0;
  int b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// the angle of (dx, dy) in 1024 steps a turn, by the share of the L1 norm
inline int pang(int dx, int dy) {
  const int ax = dx < 0 ? -dx : dx;
  const int ay = dy < 0 ? -dy : dy;
  const int s = ax + ay;
  if (s == 0) return 0;
  const int p = (ay * 256) / s;
  if (dy >= 0) return dx >= 0 ? p : 512 - p;
  return dx < 0 ? 512 + p : (1024 - p) & 1023;
}

inline uint32_t mix(uint32_t x) {
  x = (x ^ (x >> 16)) * 0x7feb352du;
  x = (x ^ (x >> 15)) * 0x846ca68bu;
  return x ^ (x >> 16);
}

// the drone: weight 0..255 by the distance in 1/32 LED, a 2 by 2 core at full and a halo out to 2.4 LED
inline int blobW(int d2) {
  const int dq = isqrt(d2 * 16);
  if (dq <= 22) return 255;
  if (dq <= 42) return 255 - (((dq - 22) * 115) / 20);
  if (dq < 77) {
    const int t = 77 - dq;
    return (140 * t * t) / 1225;
  }
  return 0;
}
inline int trailW(int d2) {
  const int dq = isqrt(d2 * 16);
  if (dq >= 48) return 0;
  const int t = 48 - dq;
  return (255 * t * t) / 2304;
}

// the indices 0..n-1 in ascending order of a 16-bit key, equal keys in index order
inline void sortIdx(const int32_t* keys, int n, int16_t* out) {
  for (int b = 0; b < 256; b++) cnt256[b] = 0;
  for (int i = 0; i < n; i++) cnt256[keys[i] & 255]++;
  int s = 0;
  for (int b = 0; b < 256; b++) {
    const int c = cnt256[b];
    cnt256[b] = s;
    s += c;
  }
  for (int i = 0; i < n; i++) tmpS[cnt256[keys[i] & 255]++] = (int16_t)i;
  for (int b = 0; b < 256; b++) cnt256[b] = 0;
  for (int i = 0; i < n; i++) cnt256[(keys[i] >> 8) & 255]++;
  s = 0;
  for (int b = 0; b < 256; b++) {
    const int c = cnt256[b];
    cnt256[b] = s;
    s += c;
  }
  for (int j = 0; j < n; j++) {
    const int i = tmpS[j];
    out[cnt256[(keys[i] >> 8) & 255]++] = (int16_t)i;
  }
}

// n shared out among k weights, the largest remainders taking the extras
inline void apportion(const int32_t* w, int k, int n, int32_t* out) {
  int tot = 0;
  for (int j = 0; j < k; j++) tot += w[j];
  int got = 0;
  for (int j = 0; j < k; j++) {
    const int raw = n * w[j];
    out[j] = raw / tot;
    remA[j] = raw - out[j] * tot;
    got += out[j];
  }
  while (got < n) {
    int best = 0;
    for (int j = 1; j < k; j++)
      if (remA[j] > remA[best]) best = j;
    out[best]++;
    remA[best] = -1;
    got++;
  }
}

// a superformula radius at step i of 1024, for shape s
inline float sfRadius(int s, int i) {
  const float th = (float)i * (TWO_PI / 1024.0f);
  const float a = fabsf(cosf((float)SFM[s] * th / 4.0f));
  const float b = fabsf(sinf((float)SFM[s] * th / 4.0f));
  return powf(powf(a, SFN2[s]) + powf(b, SFN2[s]), -1.0f / SFN1[s]);
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i <= 256; i++) {
    EASE[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
    BUMP[i] = (int16_t)(SIN[(i * 2) & 1023] >> 6);
  }
  TRAIL_AT[0] = 0;
  for (int l = 1; l <= LMAX; l++) TRAIL_AT[l] = (int16_t)(((2 * l - 1) * (2 * l - 1) * 1024) / 1296);
  for (int sy = 0; sy < 4; sy++)
    for (int sx = 0; sx < 4; sx++) {
      for (int dy = -2; dy <= 2; dy++)
        for (int dx = -2; dx <= 2; dx++) {
          const int ex = 8 * dx + 3 - 2 * sx;
          const int ey = 8 * dy + 3 - 2 * sy;
          BK[(sy * 4 + sx) * 25 + (dy + 2) * 5 + dx + 2] = (uint8_t)blobW(ex * ex + ey * ey);
          if (dx >= -1 && dx <= 1 && dy >= -1 && dy <= 1)
            TK[(sy * 4 + sx) * 9 + (dy + 1) * 3 + dx + 1] = (uint8_t)trailW(ex * ex + ey * ey);
        }
    }
  for (int y = 0; y < H; y++) {
    int r, g, b;
    if (y >= 118) {
      r = 2; g = 2; b = 7;
    } else if (y < 72) {
      r = 2 + ((4 * y) / 72); g = 3 + ((6 * y) / 72); b = 11 + ((15 * y) / 72);
    } else {
      const int u = y - 72;
      r = 6 + ((13 * u) / 45); g = 9 + ((9 * u) / 45); b = 26 + ((22 * u) / 45);
    }
    BG[y * 3] = (uint8_t)r; BG[y * 3 + 1] = (uint8_t)g; BG[y * 3 + 2] = (uint8_t)b;
  }
  SFX = (int16_t*)PFMem::alloc(8 * 256 * sizeof(int16_t));
  SFY = (int16_t*)PFMem::alloc(8 * 256 * sizeof(int16_t));
  acc = (uint8_t*)PFMem::alloc(W * H * 3);
  hxs = (int16_t*)PFMem::alloc(HIST * NMAX * sizeof(int16_t));
  hys = (int16_t*)PFMem::alloc(HIST * NMAX * sizeof(int16_t));
  if (!SFX || !SFY || !acc || !hxs || !hys) return;
  memset(hxs, 0, HIST * NMAX * sizeof(int16_t));
  memset(hys, 0, HIST * NMAX * sizeof(int16_t));
  // the flower curves: 1024 steps of the superformula, cut into 256 steps of equal arc length,
  // worked out in the frame buffer, which holds nothing yet
  int16_t* rx = (int16_t*)acc;
  int16_t* ry = rx + 1024;
  int32_t* cum = (int32_t*)(acc + 4096);
  for (int s = 0; s < 8; s++) {
    float rmax = 0.0f;
    for (int i = 0; i < 1024; i++) {
      const float r = sfRadius(s, i);
      if (r > rmax) rmax = r;
    }
    for (int i = 0; i < 1024; i++) {
      const float r = (sfRadius(s, i) * 4096.0f) / rmax;
      rx[i] = (int16_t)PFMath::ifloor((r * (float)SIN[(i + 256) & 1023]) / 16384.0f + 0.5f);
      ry[i] = (int16_t)PFMath::ifloor((r * (float)SIN[i]) / 16384.0f + 0.5f);
    }
    cum[0] = 0;
    for (int i = 0; i < 1024; i++) {
      const int j = (i + 1) & 1023;
      const int dxx = rx[j] - rx[i], dyy = ry[j] - ry[i];
      cum[i + 1] = cum[i] + (dxx < 0 ? -dxx : dxx) + (dyy < 0 ? -dyy : dyy);
    }
    const int tot = cum[1024];
    int i = 0;
    for (int q = 0; q < 256; q++) {
      const int target = (tot * q) / 256;
      while (i < 1023 && cum[i + 1] <= target) i++;
      SFX[s * 256 + q] = rx[i];
      SFY[s * 256 + q] = ry[i];
    }
  }
  memset(acc, 0, W * H * 3);
}

inline void motionReset() {
  y0 = 0; yRate = 0; yAmp = 0; yK = 0;
  t0 = 0; tAmp = 0; tK = 0;
  r0 = 0; rRate = 0;
  twMode = 0; twRate = 0; twAmp = 0; twK = 0; twLin = 0;
  waveAmp = 0; wK = 0;
  bA = 12; bK = 600;
}

inline void put(int k, int x, int y, int z, int g, int w, int c) {
  PX[k] = (int16_t)x; PY[k] = (int16_t)y; PZ[k] = (int16_t)z; PG[k] = (int8_t)g; PW[k] = (uint16_t)w; PC[k] = (uint8_t)c;
}

// 1: a sphere of latitude and longitude dots
void genOrb(int m) {
  const int R = 1560;
  int L = isqrt((m * 785) / 1000);
  L = L < 3 ? 3 : L > 12 ? 12 : L;
  for (int j = 0; j < L; j++) wt[j] = 200 + cosq(((2 * j + 1) * 256) / L - 256);
  apportion(wt, L, m, ct);
  const int a0 = (int)(rnd32() >> 22);
  int k = 0;
  for (int j = 0; j < L; j++) {
    const int phi = ((2 * j + 1) * 256) / L - 256;
    const int y = (R * sinq(phi)) >> 14;
    const int r = (R * cosq(phi)) >> 14;
    const int mj = ct[j];
    const int g = ((2 * j + 1 - L) * 110) / L;
    const int c = (j * 255) / (L - 1);
    for (int t = 0; t < mj; t++) {
      const int a = (a0 + ((j & 1) ? (512 / mj) : 0) + ((t * 1024) / mj)) & 1023;
      put(k++, (r * cosq(a)) >> 14, y, (r * sinq(a)) >> 14, g, 0, c);
    }
  }
  int sg = sgn31();
  yRate = sg * rr(170, 300);
  t0 = rr(-100, 100);
  tAmp = rr(12, 36);
  tK = rr(250, 450);
  r0 = rr(0, 1023);
  twMode = 1;
  sg = sgn31();
  twRate = sg * rr(2, 4);
  cy = 16384 + rr(-16, 16) * 256;
}

// 2: concentric rings, turning against each other, flat or stacked into a cone
void genRings(int m) {
  const int cap = m < 40 ? 2 : m < 85 ? 3 : m < 141 ? 4 : 5;
  const int R = cap - (rr(0, 2) == 0 && cap > 2 ? 1 : 0);
  const int dy = rr(-3, 3) * 64;
  const int a0 = (int)(rnd32() >> 22);
  const int sg = sgn31();
  for (int j = 0; j < R; j++) wt[j] = 384 + ((1344 * j) / (R - 1));
  apportion(wt, R, m, ct);
  int k = 0;
  for (int j = 0; j < R; j++) {
    const uint32_t h = mix(legSeed + (uint32_t)(j * 77));
    const int r = wt[j] + ((int)(h & 63) - 32);
    const int y = ((2 * j - (R - 1)) * dy) >> 1;
    const int mj = ct[j];
    int g = (((j & 1) ? 1 : -1) * sg * (50 + 16 * j));
    g = g > 127 ? 127 : g < -127 ? -127 : g;
    const int c = (j * 255) / (R - 1);
    const int ao = (int)((h >> 8) & 1023);
    for (int t = 0; t < mj; t++) {
      const int a = (a0 + ao + ((t * 1024) / mj)) & 1023;
      put(k++, (r * cosq(a)) >> 14, y, (r * sinq(a)) >> 14, g, 0, c);
    }
  }
  t0 = rr(165, 235);
  tAmp = rr(14, 34);
  tK = rr(250, 450);
  r0 = rr(0, 1023);
  yAmp = rr(50, 110);
  yK = rr(300, 520);
  twMode = 1;
  const int sg2 = sgn31();
  twRate = sg2 * rr(2, 4);
  cy = 16384 + rr(-16, 16) * 256;
}

// 3: a helix, double helix or triple helix standing upright, its pitch breathing
void genHelix(int m) {
  const int pick = rr(0, 9);
  const int S = pick < 2 ? 1 : pick < 7 ? 2 : 3;
  const int r0h = rr(11, 17) * 64;
  const int taper = rr(-100, 100);
  const int turns = rr(190, 330);
  const int a0 = (int)(rnd32() >> 22);
  const int H0 = 2900;
  for (int s = 0; s < S; s++) wt[s] = 1000;
  apportion(wt, S, m, ct);
  int k = 0;
  for (int s = 0; s < S; s++) {
    const int ms = ct[s];
    for (int t = 0; t < ms; t++) {
      const int u = ((2 * t + 1) * 256) / (2 * ms);
      const int y = -H0 + (((2 * H0) * u) >> 8);
      const int r = r0h + ((r0h * taper * (u - 128)) >> 15);
      const int a = (a0 + ((s * 1024) / S) + ((u * turns) / 25)) & 1023;
      const int c = S == 1 ? u : ((s * 255) / (S - 1));
      put(k++, (r * cosq(a)) >> 14, y, (r * sinq(a)) >> 14, (y * 127) / H0, 0, c);
    }
  }
  const int sg = sgn31();
  yRate = sg * rr(150, 280);
  t0 = rr(-40, 40);
  tAmp = rr(16, 40);
  tK = rr(250, 450);
  r0 = rr(-50, 50);
  twMode = 2;
  twAmp = rr(70, 150);
  twK = rr(360, 640);
  cy = 16384;
}

// 4: a superformula flower of one to three layers, the layers turning against each other
void genBloom(int m) {
  int Ly = rr(1, 3);
  if (m < 30) Ly = 1;
  else if (m < 60 && Ly > 2) Ly = 2;
  const int shape = rr(0, 7);
  const int petals = SFM[shape];
  static const int SC[3] = {256, 160, 88};
  for (int l = 0; l < Ly; l++) wt[l] = SC[l];
  apportion(wt, Ly, m, ct);
  const int ph = rr(0, 255);
  const int sg = sgn31();
  int k = 0;
  for (int l = 0; l < Ly; l++) {
    const int ml = ct[l];
    const int R = (1700 * SC[l]) >> 8;
    const int rot = (l * 512) / petals;
    const int y = (l - ((Ly - 1) >> 1)) * 130;
    const int g = Ly == 1 ? 0 : (l == 0 ? 0 : ((l & 1) ? 1 : -1) * sg * 70);
    const int c = (l * 255) / (Ly > 1 ? Ly - 1 : 1);
    for (int t = 0; t < ml; t++) {
      const int q = (ph + ((t * 256) / ml)) & 255;
      const int fx = (SFX[shape * 256 + q] * R) >> 12;
      const int fy = (SFY[shape * 256 + q] * R) >> 12;
      const int cs = cosq(rot), sn = sinq(rot);
      put(k++, (fx * cs - fy * sn) >> 14, y, (fx * sn + fy * cs) >> 14, g, 0, c);
    }
  }
  t0 = rr(235, 256);
  tAmp = rr(20, 40);
  tK = rr(250, 450);
  r0 = rr(0, 1023);
  yAmp = rr(30, 70);
  yK = rr(300, 520);
  twMode = 1;
  const int sg2 = sgn31();
  twRate = sg2 * rr(2, 4);
  cy = 16384 + rr(-12, 12) * 256;
}

// 5: strands of a wave ribbon, the wave running along it
void genRibbon(int m) {
  const int R = rr(3, 5);
  const int sp = rr(8, 11) * 64;
  const int zs = rr(-3, 3) * 64;
  const int cyc = rr(120, 220);
  const int rowPh = rr(40, 150);
  for (int j = 0; j < R; j++) wt[j] = 1000;
  apportion(wt, R, m, ct);
  const int X = 1700;
  int k = 0;
  for (int j = 0; j < R; j++) {
    const int mj = ct[j];
    const int y = ((2 * j - (R - 1)) * sp) >> 1;
    const int z = ((2 * j - (R - 1)) * zs) >> 1;
    const int c = (j * 255) / (R - 1);
    for (int t = 0; t < mj; t++) {
      const int x = -X + (((2 * t + 1) * X) / mj);
      const int w = (((2 * t + 1) * cyc * 512) / (mj * 100)) + j * rowPh;
      put(k++, x, y, z, 0, w & 1023, c);
    }
  }
  waveAmp = rr(4, 7) * 64;
  const int sg = sgn31();
  wK = sg * rr(1100, 2000);
  yAmp = rr(70, 120);
  yK = rr(220, 360);
  t0 = rr(-40, 40);
  tAmp = rr(20, 40);
  tK = rr(250, 450);
  r0 = rr(-60, 60);
  cy = 16384 + rr(-10, 10) * 256;
}

// 6: a galaxy of two to four arms round a bright core
void genGalaxy(int m) {
  const int A = rr(2, 4);
  const int core = m / 12 < 3 ? 3 : m / 12;
  const int wind = ((A == 4 ? 3 : 4) * rr(520, 1000)) >> 2;
  const int mA = m - core;
  for (int a = 0; a < A; a++) wt[a] = 1000;
  apportion(wt, A, mA, ct);
  int k = 0;
  for (int t = 0; t < core; t++) {
    const uint32_t h = mix(legSeed + (uint32_t)(t * 31 + 5));
    const int r = 40 + (int)(h & 255);
    const int a = (int)((h >> 12) & 1023);
    put(k++, (r * cosq(a)) >> 14, (int)((h >> 22) & 63) - 32, (r * sinq(a)) >> 14, 110, 0, 0);
  }
  for (int a = 0; a < A; a++) {
    const int ma = ct[a];
    for (int t = 0; t < ma; t++) {
      const uint32_t h = mix(legSeed + (uint32_t)((a * 211 + t) * 17 + 91));
      const int tq = ((2 * t + 1) * 256) / (2 * ma);
      const int f = (115 * tq + (141 * ((tq * tq) >> 8))) >> 8;
      const int r = 320 + (((1856 - 320) * f) >> 8) + ((int)(h & 63) - 32);
      const int ang = ((a * 1024) / A) + ((wind * tq) >> 8) + (int)((h >> 8) & 15) - 8;
      put(k++, (r * cosq(ang)) >> 14, (int)((h >> 16) & 63) - 32, (r * sinq(ang)) >> 14, ((256 - tq) * 110) >> 8, 0, tq);
    }
  }
  t0 = rr(150, 215);
  tAmp = rr(14, 30);
  tK = rr(250, 450);
  r0 = rr(0, 1023);
  yAmp = rr(30, 60);
  yK = rr(300, 520);
  twMode = 1;
  const int sg = sgn31();
  twRate = sg * rr(2, 4);
  cy = 16384 + rr(-12, 12) * 256;
}

// 7: a sheet of dots that folds along a hinge, or curls
void genFold(int m) {
  int cols = isqrt((m * 6) / 10);
  cols = cols < 3 ? 3 : cols;
  const int rows = (m + cols - 1) / cols;
  const int mode = rr(0, 2);
  const int xs = rr(-8, 8) * 64;
  const int X = 1650, Y = 2800;
  int k = 0;
  for (int r = 0; r < rows; r++) {
    const int inRow = r < rows - 1 ? cols : m - (rows - 1) * cols;
    const int y = Y - ((2 * Y * r) / (rows - 1));
    for (int c = 0; c < inRow; c++) {
      const int x = -X + (((2 * X) * (2 * c + 1)) / (2 * inRow)) - xs;
      int g;
      if (mode == 0) g = x < 0 ? 127 : 0;
      else if (mode == 1) g = x < 0 ? clampi((-x * 127) / 1700, 0, 127) : 0;
      else g = clampi((x * 127) / 1700, -127, 127);
      put(k++, x, y, 0, g, 0, (c * 255) / (inRow > 1 ? inRow - 1 : 1));
    }
  }
  twMode = 2;
  twAmp = rr(220, 330);
  twK = rr(450, 700);
  yAmp = rr(60, 130);
  yK = rr(200, 330);
  t0 = rr(-40, 40);
  tAmp = rr(20, 40);
  tK = rr(300, 500);
  r0 = rr(-60, 60);
  cy = 16384;
}

void genFigure(int kd, int n) {
  motionReset();
  kind = kd;
  nFig = n;
  if (firstLeg) mood = 0;
  else mood = (mood + 1 + (int)((rnd32() >> 8) % 5)) % 6;
  for (int c = 0; c < 6; c++) pal[c] = MOOD[mood * 6 + c];
  cx = 8192 + rr(-1, 1) * 256;
  legSeed = rnd32();
  bK = 480 + (int)((legSeed >> 24) % 200u);
  switch (kd) {
    case 1: genOrb(n); break;
    case 2: genRings(n); break;
    case 3: genHelix(n); break;
    case 4: genBloom(n); break;
    case 5: genRibbon(n); break;
    case 6: genGalaxy(n); break;
    default: genFold(n); break;
  }
  const uint32_t yp = rnd32();
  yPh = (kd == 5 || kd == 7) ? 0u : yp;
  yOs = rnd32();
  tOs = rnd32();
  rPh = 0;
  twOs = rnd32();
  wPh = rnd32();
  bPh = rnd32();
}

// the pose of the figure now: the matrix, the twist, the wave and the breath
inline void pose() {
  const int yaw = (y0 + (int)(yPh >> 22) + ((yAmp * SIN[yOs >> 22]) >> 14)) & 1023;
  const int tilt = (t0 + ((tAmp * SIN[tOs >> 22]) >> 14)) & 1023;
  const int roll = (r0 + (int)(rPh >> 22)) & 1023;
  const int cyw = cosq(yaw), syw = sinq(yaw);
  const int cp = cosq(tilt), sp = sinq(tilt);
  const int crl = cosq(roll), srl = sinq(roll);
  const int a10 = (sp * syw) >> 14, a12 = -((sp * cyw) >> 14);
  const int a20 = -((cp * syw) >> 14), a22 = (cp * cyw) >> 14;
  M[0] = (crl * cyw - srl * a10) >> 14;
  M[1] = (-srl * cp) >> 14;
  M[2] = (crl * syw - srl * a12) >> 14;
  M[3] = (srl * cyw + crl * a10) >> 14;
  M[4] = (crl * cp) >> 14;
  M[5] = (srl * syw + crl * a12) >> 14;
  M[6] = a20;
  M[7] = sp;
  M[8] = a22;
  twNow = twMode == 1 ? (int)twLin : twMode == 2 ? (twAmp * SIN[twOs >> 22]) * 4 : 0;
  wNow = (int)(wPh >> 22);
  breath = 256 + ((bA * SIN[bPh >> 22]) >> 14);
}

// where figure point s is on the screen now (Q8), and how bright it is
inline void project(int s) {
  int x = PX[s], y = PY[s], z = PZ[s];
  const int g = PG[s];
  if (g != 0 && twNow != 0) {
    const int a = (g * (twNow >> 8)) >> 15;
    const int c = cosq(a), n = sinq(a);
    const int nx = (x * c - z * n) >> 14;
    z = (x * n + z * c) >> 14;
    x = nx;
  }
  if (waveAmp != 0) y += (waveAmp * SIN[(PW[s] + wNow) & 1023]) >> 14;
  const int rx = (M[0] * x + M[1] * y + M[2] * z) >> 14;
  const int ry = (M[3] * x + M[4] * y + M[5] * z) >> 14;
  const int rz = (M[6] * x + M[7] * y + M[8] * z) >> 14;
  int ps = 256 + ((rz * 273) >> 13);
  ps = (ps * breath) >> 8;
  pX = cx + ((rx * ps) >> 6);
  pY = cy - ((ry * ps) >> 6);
  const int l = 190 + (rz >> 4);
  pL = l < 90 ? 90 : l > 256 ? 256 : l;
}

// the key a drone or a point is paired and ordered by, 16 bits
inline int keyOf(int type, int x, int y) {
  int p, q;
  if (type == 0) {
    p = y >> 7; q = x >> 6;
  } else if (type == 1) {
    const int dx = x - cx, dy = y - 16384;
    p = pang(dx, dy) >> 2;
    q = ((dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy)) >> 7;
  } else {
    p = x >> 6; q = y >> 7;
  }
  p = p < 0 ? 0 : p > 255 ? 255 : p;
  q = q < 0 ? 0 : q > 255 ? 255 : q;
  return (p << 8) | q;
}

// a leg: the fleet's drones are frozen where they are, a new figure is drawn, and every drone gets a point, a departure and a flight
void startLeg(int kd, int n) {
  for (int i = 0; i < NMAX; i++) {
    sX[i] = dX[i]; sY[i] = dY[i]; sL[i] = dL[i];
    sR[i] = dR[i]; sG[i] = dG[i]; sB[i] = dB[i];
    fail[i] = 0;
  }
  genFigure(kd, n);
  const int keyType = (int)((rnd32() >> 8) % 3);
  const uint32_t seed = rnd32();
  const bool first = firstLeg;
  const int32_t F = first ? 3300000 + (int32_t)((rnd32() >> 8) % 600000) : 1900000 + (int32_t)((rnd32() >> 8) % 700000);
  pose();
  for (int k = 0; k < n; k++) {
    project(k);
    kP[k] = keyOf(keyType, pX, pY);
  }
  int na = 0, ng = 0;
  for (int i = 0; i < NMAX; i++) {
    if (slot[i] >= 0) airL[na++] = (int16_t)i;
    else gndL[ng++] = (int16_t)i;
  }
  int ns = 0;
  if (na >= n) {
    for (int j = 0; j < na; j++) kD[j] = keyOf(keyType, sX[airL[j]], sY[airL[j]]);
    sortIdx(kD, na, ordD);
    for (int j = 0; j < n; j++) selL[ns++] = airL[ordD[(j * na) / n]];
  } else {
    for (int j = 0; j < na; j++) selL[ns++] = airL[j];
    for (int j = 0; j < n - na; j++) selL[ns++] = gndL[j];
  }
  for (int j = 0; j < n; j++) kD[j] = keyOf(keyType, sX[selL[j]], sY[selL[j]]);
  sortIdx(kD, n, ordD);
  sortIdx(kP, n, ordP);
  for (int i = 0; i < NMAX; i++) newSlot[i] = -1;
  for (int j = 0; j < n; j++) newSlot[selL[ordD[j]]] = ordP[j];
  int nm = 0;
  for (int i = 0; i < NMAX; i++)
    if (slot[i] >= 0 || newSlot[i] >= 0) mvL[nm++] = (int16_t)i;
  const int mode = relay < 341 ? 0 : relay < 683 ? 1 : 2;
  const int32_t spread = relay * 3125;
  for (int j = 0; j < nm; j++) {
    const int i = mvL[j];
    const int dx = sX[i] - 8192, dy = sY[i] - 16384;
    const int dist = ((dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy)) >> 7;
    int key;
    if (mode == 0) key = sY[i] >> 7;
    else if (mode == 1) key = dist;
    else key = (pang(dx, dy) >> 2) + dist;
    kD[j] = mode == 2 ? (key & 255) : key < 0 ? 0 : key > 255 ? 255 : key;
  }
  sortIdx(kD, nm, ordD);
  for (int i = 0; i < NMAX; i++) {
    slot[i] = newSlot[i];
    fl[i] = 1;
    dur[i] = 1;
  }
  for (int r = 0; r < nm; r++) {
    const int i = mvL[ordD[r]];
    const uint32_t h = mix(seed + (uint32_t)i * 40503u);
    int32_t dep = (spread * r) / nm;
    if (first) dep += (int32_t)((h >> 4) % 900000u);
    dur[i] = (F * (int32_t)(210 + (h & 63))) >> 8;
    fl[i] = -dep;
    arc[i] = (int8_t)((r & 1 ? 1 : -1) * (22 + (int)((h >> 8) & 31)));
  }
  legOn = true;
  firstLeg = false;
}

// a drone's sample points for the trail, every SAMPLE_US
inline void sampleTick() {
  hp = (hp + 1) % HIST;
  const int o = hp * NMAX;
  for (int i = 0; i < NMAX; i++) {
    hxs[o + i] = (int16_t)(dX[i] >> 2);
    hys[o + i] = (int16_t)(dY[i] >> 2);
  }
}

void placeAll() {
  const int sw = (int)(swX >> 22), sv = (int)(swY >> 22);
  const int p0r = pal[0], p0g = pal[1], p0b = pal[2];
  const int dr = pal[3] - p0r, dg = pal[4] - p0g, db = pal[5] - p0b;
  for (int i = 0; i < NMAX; i++) {
    const int32_t f = fl[i], d = dur[i];
    const int e = f <= 0 ? 0 : f >= d ? 256 : EASE[(f << 8) / d];
    int px, py, pl, pr, pg, pb;
    if (e == 0) {
      px = sX[i]; py = sY[i]; pl = sL[i];
      pr = sR[i]; pg = sG[i]; pb = sB[i];
    } else {
      int tx, ty, tl, tr, tg, tb;
      const int s = slot[i];
      if (s >= 0) {
        project(s);
        tx = pX; ty = pY; tl = pL;
        const int c = PC[s];
        tr = p0r + ((dr * c) >> 8); tg = p0g + ((dg * c) >> 8); tb = p0b + ((db * c) >> 8);
      } else {
        tx = 1280 + (i % 20) * 727; ty = 30464 + (i / 20) * 205; tl = 0;
        tr = sR[i]; tg = sG[i]; tb = sB[i];
      }
      const int sx = sX[i], sy = sY[i];
      px = sx + (((tx - sx) * e) >> 8);
      py = sy + (((ty - sy) * e) >> 8);
      if (e < 256) {
        const int bump = BUMP[e], ar = arc[i];
        px += ((((sy - ty) * ar) >> 8) * bump) >> 8;
        py += ((((tx - sx) * ar) >> 8) * bump) >> 8;
      }
      pl = sL[i] + (((tl - sL[i]) * e) >> 8);
      pr = sR[i] + (((tr - sR[i]) * e) >> 8);
      pg = sG[i] + (((tg - sG[i]) * e) >> 8);
      pb = sB[i] + (((tb - sB[i]) * e) >> 8);
      if (fail[i] && e < 256) {
        const int q = e * 4 > 256 ? 256 : e * 4;
        pl = (sL[i] * (256 - q)) >> 8;
        if ((f >> 16) & 1) pl = (pl * 100) >> 8;
      }
    }
    px += (SIN[(hx[i] + sw) & 1023] * 85) >> 14;
    py += (SIN[(hy[i] + sv) & 1023] * 85) >> 14;
    dX[i] = px; dY[i] = py;
    dL[i] = (int16_t)(pl < 0 ? 0 : pl > 256 ? 256 : pl);
    dR[i] = (uint8_t)pr; dG[i] = (uint8_t)pg; dB[i] = (uint8_t)pb;
  }
}

// a drone gives out: it flickers, dims and falls to the field, and a spare rises to its place
void spareDrone() {
  int v = -1, sp = -1;
  const int from = (int)((rnd32() >> 8) % NMAX);
  for (int j = 0; j < NMAX; j++) {
    const int i = (from + j) % NMAX;
    if (slot[i] >= 0 && fl[i] >= dur[i]) {
      v = i;
      break;
    }
  }
  for (int i = 0; i < NMAX; i++)
    if (slot[i] < 0 && fl[i] >= dur[i]) {
      sp = i;
      break;
    }
  if (v < 0 || sp < 0) return;
  slot[sp] = slot[v];
  slot[v] = -1;
  sX[v] = dX[v]; sY[v] = dY[v]; sL[v] = dL[v];
  sR[v] = dR[v]; sG[v] = dG[v]; sB[v] = dB[v];
  fail[v] = 1;
  fl[v] = 0; dur[v] = 1900000; arc[v] = 20;
  sX[sp] = dX[sp]; sY[sp] = dY[sp]; sL[sp] = 0;
  sR[sp] = dR[sp]; sG[sp] = dG[sp]; sB[sp] = dB[sp];
  fail[sp] = 0;
  fl[sp] = -500000; dur[sp] = 2300000;
  arc[sp] = (int8_t)((rnd32() >> 31 ? 1 : -1) * 45);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &figureK, 1.0f, 7.0f, 6.0f / 48.0f);
  PFParams::apply(input, 1, &fleetK, 0.5f, 4.2f, 3.7f / 48.0f);
  PFParams::apply(input, 2, &relayK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &streakK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!SFX || !SFY || !acc || !hxs || !hys) return;
  int fk = PFMath::ifloor(figureK + 0.5f);
  fk = fk < 1 ? 1 : fk > 7 ? 7 : fk;
  int nf = PFMath::ifloor(fleetK * 6.0f + 0.5f);
  nf = nf < 3 ? 3 : nf > 25 ? 25 : nf;
  relay = PFMath::ifloor(relayK * 1024.0f);
  const int s1024 = PFMath::ifloor(streakK * 1024.0f);
  int tl = 0;
  while (tl < LMAX && TRAIL_AT[tl + 1] <= s1024) tl++;
  trailL = tl;
  const int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);

  if (!ready) {
    ready = true;
    for (int i = 0; i < NMAX; i++) {
      hx[i] = (uint16_t)(rnd32() >> 22);
      hy[i] = (uint16_t)(rnd32() >> 22);
      slot[i] = -1;
      dX[i] = 1280 + (i % 20) * 727;
      dY[i] = 30464 + (i / 20) * 205;
      dR[i] = 255; dG[i] = 205; dB[i] = 140;
    }
    knobFig = fk; knobN = nf * 8;
    seenFig = fk; seenN = nf * 8;
    nFleet = nf * 8;
    startLeg(fk, nFleet);
    for (int t = 0; t < HIST; t++)
      for (int i = 0; i < NMAX; i++) {
        hxs[t * NMAX + i] = (int16_t)(dX[i] >> 2);
        hys[t * NMAX + i] = (int16_t)(dY[i] >> 2);
      }
  } else {
    // a turn of Figure or Fleet calls a new figure once the knob has rested for a quarter second
    const int kn = nf * 8;
    if (fk != seenFig || kn != seenN) {
      seenFig = fk;
      seenN = kn;
      pend = 0;
    } else if (fk != knobFig || kn != knobN) {
      pend += us;
      if (pend >= 250000) {
        const int kd = fk != knobFig ? fk : kind;
        knobFig = fk;
        knobN = kn;
        nFleet = kn;
        startLeg(kd, kn);
      }
    }
  }

  yPh += (uint32_t)us * (uint32_t)yRate;
  yOs += (uint32_t)us * (uint32_t)yK;
  tOs += (uint32_t)us * (uint32_t)tK;
  rPh += (uint32_t)us * (uint32_t)rRate;
  twLin += (int32_t)((uint32_t)us * (uint32_t)twRate);
  twOs += (uint32_t)us * (uint32_t)twK;
  wPh += (uint32_t)us * (uint32_t)wK;
  bPh += (uint32_t)us * (uint32_t)bK;
  swX += (uint32_t)us * 1593u;
  swY += (uint32_t)us * 1259u;
  for (int i = 0; i < NMAX; i++) {
    const int32_t f = fl[i];
    if (f < dur[i]) fl[i] = f + us;
  }
  pose();
  placeAll();

  tickAcc += us;
  while (tickAcc >= SAMPLE_US) {
    tickAcc -= SAMPLE_US;
    sampleTick();
  }

  if (legOn) {
    bool busy = false;
    for (int i = 0; i < NMAX; i++)
      if (fl[i] < dur[i]) {
        busy = true;
        break;
      }
    if (!busy) {
      legOn = false;
      hover = HOVER_MIN + (int32_t)((rnd32() >> 8) % (uint32_t)HOVER_SPAN);
      evt = 900000 + (int32_t)((rnd32() >> 8) % 1200000u);
    }
  } else {
    hover -= us;
    evt -= us;
    if (evt <= 0) {
      evt = 3500000 + (int32_t)((rnd32() >> 8) % 3000000u);
      spareDrone();
    }
    if (hover <= 0) {
      int kd = 1 + (int)((rnd32() >> 8) % 7);
      if (kd == kind) kd = (kd % 7) + 1;
      startLeg(kd, nFleet);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !acc) {
    PFCanvas::present();
    return;
  }
  memset(acc, 0, W * H * 3);
  const int Lt = trailL;
  for (int i = 0; i < NMAX; i++) {
    const int lum = dL[i];
    if (lum < 8) continue;
    const int cr = dR[i], cg = dG[i], cb = dB[i];
    if (Lt > 0) {
      int ax = dX[i] >> 2, ay = dY[i] >> 2;
      for (int j = 1; j <= Lt; j++) {
        const int o = ((hp - (j - 1) + HIST) % HIST) * NMAX + i;
        const int bx = hxs[o], by = hys[o];
        const int dx = bx - ax, dy = by - ay;
        const int len = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy);
        if (len < 40) continue;  // not far enough from the last one drawn: wait for a later sample
        const int steps = 1 + (len / 90);
        const int w = ((((lum * 230 * (Lt + 1 - j)) / ((Lt + 1) * 256))) * (len < 64 ? len : 64)) >> 6;
        if (w < 6) {
          ax = bx; ay = by;
          continue;
        }
        for (int s = 1; s <= steps; s++) {
          const int qx = ax + (dx * s) / steps, qy = ay + (dy * s) / steps;
          if (j <= NEAR) {
            // the bright end of the streak: a blob 3 by 3 LED
            const int ix = qx >> 6, iy = qy >> 6;
            const int k = (((qy >> 4) & 3) * 4 + ((qx >> 4) & 3)) * 9;
            for (int yy = -1; yy <= 1; yy++) {
              const int y = iy + yy;
              if (y < 0 || y >= H) continue;
              for (int xx = -1; xx <= 1; xx++) {
                const int x = ix + xx;
                if (x < 0 || x >= W) continue;
                const int v = (TK[k + (yy + 1) * 3 + xx + 1] * w) >> 8;
                if (!v) continue;
                uint8_t* p = acc + (y * W + x) * 3;
                int t = p[0] + ((cr * v) >> 8); p[0] = (uint8_t)(t > 255 ? 255 : t);
                t = p[1] + ((cg * v) >> 8); p[1] = (uint8_t)(t > 255 ? 255 : t);
                t = p[2] + ((cb * v) >> 8); p[2] = (uint8_t)(t > 255 ? 255 : t);
              }
            }
          } else {
            // the fading end: the same light shared between the four LEDs it falls among
            const int ux = qx - 32, uy = qy - 32;
            const int ix = ux >> 6, iy = uy >> 6, fx = ux & 63, fy = uy & 63;
            for (int q = 0; q < 4; q++) {
              const int x = ix + (q & 1), y = iy + (q >> 1);
              if (x < 0 || x >= W || y < 0 || y >= H) continue;
              const int v = (w * ((q & 1 ? fx : 64 - fx) * (q >> 1 ? fy : 64 - fy))) >> 12;
              if (!v) continue;
              uint8_t* p = acc + (y * W + x) * 3;
              int t = p[0] + ((cr * v) >> 8); p[0] = (uint8_t)(t > 255 ? 255 : t);
              t = p[1] + ((cg * v) >> 8); p[1] = (uint8_t)(t > 255 ? 255 : t);
              t = p[2] + ((cb * v) >> 8); p[2] = (uint8_t)(t > 255 ? 255 : t);
            }
          }
        }
        ax = bx; ay = by;
      }
    }
    const int X = dX[i], Y = dY[i];
    const int ix = X >> 8, iy = Y >> 8;
    const int k = (((Y >> 6) & 3) * 4 + ((X >> 6) & 3)) * 25;
    for (int yy = -2; yy <= 2; yy++) {
      const int y = iy + yy;
      if (y < 0 || y >= H) continue;
      for (int xx = -2; xx <= 2; xx++) {
        const int x = ix + xx;
        if (x < 0 || x >= W) continue;
        const int b = BK[k + (yy + 2) * 5 + xx + 2];
        if (!b) continue;
        const int v = (b * lum) >> 8;
        const int hot = (((v * v) >> 8) * 80) >> 8;
        uint8_t* p = acc + (y * W + x) * 3;
        int t = p[0] + ((cr * v) >> 8) + hot; p[0] = (uint8_t)(t > 255 ? 255 : t);
        t = p[1] + ((cg * v) >> 8) + hot; p[1] = (uint8_t)(t > 255 ? 255 : t);
        t = p[2] + ((cb * v) >> 8) + hot; p[2] = (uint8_t)(t > 255 ? 255 : t);
      }
    }
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int br = BG[y * 3], bg = BG[y * 3 + 1], bb = BG[y * 3 + 2];
    const uint8_t* row = acc + y * W * 3;
    for (int x = 0; x < FRAME_W; x++) {
      int r = row[x * 3] + br, g = row[x * 3 + 1] + bg, b = row[x * 3 + 2] + bb;
      r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; b = b > 255 ? 255 : b;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace NightFleet
