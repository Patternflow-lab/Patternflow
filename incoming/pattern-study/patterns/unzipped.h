// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Unzipped
// Author:  patternflow-lab
// Lineage: original, pattern round 645
// Twin:    incoming/pattern-study/patterns/unzipped.js (the JavaScript is the source of truth)
// Round:   645
//
// The device's copy of Unzipped, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine, the reflection's shade
// by phase, the pleats' pitch and 256 shades of three metals, and takes 6 KB
// from the heap for the shades of the six skins' vinyl. A skin keeps where
// its zips lie at each step along them, worked out once when the skin is made
// or Stray moves. A frame goes down the pile from the top skin; each row of a
// skin that still has an LED to draw is cut into strips of vinyl and gaps
// from its zips' positions, and an LED is drawn once: vinyl costs a sine, a
// reflection and a colour read and three multiplications, a gap costs up to
// four multiplications for the shadow it casts. A slider and its tab are
// drawn over the box that holds them. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Unzipped {
const char* NAME = "Unzipped";
const char* const KNOB_LABELS[4] = {"Gape", "Zips", "Stray", "Teeth"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t NL = 6;        // skins held: the last is always shut
constexpr int32_t NZ = 4;        // most zips on a skin
constexpr int32_t HM = 128;      // the longest a zip runs

// the knobs' anchors at -1, 0 and 1
static const int32_t GA[3] = {24, 140, 270};    // how fast a gap widens behind its slider, of 256
static const int32_t THA[3] = {262, 104, 58};   // how far a skin's slowest slider has gone when the next skin starts, of 256
static const int32_t SLA[3] = {0, 115, 190};    // the most a zip slants, of 256
static const int32_t AMA[3] = {0, 300, 860};    // how far it swings to each side, LEDs Q6
static const int32_t WFA[3] = {11, 12, 17};     // how often it swings, 1024ths of a turn a LED
static const int32_t TPA[3] = {128, 270, 800};  // from one tooth to the next on the same side, LEDs Q6
static const int32_t TWA[3] = {58, 166, 430};   // how far a tooth reaches from the middle, LEDs Q6
static const int32_t TEA[3] = {84, 146, 250};    // how wide the tape beside the teeth is, LEDs Q6

// the vinyl: each colour in shade, in plain light and in full light, and which metals go with it
constexpr int32_t NC = 10;
static const uint8_t VC[NC][9] = {
    {104, 0, 62, 255, 28, 118, 255, 96, 170},      // pink
    {8, 8, 112, 26, 62, 255, 80, 140, 255},        // cobalt
    {116, 12, 0, 255, 92, 0, 255, 150, 44},        // orange
    {0, 46, 66, 0, 186, 172, 80, 236, 216},        // teal
    {128, 46, 0, 255, 200, 16, 255, 234, 96},      // lemon
    {38, 0, 92, 128, 44, 244, 178, 114, 255},      // violet
    {82, 0, 20, 234, 18, 26, 255, 78, 62},         // scarlet
    {0, 66, 50, 84, 230, 124, 164, 255, 184},      // mint
    {116, 62, 44, 248, 220, 178, 255, 244, 220},   // cream
    {5, 4, 14, 34, 30, 54, 84, 84, 128},           // black
};
static const uint8_t CP[NC] = {5, 5, 4, 1, 7, 0, 0, 3, 0, 1};  // the colour each leans toward, so no two skins match
static const uint8_t CK[NC] = {0, 1, 0, 2, 3, 1, 0, 2, 3, 4};  // the kin a colour belongs to: two kin never follow each other
static const uint8_t CM[NC] = {3, 5, 2, 5, 6, 3, 3, 5, 5, 7};  // brass 1, nickel 2, copper 4
static const uint8_t MC[3][9] = {
    {84, 34, 0, 238, 164, 44, 255, 214, 118},      // brass
    {44, 50, 74, 184, 196, 220, 232, 240, 255},    // nickel
    {88, 22, 8, 236, 122, 74, 255, 186, 146},      // copper
};

float gapeK = 0.0f, zipsK = 2.0f, strayK = 0.0f, teethK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];     // Q8
static int16_t GL[1024];      // what the reflection adds to a LED's shade by its phase
static int16_t FQ[257];       // how fast the pleats' phase runs from an edge by how much of the room is taken
static int32_t RM[3 * 256];   // the metals by shade, 0xRRGGBB
static int32_t GP[258];       // the gap by how far the slider has gone past, LEDs Q6
static int32_t* RV = nullptr;  // each skin's vinyl by shade
alignas(4) static uint8_t SB[N];  // the light left on a LED under the skins drawn so far, 0 once it is drawn
static bool tablesBuilt = false;

struct Skin {
  int32_t ax, al, ac;  // 0 its zips run down the panel, 1 across it; the length they run and the width they share
  int32_t n, met, on;
  int32_t* RV;     // its colours by shade
  int32_t gp, gv;  // where its reflection lies, 1024ths of a turn Q8, and how that drifts
  int32_t gs, gb;  // which way it slants and how it bows along the skin
  int32_t u[4];    // its throws for slant, swing, how often and where from
  int32_t need;    // how far the halves have to drop to be off the panel, LEDs Q6
  int16_t C[NZ][HM];  // where each zip lies at each step along it, LEDs Q6
  int16_t SC[HM];     // how much longer the zip is than the step, Q6
  uint16_t PH[HM];    // how far along the zip the step is, LEDs Q6
  int32_t o[NZ], d[NZ], s[NZ], T[NZ], w[NZ], A[NZ], Aw[NZ], rel[NZ], rv[NZ], bt[NZ], bs[NZ], bw[NZ];
  int32_t sd[NZ], os[NZ];  // which half its slider hangs on, and how far off the zip that is, LEDs Q6
};
static Skin L[NL];

static int32_t top = 0, bag = 0, last = 9, g1 = 9999, s3 = 9999, nzs = 2, init = 0, acc = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

// the square root of a non-negative integer, rounded down
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

// a surface's colours by shade, 0 dark to 255 the lamp itself, as 0xRRGGBB
static void ramp(int32_t* T, const uint8_t* K) {
  for (int32_t v = 0; v < 256; v++) {
    int32_t rgb = 0;
    for (int32_t c = 0; c < 3; c++) {
      const int32_t a = K[c], b = K[3 + c], d = K[6 + c], w = d + (((255 - d) * 205) >> 8);
      int32_t q;
      if (v < 64) q = a * (v + 16) / 80;
      else if (v < 160) q = a + (b - a) * (v - 64) / 96;
      else if (v < 208) q = b + (d - b) * (v - 160) / 48;
      else q = d + (w - d) * (v - 208) / 47;
      rgb = (rgb << 8) | q;
    }
    T[v] = rgb;
  }
}

static void tables() {
  if (tablesBuilt) return;
  if (!RV) {
    RV = (int32_t*)PFMem::alloc((size_t)NL * 256 * 4);
    if (!RV) return;
  }
  // Bhaskara's sine, 1024 to the turn, Q8
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p);
    const int32_t v = 4096 * q / (1310720 - 4 * q);
    SIN[a] = (int16_t)(a < 512 ? v : -v);
  }
  // a slow swell, and near its top the bright streak of a lamp
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t g = SIN[a];
    int32_t v = (g * 40) >> 8;
    if (g > 196) {
      const int32_t t = (g - 196) * 256 / 60;
      v += (((t * t) >> 8) * (768 - 2 * t) * 84) >> 16;
    }
    GL[a] = (int16_t)v;
  }
  for (int32_t r = 0; r <= 256; r++) FQ[r] = (int16_t)(122 * 256 / (256 - ((115 * r) >> 8)));
  for (int32_t c = 0; c < 3; c++) ramp(RM + c * 256, MC[c]);
  tablesBuilt = true;
}

static uint32_t rnd32() { return (uint32_t)esp_random(); }
static uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

// where a skin's zips lie, from its throws and the Stray knob
static void lay(Skin& l) {
  const int32_t sl = (at3(SLA, k3) * l.u[0]) >> 8, wf = (at3(WFA, k3) * l.u[2]) >> 6;
  const int32_t am = ((at3(AMA, k3) * l.u[1]) >> 8) * 3 / (l.n + 2);
  const int32_t n = l.n, al = l.al, ac = l.ac << 6, pitch = ac / n;
  int32_t need = 0, ph = 0;
  for (int32_t i = 0; i < al; i++) {
    const int32_t w = ((sl * (i - (al >> 1))) >> 2) + ((am * SIN[(((i * wf) >> 2) + l.u[3]) & 1023]) >> 8);
    for (int32_t j = 0; j < n; j++) l.C[j][i] = (int16_t)(pitch * j + (pitch >> 1) + ((pitch * l.o[j]) >> 8) + w);
    const int32_t a = l.C[0][i], b = ac - l.C[n - 1][i];
    if (a > need) need = a;
    if (b > need) need = b;
  }
  for (int32_t i = 0; i < al; i++) {
    const int32_t d = i < al - 1 ? l.C[0][i + 1] - l.C[0][i] : l.C[0][i] - l.C[0][i - 1];
    const int32_t q = isqrt(4096 + d * d);
    l.SC[i] = (int16_t)q;
    l.PH[i] = (uint16_t)ph;
    ph += q;
  }
  l.need = need;
}

// how many zips a skin gets
static int32_t count() {
  const int32_t k = (k2 + 128) >> 8;
  return k == 0 ? 1 : k == 1 ? 1 + rndi(2) : k;
}

static void zips(Skin& l) {
  l.n = count();
  for (int32_t j = 0; j < NZ; j++) {
    l.o[j] = l.n == 1 ? rndi(81) - 40 : rndi(41) - 20;
    l.d[j] = rndi(100) < 62 ? 1 : -1;
    l.s[j] = -8 * 256;
    l.T[j] = -8 * 256;
    l.w[j] = j == 0 ? 1 : 1 + rndi(70);
    l.A[j] = 256 << 8;
    l.Aw[j] = 0;
    l.rel[j] = 0;
    l.rv[j] = 0;
    l.bt[j] = 0;
    l.sd[j] = -1;
    l.os[j] = 0;
  }
  lay(l);
}

// a fresh skin at the bottom of the pile
static void skin(Skin& l) {
  // a colour from the bag that is no kin of the one above it and not one of the last four
  if (bag == 0) bag = (1 << NC) - 1;
  int32_t no = 0;
  for (int32_t i = 0; i < 16; i += 4) no |= 1 << ((last >> i) & 15);
  for (int32_t i = 0; i < NC; i++)
    if (CK[i] == CK[last & 15]) no |= 1 << i;
  int32_t c = rndi(NC), t = 0;
  while (t < NC && !(((bag & ~no) >> c) & 1)) {
    c = c + 1 == NC ? 0 : c + 1;
    t++;
  }
  if (t == NC) {
    // none such is left in the bag: any other colour will do
    c = rndi(NC);
    while ((no >> c) & 1) c = c + 1 == NC ? 0 : c + 1;
  }
  bag &= ~(1 << c);
  last = ((last << 4) | c) & 65535;
  const int32_t lean = rndi(100);
  uint8_t K[9];
  for (int32_t i = 0; i < 9; i++) K[i] = (uint8_t)(VC[c][i] + (((VC[CP[c]][i] - VC[c][i]) * lean) >> 8));
  l.RV = RV + (&l - L) * 256;
  ramp(l.RV, K);
  int32_t m = rndi(3);
  while (!((CM[c] >> m) & 1)) m = m == 2 ? 0 : m + 1;
  l.met = m;
  l.ax = rndi(100) < 32 ? 1 : 0;
  l.al = l.ax ? W : H;
  l.ac = l.ax ? H : W;
  l.on = 0;
  l.gp = rndi(1024) << 8;
  l.gv = 60 + rndi(90);
  if (rndi(2)) l.gv = -l.gv;
  l.gs = 3 + rndi(8);
  if (rndi(100) < 45) l.gs = -l.gs;
  l.gb = rndi(17) - 8;
  l.u[0] = 90 + rndi(167);
  if (rndi(2)) l.u[0] = -l.u[0];
  l.u[1] = 120 + rndi(137);
  l.u[2] = 200 + rndi(110);
  l.u[3] = rndi(1024);
  zips(l);
}

// the gap a zip has at a step along it, LEDs Q6: behind its slider, or where the teeth have burst
static int32_t gapAt(const Skin& l, int32_t j, int32_t i) {
  const int32_t u = l.d[j] > 0 ? l.s[j] - ((i << 8) + 128) : l.s[j] - (((l.al - i) << 8) - 128);
  int32_t g = 0;
  if (u > 0) {
    const int32_t q = u >> 8;
    g = q > 255 ? GP[256] : GP[q] + (((GP[q + 1] - GP[q]) * (u & 255)) >> 8);
    g += l.rel[j] + 1;
  }
  if (l.bt[j] > 0) {
    const int32_t t = l.bt[j], e = t < 9 ? t * 32 : 256 + ((SIN[((t - 9) * 60) & 1023] * (t < 57 ? 57 - t : 0)) >> 8);
    const int32_t h = (22 * e) >> 8, d = iabs(i - l.bs[j]);
    if (d < h) {
      const int32_t b = ((l.bw[j] * e) >> 8) * (h * h - d * d) / (h * h);
      if (b > g) g = b;
    }
  }
  return g;
}

// where the teeth have burst a slider hangs on one half, and goes over to the other when its own has
// gone; with neither left it falls
static void hang(Skin& l, int32_t j) {
  int32_t i = (l.d[j] > 0 ? l.s[j] >> 8 : l.al - (l.s[j] >> 8)) + l.d[j];
  i = i < 0 ? 0 : i > l.al - 1 ? l.al - 1 : i;
  const int32_t g = gapAt(l, j, i), c = l.C[j][i];
  const int32_t wl = c - g - (j > 0 ? l.C[j - 1][i] + gapAt(l, j - 1, i) : 0);
  const int32_t wr = (j < l.n - 1 ? l.C[j + 1][i] - gapAt(l, j + 1, i) : l.ac * 64) - c - g;
  if (wl < 64 && wr < 64) {
    if (l.s[j] > 0) l.T[j] += 300;
  } else if (l.sd[j] < 0 ? wl < 64 : wr < 64) l.sd[j] = -l.sd[j];
  l.os[j] += (l.sd[j] * g - l.os[j]) >> 3;
}

static void tick() {
  int32_t prog = 65536;
  const int32_t th = at3(THA, k1);
  for (int32_t k = 0; k < NL; k++) {
    Skin& l = L[(top + k) % NL];
    l.gp = (l.gp + l.gv) & 262143;
    if (!l.on && k < NL - 1 && prog >= th) l.on = 1;
    if (!l.on) {
      prog = 0;
      continue;
    }
    int32_t least = 65536;
    const int32_t end = (l.al + 8) << 8;
    for (int32_t j = 0; j < l.n; j++) {
      int32_t v = 0;
      if (l.s[j] < end) {
        if (--l.w[j] <= 0) {
          const int32_t r = rndi(100);
          if (r < 9 && l.s[j] > l.al * 56 && l.bt[j] == 0) l.T[j] -= (10 + rndi(18)) << 8;
          else l.T[j] += (14 + rndi(32)) << 8;
          l.w[j] = 30 + rndi(58);
          // now and then the teeth ahead let go
          if (r >= 86 && l.n < 3 && l.bt[j] == 0 && l.s[j] > 0) {
            const int32_t at = (l.s[j] >> 8) + 30 + rndi(34);
            if (at < l.al - 16) {
              l.bs[j] = l.d[j] > 0 ? at : l.al - 1 - at;
              l.bw[j] = 420 + rndi(420);
              l.bt[j] = 1;
            }
          }
        }
        v = (l.T[j] - l.s[j]) >> 4;
        v = v > 340 ? 340 : v < -300 ? -300 : v;
        l.s[j] += v;
        hang(l, j);
      } else {
        l.rv[j] += 3;
        l.rel[j] += l.rv[j];
      }
      if (l.bt[j] > 0 && l.bt[j] < 1000) l.bt[j]++;
      // the tab points the way it is pulled and swings down when the hand lets go
      const bool pull = iabs(v) > 60;
      const int32_t to = !pull ? 256 : l.ax ? (l.d[j] * v > 0 ? 0 : 512) : l.d[j] * v > 0 ? 256 : 768;
      int32_t df = (to - (l.A[j] >> 8)) & 1023;
      if (df >= 512) df -= 1024;
      l.Aw[j] += df * (pull ? 7 : 3);
      l.Aw[j] -= (l.Aw[j] + 8) >> (pull ? 3 : 4);
      l.A[j] = (l.A[j] + l.Aw[j]) & 262143;
      const int32_t p = l.s[j] / l.al;
      if (p < least) least = p;
    }
    prog = least;
  }
  // the top skin is gone once its halves are off the panel
  Skin& l = L[top];
  bool off = true;
  for (int32_t j = 0; j < l.n; j++)
    if (l.rel[j] < l.need) off = false;
  if (off) {
    skin(l);
    top = (top + 1) % NL;
  }
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gapeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &zipsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &strayK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &teethK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(gapeK, -256, 256);
  k2 = knob256(zipsK, 0, 1024);
  k3 = knob256(strayK, -256, 256);
  k4 = knob256(teethK, -256, 256);
  if (k1 != g1) {
    const int32_t g = at3(GA, k1);
    for (int32_t u = 0; u < 258; u++) GP[u] = ((g * u) >> 2) * u / (u + 14);
    g1 = k1;
  }
  const int32_t nz = (k2 + 128) >> 8;
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t k = 0; k < NL; k++) skin(L[k]);
    s3 = k3;
    nzs = nz;
    // the panel opens on a zip already a third of the way down
    Skin& l = L[0];
    for (int32_t j = 0; j < l.n; j++) {
      l.s[j] = l.al * 80 + (rndi(20) << 8);
      l.T[j] = l.s[j];
    }
    init = 1;
  }
  if (k3 != s3) {
    for (int32_t k = 0; k < NL; k++) lay(L[k]);
    s3 = k3;
  }
  // a turn of Zips changes every skin that is still shut
  if (nz != nzs) {
    for (int32_t k = 0; k < NL; k++)
      if (!L[k].on) zips(L[k]);
    nzs = nz;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void put(int32_t x, int32_t y, int32_t c) {
  PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)((c >> 8) & 255), (uint8_t)(c & 255));
}

// a slider and its tab, over its own skin and under the ones above
static void slider(const Skin& l, int32_t j, int32_t tw) {
  const int32_t al = l.al << 6, p = l.d[j] > 0 ? l.s[j] >> 2 : al - (l.s[j] >> 2);
  if (p < -1100 || p > al + 1100) return;
  int32_t i = p >> 6;
  i = i < 0 ? 0 : i > l.al - 1 ? l.al - 1 : i;
  const int32_t a = l.C[j][i] + l.os[j];
  const int32_t cx = l.ax ? p : a, cy = l.ax ? a : p;
  const int32_t an = l.A[j] >> 8, ca = SIN[(an + 256) & 1023], sa = SIN[an];
  // the body and the tab grow with the teeth; the tab is measured in LEDs Q6 of a middling one
  const int32_t hw = tw + 80, sz = 110 + tw * 17 / 20, zs = 160 + tw * 96 / 166, zi = 65536 / zs;
  const int32_t* m = RM + l.met * 256;
  // the box round the body and the tab
  const int32_t bx = l.ax ? sz + 60 : hw + (sz >> 3) + 68, by = l.ax ? hw + (sz >> 3) + 68 : sz + 60;
  const int32_t tl = (960 * zs) >> 8, tq = (166 * zs) >> 8;
  const int32_t ex = (ca * tl) >> 8, ey = (sa * tl) >> 8, tx = (iabs(sa) * tq) >> 8, ty = (iabs(ca) * tq) >> 8;
  int32_t x0 = (cx - imax(bx, tx - (ex < 0 ? ex : 0))) >> 6, x1 = (cx + imax(bx, tx + (ex > 0 ? ex : 0))) >> 6;
  int32_t y0 = (cy - imax(by, ty - (ey < 0 ? ey : 0))) >> 6, y1 = (cy + imax(by, ty + (ey > 0 ? ey : 0))) >> 6;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t q = y * W + x, lt = SB[q];
      if (lt == 0) continue;
      const int32_t rx = (x << 6) + 32 - cx, ry = (y << 6) + 32 - cy;
      const int32_t ta = (((rx * ca + ry * sa) >> 8) * zi) >> 8, tp = (iabs((ry * ca - rx * sa) >> 8) * zi) >> 8;
      int32_t v = -1;
      if (ta > 90 && ta < 900 && tp < 108) v = ta > 660 && ta < 800 && tp < 44 ? 24 : 214 - ((rx + ry) >> 5) - (tp >> 1);
      else {
        const int32_t u = (l.ax ? rx : ry) * l.d[j], w = iabs(l.ax ? ry : rx), e = hw - (u >> 3);
        if (u > -sz - 60 && u < sz + 60 && w < e + 60) {
          if (u > -sz && u < sz && w < e && w + iabs(u) < e + sz - 90) v = w < 50 ? 226 : 172 - (((rx + ry) * 5) >> 5);
          else v = 14;
        } else if (ta > 0 && ta < 960 && tp < 166) v = 14;
      }
      if (v < 0) continue;
      v = v > 250 ? 250 : v < 8 ? 8 : v;
      SB[q] = 0;
      put(x, y, m[(v * lt) >> 8]);
    }
}

// a run of vinyl along a row: the pleats' phase and the reflection's step from LED to LED
template <bool AX>
static void vinyl(const int32_t* rv, int32_t i, int32_t q0, int32_t q1, int32_t fp, int32_t df, int32_t gq, int32_t am) {
  constexpr int32_t st = AX ? W : 1, ga = AX ? 9 : 14;
  uint8_t* p = SB + (AX ? q0 * W + i : i * W + q0);
  if (am == 0) {
    // flat vinyl, beside a zip still shut, has no pleats to work out
    for (int32_t q = q0; q < q1; q++, p += st, gq += ga) {
      const int32_t lt = *p;
      if (lt == 0) continue;
      const int32_t v = 146 + GL[gq & 1023];
      *p = 0;
      put(AX ? i : q, AX ? q : i, rv[((v > 255 ? 255 : v) * lt) >> 8]);
    }
    return;
  }
  for (int32_t q = q0; q < q1; q++, p += st, fp += df, gq += ga) {
    const int32_t lt = *p;
    if (lt == 0) continue;
    const int32_t f = (SIN[fp & 1023] * am) >> 8;
    int32_t v = 146 + GL[(gq + ((f * 147) >> 8)) & 1023] + ((f * 52) >> 8);
    v = v > 255 ? 255 : v;
    *p = 0;
    put(AX ? i : q, AX ? q : i, rv[(v * lt) >> 8]);
  }
}

// a run beside a zip: the teeth of a shut one, then the tape they are sewn to. bd is how far the
// first LED is from the zip, LEDs Q6, and db which way that goes
template <bool AX>
static void tape(const int32_t* rm, const int32_t* rv, int32_t i, int32_t q0, int32_t q1, int32_t bd, int32_t db, bool shut,
                 bool own, int32_t tw, int32_t tv) {
  constexpr int32_t st = AX ? W : 1;
  uint8_t* p = SB + (AX ? q0 * W + i : i * W + q0);
  for (int32_t q = q0; q < q1; q++, p += st, bd += db) {
    const int32_t lt = *p;
    if (lt == 0) continue;
    *p = 0;
    put(AX ? i : q, AX ? q : i, shut && bd < tw ? rm[((bd < 52 || own ? tv : 34) * lt) >> 8] : rv[(58 * lt) >> 8]);
  }
}

// a skin, on the LEDs the skins above have left
template <bool AX>
static void pile(const Skin& l, const uint8_t* LF, int32_t tp, int32_t tw0, int32_t te) {
  constexpr int32_t st = AX ? W : 1, ga = AX ? 9 : 14, al = AX ? W : H, ac = AX ? H : W, acq = ac << 6;
  const int32_t n = l.n, half = (ac << 5) / n, th = tp >> 1;
  const int32_t *rv = l.RV, *rm = RM + l.met * 256;
  int32_t LO[NZ], HI[NZ], OP[NZ];  // a row's gaps, from and to, LEDs Q6
  for (int32_t i = 0; i < al; i++) {
    if (!LF[i]) continue;
    const int32_t tw = (tw0 * l.SC[i]) >> 6;
    // the gaps on this row
    for (int32_t j = 0; j < n; j++) {
      const int32_t c = l.C[j][i], g = l.on ? gapAt(l, j, i) : 0;
      LO[j] = c - g;
      HI[j] = c + g;
      OP[j] = g;
    }
    // whose tooth it is: the left half's or the right half's, and how the light falls on it
    const int32_t ph = l.PH[i] % tp;
    const bool left = ph < th;
    const int32_t tv = 222 - (left ? ph : ph - th) * 84 / th;
    const int32_t gi = i - (l.al >> 1), gp0 = (l.gp >> 8) + i * l.gs + ((gi * gi * l.gb) >> 8);
    for (int32_t j = 0; j <= n; j++) {
      // the vinyl between zip j - 1 and zip j: each LED belongs to the nearer of the two
      const int32_t A = j > 0 ? HI[j - 1] : 0, B = j < n ? LO[j] : acq;
      if (B > A) {
        int32_t i0 = (A + 31) >> 6, i1 = (B + 31) >> 6;
        i0 = i0 < 0 ? 0 : i0;
        i1 = i1 > ac ? ac : i1;
        const int32_t ol = j > 0 ? OP[j - 1] : 0, orr = j < n ? OP[j] : 0;
        const bool two = j > 0 && j < n;
        int32_t r = ((ol + orr) << (two ? 7 : 8)) / half;
        r = r > 256 ? 256 : r;
        const int32_t am = r > 160 ? 256 : (r * 410) >> 8, fq = FQ[r];
        int32_t im = two ? (A + B + 63) >> 7 : j > 0 ? i1 : i0;
        im = im < i0 ? i0 : im > i1 ? i1 : im;
        // a strip running out keeps its colour: the tape narrows with it
        const int32_t tr = (B - A) >> 2 < te ? (B - A) >> 2 : te;
        if (im > i0) {
          const int32_t lim = ol == 0 ? tw + tr : tr;
          int32_t qe = (A + lim + 31) >> 6;
          qe = qe < i0 ? i0 : qe > im ? im : qe;
          tape<AX>(rm, rv, i, i0, qe, (i0 << 6) + 32 - A, 64, ol == 0, !left, tw, tv);
          vinyl<AX>(rv, i, qe, im, 163 + ((((qe << 6) + 32 - A) * fq) >> 6), fq, gp0 + qe * ga, am);
        }
        if (i1 > im) {
          const int32_t lim = orr == 0 ? tw + tr : tr;
          int32_t qs = ((B - lim - 32) >> 6) + 1;
          qs = qs < im ? im : qs > i1 ? i1 : qs;
          vinyl<AX>(rv, i, im, qs, 163 + (((B - (im << 6) - 32) * fq) >> 6), -fq, gp0 + im * ga, am);
          tape<AX>(rm, rv, i, qs, i1, B - (qs << 6) - 32, -64, orr == 0, left, tw, tv);
        }
      }
      if (j == n || OP[j] == 0) continue;
      // the gap at zip j, run together with the next where the strip between them has gone
      const int32_t e0 = j, E = LO[j];
      while (j < n - 1 && HI[j] >= LO[j + 1]) j++;
      const int32_t F = HI[j];
      int32_t i0 = (E + 31) >> 6, i1 = (F + 31) >> 6;
      i0 = i0 < 0 ? 0 : i0;
      i1 = i1 > ac ? ac : i1;
      // each edge throws a shadow into the gap, the left one a deeper one, and the less vinyl is left
      // behind an edge the fainter
      int32_t wl = E - (e0 > 0 ? HI[e0 - 1] : 0), wr = (j < n - 1 ? LO[j + 1] : acq) - F;
      wl = wl < 0 ? 0 : wl > 640 ? 640 : wl;
      wr = wr < 0 ? 0 : wr > 640 ? 640 : wr;
      const int32_t fl = (wl * 17) >> 6, fr = (wr * 11) >> 6;
      const int32_t sl = 256 + (OP[e0] > 1536 ? 768 : OP[e0] >> 1), sr = 256 + (OP[j] > 1536 ? 768 : OP[j] >> 1);
      const int32_t kl = (fl << 8) / sl, kr = (fr << 8) / sr;
      uint8_t* p = SB + (AX ? i0 * W + i : i * W + i0);
      int32_t dl = (i0 << 6) + 32 - E, dr = F - (i0 << 6) - 32;
      for (int32_t q = i0; q < i1; q++, p += st, dl += 64, dr -= 64) {
        const int32_t lt = *p;
        if (lt == 0) continue;
        if (left ? dl < tw : dr < tw) {
          *p = 0;
          put(AX ? i : q, AX ? q : i, rm[(tv * lt) >> 8]);
          continue;
        }
        int32_t v = lt;
        if (dl < sl) v = (v * (256 - fl + ((dl * kl) >> 8))) >> 8;
        if (dr < sr) v = (v * (256 - fr + ((dr * kr) >> 8))) >> 8;
        *p = (uint8_t)(v < 44 ? 44 : v);
      }
    }
  }
}

// which rows, or columns, of a skin still have an LED to draw
static void remaining(uint8_t* LF, bool ax) {
  const uint32_t* w = (const uint32_t*)SB;
  if (ax) {
    uint32_t c[W / 4];
    memset(c, 0, sizeof c);
    for (int32_t y = 0; y < H; y++, w += W / 4)
      for (int32_t x = 0; x < W / 4; x++) c[x] |= w[x];
    memcpy(LF, c, sizeof c);
  } else {
    for (int32_t y = 0; y < H; y++, w += W / 4) {
      uint32_t c = 0;
      for (int32_t x = 0; x < W / 4; x++) c |= w[x];
      LF[y] = c != 0;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(SB, 255, (size_t)N);
  uint8_t LF[HM];
  memset(LF, 1, sizeof LF);
  const int32_t tpk = at3(TPA, k4), twk = at3(TWA, k4), tek = at3(TEA, k4);
  for (int32_t k = 0; k < NL; k++) {
    const Skin& l = L[(top + k) % NL];
    if (k > 0) remaining(LF, l.ax != 0);
    // teeth and tape stay small enough to leave some vinyl between one zip and the next
    const int32_t half = (l.ac << 5) / l.n, twm = (half * 56) >> 7, tem = (half * 28) >> 7;
    const int32_t tw0 = twk < twm ? twk : twm, te = tek < tem ? tek : tem;
    const int32_t tp = tw0 < twk ? tpk * tw0 / twk : tpk;
    if (l.on)
      for (int32_t j = 0; j < l.n; j++) slider(l, j, tw0);
    if (l.ax) pile<true>(l, LF, tp, tw0, te);
    else pile<false>(l, LF, tp, tw0, te);
    if (!l.on) break;
  }
  PFCanvas::present();
}
}  // namespace Unzipped
