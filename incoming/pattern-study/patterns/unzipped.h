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
// by phase, the pleats' pitch and 256 shades of ten vinyls and three metals,
// and takes 18 KB from the heap for the vinyls and for the light left on each
// LED. A skin keeps where its zips lie at each step along them, worked out
// once when the skin is made or Stray moves. A frame goes down the pile from
// the top skin; each row of a skin is cut into strips of vinyl and gaps from
// its zips' positions, and only LEDs no skin above has drawn are touched, so
// an LED is drawn once: vinyl costs a sine, a reflection and a colour read
// and four multiplications, a gap costs up to four multiplications for the
// shadow it casts. A slider and its tab are drawn over a box of 33 by 33.
// No libm call runs after setup().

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
static const int32_t TPA[3] = {180, 270, 520};  // from one tooth to the next on the same side, LEDs Q6
static const int32_t TWA[3] = {96, 166, 300};   // how far a tooth reaches from the middle, LEDs Q6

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
static int32_t* RV = nullptr;  // the vinyls by shade
static uint8_t* SB = nullptr;  // the light left on a LED under the skins drawn so far, 0 once it is drawn
static bool tablesBuilt = false;

struct Skin {
  int32_t ax, al, ac;  // 0 its zips run down the panel, 1 across it; the length they run and the width they share
  int32_t n, col, met, on;
  int32_t gp, gv;  // where its reflection lies, 1024ths of a turn Q8, and how that drifts
  int32_t u[4];    // its throws for slant, swing, how often and where from
  int32_t need;    // how far the halves have to drop to be off the panel, LEDs Q6
  int16_t C[NZ][HM];  // where each zip lies at each step along it, LEDs Q6
  int16_t SC[HM];     // how much longer the zip is than the step, Q6
  uint16_t PH[HM];    // how far along the zip the step is, LEDs Q6
  int32_t o[NZ], d[NZ], s[NZ], T[NZ], w[NZ], A[NZ], Aw[NZ], rel[NZ], rv[NZ], bt[NZ], bs[NZ], bw[NZ];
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
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)NC * 256 * 4 + (size_t)N);
    if (!m) return;
    RV = (int32_t*)m;
    SB = m + NC * 256 * 4;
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
  for (int32_t c = 0; c < NC; c++) ramp(RV + c * 256, VC[c]);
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
  }
  lay(l);
}

// a fresh skin at the bottom of the pile
static void skin(Skin& l) {
  // a colour from the bag that is no kin of the one above it
  if (bag == 0) bag = (1 << NC) - 1;
  int32_t c = rndi(NC), t = 0;
  while (t < NC && (!((bag >> c) & 1) || CK[c] == CK[last])) {
    c = c + 1 == NC ? 0 : c + 1;
    t++;
  }
  if (t == NC) {
    // only kin are left in the bag: any other colour will do
    c = rndi(NC);
    while (CK[c] == CK[last]) c = c + 1 == NC ? 0 : c + 1;
  }
  bag &= ~(1 << c);
  last = c;
  l.col = c;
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
  // where the teeth have burst it hangs on the left half
  const int32_t a = l.C[j][i] - (l.bt[j] > 0 && l.rel[j] == 0 ? gapAt(l, j, l.d[j] > 0 ? (i < l.al - 1 ? i + 1 : i) : i > 0 ? i - 1 : 0) : 0);
  const int32_t cx = l.ax ? p : a, cy = l.ax ? a : p;
  const int32_t an = l.A[j] >> 8, ca = SIN[(an + 256) & 1023], sa = SIN[an];
  const int32_t hw = tw + 96, sz = 192 + (tw >> 2);
  const int32_t* m = RM + l.met * 256;
  int32_t x0 = (cx >> 6) - 16, x1 = (cx >> 6) + 16, y0 = (cy >> 6) - 16, y1 = (cy >> 6) + 16;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t q = y * W + x, lt = SB[q];
      if (lt == 0) continue;
      const int32_t rx = (x << 6) + 32 - cx, ry = (y << 6) + 32 - cy;
      const int32_t ta = (rx * ca + ry * sa) >> 8, tp = iabs((ry * ca - rx * sa) >> 8);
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(SB, 255, (size_t)N);
  const int32_t tp = at3(TPA, k4), tw0 = at3(TWA, k4);
  int32_t LO[NZ], HI[NZ], OP[NZ];  // a row's gaps, from and to, LEDs Q6
  for (int32_t k = 0; k < NL; k++) {
    const Skin& l = L[(top + k) % NL];
    const int32_t n = l.n, ac = l.ac, acq = ac << 6, ax = l.ax;
    const int32_t *rv = RV + l.col * 256, *rm = RM + l.met * 256;
    if (l.on)
      for (int32_t j = 0; j < n; j++) slider(l, j, tw0);
    const int32_t st = ax ? W : 1, ga = ax ? 9 : 14, half = (ac << 5) / n;
    for (int32_t i = 0; i < l.al; i++) {
      const int32_t base = ax ? i : i * W;
      const int32_t tw = (tw0 * l.SC[i]) >> 6, tape = 146;
      // the gaps on this row
      for (int32_t j = 0; j < n; j++) {
        const int32_t c = l.C[j][i], g = l.on ? gapAt(l, j, i) : 0;
        LO[j] = c - g;
        HI[j] = c + g;
        OP[j] = g;
      }
      // whose tooth it is: the left half's or the right half's, and how the light falls on it
      const int32_t ph = l.PH[i] % tp, th = tp >> 1;
      const bool left = ph < th;
      const int32_t tv = 222 - (left ? ph : ph - th) * 84 / th;
      const int32_t gp0 = (l.gp >> 8) + i * 6;
      for (int32_t j = 0; j <= n; j++) {
        // the vinyl between zip j - 1 and zip j
        const int32_t A = j > 0 ? HI[j - 1] : 0, B = j < n ? LO[j] : acq;
        if (B > A) {
          int32_t i0 = (A + 31) >> 6, i1 = (B + 31) >> 6;
          i0 = i0 < 0 ? 0 : i0;
          i1 = i1 > ac ? ac : i1;
          const int32_t ol = j > 0 ? OP[j - 1] : 0, orr = j < n ? OP[j] : 0;
          int32_t r = j > 0 && j < n ? ((ol + orr) << 7) / half : ((ol + orr) << 8) / half;
          r = r > 256 ? 256 : r;
          const int32_t am = r > 160 ? 256 : (r * 410) >> 8, fq = FQ[r];
          for (int32_t q = i0, p = base + i0 * st; q < i1; q++, p += st) {
            const int32_t lt = SB[p];
            if (lt == 0) continue;
            const int32_t a = (q << 6) + 32, dl = j > 0 ? a - A : 99999, dr = j < n ? B - a : 99999;
            const bool near = dl < dr;
            const int32_t bd = near ? dl : dr;
            const bool sh = near ? ol == 0 : orr == 0;
            const int32_t tb = sh ? bd - tw : bd;
            int32_t c;
            if (tb < 0) c = rm[((bd < 52 || left != near ? tv : 34) * lt) >> 8];
            else if (tb < tape) c = rv[(58 * lt) >> 8];
            else {
              const int32_t f = (SIN[(163 + ((bd * fq) >> 6)) & 1023] * am) >> 8;
              int32_t v = 146 + GL[(gp0 + q * ga + ((f * 147) >> 8)) & 1023] + ((f * 52) >> 8);
              v = v > 255 ? 255 : v < 0 ? 0 : v;
              c = rv[(v * lt) >> 8];
            }
            SB[p] = 0;
            put(ax ? i : q, ax ? q : i, c);
          }
        }
        if (j == n || OP[j] == 0) continue;
        // the gap at zip j, run together with the next where the strip between them has gone
        const int32_t E = LO[j];
        while (j < n - 1 && HI[j] >= LO[j + 1]) j++;
        const int32_t F = HI[j];
        int32_t i0 = (E + 31) >> 6, i1 = (F + 31) >> 6;
        i0 = i0 < 0 ? 0 : i0;
        i1 = i1 > ac ? ac : i1;
        const int32_t sl = 256 + ((F - E) >> 2), kl = (170 << 8) / sl, kr = (110 << 8) / sl;
        for (int32_t q = i0, p = base + i0 * st; q < i1; q++, p += st) {
          const int32_t lt = SB[p];
          if (lt == 0) continue;
          const int32_t a = (q << 6) + 32, dl = a - E, dr = F - a;
          if (left ? dl < tw : dr < tw) {
            SB[p] = 0;
            put(ax ? i : q, ax ? q : i, rm[(tv * lt) >> 8]);
            continue;
          }
          const int32_t fl = dl < sl ? 86 + ((dl * kl) >> 8) : 256, fr = dr < sl ? 146 + ((dr * kr) >> 8) : 256;
          const int32_t v = (((lt * fl) >> 8) * fr) >> 8;
          SB[p] = (uint8_t)(v < 44 ? 44 : v);
        }
      }
    }
    if (!l.on) break;
  }
  PFCanvas::present();
}
}  // namespace Unzipped
