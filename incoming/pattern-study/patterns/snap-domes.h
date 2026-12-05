// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Snap Domes
// Author:  patternflow-lab
// Lineage: original, pattern round 352; bistable snap-through domes (the metal dome of a tact switch, the bimetal snap disc of a thermostat) as threshold cells with a lower return threshold than switching threshold, and the tempering colours of steel as the colour of the temperature
// Twin:    incoming/pattern-study/patterns/snap-domes.js (the JavaScript is the source of truth)
//
// The device's copy of Snap Domes, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The plate is 153 domes and moves 25 times a second, a step costing
// about a thousand integer operations: six neighbour reads and a few adds per
// dome, and for each lit torch one squared distance and, inside its radius,
// one division per dome, and now and then an ember, one random draw. A frame
// costs the LEDs. Each of the 8192 reads which dome it belongs to and where in
// it (two byte tables setup() builds from the lattice), then one brightness
// and one glint from tables of the five dome shapes (a spherical cap lit from
// the upper left, built with an integer square root), and colours itself with
// six multiplies; a dome that has just clicked adds a flash and a ring read
// from two short tables. The temperature colour is a 256 step table and a 1024
// step table that bends the hot end. No libm call runs after setup(), nothing
// is allocated, and the statics come to about 29 KB. The sine is Bhaskara's
// rational formula, the clocks count microseconds in 32-bit integers, and the
// plate's first minute is made in one go on the first update, 1500 steps and
// then more until a torch has burned for 14 s, once, when the pattern opens;
// the board holds that frame for a third of a second.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SnapDomes {
const char* NAME = "Snap Domes";
const char* const KNOB_LABELS[4] = {"Hysteresis", "Coupling", "Torch", "Flaw"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NR = 18;
constexpr int N = 153;
constexpr int NT = 5;
constexpr int STEP_US = 40000;
constexpr int PRE_STEPS = 1500;
constexpr int RAMP_US = 3000000;
constexpr int REFRACT = 8;
constexpr int SNAP_MS = 90;
constexpr int COOL = 14;
constexpr int PW = 100;
constexpr int PS = 6;
constexpr int KAPPA = 700;
constexpr int T_MAX = 16383;
constexpr int HARD = 30000;

// knobs, opening where the Lab opens them
float hysteresis = 0.0f;
float coupling = 2.0f;
float torch = 1.0f;
float flaw = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int smooth(int t) { return (t * t * (768 - 2 * t)) >> 16; }

static int isqrt(int n) {
  if (n <= 0) return 0;
  int r = 0, bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

static uint32_t h32(int a, int b, int c) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)c * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

// ---------------------------------------------------------------- tables
int16_t SIN[1024];  // Q14, 1024 steps a turn
int16_t CX[N];
int16_t CY[N];
uint8_t NB[N * 6];       // six neighbours of a dome, or the dome itself where the plate ends
uint8_t DOME[W * H];     // the dome each LED belongs to: the nearest centre
uint8_t LOC[W * H];      // where in its dome: 12 by 12 LED, row by 12 plus column
constexpr int NSEL = 5;  // 0 dished in, 1 bulged out, 2 flat (mid click), 3 a weak dome at rest, 4 a hard dome
constexpr int RF = 1075;
constexpr int SGN[NSEL] = {-1, 1, 0, -1, -1};
constexpr int RSS[NSEL] = {1382, 1382, 1382, 2700, 1090};
constexpr int GAINS[NSEL] = {184, 256, 232, 214, 140};
constexpr int GAPV = 7;
constexpr int FLOOR_L = 60;
constexpr int LX = -107, LY = -159, LZ = 169;
constexpr int HX = -59, HY = -87, HZ = 233;
uint8_t DF[NSEL * 144];  // the brightness of a LED of a dome in its own colour
uint8_t SP[NSEL * 144];  // the glint
uint16_t RAD[144];       // distance from the dome's middle, Q8 LED
uint8_t FLP[144];        // how strongly a click's flash lights it
uint16_t FL[32];         // a click's flash by age in 16 ms
uint16_t RP[16];         // a ring's profile by distance in eighths of a LED
uint8_t COL[256 * 3];    // the temperature of steel as colour
uint8_t TC[1024];        // temperature to colour step, by T >> 4
// four path clocks, the flicker clock and the breathing clock of each torch: 2^32 / period in microseconds
static const int32_t RATE[NT * PS] = {
    148, 100, 64, 44, 1300, 116,  // 29 43 67 97 and 37 s for the breath
    139, 91, 60, 43, 1390, 105,   // 31 47 71 101, 41
    116, 81, 59, 42, 1480, 91,    // 37 53 73 103, 47
    105, 73, 54, 40, 1570, 81,    // 41 59 79 107, 53
    70, 52, 48, 39, 1660, 73,     // 61 83 89 109, 59
};

// ---------------------------------------------------------------- state
bool ready = false;
int32_t seed = 0;
int16_t TA[N], TB[N];
int16_t* T = TA;
int16_t* T2 = TB;
int16_t kick[N], heat[N], hi[N];
uint8_t jt[N], kind[N], sg[N], dw[N], amp[N];
uint32_t hh[N];
int16_t age[N];
uint32_t ph[NT * PS];
int32_t tl[NT], tgap[NT], thold[NT], tlen[NT], m16[NT], sk[NT];
int32_t acc = 0;
int q3 = 16, q4 = -1;
int loR = 90, kappa = 0, kd = 2, rad = 24;
uint8_t dBr[N], dBg[N], dBb[N], dSel[N];
uint16_t dFw[N], dRr[N], dRa[N];

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t q = (int64_t)i * (512 - i);
    const int v = (int)((262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  // the dome lattice: 18 rows, even rows 8 domes at x = 4, 12 .. 60, odd rows 9 at x = 0, 8 .. 64
  static int16_t grid[NR * 9];
  for (int i = 0; i < NR * 9; i++) grid[i] = -1;
  int n = 0;
  for (int r = 0; r < NR; r++) {
    const int y = 4 + ((r * 240 + 17) / 34);
    const int cols = (r & 1) ? 9 : 8;
    for (int s = 0; s < cols; s++) {
      CX[n] = (int16_t)((r & 1) ? 8 * s : 4 + 8 * s);
      CY[n] = (int16_t)y;
      grid[r * 9 + s] = (int16_t)n++;
    }
  }
  n = 0;
  for (int r = 0; r < NR; r++)
    for (int s = 0; s < ((r & 1) ? 9 : 8); s++) {
      int rs[6], ss[6];
      if (r & 1) {
        const int a[6] = {r, r, r - 1, r - 1, r + 1, r + 1};
        const int b[6] = {s - 1, s + 1, s - 1, s, s - 1, s};
        for (int j = 0; j < 6; j++) { rs[j] = a[j]; ss[j] = b[j]; }
      } else {
        const int a[6] = {r, r, r - 1, r - 1, r + 1, r + 1};
        const int b[6] = {s - 1, s + 1, s, s + 1, s, s + 1};
        for (int j = 0; j < 6; j++) { rs[j] = a[j]; ss[j] = b[j]; }
      }
      for (int j = 0; j < 6; j++) {
        int g = -1;
        if (rs[j] >= 0 && rs[j] < NR && ss[j] >= 0 && ss[j] < ((rs[j] & 1) ? 9 : 8)) g = grid[rs[j] * 9 + ss[j]];
        NB[n * 6 + j] = (uint8_t)(g < 0 ? n : g);
      }
      n++;
    }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      int best = 1 << 30, bi = 0;
      for (int c = 0; c < N; c++) {
        const int dx = 2 * x + 1 - 2 * CX[c];
        const int dy = 2 * y + 1 - 2 * CY[c];
        const int d2 = dx * dx + dy * dy;
        if (d2 < best) {
          best = d2;
          bi = c;
        }
      }
      const int ix = (2 * x + 1 - 2 * CX[bi] + 11) >> 1;
      const int iy = (2 * y + 1 - 2 * CY[bi] + 11) >> 1;
      DOME[y * W + x] = (uint8_t)bi;
      LOC[y * W + x] = (uint8_t)(clampi(iy, 0, 11) * 12 + clampi(ix, 0, 11));
    }

  // a dome as a spherical cap, painted out to 4.2 LED with a soft rim, lit from the upper left
  for (int iy = 0; iy < 12; iy++)
    for (int ix = 0; ix < 12; ix++) {
      const int loc = iy * 12 + ix;
      const int dx2 = 2 * ix - 11;
      const int dy2 = 2 * iy - 11;
      const int rq = isqrt((dx2 * dx2 + dy2 * dy2) * 16384);
      RAD[loc] = (uint16_t)rq;
      const int fl = 256 - (rq * 150) / RF;
      FLP[loc] = (uint8_t)(fl > 80 ? fl : 80);
      const int cov = clampi(RF + 128 - rq, 0, 256);
      const int rc = rq < RF ? rq : RF;
      const int dxq = dx2 * 128;
      const int dyq = dy2 * 128;
      for (int sel = 0; sel < NSEL; sel++) {
        const int sgn = SGN[sel];
        const int RS = RSS[sel];
        const int zs = isqrt(RS * RS - rc * rc);
        int ndl, ndh;
        if (sgn != 0) {
          ndl = (sgn * (dxq * LX + dyq * LY) + zs * LZ) / RS;
          ndh = (sgn * (dxq * HX + dyq * HY) + zs * HZ) / RS;
        } else {
          ndl = LZ;
          ndh = HZ;
        }
        ndl = clampi(ndl, 0, 256);
        ndh = clampi(ndh, 0, 256);
        const int diffuse = ((FLOOR_L + (((256 - FLOOR_L) * ndl) >> 8)) * GAINS[sel]) >> 8;
        const int s2 = (ndh * ndh) >> 8;
        const int s4 = (s2 * s2) >> 8;
        const int s8 = (s4 * s4) >> 8;
        const int s16 = (s8 * s8) >> 8;
        const int df = (diffuse * cov + GAPV * (256 - cov)) >> 8;
        DF[sel * 144 + loc] = (uint8_t)(df > 255 ? 255 : df);
        SP[sel * 144 + loc] = (uint8_t)((((s16 * 217) >> 8) * cov) >> 8);
      }
    }
  for (int i = 0; i < 32; i++) {
    int v = (20 - i) * 13;
    if (v > 256) v = 256;
    FL[i] = (uint16_t)(i < 20 ? (v * v) >> 8 : 0);
  }
  for (int i = 0; i < 16; i++) {
    const int v = (8 - i) * 32;
    RP[i] = (uint16_t)(i < 8 ? (v * v) >> 8 : 0);
  }
  static const int K[9][4] = {{0, 96, 108, 130},   {48, 134, 144, 162}, {84, 228, 208, 142}, {110, 216, 168, 76}, {140, 194, 116, 50},
                              {168, 160, 62, 106}, {204, 122, 62, 192}, {238, 52, 102, 236}, {255, 70, 150, 255}};
  for (int i = 0; i < 256; i++) {
    int k = 0;
    while (k < 7 && i >= K[k + 1][0]) k++;
    const int* a = K[k];
    const int* b = K[k + 1];
    const int t = ((i - a[0]) * 256) / (b[0] - a[0]);
    for (int c = 0; c < 3; c++) COL[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8));
  }
  for (int i = 0; i < 1024; i++) {
    const int t = i << 4;
    TC[i] = (uint8_t)(t < 2400 ? (t * 150) / 2400 : 150 + isqrt(((t - 2400) * 79) / 100));
  }
  ready = false;
  T = TA;
  T2 = TB;
  for (int c = 0; c < N; c++) {
    TA[c] = 0;
    TB[c] = 0;
    kick[c] = 0;
    sg[c] = 0;
    dw[c] = 0;
    age[c] = 4000;
  }
  for (int k = 0; k < NT; k++) sk[k] = 10;
  acc = 0;
  q3 = 16;
  q4 = -1;
}

// a torch lights again: new phases for its path, a dark gap, then 22 to 48 s of flame
static void relight(int k) {
  for (int i = 0; i < 4; i++) ph[k * PS + i] = esp_random();
  ph[k * PS + 5] = esp_random();
  const int gap = 300000 + (int)(esp_random() >> 22) * 1200;
  const int hold = 22000000 + (int)(esp_random() >> 20) * 6350;
  tgap[k] = gap;
  thold[k] = hold;
  tlen[k] = gap + 2 * RAMP_US + hold;
  tl[k] = 0;
}

// the switching temperatures: 9% either way by hash, a weak dome at 55%, a hard one never
static void flaws() {
  const int pwQ = (q4 * 90) >> 6;
  const int phQ = (q4 * 77) >> 6;
  for (int c = 0; c < N; c++) {
    const uint32_t h = hh[c];
    const int u1 = (int)(h & 255u);
    const int u2 = (int)((h >> 8) & 255u);
    const int u3 = (int)((h >> 16) & 255u);
    int base = 2200 + ((u1 * 400) >> 8);
    kind[c] = 0;
    if (u2 < pwQ) {
      base = (base * 141) >> 8;
      kind[c] = 1;
    } else if (u2 >= 256 - phQ) {
      base = HARD;
      kind[c] = 2;
    }
    hi[c] = (int16_t)base;
    jt[c] = (uint8_t)(226 + ((u3 * 30) >> 8));
  }
}

// one step of the plate, 0.04 s
static void step() {
  // the torches: where they are and what they give
  for (int c = 0; c < N; c++) heat[c] = 0;
  const int lim = (STEP_US * 2147) >> 16;
  for (int k = 0; k < NT; k++) {
    tl[k] += STEP_US;
    if (tl[k] >= tlen[k]) relight(k);
    for (int i = 0; i < PS; i++) ph[k * PS + i] += (uint32_t)STEP_US * (uint32_t)RATE[k * PS + i];
    const int tgt = clampi(q3 - 16 * k, 0, 16) * 4096;
    m16[k] += clampi(tgt - m16[k], -lim, lim);
    const int t = tl[k];
    const int t1 = tgap[k];
    const int t2 = t1 + RAMP_US;
    const int t3 = t2 + thold[k];
    int env;
    if (t < t1) env = 0;
    else if (t < t2) env = smooth(((t - t1) * 256) / RAMP_US);
    else if (t < t3) env = 256;
    else env = 256 - smooth(((t - t3) * 256) / RAMP_US);
    const int a = ((m16[k] >> 8) * env) >> 8;
    if (a <= 0) continue;
    const int pwk = (((PW * a) >> 8) * (224 + ((32 * SIN[ph[k * PS + 4] >> 22]) >> 14))) >> 8;
    const int px = 32 + ((20 * SIN[ph[k * PS] >> 22]) >> 14) + ((8 * SIN[ph[k * PS + 1] >> 22]) >> 14);
    const int py = 64 + ((44 * SIN[ph[k * PS + 2] >> 22]) >> 14) + ((16 * SIN[ph[k * PS + 3] >> 22]) >> 14);
    // the flame breathes, 16% wider and narrower
    const int rk = (rad * (256 + ((41 * SIN[ph[k * PS + 5] >> 22]) >> 14))) >> 8;
    const int R2 = rk * rk;
    for (int c = 0; c < N; c++) {
      const int dx = CX[c] - px;
      const int dy = CY[c] - py;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= R2) continue;
      const int q = ((R2 - d2) << 12) / R2;
      heat[c] = (int16_t)(heat[c] + ((((pwk * ((q * q) >> 12)) >> 12) * (T_MAX - T[c])) >> 14));
    }
    // an ember thrown off the flame lands on a dome round it and warms it by 0.3 to 0.7 of a switching temperature
    if (--sk[k] <= 0) {
      const uint32_t r = esp_random();
      sk[k] = 12 + (int)(r >> 27);
      const int sx = clampi(px + (((((int)(r & 63u) - 32) * rad) * 5) >> 7), 0, W - 1);
      const int sy = clampi(py + (((((int)((r >> 6) & 63u) - 32) * rad) * 5) >> 7), 0, H - 1);
      const int d = DOME[sy * W + sx];
      const int v = T[d] + 700 + (int)((r >> 16) & 1023u);
      T[d] = (int16_t)(v > T_MAX ? T_MAX : v);
    }
  }

  // the clicks, found from the temperatures as they stood
  for (int c = 0; c < N; c++) {
    if (dw[c] < 255) dw[c]++;
    if (dw[c] < REFRACT) continue;
    if (!sg[c]) {
      if (T[c] >= hi[c]) {
        sg[c] = 1;
        dw[c] = 0;
        age[c] = 0;
        amp[c] = 255;
        for (int j = 0; j < 6; j++) {
          const int n = NB[c * 6 + j];
          if (n != c) kick[n] = (int16_t)(kick[n] + kappa);
        }
      }
    } else {
      const int lo = ((((hi[c] * loR) >> 8) * jt[c]) >> 8);
      if (T[c] < lo) {
        sg[c] = 0;
        dw[c] = 0;
        age[c] = 0;
        amp[c] = 140;
      }
    }
  }

  // the heat
  for (int c = 0; c < N; c++) {
    const int t = T[c];
    int s = 0;
    for (int j = 0; j < 6; j++) s += T[NB[c * 6 + j]] - t;
    const int nt = t + ((kd * s) >> 8) - ((t * COOL + 4095) >> 12) + kick[c] + heat[c];
    kick[c] = 0;
    T2[c] = (int16_t)(nt < 0 ? 0 : (nt > T_MAX ? T_MAX : nt));
  }
  int16_t* tmp = T;
  T = T2;
  T2 = tmp;
}

// a torch that is wanted has burned for 14 s and has 3 s or more left
static bool burning() {
  for (int k = 0; k < NT; k++) {
    if (q3 - 16 * k < 16) continue;
    const int t = tl[k] - tgap[k] - RAMP_US;
    if (t >= 14000000 && t < thold[k] - 3000000) return true;
  }
  return false;
}

static void begin() {
  ready = true;
  seed = (int32_t)esp_random();
  for (int c = 0; c < N; c++) hh[c] = h32(c, seed, 91);
  flaws();
  for (int k = 0; k < NT; k++) {
    relight(k);
    const uint32_t r = esp_random() >> 20;
    tl[k] = (tlen[k] >> 12) * (int)r;
    ph[k * PS + 4] = esp_random();
    m16[k] = clampi(q3 - 16 * k, 0, 16) * 4096;
  }
  for (int i = 0; i < PRE_STEPS; i++) step();
  for (int i = 0; i < 3000 && !burning(); i++) step();
  for (int c = 0; c < N; c++) age[c] = 4000;
  acc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hysteresis, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &coupling, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &torch, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 3, &flaw, 0.0f, 1.0f, 1.0f / 48.0f);
  const int k1 = clampi(PFMath::ifloor(hysteresis * 64.0f + 0.5f), -64, 64);
  const int k2 = clampi(PFMath::ifloor(coupling * 16.0f + 0.5f), 0, 64);
  const int k3 = clampi(PFMath::ifloor(torch * 16.0f + 0.5f), 16, 80);
  const int k4 = clampi(PFMath::ifloor(flaw * 64.0f + 0.5f), 0, 64);
  q3 = k3;
  loR = 90 - (((k1 < 0 ? 148 : 70) * k1) >> 6);
  kappa = (k2 * k2 * KAPPA) >> 12;
  kd = 1 + ((k2 * 10) >> 6);
  rad = 24 - (((k3 - 16) * 11) >> 6);
  if (k4 != q4 && ready) {
    q4 = k4;
    flaws();
  }
  q4 = k4;

  const int us = (int)(dt * 1000000.0f + 0.5f);
  if (!ready) {
    begin();
    return;
  }
  const int dq = us >> 10;
  for (int c = 0; c < N; c++) {
    const int a = age[c] + dq;
    age[c] = (int16_t)(a > 4000 ? 4000 : a);
  }
  acc += us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  // each dome's colour, shape and flash this frame
  for (int c = 0; c < N; c++) {
    const int k = TC[T[c] >> 4] * 3;
    dBr[c] = COL[k];
    dBg[c] = COL[k + 1];
    dBb[c] = COL[k + 2];
    const int a = age[c];
    dSel[c] = (uint8_t)(a < SNAP_MS ? 2 : (sg[c] ? 1 : (kind[c] == 1 ? 3 : (kind[c] == 2 ? 4 : 0))));
    if (a < 420) {
      dFw[c] = (uint16_t)((FL[a >> 4] * amp[c]) >> 8);
      dRr[c] = (uint16_t)(a << 2);
      dRa[c] = (uint16_t)((amp[c] * (420 - a)) / 420);
    } else {
      dFw[c] = 0;
      dRa[c] = 0;
    }
  }
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int p = y * W + x;
      const int d = DOME[p];
      const int l = LOC[p];
      const int o = dSel[d] * 144 + l;
      const int df = DF[o];
      const int sp = SP[o];
      int r = (dBr[d] * df) >> 8;
      int g = (dBg[d] * df) >> 8;
      int b = (dBb[d] * df) >> 8;
      r += ((255 - r) * sp) >> 8;
      g += ((255 - g) * sp) >> 8;
      b += ((255 - b) * sp) >> 8;
      if (dRa[d] > 0) {
        int w = (dFw[d] * FLP[l]) >> 8;
        int e = (int)RAD[l] - dRr[d];
        if (e < 0) e = -e;
        e >>= 5;
        if (e < 8) {
          const int v = (RP[e] * dRa[d]) >> 8;
          if (v > w) w = v;
        }
        r += ((255 - r) * w) >> 8;
        g += ((255 - g) * w) >> 8;
        b += ((255 - b) * w) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  PFCanvas::present();
}
}  // namespace SnapDomes
