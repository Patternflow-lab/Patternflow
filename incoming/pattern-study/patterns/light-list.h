// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Light List
// Author:  patternflow-lab
// Lineage: the light characteristics of the IALA maritime buoyage system, red and green lateral marks that flash, quick-flash, occult or show isophase, groups of flashes and Morse letters, and the sector and leading lights of a harbour approach, as a List of Lights sets them out (from memory); original, pattern round 519; each light keeps its own lantern clock, the view is the perspective of a boat lying in the approach, and the glitter of a light on rough water spreads down the panel by the slopes of the waves
// Twin:    incoming/pattern-study/patterns/light-list.js (the JavaScript is the source of truth)
//
// The device's copy of Light List, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Sixty-four lights at most, each a code, a lantern clock and a place
// in metres. A frame paints the sky and the sea row by row into three 16-bit
// buffers, the sea's dashes from a 256-entry table, then each lit light adds
// its glow inside its own box and its column of shards row by row under it,
// a few LEDs wide. One pass mixes a little of each colour into the others and
// reads the eye's curve from a table. No libm call runs after setup();
// setup() takes 48 KB from PFMem (the three buffers) and the statics come to
// about 4 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LightList {
const char* NAME = "Light List";
const char* const KNOB_LABELS[4] = {"Bearing", "Buoys", "Chop", "Murk"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int HZ = 18;
constexpr int HZ16 = HZ * 16;
constexpr int CAMH = 100;
constexpr int FX = 512;
constexpr int FYW = 1600;
constexpr int FYH = 640;
constexpr int WY = CAMH * FYW;
constexpr int NL = 64;
constexpr int NP = 8;
constexpr int STEP = 20;
constexpr int HALFW = 60;
constexpr int LANDD = 2400;

constexpr int K_TOWN = 0;
constexpr int K_BUOY = 1;
constexpr int K_PIER = 2;
constexpr int K_HOUSE = 3;
constexpr int K_LEAD = 4;
constexpr int K_SECTOR = 5;
constexpr int K_MARK = 6;

static const int COL[24] = {255, 34, 22, 30, 255, 96, 255, 236, 200, 255, 196, 40,
                            255, 150, 64, 255, 214, 150, 255, 252, 236, 255, 120, 40};
static const int CODES[160] = {
    4000, 40, 0, 500, 0, 0, 0, 0, 0, 0,
    6000, 40, 0, 400, 1100, 400, 0, 0, 0, 0,
    1000, 30, 0, 450, 0, 0, 0, 0, 0, 0,
    600, 25, 0, 260, 0, 0, 0, 0, 0, 0,
    10000, 40, 0, 400, 1000, 400, 2000, 400, 0, 0,
    4000, 60, 0, 2000, 0, 0, 0, 0, 0, 0,
    5000, 50, 0, 3800, 0, 0, 0, 0, 0, 0,
    8000, 40, 0, 300, 600, 1100, 0, 0, 0, 0,
    3000, 40, 0, 600, 0, 0, 0, 0, 0, 0,
    20000, 160, 0, 500, 2200, 500, 4400, 500, 0, 0,
    2000, 1, 0, 2000, 0, 0, 0, 0, 0, 0,
    4000, 60, 0, 3000, 0, 0, 0, 0, 0, 0,
    5000, 50, 0, 4000, 0, 0, 0, 0, 0, 0,
    5000, 40, 0, 250, 500, 250, 1000, 250, 0, 0,
    5000, 40, 0, 700, 0, 0, 0, 0, 0, 0,
    2500, 40, 0, 300, 0, 0, 0, 0, 0, 0,
};
static const uint8_t PORTC[NP] = {0, 4, 2, 1, 7, 2, 6, 3};
static const uint8_t STBC[NP] = {1, 5, 3, 0, 4, 6, 2, 5};
static const int PD[NP] = {900, 560, 380, 275, 205, 155, 120, 96};
static const int PC[NP] = {-30, -15, 0, 10, 10, 10, 5, 0};
static const int INC[6] = {190, 117, 151, 263, 2900, 87};

// knobs, opening where the Lab opens them
float bearing = 0.0f;
float buoys = 2.0f;
float chopk = 0.0f;
float murkk = 0.06f;

int16_t SIN[1024];
int32_t EXPT[256];
uint8_t TM[1024];
int32_t GL[256];
int32_t IW[128];

uint16_t* R = nullptr;  // the light, 64 x 128 each, from PFMem
uint16_t* G = nullptr;
uint16_t* B = nullptr;

uint32_t rs = 1u;
bool built = false, first = true;
uint32_t tr = 0u;
int32_t acc = 0;
int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
int n = 0;
uint8_t kind[NL], col[NL], code[NL];
int8_t pair[NL];
int32_t xw[NL], dist[NL], ht[NL], pw[NL], lt[NL], rate[NL], off[NL], bob[NL];
uint8_t sea[256], sea2[256];
int32_t land[160];
int32_t ph[6];
int32_t wt = 0;
int32_t ship = 0, sx = 0, sd = 0, sl = 0, sv = 0, snext = 0;
int32_t fog = 0, fogT = 0, fogL = 0, fogA = 0, fnext = 0;

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    int64_t a = 65536;
    for (int i = 0; i < 256; i++) {
      EXPT[i] = (int32_t)a;
      a = (a * 61566) / 65536;
    }
  }
  for (int t = 0; t < 256; t++) GL[t] = (160 << 8) / (256 - t);
  IW[0] = 0;
  for (int i = 1; i < 128; i++) IW[i] = (48 << 12) / i;
  for (int i = 0; i < 1024; i++) {
    const int x = i * 8;
    const int v = (300 * x) / (x + 1400);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
}

static void addLight(int k, int c, int cd, int pr, int x, int d, int h, int p) {
  if (n >= NL) return;
  const int i = n++;
  kind[i] = (uint8_t)k;
  col[i] = (uint8_t)c;
  code[i] = (uint8_t)cd;
  pair[i] = (int8_t)pr;
  xw[i] = x;
  dist[i] = d;
  ht[i] = h;
  pw[i] = p;
  const uint32_t per = (uint32_t)CODES[cd * 10];
  lt[i] = (int32_t)(rnd() % per) << 8;
  rate[i] = (k == K_TOWN || cd == 10) ? 4096 : 4040 + (int)(rnd() % 113u);
  off[i] = (int32_t)(rnd() & 255u);
  bob[i] = (int32_t)(rnd() & 1023u);
}

static void swapLight(int a, int b) {
  uint8_t u;
  int8_t s;
  int32_t v;
  u = kind[a]; kind[a] = kind[b]; kind[b] = u;
  u = col[a]; col[a] = col[b]; col[b] = u;
  u = code[a]; code[a] = code[b]; code[b] = u;
  s = pair[a]; pair[a] = pair[b]; pair[b] = s;
  v = xw[a]; xw[a] = xw[b]; xw[b] = v;
  v = dist[a]; dist[a] = dist[b]; dist[b] = v;
  v = ht[a]; ht[a] = ht[b]; ht[b] = v;
  v = pw[a]; pw[a] = pw[b]; pw[b] = v;
  v = lt[a]; lt[a] = lt[b]; lt[b] = v;
  v = rate[a]; rate[a] = rate[b]; rate[b] = v;
  v = off[a]; off[a] = off[b]; off[b] = v;
  v = bob[a]; bob[a] = bob[b]; bob[b] = v;
}

// order the lights far to near, so nearer ones draw over farther ones
static void sortFar() {
  for (int i = 1; i < n; i++)
    for (int j = i; j > 0 && dist[j - 1] < dist[j]; j--) swapLight(j, j - 1);
}

void setup() {
  if (!R) R = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!G) G = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!B) B = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  buildTables();
  n = 0;
  acc = 0;
  wt = 0;
  ship = sx = sd = sl = sv = snext = 0;
  fog = fogT = fogL = fogA = fnext = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int i = 0; i < 256; i++) {
    sea[i] = (uint8_t)(rnd() & 255u);
    sea2[i] = (uint8_t)(rnd() & 255u);
  }
  // the coast, 1/16 LED above the horizon
  for (int c = 0; c < 160; c++) {
    const int x = c - 48;
    int hh = 14 + (int)(rnd() % 10u);
    if (x < 16) {
      const int u = 16 - x;
      int k = u * 36;
      if (k > 230) k = 230 + ((u - 7) * 5 > 0 ? (u - 7) * 5 : 0);
      hh += k;
    }
    if (x > 22 && x < 56) {
      const int u = x - 39;
      const int k = 140 - ((u * u) >> 1);
      if (k > 0) hh += k;
    }
    land[c] = hh;
  }
  addLight(K_HOUSE, 6, 9, -1, -1700, 2600, 1000, 640);
  addLight(K_LEAD, 5, 11, -1, 0, 2300, 500, 300);
  for (int k = 0; k < 28; k++) {
    const int d = 2000 + (int)(rnd() % 400u);
    const int x = -1150 + (k * 3000) / 28 + (int)(rnd() % 80u) - 40;
    const int xs = 32 + (x * FX) / (d * 16) + 48;
    const int top = land[xs < 0 ? 0 : xs > 159 ? 159 : xs];
    const int hmax = (WY - d * (WY / LANDD - top + 10)) / FYH;
    const int h = 40 + (hmax > 60 ? (int)(rnd() % (uint32_t)(hmax - 40)) : 0);
    const int p = 60 + (int)(rnd() % 70u);
    addLight(K_TOWN, 4, 10, -1, x, d, h, p);
  }
  addLight(K_SECTOR, 2, 12, -1, 40, 1300, 110, 260);
  addLight(K_PIER, 0, 8, -1, -230, 1180, 90, 230);
  addLight(K_PIER, 1, 8, -1, 230, 1180, 90, 230);
  addLight(K_LEAD, 5, 10, -1, 0, 1100, 150, 250);
  addLight(K_MARK, 2, 13, -1, 700, 700, 40, 210);
  for (int k = 0; k < NP; k++) {
    addLight(K_BUOY, 0, PORTC[k], k, PC[k] - HALFW, PD[k], 15, 200);
    addLight(K_BUOY, 1, STBC[k], k, PC[k] + HALFW, (PD[k] * 270) >> 8, 15, 200);
    if (k == 4) addLight(K_MARK, 3, 14, -1, -430, 260, 15, 190);
  }
  addLight(K_BUOY, 2, 13, 8, 520, 330, 20, 220);
  addLight(K_BUOY, 3, 14, 8, -380, 150, 15, 200);
  addLight(K_BUOY, 0, 1, 9, -300, 104, 15, 210);
  addLight(K_BUOY, 3, 5, 9, 360, 125, 15, 200);
  sortFar();
  for (int i = 0; i < 6; i++) ph[i] = (int32_t)(rnd() & 1023u) << 10;
  snext = 20000 + (int)(rnd() % 40000u);
  fnext = 60000 + (int)(rnd() % 120000u);
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  first = true;
  built = true;
}

// how bright light i shows now, Q8, from its code
static int level(int i) {
  const int c = code[i] * 10;
  const int ramp = CODES[c + 1];
  const int u = lt[i] >> 8;
  int v = 0;
  for (int f = 0; f < 4; f++) {
    const int s = CODES[c + 2 + f * 2];
    const int l = CODES[c + 3 + f * 2];
    if (l == 0) break;
    if (u >= s && u < s + l) {
      const int a = u - s;
      const int b = s + l - u;
      const int m = a < b ? a : b;
      v = m >= ramp ? 256 : (m * 256) / ramp;
      break;
    }
  }
  return v;
}

static void step(int ms) {
  for (int i = 0; i < n; i++) {
    const int per = CODES[code[i] * 10] << 8;
    lt[i] += (ms * rate[i]) >> 4;
    while (lt[i] >= per) lt[i] -= per;
  }
  for (int j = 0; j < 6; j++) ph[j] = (ph[j] + ((ms * INC[j]) >> 4)) & 0xfffff;
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    wt++;
    if (ship) {
      sx += (ship * sv * STEP) >> 8;
      const int lim = 4 * sd + sl;
      if ((ship > 0 && sx - sl > lim) || (ship < 0 && sx + sl < -lim)) {
        ship = 0;
        snext = 110000 + (int)(rnd() % 130000u);
      }
    } else {
      snext -= STEP;
      if (snext <= 0) {
        ship = (rnd() & 1u) ? 1 : -1;
        sd = 380 + (int)(rnd() % 420u);
        sl = 500 + (int)(rnd() % 700u);
        sv = (25 + (int)(rnd() % 30u)) << 8;
        sx = -ship * (4 * sd + sl);
      }
    }
    if (fogL) {
      fogT += STEP;
      const int up = 8000;
      const int t = fogT;
      const int L = fogL;
      int a;
      if (t < up) a = (fogA * t) / up;
      else if (t > L - up) a = (fogA * (L - t)) / up;
      else a = fogA;
      fog = a < 0 ? 0 : a;
      if (t >= L) {
        fogL = 0;
        fog = 0;
        fnext = 90000 + (int)(rnd() % 170000u);
      }
    } else {
      fnext -= STEP;
      if (fnext <= 0) {
        fogT = 0;
        fogL = 24000 + (int)(rnd() % 26000u);
        fogA = 1100 + (int)(rnd() % 1600u);
      }
    }
  }
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = bearing < -1.0f ? -1.0f : bearing > 1.0f ? 1.0f : bearing;
  const float k2 = buoys < 0.0f ? 0.0f : buoys > 4.0f ? 4.0f : buoys;
  const float k3 = chopk < -1.0f ? -1.0f : chopk > 1.0f ? 1.0f : chopk;
  const float k4 = murkk < -1.0f ? -1.0f : murkk > 1.0f ? 1.0f : murkk;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 100u) msu = 100u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (ms > 0) step(ms);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bearing, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &buoys, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &chopk, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &murkk, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static inline void add(int p, int a, int c) {
  int v = R[p] + ((COL[c * 3] * a) >> 3);
  R[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = G[p] + ((COL[c * 3 + 1] * a) >> 3);
  G[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = B[p] + ((COL[c * 3 + 2] * a) >> 3);
  B[p] = (uint16_t)(v > 65535 ? 65535 : v);
}

// a light's glow: a core and a halo, each a Gaussian of width wc and wh
// (1/16 LED), the halo ah/256 of the core
static int isqrt(int n) {
  if (n <= 0) return 0;
  int x = n;
  int y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return x;
}

// 16 ln v rounded up, through the doublings of v, at most 255
static int reach(int v) {
  int j = 0;
  while (v > 1 && j < 244) {
    v >>= 1;
    j += 11;
  }
  return j + 11;
}

static void glow(int x16, int y16, int I, int c, int wc, int wh, int ah) {
  const int ic = (16 << 16) / (wc * wc);
  const int ih = (16 << 16) / (wh * wh);
  const int lc = (255 << 16) / ic;
  const int lh = (255 << 16) / ih;
  const int jc0 = reach(I);
  const int jh0 = reach((I * ah) >> 8);
  int r2max = (jc0 * wc * wc) >> 4;
  const int r2h = (jh0 * wh * wh) >> 4;
  if (r2h > r2max) r2max = r2h;
  int r = 1;
  while (r < 48 && (r * r) << 8 < r2max) r++;
  const int x0 = (x16 >> 4) - r;
  const int y0 = (y16 >> 4) - r;
  for (int py = y0 < 0 ? 0 : y0; py <= (y16 >> 4) + r && py < H; py++) {
    const int dy = (py << 4) + 8 - y16;
    for (int px = x0 < 0 ? 0 : x0; px <= (x16 >> 4) + r && px < W; px++) {
      const int dx = (px << 4) + 8 - x16;
      const int r2 = dx * dx + dy * dy;
      if (r2 >= r2max) continue;
      const int jc = r2 >= lc ? 255 : (r2 * ic) >> 16;
      const int jh = r2 >= lh ? 255 : (r2 * ih) >> 16;
      const int a = (I * (EXPT[jc] + ((EXPT[jh] * ah) >> 8))) >> 16;
      if (a > 0) add(py * W + px, a, c);
    }
  }
}

// what reaches the eye through the air over d m, Q12, where f is what is
// left after 500 m
static int through(int d, int f) {
  int t = 4096;
  int m = d;
  while (m >= 500) {
    t = (t * f) >> 12;
    m -= 500;
  }
  return (t * (4096 - ((4096 - f) * m) / 500)) >> 12;
}

// the column a light lays down the water
static void column(int h, int o, int x16, int d, int I, int c, int chop, int murk, int sw) {
  if (I < 4) return;
  const int ym = HZ16 + (WY + h * FYH) / d;
  const int yw = HZ16 + WY / d;
  int near = 3000 / d;  // 1/16 LED
  if (near > 12) near = 12;
  // how far the glitter reaches below the mirror point, LEDs
  int L = 4 + ((chop * 124) >> 12);
  L = (L * (4096 - (murk >> 1))) >> 12;
  if (L < 2) L = 2;
  const int Lq = L << 4;
  const int iL = (256 << 16) / Lq;
  const int iU = (160 << 16) / Lq;
  // the column ends where the light falls under four steps, e past 16 ln(I/4)
  const int fl = isqrt((reach(I / 4) << 16) / 56) + 1;
  int y0 = (yw >> 4) + 1;
  if (y0 <= HZ) y0 = HZ + 1;
  int y1 = (ym + ((fl * Lq) >> 8)) >> 4;
  if (y1 > (ym >> 4) + L) y1 = (ym >> 4) + L;
  if (y1 > H - 1) y1 = H - 1;
  // a glassy sea holds the double whole, wind breaks it into shards that
  // thin out and scatter the farther they lie from the light
  const int thr0 = 20 + ((chop * 90) >> 12);
  const int hw = 8 + near + ((chop * 22) >> 12);
  const int sc = (chop * (40 + near * 3)) >> 12;
  const int sway = 3 + ((chop * 18) >> 12);
  const int w4 = wt >> 2;
  const int fr = wt & 3;
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 4) + 8 - ym;
    const int fe = dy <= 0 ? 0 : (dy * iL) >> 16;
    const int far = fe > 256 ? 256 : fe;
    // the wave crest under this row, two rows tall, slowly changing
    const int k = ((y >> 1) * 5 + o - w4) & 255;
    const int g = (sea[k] * (4 - fr) + sea[(k + 1) & 255] * fr) >> 2;
    const int thr = thr0 + ((far * 70) >> 8);
    if (g < thr) continue;
    // above the mirror point the double ends at once; below it the glints
    // thin out as the slopes that send them grow rarer
    const int e = dy < 0 ? (-dy * iU) >> 16 : (fe * fe * 56) >> 16;
    if (e > 255) continue;
    const int gl = 96 + (((g - thr) * GL[thr]) >> 8);
    // the shard's width, its place and the swell's sway
    const int k2 = (k + 37) & 255;
    const int ws = hw + ((sea2[k2] * hw) >> 8);
    const int cx = x16 + (((((sea2[(k2 + 91) & 255] - 128) * sc) >> 7) * far) >> 8) + ((SIN[(y * 24 + sw) & 1023] * sway) >> 14);
    const int a0 = (((I * EXPT[e]) >> 16) * gl) >> 8;
    if (a0 < 4) continue;
    const int iw = IW[ws + 8];
    const int xl = (cx - ws - 8) >> 4;
    const int xr = (cx + ws + 8) >> 4;
    for (int x = xl < 0 ? 0 : xl; x <= xr && x < W; x++) {
      int dx = (x << 4) + 8 - cx;
      if (dx < 0) dx = -dx;
      const int j = (dx * iw) >> 12;
      if (j > 255) continue;
      const int a = (a0 * EXPT[j]) >> 16;
      if (a > 0) add(y * W + x, a, c);
    }
  }
}

// a ship crossing behind the near buoys: a black hull hides what lies beyond
// it, its masthead lights, the sidelight it shows us and a row of windows
static void drawShip(int bx, int yaw, int chop, int murk, int m2, int vis, int sw) {
  if (!ship) return;
  const int d = sd;
  const int xb = sx;
  const int xs = sx - ship * sl;
  const int xa = xb < xs ? xb : xs;
  const int xz = xb < xs ? xs : xb;
  const int x0 = (512 + yaw + ((xa - bx) * FX) / d) >> 4;
  const int x1 = (512 + yaw + ((xz - bx) * FX) / d) >> 4;
  const int ytop = (HZ16 + (WY - 120 * FYH) / d) >> 4;
  const int ywl = (HZ16 + WY / d) >> 4;
  for (int y = ytop < 0 ? 0 : ytop; y <= ywl && y < H; y++) {
    for (int x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
      const int p = y * W + x;
      R[p] = 0;
      G[p] = 0;
      B[p] = 1;
    }
  }
  const int t = through(d, vis);
  int near = 3000 / d;
  if (near > 12) near = 12;
  const int wc = 6 + (near >> 1) + ((murk * 6) >> 12);
  const int wh = 14 + near + ((m2 * 56) >> 12);
  const int ah = 8 + ((m2 * 90) >> 12);
  const int nwin = sl / 90;
  for (int w = 1; w < nwin; w++) {
    const int x = xa + (w * (xz - xa)) / nwin;
    const int x16 = 512 + yaw + ((x - bx) * FX) / d;
    const int y16 = HZ16 + (WY - 70 * FYH) / d;
    if ((w * 7 + sl) % 5 == 0) continue;
    glow(x16, y16, (70 * t) >> 12, 7, 7, 16, 8);
  }
  const int lx[3] = {xb - ship * ((sl * 1) >> 2), xb - ship * ((sl * 3) >> 4) - ship * ((sl * 9) >> 4), xb - ship * ((sl * 3) >> 3)};
  const int lh[3] = {240, 300, 140};
  const int lc[3] = {2, 2, ship > 0 ? 1 : 0};
  const int lp[3] = {260, 260, 240};
  for (int k = 0; k < 3; k++) {
    const int x16 = 512 + yaw + ((lx[k] - bx) * FX) / d;
    const int y16 = HZ16 + (WY - lh[k] * FYH) / d;
    const int I = (lp[k] * t) >> 12;
    glow(x16, y16, I, lc[k], wc, wh, ah);
    column(lh[k], (k * 77 + sd) & 255, x16, d, (I * 200) >> 8, lc[k], chop, murk, sw);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !R || !G || !B) {
    PFCanvas::present();
    return;
  }
  if (first) advance(0.0f);
  const int chop = (k3s + 4096) >> 1;
  int murk = ((k4s + 4096) >> 1) + fog;
  if (murk > 4096) murk = 4096;
  const int m2 = (murk * murk) >> 12;
  const int np16 = k2s < 8192 ? 16 + ((k2s * 80) >> 13) : 96 + (((k2s - 8192) * 64) >> 13);
  const int bx = ((k1s * 300) >> 12) + ((48 * SIN[ph[0] >> 10]) >> 14) + ((22 * SIN[ph[1] >> 10]) >> 14);
  const int yaw = (40 * SIN[ph[2] >> 10]) >> 14;
  const int sw = ph[4] >> 10;
  const int vis = murk < 2048 ? 3715 - ((murk * 765) >> 11) : 2950 - (((murk - 2048) * 2594) >> 11);
  const int glowA = 60 + ((murk * 70) >> 12);
  const int ys = HZ16 + WY / LANDD;
  for (int y = 0; y < H; y++) {
    int r, g, b;
    const int u = (y << 4) + 8 - ys;
    if (u < 0) {
      int k = (-u * 3) >> 4;
      if (k > 255) k = 255;
      const int e = EXPT[k];
      r = 8 + ((glowA * 3 * e) >> 16);
      g = 10 + ((glowA * 2 * e) >> 16);
      b = 30 + ((glowA * 2 * e) >> 16);
    } else {
      int k = (u * 2) >> 4;
      if (k > 255) k = 255;
      const int e = EXPT[k];
      r = 2 + ((glowA * 2 * e) >> 16);
      g = 5 + ((glowA * e) >> 16);
      b = 18 + ((glowA * 2 * e) >> 16);
      if (b < 40) {
        for (int x = 0; x < W; x++) {
          const int p = y * W + x;
          R[p] = (uint16_t)r;
          G[p] = (uint16_t)g;
          B[p] = (uint16_t)b;
        }
        continue;
      }
      const int dd = WY / (u + 8);
      const int dash = (4096 * 16) / (dd + 40);
      const int seed = (sea[(dd >> 2) & 255] + (wt >> 3)) & 255;
      const int lo = 256 - ((chop * 200) >> 12);
      const int hi = 120 + ((chop * 400) >> 12);
      const int xo = (bx * 4096) / (dd * 4 + 1);
      for (int x = 0; x < W; x++) {
        const int q = ((((x << 4) - 512 - yaw) * dash) >> 12) + xo;
        const int f = sea2[(seed + (q >> 4)) & 255];
        int m = lo + ((f * hi) >> 8) - 128;
        if (m < 0) m = 0;
        const int p = y * W + x;
        R[p] = (uint16_t)((r * m) >> 8);
        G[p] = (uint16_t)((g * m) >> 8);
        B[p] = (uint16_t)((b * m) >> 8);
      }
      continue;
    }
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      R[p] = (uint16_t)r;
      G[p] = (uint16_t)g;
      B[p] = (uint16_t)b;
    }
  }
  // the coast, black against the sky's glow
  for (int x = 0; x < W; x++) {
    int c16 = (x << 4) - yaw + (bx * FX) / LANDD + 48 * 16;
    if (c16 < 0) c16 = 0;
    if (c16 > 158 * 16) c16 = 158 * 16;
    const int c = c16 >> 4;
    const int f = c16 & 15;
    const int hh = (land[c] * (16 - f) + land[c + 1] * f) >> 4;
    const int top = ys - hh;
    for (int y = top >> 4; y <= ys >> 4; y++) {
      if (y < 0) continue;
      const int p = y * W + x;
      if (y == top >> 4) {
        const int k = 16 - (top & 15);
        R[p] = (uint16_t)((R[p] * (16 - k)) >> 4);
        G[p] = (uint16_t)((G[p] * (16 - k)) >> 4);
        B[p] = (uint16_t)((B[p] * (16 - k)) >> 4);
      } else {
        R[p] = 0;
        G[p] = 0;
        B[p] = 2;
      }
    }
  }
  // the lights, far to near, the ship at its distance
  bool shipDone = ship == 0;
  for (int i = 0; i < n; i++) {
    const int d = dist[i];
    if (!shipDone && d < sd) {
      shipDone = true;
      drawShip(bx, yaw, chop, murk, m2, vis, sw);
    }
    int lv = level(i);
    if (lv == 0) continue;
    const int kd = kind[i];
    int c = col[i];
    if (kd == K_BUOY) {
      const int f = np16 - pair[i] * 16;
      if (f <= 0) continue;
      if (f < 16) lv = (lv * f) >> 4;
    }
    if (kd == K_SECTOR) {
      if (bx < -55) c = 0;
      else if (bx > 55) c = 1;
    }
    const int x16 = 512 + yaw + ((xw[i] - bx) * FX) / d;
    if (x16 < -400 || x16 > 1424) continue;
    int y16 = HZ16 + (WY - ht[i] * FYH) / d;
    if (kd == K_BUOY || kd == K_MARK) y16 += (SIN[(bob[i] + (ph[3] >> 10)) & 1023] * (2 + ((chop * 10) >> 12))) >> 14;
    const int I = (((pw[i] * lv) >> 8) * through(d, vis)) >> 12;
    if (I < 3) continue;
    int near = 3000 / d;
    if (near > 12) near = 12;
    const int wc = 6 + (near >> 1) + ((murk * 6) >> 12);
    int wh = 14 + near + ((m2 * 56) >> 12);
    int ah = 8 + ((m2 * 90) >> 12);
    if (kd == K_HOUSE) {
      wh += (m2 * 170) >> 12;
      ah += (m2 * 50) >> 12;
    }
    glow(x16, y16, I, c, wc, wh, ah);
    column(ht[i], off[i], x16, d, (I * (230 - ((murk * 90) >> 12))) >> 8, c, chop, murk, sw);
  }
  if (!shipDone) drawShip(bx, yaw, chop, murk, m2, vis, sw);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      const int r = R[p];
      const int g = G[p];
      const int b = B[p];
      int ri = (r + ((g + b) >> 4)) >> 3;
      int gi = (g + ((r + b) >> 4)) >> 3;
      int bi = (b + ((r + g) >> 4)) >> 3;
      if (ri > 1023) ri = 1023;
      if (gi > 1023) gi = 1023;
      if (bi > 1023) bi = 1023;
      PFCanvas::setPixel(x, y, TM[ri], TM[gi], TM[bi]);
    }
  }
  PFCanvas::present();
}
}  // namespace LightList
