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
// Cost. Sixty-four lights, each a code, a lantern clock and a place in
// metres. A frame paints the sky and the sea row by row into three 16-bit
// buffers, the air over each of the 64 columns worked out once and a row
// filled in one go when no fog bank lies over the water. Then each lit light
// adds its glow inside a circle cut to where it still shows, and its column
// of shards under it, two rows at a time and a few LEDs wide; the column
// ends where the light falls under four steps and a shard where it falls
// under three. Divisions in the column loop are reciprocals and two small
// tables, and the gusts that reach a column are found once for it. The
// sixteenth of each colour the eye lends the other two is mixed into the
// lamps and the sky up front, so the last pass only reads the eye's curve
// from a table. No libm call runs after setup(); setup() takes 48 KB from
// PFMem (the three buffers) and the statics come to 19.6 KB, 8 KB of it the
// curve. The study puts a frame at about 5.7 ms on the board at the opening
// and 7.4 ms in a gale, where every column runs the length of the water.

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
constexpr int K_WIN = 7;
constexpr int K_ANCHOR = 8;

static const int COL[24] = {255, 34, 22, 30, 255, 96, 255, 236, 200, 255, 196, 40,
                            255, 150, 64, 255, 214, 150, 255, 252, 236, 255, 120, 40};
// codes: period ms, ramp ms, then up to four flashes as start and length, ms
static const int CODES[200] = {
    4000, 40, 0, 500, 0, 0, 0, 0, 0, 0,              // 0 Fl 4s
    6000, 40, 0, 400, 1100, 400, 0, 0, 0, 0,         // 1 Fl(2) 6s
    1000, 30, 0, 450, 0, 0, 0, 0, 0, 0,              // 2 Q
    600, 25, 0, 260, 0, 0, 0, 0, 0, 0,               // 3 VQ
    10000, 40, 0, 400, 1000, 400, 2000, 400, 0, 0,   // 4 Fl(3) 10s
    4000, 60, 0, 2000, 0, 0, 0, 0, 0, 0,             // 5 Iso 4s
    5000, 50, 0, 3800, 0, 0, 0, 0, 0, 0,             // 6 Oc 5s
    8000, 40, 0, 300, 600, 1100, 0, 0, 0, 0,         // 7 Mo(A) 8s
    3000, 40, 0, 600, 0, 0, 0, 0, 0, 0,              // 8 Fl 3s
    20000, 160, 0, 500, 2200, 500, 4400, 500, 0, 0,  // 9 Fl(3) 20s
    2000, 1, 0, 2000, 0, 0, 0, 0, 0, 0,              // 10 F
    4000, 60, 0, 3000, 0, 0, 0, 0, 0, 0,             // 11 Oc 4s
    5000, 50, 0, 4000, 0, 0, 0, 0, 0, 0,             // 12 Oc 5s
    5000, 40, 0, 250, 500, 250, 1000, 250, 0, 0,     // 13 VQ(3) 5s
    5000, 40, 0, 700, 0, 0, 0, 0, 0, 0,              // 14 Fl Y 5s
    2500, 40, 0, 300, 0, 0, 0, 0, 0, 0,              // 15 Fl 2.5s
    2000, 40, 0, 1000, 0, 0, 0, 0, 0, 0,             // 16 Iso 2s
    6000, 60, 0, 3000, 0, 0, 0, 0, 0, 0,             // 17 Iso 6s
    6000, 50, 0, 3300, 3800, 1700, 0, 0, 0, 0,       // 18 Oc(2) 6s
    10000, 80, 0, 2000, 0, 0, 0, 0, 0, 0,            // 19 LFl 10s
};
static const uint8_t PORTC[NP] = {0, 4, 19, 16, 2, 17, 6, 3};
static const uint8_t STBC[NP] = {1, 7, 5, 18, 3, 16, 2, 17};
static const int PD[NP] = {900, 560, 380, 275, 205, 155, 120, 96};
static const int PC[NP] = {-30, -15, 0, 10, 10, 10, 5, 0};

// knobs, opening where the Lab opens them
float bearing = 0.0f;
float buoys = 2.0f;
float chopk = 0.0f;
float murkk = 0.06f;

int16_t SIN[1024];
int32_t EXPT[256];
int32_t GL[256];
int32_t IW[128];
uint8_t TM[8192];
int32_t LAMP[24];

uint16_t* R = nullptr;  // the light, 64 x 128 each, from PFMem
uint16_t* G = nullptr;
uint16_t* B = nullptr;

uint32_t rs = 1u;
bool built = false, first = true;
uint32_t tr = 0u;
int32_t acc = 0;
int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
int n = 0;
uint8_t kind[NL], col[NL], code[NL], won[NL];
int8_t pair[NL];
int32_t xw[NL], dist[NL], ht[NL], pw[NL], lt[NL], rate[NL], off[NL], bob[NL], wl[NL], tw[NL];
uint8_t sea[256], sea2[256];
int32_t land[160];
int32_t ph[2];
int32_t sw8 = 0, swv = 0, hd8 = 0, hdv = 0;
int32_t ax8[4], av[4];
int32_t wt = 0;
int32_t ship = 0, sx = 0, sx8 = 0, sd = 0, sl = 0, sv = 0, snext = 0;
int32_t fon = 0, fx = 0, fvx = 0, fw = 0, fogA = 0, fnext = 0;
int32_t MX[W], GA[W];
int32_t gy[3], gx[3], gw[3], gs[3], gv[3];
int32_t gnext = 0;
int32_t grp[256];
int32_t gq = 0, gn = 0;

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
  for (int i = 0; i < 8192; i++) {
    const int x = i * 8;
    const int v = (300 * x) / (x + 1400);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int c = 0; c < 8; c++) {
    const int r = COL[c * 3];
    const int g = COL[c * 3 + 1];
    const int b = COL[c * 3 + 2];
    LAMP[c * 3] = r + ((g + b) >> 4);
    LAMP[c * 3 + 1] = g + ((r + b) >> 4);
    LAMP[c * 3 + 2] = b + ((r + g) >> 4);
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
  wl[i] = 0;
  won[i] = 0;
  tw[i] = 0;
  const uint32_t per = (uint32_t)CODES[cd * 10];
  lt[i] = (int32_t)(rnd() % per) << 8;
  rate[i] = (k == K_TOWN || k == K_WIN || cd == 10) ? 4096 : 4040 + (int)(rnd() % 113u);
  off[i] = (int32_t)(rnd() & 255u);
  bob[i] = (int32_t)(rnd() & 1023u);
}

// the next swell group strength into the ring at e
static void feed(int e) {
  gn += (int)(rnd() % 513u) - 256 - (gn >> 3);
  int v = 256 + ((gn * 110) >> 8);
  if (v < 40) v = 40;
  if (v > 520) v = 520;
  grp[e & 255] = v;
}

template <typename T>
static inline void swapAt(T* a, int i, int j) {
  const T t = a[i];
  a[i] = a[j];
  a[j] = t;
}

// order the lights far to near, so nearer ones draw over farther ones
static void sortFar() {
  for (int i = 1; i < n; i++)
    for (int j = i; j > 0 && dist[j - 1] < dist[j]; j--) {
      swapAt(kind, j, j - 1);
      swapAt(col, j, j - 1);
      swapAt(code, j, j - 1);
      swapAt(pair, j, j - 1);
      swapAt(xw, j, j - 1);
      swapAt(dist, j, j - 1);
      swapAt(ht, j, j - 1);
      swapAt(pw, j, j - 1);
      swapAt(lt, j, j - 1);
      swapAt(rate, j, j - 1);
      swapAt(off, j, j - 1);
      swapAt(bob, j, j - 1);
      swapAt(wl, j, j - 1);
      swapAt(won, j, j - 1);
      swapAt(tw, j, j - 1);
    }
}

void setup() {
  if (!R) R = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!G) G = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!B) B = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  buildTables();
  n = 0;
  acc = 0;
  wt = 0;
  sw8 = swv = hd8 = hdv = 0;
  for (int j = 0; j < 4; j++) ax8[j] = av[j] = 0;
  ship = sx = sx8 = sd = sl = sv = snext = 0;
  fon = fx = fvx = fw = fogA = fnext = 0;
  for (int j = 0; j < 3; j++) gy[j] = gx[j] = gw[j] = gs[j] = gv[j] = 0;
  gnext = 0;
  gq = gn = 0;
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
  // the town along the shore and up the hill, and the windows on the hill
  for (int k = 0; k < 32; k++) {
    const bool win = (k & 3) == 2;
    const int d = 2000 + (int)(rnd() % 400u);
    const int x = -1150 + (k * 3000) / 32 + (int)(rnd() % 80u) - 40;
    const int xs = 32 + (x * FX) / (d * 16) + 48;
    const int top = land[xs < 0 ? 0 : xs > 159 ? 159 : xs];
    const int hmax = (WY - d * (WY / LANDD - top + 10)) / FYH;
    const int h = 40 + (hmax > 60 ? (int)(rnd() % (uint32_t)(hmax - 40)) : 0);
    if (win) {
      const int p = 90 + (int)(rnd() % 90u);
      addLight(K_WIN, 5, 10, -1, x, d, h, p);
      const int i = n - 1;
      won[i] = (rnd() & 3u) != 0 ? 1 : 0;
      wl[i] = won[i] ? 256 : 0;
    } else {
      const int p = 130 + (int)(rnd() % 140u);
      addLight(K_TOWN, 4, 10, -1, x, d, h, p);
      if ((k & 3) == 0) {
        ht[n - 1] = 45;
        pw[n - 1] = 240;
      }
    }
  }
  addLight(K_SECTOR, 2, 12, -1, 40, 1300, 110, 260);
  addLight(K_PIER, 0, 8, -1, -230, 1180, 90, 230);
  addLight(K_PIER, 1, 8, -1, 230, 1180, 90, 230);
  addLight(K_LEAD, 5, 10, -1, 0, 1100, 150, 250);
  addLight(K_MARK, 2, 13, -1, 700, 700, 40, 210);
  for (int k = 0; k < NP; k++) {
    addLight(K_BUOY, 0, PORTC[k], k, PC[k] - HALFW, PD[k], 15, 340);
    addLight(K_BUOY, 1, STBC[k], k, PC[k] + HALFW, (PD[k] * 270) >> 8, 15, 340);
    if (k == 4) addLight(K_MARK, 3, 14, -1, -430, 260, 15, 190);
  }
  // the other boats lying in the anchorage either side of the channel
  addLight(K_ANCHOR, 2, 10, 0, -110, 180, 60, 170);
  addLight(K_ANCHOR, 2, 10, 1, 150, 240, 60, 160);
  addLight(K_ANCHOR, 2, 10, 2, -260, 420, 70, 170);
  addLight(K_ANCHOR, 2, 10, 3, 300, 520, 60, 160);
  // marks off the channel that the Buoys knob lights last
  addLight(K_BUOY, 2, 13, 8, 124, 330, 20, 300);
  addLight(K_BUOY, 3, 14, 8, -127, 150, 15, 280);
  addLight(K_BUOY, 0, 1, 9, -94, 104, 15, 280);
  addLight(K_BUOY, 2, 5, 9, 98, 125, 15, 280);
  sortFar();
  for (int i = 0; i < 2; i++) ph[i] = (int32_t)(rnd() & 1023u) << 10;
  snext = 20000 + (int)(rnd() % 40000u);
  fnext = 60000 + (int)(rnd() % 120000u);
  gnext = 1000 + (int)(rnd() % 3000u);
  for (int i = 0; i < 256; i++) feed(i);
  gq = 255 << 4;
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
  ph[0] = (ph[0] + ((ms * 263) >> 4)) & 0xfffff;
  ph[1] = (ph[1] + ((ms * 2900) >> 4)) & 0xfffff;
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    wt++;
    // someone comes home and puts a light on, or goes out
    if ((rnd() & 1023u) < 4u) {
      const int j = (int)(rnd() % (uint32_t)n);
      if (kind[j] == K_WIN) {
        if (!won[j]) won[j] = 1;
        else if (rnd() % 3u == 0u) won[j] = 0;
      }
    }
    for (int j = 0; j < n; j++) {
      if (kind[j] != K_WIN) continue;
      const int t = won[j] ? 256 : 0;
      wl[j] += ((t - wl[j]) * STEP) / 160;
    }
    // the lights past a kilometre twinkle
    for (int j = 0; j < n; j++) {
      if (dist[j] < 1000) continue;
      tw[j] += ((int)(rnd() & 255u) - 128) - (tw[j] >> 2);
    }
    // the boat sheers on its cable and swings its head
    swv += -((sw8 * 202) / 1048576) - ((swv * 1885) / 1048576) + (int)(rnd() % 181u) - 90;
    sw8 += (swv * 1311) / 65536;
    hdv += -((hd8 * 518) / 1048576) - ((hdv * 3293) / 1048576) + (int)(rnd() % 401u) - 200;
    hd8 += (hdv * 1311) / 65536;
    for (int j = 0; j < 4; j++) {
      av[j] += -((ax8[j] * 202) / 1048576) - ((av[j] * 1885) / 1048576) + (int)(rnd() % 251u) - 125;
      ax8[j] += (av[j] * 1311) / 65536;
    }
    if (hd8 > 40960) hd8 = 40960;
    if (hd8 < -40960) hd8 = -40960;
    // the swell rolls nearer
    gq++;
    if ((gq & 15) == 0) feed(gq >> 4);
    // the waves never come back the same
    sea[((uint32_t)wt * 37u) & 255u] = (uint8_t)(rnd() & 255u);
    sea2[((uint32_t)wt * 91u) & 255u] = (uint8_t)(rnd() & 255u);
    // a ship
    if (ship) {
      sx8 += (ship * sv * STEP) / 1000;
      sx = sx8 >> 8;
      const int lim = sd + (sd >> 2) + sl;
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
        sv = (30 + (int)(rnd() % 30u)) << 8;
        sx = -ship * (sd + (sd >> 2) + sl);
        sx8 = sx << 8;
      }
    }
    // cat's paws
    for (int j = 0; j < 3; j++) {
      if (!gs[j]) continue;
      gy[j] += (gv[j] * (gy[j] - HZ16 + 160)) >> 12;
      if (gy[j] > (H + 48) * 16) gs[j] = 0;
    }
    gnext -= STEP;
    if (gnext <= 0) {
      int j = 0;
      while (j < 3 && gs[j]) j++;
      if (j < 3) {
        gy[j] = HZ16 + 64 + (int)(rnd() % 240u);
        gx[j] = (int)(rnd() % 1536u) - 256;
        gw[j] = 200 + (int)(rnd() % 400u);
        gs[j] = 110 + (int)(rnd() % 147u);
        gv[j] = 14 + (int)(rnd() % 18u);
      }
      gnext = 2500 + (int)(rnd() % 8000u);
    }
    // a fog bank
    if (fon) {
      fx += fvx;
      if ((fvx > 0 && fx - fw > W << 8) || (fvx < 0 && fx + fw < 0)) {
        fon = 0;
        fnext = 90000 + (int)(rnd() % 170000u);
      }
    } else {
      fnext -= STEP;
      if (fnext <= 0) {
        const int dir = (rnd() & 1u) ? 1 : -1;
        fw = (14 + (int)(rnd() % 17u)) << 8;
        fogA = 1100 + (int)(rnd() % 1600u);
        fx = dir > 0 ? -fw : (W << 8) + fw;
        fvx = dir * (5 + (int)(rnd() % 9u));
        fon = 1;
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
  int v = R[p] + ((LAMP[c * 3] * a) >> 3);
  R[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = G[p] + ((LAMP[c * 3 + 1] * a) >> 3);
  G[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = B[p] + ((LAMP[c * 3 + 2] * a) >> 3);
  B[p] = (uint16_t)(v > 65535 ? 65535 : v);
}

static inline void put(int p, int ar, int ag, int ab) {
  int v = R[p] + ar;
  R[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = G[p] + ag;
  G[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = B[p] + ab;
  B[p] = (uint16_t)(v > 65535 ? 65535 : v);
}

// the night sky's blue, lost as the air thickens past the opening's haze
static inline int navy(int nv, int m) {
  return 30 + ((nv * (m < 2048 ? 256 : 256 - ((m - 2048) >> 3))) >> 8);
}

// a pixel of sky or sea, mixed the way the lamps are
static inline void base(int p, int r, int g, int b) {
  R[p] = (uint16_t)(r + ((g + b) >> 4));
  G[p] = (uint16_t)(g + ((r + b) >> 4));
  B[p] = (uint16_t)(b + ((r + g) >> 4));
}

// a row of one colour
static void fill(int p0, int r, int g, int b) {
  const uint16_t mr = (uint16_t)(r + ((g + b) >> 4));
  const uint16_t mg = (uint16_t)(g + ((r + b) >> 4));
  const uint16_t mb = (uint16_t)(b + ((r + g) >> 4));
  for (int x = 0; x < W; x++) {
    R[p0 + x] = mr;
    G[p0 + x] = mg;
    B[p0 + x] = mb;
  }
}

static int isqrt(int v) {
  if (v <= 0) return 0;
  int x = v;
  int y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + v / x) >> 1;
  }
  return x;
}

// 16 ln v rounded up, 11 for each doubling of v
static int reach(int v) {
  if (v <= 1) return 11;
  const int h = 31 - __builtin_clz((unsigned)v);
  return (h > 23 ? 23 : h) * 11 + 11;
}

// a light's glow: a core and a halo, each a Gaussian of width wc and wh
// (1/16 LED), the halo ah/256 of the core
static void glow(int x16, int y16, int I, int c, int wc, int wh, int ah) {
  const int ic = (16 << 16) / (wc * wc);
  const int ih = (16 << 16) / (wh * wh);
  const int lc = (255 << 16) / ic;
  const int lh = (255 << 16) / ih;
  const int jc0 = reach(I / 3);
  const int jh0 = reach(((I * ah) >> 8) / 3);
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
      add(py * W + px, a, c);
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

// the gusts that reach the column at x16: where each lies on the water,
// how far it reaches up and down (1/16 LED) and how hard it blows there, Q8
int cgn = 0;
int32_t cgy[3], cgh[3], cgi[3], cgs[3];
static void gustsAt(int x16) {
  cgn = 0;
  for (int j = 0; j < 3; j++) {
    const int s = gs[j];
    if (!s) continue;
    const int depth = gy[j] - HZ16 + 32;
    const int ww = 48 + ((gw[j] * depth) >> 11);
    int dx = x16 - gx[j];
    if (dx < 0) dx = -dx;
    if (dx >= ww) continue;
    const int hh = 24 + (depth >> 3);
    cgy[cgn] = gy[j];
    cgh[cgn] = hh;
    cgi[cgn] = (256 << 16) / hh;
    cgs[cgn] = (s * (256 - (dx * 256) / ww)) >> 8;
    cgn++;
  }
}

// how hard those gusts blow at y16 down the column, Q8
static int gustRow(int y16) {
  int g = 0;
  for (int j = 0; j < cgn; j++) {
    int dy = y16 - cgy[j];
    if (dy < 0) dy = -dy;
    if (dy >= cgh[j]) continue;
    g += (cgs[j] * (256 - ((dy * cgi[j]) >> 16))) >> 8;
  }
  return g > 256 ? 256 : g;
}

// the column a light lays down the water
static void column(int h, int o, int x16, int d, int I, int c, int chop, int murk, int swy) {
  if (I < 4) return;
  const int ym = HZ16 + (WY + h * FYH) / d;
  const int yw = HZ16 + WY / d;
  int near = 3000 / d;
  if (near > 12) near = 12;
  gustsAt(x16);
  int L = 4 + ((((chop * chop) >> 12) * 124) >> 12) + ((gustRow(ym) * 56) >> 8);
  L = (L * (4096 - (murk >> 1))) >> 12;
  if (L < 2) L = 2;
  const int Lq = L << 4;
  const int iL = (256 << 16) / Lq;
  const int iU = (160 << 16) / Lq;
  const int fl = isqrt((reach(I / 4) << 16) / 56) + 1;
  int y0 = (yw >> 4) + 1;
  if (y0 <= HZ) y0 = HZ + 1;
  int y1 = (ym + ((fl * Lq) >> 8)) >> 4;
  if (y1 > (ym >> 4) + L) y1 = (ym >> 4) + L;
  if (y1 > H - 1) y1 = H - 1;
  const int thr0 = 20 + ((chop * 90) >> 12);
  const int cut = 4 + (d >> 7);
  // past the opening a rising sea scatters the shards wider apart rather
  // than widening each one, so a gale reads as sparks and not as bars
  const int hw = 8 + near + (((chop < 2048 ? chop : 2048) * 22) >> 12);
  const int sc = (chop * (40 + near * 3)) >> 12;
  const int sway = 3 + ((chop * 18) >> 12);
  const int w4 = wt >> 2;
  const int fr = wt & 3;
  const int cr = LAMP[c * 3];
  const int cg = LAMP[c * 3 + 1];
  const int cb = LAMP[c * 3 + 2];
  for (int y = y0 & ~1; y <= y1; y += 2) {
    const int dy = (y << 4) + 16 - ym;
    const int fe = dy <= 0 ? 0 : (dy * iL) >> 16;
    const int far = fe > 256 ? 256 : fe;
    const int k = ((y >> 1) * 5 + o - w4) & 255;
    const int g = (sea[k] * (4 - fr) + sea[(k + 1) & 255] * fr) >> 2;
    const int gg = cgn ? gustRow((y << 4) + 16) : 0;
    const int pq = gq - 16 - (y << 4) - (o << 2);
    const int pe = pq >> 4;
    const int pf = pq & 15;
    const int sg = (grp[pe & 255] * (16 - pf) + grp[(pe + 1) & 255] * pf) >> 4;
    int thr = thr0 + ((far * 70) >> 8) - ((gg * 60) >> 8) - ((sg - 256) >> 3);
    if (thr < 0) thr = 0;
    if (g < thr) continue;
    const int e = dy < 0 ? (-dy * iU) >> 16 : (fe * fe * 56) >> 16;
    if (e > 255) continue;
    const int gl = 96 + (((g - thr) * GL[thr]) >> 8);
    const int a0 = (((((I * EXPT[e]) >> 16) * gl) >> 8) * sg) >> 8;
    if (a0 < cut) continue;
    const int k2 = (k + 37) & 255;
    const int ws = hw + ((sea2[k2] * hw) >> 8) + ((hw * gg) >> 8);
    const int scg = sc + ((gg * (24 + near * 3)) >> 8);
    const int cx = x16 + (((((sea2[(k2 + 91) & 255] - 128) * scg) >> 7) * (far + 32)) >> 8) + ((SIN[(y * 24 + swy) & 1023] * sway) >> 14);
    const int iw = IW[ws + 8];
    const int jm = reach(a0 / 3);
    const int dxm = jm < 48 ? (jm * (ws + 8) * 1366) >> 16 : ws + 8;
    const int xl = (cx - dxm) >> 4;
    const int xr = (cx + dxm) >> 4;
    const bool top = y >= y0;
    const bool low = y + 1 <= y1;
    for (int x = xl < 0 ? 0 : xl; x <= xr && x < W; x++) {
      int dx = (x << 4) + 8 - cx;
      if (dx < 0) dx = -dx;
      const int a = (a0 * EXPT[(dx * iw) >> 12]) >> 16;
      const int ar = (cr * a) >> 3;
      const int ag = (cg * a) >> 3;
      const int ab = (cb * a) >> 3;
      if (top) put(y * W + x, ar, ag, ab);
      if (low) put((y + 1) * W + x, ar, ag, ab);
    }
  }
}

// how thick the fog bank lies over x16, Q12
static int fogAt(int x16) {
  if (!fon) return 0;
  int u = (x16 << 4) - fx;
  if (u < 0) u = -u;
  if (u >= fw) return 0;
  const int q = (u << 8) / fw;
  const int b = 256 - ((q * q) >> 8);
  return (fogA * ((b * b) >> 8)) >> 8;
}

// what is left of a light after 500 m of air, Q12
static int visOf(int murk) {
  if (murk < 2048) return 3715 - ((murk * 765) >> 11);
  // the haze thickens slowly past the opening and turns to fog only over
  // the knob's last quarter
  const int t = murk - 2048;
  if (t < 256) return 2950 - ((t * 2594) >> 11);
  return 2950 - 324 - ((((t - 256) * (t - 256)) / 1792) * 2270) / 1792;
}

// a ship crossing behind the near buoys
static void drawShip(int bx, int yaw, int chop, int swy) {
  if (!ship) return;
  const int d = sd;
  const int xb = sx;
  const int xs = sx - ship * sl;
  const int xa = xb < xs ? xb : xs;
  const int xz = xb < xs ? xs : xb;
  const int x0 = (512 + yaw + ((xa - bx) * FX) / d) >> 4;
  const int x1 = (512 + yaw + ((xz - bx) * FX) / d) >> 4;
  const int xm = (x0 + x1) >> 1;
  const int murk = MX[xm < 0 ? 0 : xm > W - 1 ? W - 1 : xm];
  const int m2 = (murk * murk) >> 12;
  const int vis = visOf(murk);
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
  const int wh = 14 + near + (m2 < 1152 ? (m2 * 56) >> 12 : 15 + (((m2 - 1152) * 28) >> 12));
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
    column(lh[k], (k * 77 + sd) & 255, x16, d, (I * 200) >> 8, lc[k], chop, murk, swy);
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
  const int haze = (k4s + 4096) >> 1;
  const int np16 = k2s < 8192 ? (k2s * 96) >> 13 : 96 + (((k2s - 8192) * 64) >> 13);
  const int bx = ((k1s * 190) >> 12) + (sw8 >> 8);
  const int yaw = hd8 >> 8;
  const int swy = ph[1] >> 10;
  int gm = 0;
  int gmin = 4096;
  for (int x = 0; x < W; x++) {
    const int m = haze + fogAt((x << 4) + 8);
    MX[x] = m > 4096 ? 4096 : m;
    GA[x] = 60 + ((MX[x] * 70) >> 12);
    if (GA[x] > gm) gm = GA[x];
    if (GA[x] < gmin) gmin = GA[x];
  }
  // with no fog bank over the water every column glows alike
  const bool even = gmin == gm;
  const int ys = HZ16 + WY / LANDD;
  for (int y = 0; y < H; y++) {
    const int u = (y << 4) + 8 - ys;
    const int p0 = y * W;
    if (u < 0) {
      int k = (-u * 3) >> 4;
      if (k > 255) k = 255;
      const int e = EXPT[k];
      // night above, a navy the headland and the hill stand black against
      const int nv = (170 * (65536 - e)) >> 16;
      if (even) {
        const int a = (gm * e) >> 16;
        fill(p0, 8 + a * 3, 10 + a * 2, navy(nv, MX[0]) + a * 2);
        continue;
      }
      for (int x = 0; x < W; x++) {
        const int a = (GA[x] * e) >> 16;
        base(p0 + x, 8 + a * 3, 10 + a * 2, navy(nv, MX[x]) + a * 2);
      }
      continue;
    }
    int k = (u * 2) >> 4;
    if (k > 255) k = 255;
    const int e = EXPT[k];
    if (18 + ((gm * 2 * e) >> 16) < 40) {
      if (even) {
        const int a = (gm * e) >> 16;
        fill(p0, 2 + a * 2, 5 + a, 18 + a * 2);
        continue;
      }
      for (int x = 0; x < W; x++) {
        const int a = (GA[x] * e) >> 16;
        base(p0 + x, 2 + a * 2, 5 + a, 18 + a * 2);
      }
      continue;
    }
    const int dd = WY / (u + 8);
    const int dash = (4096 * 16) / (dd + 40);
    const int seed = (sea[(dd >> 2) & 255] + (wt >> 3)) & 255;
    const int lo = 256 - ((chop * 200) >> 12);
    const int hi = 120 + ((chop * 400) >> 12);
    const int xo = (bx * 4096) / (dd * 4 + 1);
    int a = (gm * e) >> 16;
    int sr = 0, sg = 0, sb = 0;
    for (int x = 0; x < W; x++) {
      if (x == 0 || !even) {
        if (!even) a = (GA[x] * e) >> 16;
        const int r = 2 + a * 2;
        const int g = 5 + a;
        const int b = 18 + a * 2;
        sr = r + ((g + b) >> 4);
        sg = g + ((r + b) >> 4);
        sb = b + ((r + g) >> 4);
      }
      const int q = ((((x << 4) - 512 - yaw) * dash) >> 12) + xo;
      const int f = sea2[(seed + (q >> 4)) & 255];
      int m = lo + ((f * hi) >> 8) - 128;
      if (m < 0) m = 0;
      R[p0 + x] = (uint16_t)((sr * m) >> 8);
      G[p0 + x] = (uint16_t)((sg * m) >> 8);
      B[p0 + x] = (uint16_t)((sb * m) >> 8);
    }
  }
  // the coast, black against the sky's glow, lost as the air thickens
  for (int x = 0; x < W; x++) {
    int c16 = (x << 4) - yaw + (bx * FX) / LANDD + 48 * 16;
    if (c16 < 0) c16 = 0;
    if (c16 > 158 * 16) c16 = 158 * 16;
    const int c = c16 >> 4;
    const int f = c16 & 15;
    const int hh = (land[c] * (16 - f) + land[c + 1] * f) >> 4;
    const int top = ys - hh;
    const int hide = (MX[x] * MX[x]) >> 16;
    for (int y = top >> 4; y <= ys >> 4; y++) {
      if (y < 0) continue;
      const int p = y * W + x;
      if (y == top >> 4) {
        const int k = 16 - (top & 15);
        R[p] = (uint16_t)((R[p] * (16 - k) + ((R[p] * hide) >> 8) * k) >> 4);
        G[p] = (uint16_t)((G[p] * (16 - k) + ((G[p] * hide) >> 8) * k) >> 4);
        B[p] = (uint16_t)((B[p] * (16 - k) + ((B[p] * hide) >> 8) * k) >> 4);
      } else {
        R[p] = (uint16_t)((R[p] * hide) >> 8);
        G[p] = (uint16_t)((G[p] * hide) >> 8);
        B[p] = (uint16_t)((B[p] * hide) >> 8);
      }
    }
  }
  // the lights, far to near, the ship at its distance
  bool shipDone = ship == 0;
  for (int i = 0; i < n; i++) {
    const int d = dist[i];
    if (!shipDone && d < sd) {
      shipDone = true;
      drawShip(bx, yaw, chop, swy);
    }
    int lv = level(i);
    if (lv == 0) continue;
    const int kd = kind[i];
    int c = col[i];
    if (kd == K_WIN) lv = (lv * wl[i]) >> 8;
    if (kd == K_BUOY) {
      const int k = pair[i];
      const int f = np16 - (k < NP ? NP - 1 - k : k) * 16;
      if (f <= 0) continue;
      if (f < 16) lv = (lv * f) >> 4;
    }
    if (kd == K_SECTOR) {
      if (bx < -55) c = 0;
      else if (bx > 55) c = 1;
    }
    const int xwi = kd == K_ANCHOR ? xw[i] + (ax8[pair[i]] >> 8) : xw[i];
    const int x16 = 512 + yaw + ((xwi - bx) * FX) / d;
    if (x16 < -400 || x16 > 1424) continue;
    const int murk = MX[x16 < 0 ? 0 : x16 > 1023 ? W - 1 : x16 >> 4];
    const int m2 = (murk * murk) >> 12;
    const int vis = visOf(murk);
    int y16 = HZ16 + (WY - ht[i] * FYH) / d;
    if (kd == K_BUOY || kd == K_MARK) y16 += (SIN[(bob[i] + (ph[0] >> 10)) & 1023] * (2 + ((chop * 10) >> 12))) >> 14;
    const int pn = d < 560 ? (pw[i] * 560) / d : pw[i];
    const int I = (((((pn * lv) >> 8) * through(d, vis)) >> 12) * (256 + (tw[i] >> 1))) >> 8;
    if (I < 3) continue;
    int near = 3000 / d;
    if (near > 12) near = 12;
    const int wc = 6 + (near >> 1) + ((murk * 6) >> 12);
    // past the opening's haze the halo swells at half the rate, so in fog
    // the near lanterns grow into balls that still keep apart
    int wh = 14 + near + (m2 < 1152 ? (m2 * 56) >> 12 : 15 + (((m2 - 1152) * 28) >> 12));
    int ah = 8 + ((m2 * 90) >> 12);
    if (kd == K_HOUSE) {
      wh += (m2 * 170) >> 12;
      ah += (m2 * 50) >> 12;
    }
    glow(x16, y16, I, c, wc, wh, ah);
    // the town's doubles are laid as the opening's haze leaves them whatever
    // the air, so clear air sharpens its lamps alone and never fuses their
    // thirty-two doubles into one slab under the skyline
    int mc = murk;
    int Ic = I;
    if ((kd == K_TOWN || kd == K_WIN) && murk < 2048) {
      mc = 2048;
      Ic = (((((pn * lv) >> 8) * through(d, visOf(2048))) >> 12) * (256 + (tw[i] >> 1))) >> 8;
    }
    column(ht[i], off[i], x16, d, (Ic * (230 - ((mc * 90) >> 12))) >> 8, c, chop, mc, swy);
  }
  if (!shipDone) drawShip(bx, yaw, chop, swy);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      PFCanvas::setPixel(x, y, TM[R[p] >> 3], TM[G[p] >> 3], TM[B[p] >> 3]);
    }
  }
  PFCanvas::present();
}
}  // namespace LightList
