// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sandcastles
// Author:  patternflow-lab
// Lineage: D. J. Hornbaker, R. Albert, I. Albert, A.-L. Barabási and P. Schiffer, What keeps sandpiles standing?, Nature 387 (1997); M. Pakpour, M. Habibi, P. Møller and D. Bonn, How to construct the perfect sandcastle, Scientific Reports 2 (2012); original, pattern round 612
// Twin:    incoming/pattern-study/patterns/sandcastles.js (the JavaScript is the source of truth)
//
// The device's copy of Sandcastles, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds the tables (a Bhaskara sine,
// the hold of sand at each wetness, the sun on each slope, the swash's run,
// the water's colour by depth, the sand's colour at each wetness, the grain,
// the foam's lace and the cloud field) and takes 152 KB from the heap in
// eleven pieces: the castle sand, its wetness, the foam, the swash's cover,
// the castle being built with the tick each LED goes up at, the wind's
// ripples, and the lit sand the frame keeps (its colour in the sun and in the
// shade, the shade, and the shadow's height it passes on). The statics come
// to about 28 KB. The beach runs at 30 ticks a second. A tick finds the wave
// fronts per column and walks the sheet up from the shoreline. The sheet
// covers every row it reaches and soaks, scours and carries in every other
// row by turns. Sand slides in pairs of rows every other tick, the even pairs
// and the odd pairs by turns, inside the box that holds castle sand. The sun
// dries a thirty-second of the rows a tick and the foam bursts in half of
// them. The first update() runs the beach for 750 ticks before the panel
// opens. A frame lights the sand again only between the columns that changed
// in each row, and where the sheet moves castle sand, only when a height
// crosses a step of 16. The shadow a lit row passes down marks just the
// columns it moved in the next row. The clouds shade four rows again a tick.
// Rows of open sea and of dry sand take short ways through. No libm call runs
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Sandcastles {
const char* NAME = "Sandcastles";
const char* const KNOB_LABELS[4] = {"Damp", "Buckets", "Sea", "Wind"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t NWV = 4;       // wave slots
constexpr int32_t NC = 2;        // castle slots
constexpr int32_t TL0 = 88;      // the tide's middle, Q8 of height: the shoreline at row 44
constexpr int32_t PRE = 750;     // ticks the beach runs before the panel opens
constexpr int32_t SPH = 47320;   // how far the swell moves a tick, Q10 of 1024 a wavelength
constexpr int32_t VSEA = 104;    // how fast a crest comes in over the shallows, Q8 rows a tick
constexpr int32_t DROP = 260;    // how far a shadow sinks each LED it reaches down and across, Q8
constexpr int32_t SHD = 176;     // the light left in a shadow, Q8
constexpr uint32_t DP1 = 1193046u, DP2 = 1961172u;        // the tide's two swings, a turn in 3600 and in 2190 ticks
constexpr uint32_t P1OPEN = 644245094u, P2OPEN = 343597384u;  // where they stand when the panel opens

constexpr int32_t A_DAMP[3] = {6, 105, 150};         // the wetness the builders keep their sand at, of 255
constexpr int32_t A_RUN[3] = {1024, 4096, 9728};     // how far a wave runs up, Q8 rows
constexpr int32_t A_SHEET[3] = {100, 260, 600};      // how deep its sheet gets, Q8 of height
constexpr int32_t A_GAP[3] = {210, 165, 130};        // ticks between waves, at least
constexpr int32_t A_JIT[3] = {120, 100, 80};        // and up to this many more
constexpr int32_t A_ERODE[3] = {6, 12, 24};           // how hard the sheet scours
constexpr int32_t A_SURF[3] = {1280, 3584, 6656};    // how far out the waves break, Q8 rows
constexpr int32_t A_BEACH[3] = {0, 36, 190};         // how damp the sand stays however long the sun has had it
constexpr int32_t A_TABLE[3] = {384, 128, 40};        // how fast the damp thins out up the beach from the waterline
constexpr int32_t A_TIDE[3] = {100, 400, 900};       // how far the tide swings either side of its middle
// the wind
constexpr int32_t A_CLT[3] = {330, 140, 60};         // where the cloud field starts to throw shade, of 255
constexpr int32_t A_CLA[3] = {84, 84, 120};          // and the light a cloud takes at most, Q8
constexpr int32_t A_CDX[3] = {1, 3, 10}, A_CDY[3] = {0, 1, 3};  // how far the clouds go a tick, Q8 LEDs
constexpr int32_t A_WCAP[3] = {-40, -40, 80};        // how many of the swell's crests break white, of 255, none below 0
constexpr int32_t A_RIPW[3] = {0, 72, 220};          // how deep the ripples it lays in dry sand are, Q8

constexpr int32_t CRP[7][2] = {{0, 170}, {28, 640}, {58, 1500}, {160, 1500}, {196, 900}, {228, 330}, {255, 70}};
constexpr int32_t DRY[3] = {214, 190, 150};
constexpr int32_t WET[3] = {120, 100, 80};
constexpr int32_t SHEEN[3] = {150, 170, 180};
constexpr int32_t FOAM[3] = {236, 242, 238};
constexpr int32_t DP[11] = {256, 214, 178, 0, 142, 118, 0, 0, 82, 62, 40};
constexpr int32_t DS[6] = {256, 168, 118, 0, 70, 48};
constexpr int32_t SAT[3][2] = {{-2, 2}, {2, 1}, {1, -2}};

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int32_t BASE[H];    // the bare beach, Q8 of height
static int32_t CR[256];    // the steepest step sand of each wetness holds, Q8
static int16_t LAM[63 * 63];  // sunlight on a slope, Q8, flat at 256
static int32_t SW[256];    // a wave's run up the sand and back over its life, Q8
static int32_t WI[64], WR[64], WG[64], WB[64];  // water by depth: the sand that shows through, its colour times the rest
static int8_t GR[1024];    // grain, -7..7
static uint8_t NZ[1024];   // foam lace thresholds
static uint8_t CLD[1024];  // the clouds: a 32 by 32 field of 16-LED cells
static int16_t SS[256];    // eased between them
static int16_t SR[256], SG[256], SB[256];  // the sand's colour at each wetness, glazed where it is soaked
static int16_t UR[32], UG[32], UB[32];     // the glaze taken off again, from the blue, under a wave's sheet
static bool tablesBuilt = false;

static int16_t* E = nullptr;   // N, castle sand above the bare beach, Q8 of height; under it, dug out
static uint8_t* WT = nullptr;  // N, how wet the sand is
static uint8_t* FO = nullptr;  // N, foam left on the sand
static uint8_t* CV = nullptr;  // N, under a wave's sheet this tick
static int16_t* TG = nullptr;  // N, the castle being built
static int16_t* OR = nullptr;  // N, and the tick each LED goes up at, -1 none
static uint8_t* SC = nullptr;  // N*3, the sand as last lit: its colour in the sun
static uint8_t* SH = nullptr;  // N, the shade over it, 256 less
static uint8_t* SCS = nullptr; // N*3, and its colour in the shade and under the clouds, as dry sand shows it
static int16_t* M = nullptr;   // N, and the shadow's height it passes on
static int8_t* RP = nullptr;   // N, the ripples the wind leaves in dry sand, -127..127
// where the sand changed: the slide looks again between columns MA and MB of each row (OA and OB once
// it has looked there one tick, NA and NB for the next tick), the frame lights it again between
// columns DA and DB
static int32_t MA[H + 1], MB[H + 1], OA[H + 1], OB[H + 1], NA[H + 1], NB[H + 1];
static int32_t DA[H + 1], DB[H + 1];
static uint8_t DC[H + 1];  // rows whose shade the clouds have moved on
static uint8_t FF[H];  // rows with foam on them
static int32_t RMN[H], RMX[H];  // the least and the most castle sand in each row when it was last lit

static int32_t init = 0, accu = 0, t = 0;
static int32_t clt = 140, cla = 84;  // where the clouds throw shade, and how much
// the row the light on the sand is next lit again from after the wind knob turns, and the knob as it was
static int32_t rr = H, pk4 = 0;
static int32_t sr = 0;  // the last row under the tide when the sand was last lit
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nb = 3;
static uint32_t p1 = 0, p2 = 0;
static int32_t sph = 0;
static int32_t tl = TL0, tlp = TL0, ys8 = 44 << 8;
static int32_t FR8[W], DM[W], UP[W];
static int32_t cy0 = 0, cy1 = -1;
static int32_t WON[NWV], WAT[NWV], WRU[NWV], WD[NWV], WP[NWV], WK[NWV], WS[NWV], WM[NWV];
static int32_t wn = 0;
static int32_t CON[NC], CX[NC], CY[NC], CN[NC], CM[NC], CV0[NC], CT[NC];
static int32_t bon = 0, bsl = 0, bt = 0, bmax = 0, bx0 = 0, bx1 = 0, by0 = 0, by1 = 0, bnext = 0;
static int32_t sx0 = 0, sx1 = -1, sy0 = 0, sy1 = -1;
static int32_t cox = 0, coy = 0;  // where the cloud field stands, Q8 LEDs, drifting

float dampK = 0.0f, bucketsK = 2.0f, seaK = 0.0f, windK = 0.06f;  // where the Lab opens them

// floor(sqrt(n)) for n under 2^31, bit by bit
static inline int32_t isqrt(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}

// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + ((T[1] - T[0]) * (v + 256)) / 256 : T[1] + ((T[2] - T[1]) * v) / 256;
}

// a fixed generator for the grain of the sand and the lace of the foam, the same as the JavaScript's
static uint32_t trs = 0x9e3779b9u;
static inline uint32_t trnd() {
  uint32_t x = trs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  trs = x;
  return trs;
}

static void tables() {
  if (tablesBuilt) return;
  if (!E) E = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!WT) WT = (uint8_t*)PFMem::alloc(N);
  if (!FO) FO = (uint8_t*)PFMem::alloc(N);
  if (!CV) CV = (uint8_t*)PFMem::alloc(N);
  if (!TG) TG = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!OR) OR = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!SC) SC = (uint8_t*)PFMem::alloc(N * 3);
  if (!SH) SH = (uint8_t*)PFMem::alloc(N);
  if (!SCS) SCS = (uint8_t*)PFMem::alloc(N * 3);
  if (!M) M = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!RP) RP = (int8_t*)PFMem::alloc(N);
  if (!E || !WT || !FO || !CV || !TG || !OR || !SC || !SH || !SCS || !M || !RP) return;
  tablesBuilt = true;
  for (int32_t o = 0; o < N; o++) {
    E[o] = 0;
    WT[o] = 0;
    FO[o] = 0;
    CV[o] = 0;
    TG[o] = 0;
    OR[o] = 0;
    SC[o * 3] = SC[o * 3 + 1] = SC[o * 3 + 2] = 0;
    SCS[o * 3] = SCS[o * 3 + 1] = SCS[o * 3 + 2] = 0;
    SH[o] = 0;
    M[o] = 0;
  }
  for (int32_t y = 0; y <= H; y++) {
    MA[y] = OA[y] = NA[y] = W;
    MB[y] = OB[y] = NB[y] = -1;
    DA[y] = W;
    DB[y] = -1;
    DC[y] = 0;
  }
  for (int32_t y = 0; y < H; y++) FF[y] = 0, RMN[y] = RMX[y] = 0;
  // sine: Bhaskara I's approximation, in integers
  for (int32_t i = 0; i < 512; i++) {
    const int32_t p = i * (512 - i);
    const int32_t v = (int32_t)(((int64_t)65536 * p) / (327680 - p));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  for (int32_t y = 0; y < H; y++) BASE[y] = (y - 40) * 22;
  for (int32_t i = 0, k = 0; i < 256; i++) {
    while (i > CRP[k + 1][0]) k++;
    CR[i] = CRP[k][1] + ((CRP[k + 1][1] - CRP[k][1]) * (i - CRP[k][0])) / (CRP[k + 1][0] - CRP[k][0]);
  }
  for (int32_t qy = -31; qy <= 31; qy++)
    for (int32_t qx = -31; qx <= 31; qx++) {
      const int32_t dot = (159 * qx + 159 * qy + 984) / isqrt((uint32_t)(qx * qx + qy * qy + 64));
      const int32_t v = 104 + (dot * 152) / 123;
      LAM[(qy + 31) * 63 + qx + 31] = (int16_t)(v < 84 ? 84 : v > 330 ? 330 : v);
    }
  for (int32_t i = 0; i < 256; i++)
    SW[i] = i < 90 ? (256 * SIN[(i * 256) / 90]) >> 14 : (256 * SIN[256 + ((i - 90) * 256) / 166]) >> 14;
  for (int32_t i = 0; i < 64; i++) {
    const int32_t d = i * 32;
    int32_t a = 110 + (d >> 1);
    if (a > 256) a = 256;
    WI[i] = 256 - a;
    if (d < 512) {
      WR[i] = (30 + ((16 - 30) * d) / 512) * a;
      WG[i] = (118 + ((84 - 118) * d) / 512) * a;
      WB[i] = (128 + ((118 - 128) * d) / 512) * a;
    } else {
      const int32_t e = d > 1536 ? 1024 : d - 512;
      WR[i] = (16 + ((8 - 16) * e) / 1024) * a;
      WG[i] = (84 + ((46 - 84) * e) / 1024) * a;
      WB[i] = (118 + ((92 - 118) * e) / 1024) * a;
    }
  }
  for (int32_t w = 0; w < 256; w++) {
    int32_t r = DRY[0] + (((WET[0] - DRY[0]) * w) >> 8);
    int32_t g = DRY[1] + (((WET[1] - DRY[1]) * w) >> 8);
    int32_t b = DRY[2] + (((WET[2] - DRY[2]) * w) >> 8);
    if (w > 224) {
      const int32_t k = (w - 224) << 3;
      r += ((SHEEN[0] - r) * k) >> 8;
      g += ((SHEEN[1] - g) * k) >> 8;
      b += ((SHEEN[2] - b) * k) >> 8;
    }
    SR[w] = (int16_t)r;
    SG[w] = (int16_t)g;
    SB[w] = (int16_t)b;
  }
  for (int32_t i = 0; i < 32; i++) {
    UR[i] = (int16_t)((SR[224] * 256) / SB[224 + i]);
    UG[i] = (int16_t)((SG[224] * 256) / SB[224 + i]);
    UB[i] = (int16_t)((SB[224] * 256) / SB[224 + i]);
  }
  trs = 0x9e3779b9u;
  for (int32_t i = 0; i < 1024; i++) GR[i] = (int8_t)((int32_t)(trnd() % 15) - 7);
  for (int32_t i = 0; i < 1024; i++) NZ[i] = (uint8_t)(trnd() & 255);
  for (int32_t i = 0; i < 1024; i++) CLD[i] = (uint8_t)(trnd() & 255);
  for (int32_t i = 0; i < 256; i++) SS[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

static void tideLevel() {
  const int32_t amp = at3(A_TIDE, k3);
  const int32_t inner = (159 * SIN[p1 >> 22] + 97 * SIN[p2 >> 22]) >> 8;
  tl = TL0 + ((amp * inner) >> 14);
  ys8 = 10240 + (tl * 256) / 22;
}

// a moat's radius for a castle of n towers, LEDs, and the towers' ring, Q8 LEDs
static inline int32_t moatR(int32_t n) { return n == 1 ? 10 : n == 2 ? 15 : 12 + n; }
static inline int32_t ringR(int32_t n) { return n == 1 ? 0 : n == 2 ? 2048 : 1536 + n * 384; }

// a direction round the middle, 0..1023 a turn, from where the causeway leaves, by the diamond angle
static int32_t pangle(int32_t dx, int32_t dy) {
  if (dx == 0 && dy == 0) return 0;
  const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const int32_t q = (ay * 256) / (ax + ay);
  int32_t a;
  if (dx >= 0 && dy >= 0)
    a = q;
  else if (dx < 0 && dy >= 0)
    a = 512 - q;
  else if (dx < 0)
    a = 512 + q;
  else
    a = 1024 - q;
  return (a + 768) & 1023;  // straight down the beach is 0
}

// a bucket turned out: a flat top inside a rim of eight merlons and eight crenels, a steep side
static int32_t towerAt(int32_t dx, int32_t dy, int32_t ht) {
  const int32_t r2 = dx * dx + dy * dy;
  if (r2 <= 10) return ht - 160;
  if (r2 <= 20) return ((pangle(dx, dy) + 32) >> 6) & 1 ? ht : ht + 480;
  if (r2 <= 26) return (ht * 9) >> 4;
  if (r2 <= 32) return ht >> 3;
  return 0;
}

// soaked sand dribbled from a fist: a tall spire of drips and three shorter ones leaning on it
static int32_t dripAt(int32_t dx, int32_t dy, int32_t hs) {
  int32_t v = 0;
  const int32_t r2 = dx * dx + dy * dy;
  if (r2 <= 10) v = (hs * DP[r2]) >> 8;
  const int32_t h2 = (hs * 154) >> 8;
  for (int32_t k = 0; k < 3; k++) {
    const int32_t ex = dx - SAT[k][0], ey = dy - SAT[k][1], q = ex * ex + ey * ey;
    if (q <= 5) {
      const int32_t u = (h2 * DS[q]) >> 8;
      if (u > v) v = u;
    }
  }
  return v;
}

// lay out a castle of n towers round (cx, cy) in TG and OR, inside its box
static void plan(int32_t slot, int32_t cx, int32_t cy, int32_t n) {
  const int32_t rm = moatR(n), rr = ringR(n);
  const int32_t R = rm + 3;
  const int32_t x0 = cx - R < 0 ? 0 : cx - R, x1 = cx + R > W - 1 ? W - 1 : cx + R;
  const int32_t y0 = cy - R < 0 ? 0 : cy - R, y1 = cy + R > H - 1 ? H - 1 : cy + R;
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      TG[y * W + x] = 0;
      OR[y * W + x] = -1;
    }
  const int32_t dr = k1 > 64 ? ((k1 - 64) * 4 > 768 ? 256 : ((k1 - 64) * 4) / 3) : 0;
  const int32_t a0 = rndi(1024);
  int32_t TX[5] = {0, 0, 0, 0, 0}, TY[5] = {0, 0, 0, 0, 0}, TH[5] = {0, 0, 0, 0, 0}, TD[5] = {0, 0, 0, 0, 0};
  for (int32_t i = 0; i < n; i++) {
    const int32_t a = (a0 + (i * 1024) / n) & 1023;
    TX[i] = cx + ((((rr * SIN[(a + 256) & 1023]) >> 14) + 128) >> 8);
    TY[i] = cy + ((((rr * SIN[a]) >> 14) + 128) >> 8);
    TD[i] = rndi(256) < dr ? 1 : 0;
    TH[i] = TD[i] ? 2200 + rndi(500) : 1460 + rndi(220);
  }
  const bool keep = n >= 4;
  const int32_t kh = 1900 + rndi(200);
  const int32_t hw = 620 + rndi(140);
  const int32_t nw = n == 1 ? 0 : n == 2 ? 1 : n;
  const int32_t tb = 30 * n + (keep ? 30 : 0);  // walls start
  const int32_t mb = tb + 25 * nw + 20;         // moat starts
  int32_t mx = 0;
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t o = y * W + x;
      const int32_t dx = x - cx, dy = y - cy;
      const int32_t d8 = isqrt((uint32_t)((dx * dx + dy * dy) * 65536));
      int32_t v = 0, ord = -1;
      // the towers, one bucket at a time
      for (int32_t i = 0; i < n; i++) {
        const int32_t ex = x - TX[i], ey = y - TY[i];
        if (ex < -6 || ex > 6 || ey < -6 || ey > 6) continue;
        const int32_t u = TD[i] ? dripAt(ex, ey, TH[i]) : towerAt(ex, ey, TH[i]);
        if (u > v) {
          v = u;
          ord = 30 * i;
        }
      }
      if (keep && dx >= -6 && dx <= 6 && dy >= -6 && dy <= 6) {
        const int32_t u = towerAt(dx, dy, kh);
        if (u > v) {
          v = u;
          ord = 30 * n;
        }
      }
      // the walls between them, patted along from one tower to the next
      for (int32_t j = 0; j < nw; j++) {
        const int32_t i2 = (j + 1) % n;
        const int32_t ax = TX[j], ay = TY[j], wx = TX[i2] - ax, wy = TY[i2] - ay;
        const int32_t L2 = wx * wx + wy * wy;
        if (L2 == 0) continue;
        int32_t u = (((x - ax) * wx + (y - ay) * wy) * 256) / L2;
        u = u < 0 ? 0 : u > 256 ? 256 : u;
        const int32_t ex = (x - ax) * 256 - wx * u, ey = (y - ay) * 256 - wy * u;
        const int32_t q = (ex * ex + ey * ey) >> 8;
        const int32_t hgt = q <= 433 ? hw : q <= 1024 ? hw >> 1 : 0;
        if (hgt > v) {
          v = hgt;
          ord = tb + 25 * j + ((u * 25) >> 8);
        }
      }
      // the moat round it all, dug last, and the sand out of it raised inside
      if (v == 0) {
        const int32_t md = d8 - rm * 256;
        const int32_t am = md < 0 ? -md : md;
        const bool causeway = dy > 0 && dx >= -1 && dx <= 1;
        if (am < 410 && !causeway) {
          v = -((420 * (410 - am)) / 410);
          ord = mb + ((pangle(dx, dy) * 90) >> 10);
        } else if (d8 < (rm - 2) * 256) {
          v = 110;
          ord = mb + ((pangle(dx, dy) * 90) >> 10);
        }
      }
      if (ord >= 0) {
        TG[o] = (int16_t)v;
        OR[o] = (int16_t)ord;
        if (ord > mx) mx = ord;
      }
    }
  bx0 = x0;
  bx1 = x1;
  by0 = y0;
  by1 = y1;
  bmax = mx;
  bt = 0;
  bsl = slot;
  CX[slot] = cx;
  CY[slot] = cy;
  CN[slot] = n;
  CM[slot] = rm;
  CON[slot] = 1;
  CT[slot] = t;
  CV0[slot] = 0;
  bon = 1;
  // the slide box grows to hold it
  if (sx1 < sx0) {
    sx0 = x0;
    sx1 = x1;
    sy0 = y0;
    sy1 = y1;
  } else {
    if (x0 < sx0) sx0 = x0;
    if (x1 > sx1) sx1 = x1;
    if (y0 < sy0) sy0 = y0;
    if (y1 > sy1) sy1 = y1;
  }
}

// the frame lights rows y0..y1 again between columns x0 and x1
static void relit(int32_t y0, int32_t y1, int32_t x0, int32_t x1) {
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (x0 > x1) return;
  for (int32_t y = y0; y <= y1; y++) {
    if (x0 < DA[y]) DA[y] = x0;
    if (x1 > DB[y]) DB[y] = x1;
  }
}
// the slide looks at row y between columns xa and xb
static void look(int32_t y, int32_t xa, int32_t xb) {
  if (y < 0 || y >= H) return;
  if (xa < MA[y]) MA[y] = xa;
  if (xb > MB[y]) MB[y] = xb;
}

// the build goes on: every LED whose tick has come goes up
static void buildStep(bool all) {
  const int32_t wet = at3(A_DAMP, k1);
  int32_t vol = 0;
  for (int32_t y = by0; y <= by1; y++)
    for (int32_t x = bx0; x <= bx1; x++) {
      const int32_t o = y * W + x;
      const int32_t ord = OR[o];
      if (ord < 0 || (!all && ord > bt + 1)) continue;
      E[o] = TG[o];
      WT[o] = (uint8_t)(TG[o] > 1700 && wet < 150 ? 150 : wet);
      OR[o] = -1;
    }
  relit(by0 - 1, by1 + 1, bx0 - 1, bx1 + 1);
  for (int32_t y = by0; y <= by1; y++) look(y, bx0, bx1);
  bt += 2;
  if (all || bt > bmax) {
    bon = 0;
    for (int32_t y = by0; y <= by1; y++)
      for (int32_t x = bx0; x <= bx1; x++) {
        const int32_t e = E[y * W + x];
        if (e > 0) vol += e;
      }
    CV0[bsl] = vol;
  }
}

// a castle's sand still standing above the beach
static int32_t castleVol(int32_t i) {
  const int32_t r = CM[i] + 3;
  int32_t vol = 0;
  for (int32_t y = CY[i] - r; y <= CY[i] + r; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = CX[i] - r; x <= CX[i] + r; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t e = E[y * W + x];
      if (e > 0) vol += e;
    }
  }
  return vol;
}

// somewhere on the dry sand the next high tide will reach, clear of the other castle
static int32_t site(int32_t n) {
  const int32_t rm = moatR(n);
  const int32_t amp = at3(A_TIDE, k3);
  const int32_t lo = 40 + (tl + 120) / 22 + rm + 1;
  int32_t hi = 40 + (TL0 + amp + 300) / 22 + rm;
  if (hi > H - 3 - rm) hi = H - 3 - rm;
  if (lo > H - 3 - rm) return 0;
  if (hi < lo) hi = lo;
  const int32_t span = W - 2 * rm - 2;
  for (int32_t tries = 0; tries < 6; tries++) {
    const int32_t cy = lo + rndi(hi - lo + 1);
    const int32_t cx = span > 0 ? rm + 1 + rndi(span) : W >> 1;
    bool clear = true;
    for (int32_t j = 0; j < NC; j++) {
      if (!CON[j]) continue;
      const int32_t gap = rm + CM[j] + 2;
      const int32_t ddy = cy - CY[j], ddx = cx - CX[j];
      if (ddy > -gap && ddy < gap && ddx > -gap && ddx < gap) clear = false;
    }
    if (clear) return (cy << 8) | cx;
  }
  return 0;
}

static void builder() {
  if (bon) {
    buildStep(false);
    return;
  }
  if ((t & 31) == 0)
    for (int32_t i = 0; i < NC; i++)
      if (CON[i] && CV0[i] > 0 && castleVol(i) * 6 < CV0[i]) CON[i] = 0;
  if ((t & 15) != 0) return;
  const bool falling = tl < tlp;
  tlp = tl;
  if (!falling || t < bnext) return;
  int32_t slot = -1;
  for (int32_t i = 0; i < NC; i++)
    if (!CON[i]) slot = i;
  if (slot < 0) return;
  const int32_t at = site(nb);
  if (!at) return;
  plan(slot, at & 255, at >> 8, nb);
  bnext = t + 450;
}

// the waves come in
static void waves() {
  if (wn > 0) wn--;
  if (wn == 0) {
    int32_t slot = -1;
    for (int32_t i = 0; i < NWV; i++)
      if (!WON[i]) slot = i;
    if (slot >= 0) {
      const bool big = rndi(7) == 0;
      WON[slot] = 1;
      WAT[slot] = t + 100;
      const int32_t ru = at3(A_RUN, k3);
      const int32_t jr = 192 + rndi(128);
      WRU[slot] = (ru * jr * (big ? 410 : 256)) >> 16;
      WM[slot] = (at3(A_SHEET, k3) * (big ? 360 : 256)) >> 8;
      const int32_t d0 = 120 + rndi(60);
      WD[slot] = d0 + (big ? 30 : 0);
      WP[slot] = rndi(1024);
      WK[slot] = 1 + rndi(3);
      WS[slot] = rndi(41) - 20;
      const int32_t gp = at3(A_GAP, k3);
      wn = gp + rndi(at3(A_JIT, k3));
    } else
      wn = 15;
  }
  for (int32_t i = 0; i < NWV; i++)
    if (WON[i] && t >= WAT[i] + WD[i]) WON[i] = 0;
}

// a wave's front on the sand this tick, per column
static void fronts() {
  for (int32_t x = 0; x < W; x++) {
    FR8[x] = -1;
    DM[x] = 0;
    UP[x] = 0;
  }
  for (int32_t i = 0; i < NWV; i++) {
    if (!WON[i] || t < WAT[i]) continue;
    const int32_t tau = ((t - WAT[i]) * 256) / WD[i];
    if (tau > 255) continue;
    const int32_t sv = (WRU[i] * SW[tau]) >> 8;
    for (int32_t x = 0; x < W; x++) {
      const int32_t lob = ((60 * SIN[(WP[i] + x * WK[i] * 16) & 1023]) >> 14) + (((x - 32) * WS[i]) >> 4);
      const int32_t f = ys8 + sv + ((sv * lob) >> 8);
      if (f > FR8[x]) {
        FR8[x] = f;
        DM[x] = WM[i];
        UP[x] = tau < 90 ? 1 : 0;
      }
    }
  }
}

static int32_t OKR[W], RK[W], DR[W];

// where the sheet runs this tick: up from the shoreline, round whatever stands above it; it soaks,
// scours and carries
static void swash() {
  for (int32_t y = cy0; y <= cy1; y++)
    for (int32_t x = 0; x < W; x++) CV[y * W + x] = 0;
  int32_t y0 = ys8 >> 8;
  if (y0 < 0) y0 = 0;
  int32_t fm = -1;
  for (int32_t x = 0; x < W; x++)
    if (FR8[x] > fm) fm = FR8[x];
  if (fm < 0 || y0 > H - 1) {
    cy0 = 0;
    cy1 = -1;
    return;
  }
  int32_t y1 = fm >> 8;
  if (y1 > H - 1) y1 = H - 1;
  cy0 = y0;
  cy1 = y1;
  // (every other row a tick, by turns, so twice as hard)
  const int32_t ke = at3(A_ERODE, k3) * 2;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t yc = y * 256 + 128;
    int32_t wa = W, wb = -1, ha = W, hb = -1, ua = W, ub = -1, da = W, db = -1, ca = W, cb = -1;
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      const int32_t f = FR8[x];
      int32_t ok = 0, d = 0;
      if (yc < f) {
        d = ((f - yc) * 13) >> 8;
        if (d > DM[x]) d = DM[x];
        d += 24;
        ok = E[o] < d ? 1 : 0;
      }
      OKR[x] = ok;
      DR[x] = d;
      RK[x] = ok && (y == y0 || CV[o - W] || BASE[y - 1] + E[o - W] < tl) ? 1 : 0;
    }
    for (int32_t x = 1; x < W; x++)
      if (!RK[x] && OKR[x] && RK[x - 1]) RK[x] = 1;
    for (int32_t x = W - 2; x >= 0; x--)
      if (!RK[x] && OKR[x] && RK[x + 1]) RK[x] = 1;
    for (int32_t x = 0; x < W; x++)
      if (RK[x]) CV[y * W + x] = 1;
    // the sheet covers every row it reaches each tick, and soaks, scours and carries in every other
    // row a tick, by turns
    if (((y ^ t) & 1) != 0) continue;
    for (int32_t x = 0; x < W; x++) {
      if (!RK[x]) continue;
      const int32_t o = y * W + x;
      const int32_t d = DR[x];
      // sand thicker than 24 is castle: the slide looks again where the water touched it, and the
      // frame lights it again each time its height passes a step of 16, a quarter of the least
      // slope the light tells apart. A thin skin of carried sand on the beach can neither slide nor
      // be seen to change until it dries
      const int32_t e = E[o];
      const bool big = e > 24 || e < -24;
      if (WT[o] != 255) {
        WT[o] = 255;
        if (x < wa) wa = x;
        wb = x;
        if (big) {
          if (x < ca) ca = x;
          cb = x;
        }
      }
      const int32_t fd = FR8[x] - yc;
      if (fd < 700) {
        const int32_t fo = 255 - (fd * 255) / 700;
        if (fo > FO[o]) {
          FO[o] = (uint8_t)fo;
          FF[y] = 1;
        }
      }
      // where the carried sand goes: up the beach on the way up, down it on the way back
      const int32_t to = UP[x] ? (y < H - 1 ? o + W : -1) : y > 0 ? o - W : -1;
      int32_t moved = 0;
      if (e > 0) {
        int32_t er = ((e * d * ke) >> 18) + 1;
        if (er > e) er = e;
        E[o] = (int16_t)(e - er);
        moved += er;
        if (big) {
          if ((e >> 4) != ((e - er) >> 4)) {
            if (x < ha) ha = x;
            if (x > hb) hb = x;
          }
          if (x < ca) ca = x;
          cb = x;
        }
      } else if (e < 0) {
        int32_t fl = ((-e * d * ke) >> 19) + 1;
        if (fl > -e) fl = -e;
        E[o] = (int16_t)(e + fl);
        if (big) {
          if ((e >> 4) != ((e + fl) >> 4)) {
            if (x < ha) ha = x;
            if (x > hb) hb = x;
          }
          if (x < ca) ca = x;
          cb = x;
        }
      }
      // the walls the sheet runs against are undercut
      const int32_t nbr[3] = {x > 0 ? o - 1 : -1, x < W - 1 ? o + 1 : -1, y > 0 ? o - W : -1};
      for (int32_t k = 0; k < 3; k++) {
        const int32_t n = nbr[k];
        if (n < 0 || CV[n]) continue;
        const int32_t en = E[n];
        if (en <= 0) continue;
        int32_t er = ((en * d * ke) >> 19) + 1;
        if (er > en) er = en;
        E[n] = (int16_t)(en - er);
        if (WT[n] != 255) {
          WT[n] = 255;
          if (x < wa) wa = x;
          wb = x;
        }
        moved += er;
        if (en > 24) {
          if ((en >> 4) != ((en - er) >> 4)) {
            if (k == 2) {
              if (x < ua) ua = x;
              ub = x;
            } else {
              const int32_t nx = k == 0 ? x - 1 : x + 1;
              if (nx < ha) ha = nx;
              if (nx > hb) hb = nx;
            }
          }
          if (x < ca) ca = x;
          cb = x;
        }
      }
      if (moved && to >= 0) {
        const int32_t v0 = E[to], v = v0 + ((moved * 7) >> 3);
        E[to] = (int16_t)v;
        if (v > 24 || v < -24) {
          if ((v0 >> 4) != (v >> 4)) {
            if (to > o) {
              if (x < da) da = x;
              db = x;
            } else {
              if (x < ua) ua = x;
              ub = x;
            }
          }
          if (x < ca) ca = x;
          cb = x;
        }
      }
    }
    // where it wetted the sand, the sand is lit again; where it moved castle sand, in this row or the
    // rows above and below, the LEDs round it too, since their slopes changed; and the slide looks
    // there again
    if (hb >= 0) relit(y - 1, y + 1, ha - 1, hb + 1);
    if (ub >= 0) relit(y - 2, y, ua - 1, ub + 1);
    if (db >= 0) relit(y, y + 2, da - 1, db + 1);
    if (wb >= 0) relit(y, y, wa - 1, wb + 1);
    if (cb >= 0)
      for (int32_t r = y - 1; r <= y + 1; r++) look(r, ca - 1, cb + 1);
  }
}

// wherever a step is steeper than the higher sand's wetness holds, sand slides down it: each pair of
// rows every other tick, the pairs that start on an even row and those that start on an odd one by
// turns, so a slide runs on down the beach a row a tick
static void slide() {
  if (sx1 >= sx0) {
    const int32_t x0 = sx0 > 1 ? sx0 - 1 : 1, x1 = sx1 < W - 2 ? sx1 + 1 : W - 2;
    const int32_t y0 = sy0, y1 = sy1 < H - 2 ? sy1 + 1 : H - 2;
    for (int32_t y = y0 + ((y0 ^ t) & 1); y <= y1; y += 2) {
      // sand that nothing has touched since it last stood still stands still
      int32_t a = MA[y] < MA[y + 1] ? MA[y] : MA[y + 1], b = MB[y] > MB[y + 1] ? MB[y] : MB[y + 1];
      if (OA[y] < a) a = OA[y];
      if (OA[y + 1] < a) a = OA[y + 1];
      if (OB[y] > b) b = OB[y];
      if (OB[y + 1] > b) b = OB[y + 1];
      if (a > b) continue;
      a = a - 1 < x0 ? x0 : a - 1;
      b = b + 1 > x1 ? x1 : b + 1;
      const int32_t b0 = BASE[y], b1 = BASE[y + 1];
      int32_t ma = W, mb = -1;
      for (int32_t x = a; x <= b; x++) {
        const int32_t o = y * W + x;
        // no step here can be steeper than the wettest sand holds: CR's least, 70, less the beach's 22 a row
        const int32_t e0 = E[o], e1 = E[o + 1], e2 = E[o + W], e3 = E[o + W + 1], e4 = E[o + W - 1];
        int32_t lo = e0, hi = e0;
        if (e1 < lo)
          lo = e1;
        else if (e1 > hi)
          hi = e1;
        if (e2 < lo)
          lo = e2;
        else if (e2 > hi)
          hi = e2;
        if (e3 < lo)
          lo = e3;
        else if (e3 > hi)
          hi = e3;
        if (e4 < lo)
          lo = e4;
        else if (e4 > hi)
          hi = e4;
        if (hi - lo <= 48) continue;
        for (int32_t k = 0; k < 4; k++) {
          const int32_t n = k == 0 ? o + 1 : k == 1 ? o + W : k == 2 ? o + W + 1 : o + W - 1;
          const int32_t diff = b0 + E[o] - (k == 0 ? b0 : b1) - E[n];
          if (diff > 0) {
            int32_t c = CR[WT[o]];
            if (k >= 2) c = (c * 362) >> 8;
            if (diff > c) {
              const int32_t m = (diff - c) >> 1;
              if (m) {
                E[o] = (int16_t)(E[o] - m);
                E[n] = (int16_t)(E[n] + m);
                if (x - 1 < ma) ma = x - 1;
                mb = x + 1;
              }
            }
          } else if (diff < 0) {
            int32_t c = CR[WT[n]];
            if (k >= 2) c = (c * 362) >> 8;
            if (-diff > c) {
              const int32_t m = (-diff - c) >> 1;
              if (m) {
                E[n] = (int16_t)(E[n] - m);
                E[o] = (int16_t)(E[o] + m);
                if (x - 1 < ma) ma = x - 1;
                mb = x + 1;
              }
            }
          }
        }
      }
      if (mb >= 0) {
        for (int32_t r = y; r <= y + 1; r++) {
          if (ma < NA[r]) NA[r] = ma;
          if (mb > NB[r]) NB[r] = mb;
        }
        relit(y - 1, y + 2, ma - 1, mb + 1);
      }
    }
  }
  for (int32_t y = 0; y <= H; y++) {
    OA[y] = MA[y];
    OB[y] = MB[y];
    MA[y] = NA[y];
    MB[y] = NB[y];
    NA[y] = W;
    NB[y] = -1;
  }
}

// the sun dries what the water left; the water table keeps a damp band above the waterline; the
// builders keep their castles damp
static void dry() {
  const int32_t tgt = at3(A_DAMP, k1), bf = at3(A_BEACH, k1), sl = at3(A_TABLE, k1);
  // a thirty-second of the rows a tick, each row every 32nd tick by twelve steps
  for (int32_t y = t & 31; y < H; y += 32) {
    const int32_t b = BASE[y];
    int32_t wa = W, wb = -1, ca = W, cb = -1;
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      const int32_t h = b + E[o];
      const int32_t w0 = WT[o];
      int32_t w = w0;
      if (h < tl || b + 44 < tl)
        w = 255;
      else if (!CV[o]) {
        const int32_t dh = h - tl;
        int32_t fl = 230 - ((dh * sl) >> 8);
        if (fl < bf) fl = bf;
        if (E[o] > 96) {
          const int32_t g = tgt > fl ? tgt : fl;
          if (w > g)
            w = w - 12 < g ? g : w - 12;
          else if (w < g)
            w = w + 12 > g ? g : w + 12;
        } else if (w > fl)
          w = w - 12 < fl ? fl : w - 12;
        else
          w = fl;
      }
      if (w != w0) {
        WT[o] = (uint8_t)w;
        if (x < wa) wa = x;
        wb = x;
        if (E[o] != 0 && CR[w] != CR[w0]) {
          if (x < ca) ca = x;
          cb = x;
        }
      }
    }
    if (wb >= 0) relit(y, y, wa, wb);
    if (cb >= 0) look(y, ca, cb);
  }
}

// the foam bursts, half the rows a tick
static void foam() {
  for (int32_t y = t & 1; y < H; y += 2) {
    if (!FF[y]) continue;
    int32_t any = 0;
    for (int32_t o = y * W, e = o + W; o < e; o++) {
      const int32_t f = FO[o];
      if (f) {
        const int32_t v = f > 14 ? f - 14 : 0;
        FO[o] = (uint8_t)v;
        any |= v;
      }
    }
    FF[y] = any ? 1 : 0;
  }
}

// the slide box shrinks back to where there is castle sand
static void rebox() {
  int32_t x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++)
      if (E[y * W + x] != 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (bon) {
    if (bx0 < x0) x0 = bx0;
    if (bx1 > x1) x1 = bx1;
    if (by0 < y0) y0 = by0;
    if (by1 > y1) y1 = by1;
  }
  sx0 = x0;
  sx1 = x1;
  sy0 = y0;
  sy1 = y1;
  // and looks at all of it again
  for (int32_t y = y0; y <= y1; y++) look(y, x0, x1);
}

// the ripples the wind leaves in dry sand: crests across the beach about five LEDs apart, square to
// the wind along it, wandering a little, the cloud field's noise at eight-LED cells bending them
static void ripples() {
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t gx = (x >> 3) + 11, gy = (y >> 3) + 7, fx = SS[(x & 7) << 5], fy = SS[(y & 7) << 5];
      const int32_t r0 = (gy & 31) << 5, r1 = ((gy + 1) & 31) << 5, c0 = gx & 31, c1 = (gx + 1) & 31;
      const int32_t u0 = CLD[r0 | c0] + (((CLD[r0 | c1] - CLD[r0 | c0]) * fx) >> 8);
      const int32_t u1 = CLD[r1 | c0] + (((CLD[r1 | c1] - CLD[r1 | c0]) * fx) >> 8);
      const int32_t m = u0 + (((u1 - u0) * fy) >> 8);
      const int32_t v = SIN[(x * 197 + y * 40 + (m - 128) * 6) & 1023] >> 7;
      RP[y * W + x] = (int8_t)(v > 127 ? 127 : v);
    }
}

static void tick() {
  t++;
  p1 += DP1;
  p2 += DP2;
  sph = (sph + SPH) & 1048575;
  tideLevel();
  // where the tide has crossed a row the sand is lit again, and what it covers loses its glaze: sr is
  // the last row under it
  const int32_t srn = (tl + 1429) / 22 - 25;
  if (srn != sr) {
    relit((srn < sr ? srn : sr) - 3, (srn > sr ? srn : sr) + 1, 0, W - 1);
    sr = srn;
  }
  waves();
  fronts();
  swash();
  slide();
  dry();
  foam();
  if ((t & 15) == 0) rebox();
  builder();
  // the clouds drift up the beach and along it as fast as the wind drives them; four rows a tick
  // are lit again under them
  cox = (cox + at3(A_CDX, k4)) & 131071;
  coy = (coy + at3(A_CDY, k4)) & 131071;
  const int32_t r0 = (t * 4) & 127;
  DC[r0] = DC[r0 + 1] = DC[r0 + 2] = DC[r0 + 3] = 1;
  // a knob that changes the light on the sand has all of it lit again, eight rows a tick
  if (rr < H) {
    relit(rr, rr + 7, 0, W - 1);
    rr += 8;
  }
}

// the newest castle that stands, put up again at once with the towers the knob asks for
static void rebuild() {
  int32_t slot = -1;
  if (bon)
    slot = bsl;
  else
    for (int32_t i = 0; i < NC; i++)
      if (CON[i] && (slot < 0 || CT[i] > CT[slot])) slot = i;
  if (slot < 0) return;
  plan(slot, CX[slot], CY[slot], nb);
  buildStep(true);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &dampK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bucketsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &seaK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(dampK, -256, 256);
  k2 = knob256(bucketsK, 0, 1024);
  k3 = knob256(seaK, -256, 256);
  k4 = knob256(windK, -256, 256);
  clt = at3(A_CLT, k4);
  cla = at3(A_CLA, k4);
  int32_t ci = (k2 + 128) >> 8;
  ci = ci < 0 ? 0 : ci > 4 ? 4 : ci;
  if (!init) {
    init = 1;
    for (int32_t y = 0; y <= H; y++) {
      MA[y] = 0;
      MB[y] = W - 1;
      DA[y] = 0;
      DB[y] = W - 1;
    }
    nb = 1 + ci;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    // the tide rising, half way up from its middle to high water, when the panel opens
    p1 = P1OPEN - (uint32_t)PRE * DP1;
    p2 = P2OPEN - (uint32_t)PRE * DP2 + (rnd() >> 26) * 1048576u;
    const uint32_t cv0 = rnd();
    cox = (int32_t)(cv0 & 131071u);
    coy = (int32_t)((cv0 >> 15) & 131071u);
    tideLevel();
    tlp = tl;
    pk4 = k4;
    ripples();
    const int32_t bf = at3(A_BEACH, k1);
    for (int32_t o = 0; o < N; o++) WT[o] = (uint8_t)(BASE[o >> 6] < tl ? 255 : bf);
    // two castles stand when the beach starts: one just above the middle of the tide, where the
    // water reaches it as the panel opens, and one higher up the beach
    const int32_t rm = moatR(nb);
    const int32_t cy = 40 + (TL0 + 200) / 22 + rm + 1;
    const int32_t span = W - 2 * rm - 2;
    const int32_t cxa = span > 0 ? rm + 1 + rndi(span) : W >> 1;
    plan(0, cxa, cy, nb);
    buildStep(true);
    const int32_t cy2 = cy + 2 * rm + 6;
    if (cy2 <= H - 3 - rm) {
      const int32_t cxb = span > 0 ? rm + 1 + rndi(span) : W >> 1;
      plan(1, cxb, cy2, nb);
      buildStep(true);
    }
    bnext = PRE + 300;
    for (int32_t i = 0; i < PRE; i++) tick();
  } else if (1 + ci != nb) {
    nb = 1 + ci;
    rebuild();
  }
  if (k4 != pk4) {
    pk4 = k4;
    rr = 0;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// the crests coming in: their row per column, the rows each reaches, and how far each has broken
static int32_t CRW[NWV * W], CMN[NWV], CMX[NWV], BRK[NWV], CON_[NWV];
// the swell's lines bend a little along the shore
static int32_t PHX[W];
// the light the clouds leave along a row, every fourth LED
static int32_t CLR[17];
// (the least and the most castle sand shadeRun() has passed over)
static int32_t RLO = 0, RHI = 0;
static void clouds(int32_t y, int32_t i0, int32_t i1) {
  const int32_t py = y * 256 + coy;
  const int32_t gy = ((py >> 12) & 31) << 5, gy1 = (((py >> 12) + 1) & 31) << 5, fy = SS[(py >> 4) & 255];
  for (int32_t i = i0; i <= i1; i++) {
    const int32_t px = i * 1024 + cox;
    const int32_t gx = (px >> 12) & 31, gx1 = ((px >> 12) + 1) & 31, fx = SS[(px >> 4) & 255];
    const int32_t u0 = CLD[gy | gx] + (((CLD[gy | gx1] - CLD[gy | gx]) * fx) >> 8);
    const int32_t u1 = CLD[gy1 | gx] + (((CLD[gy1 | gx1] - CLD[gy1 | gx]) * fx) >> 8);
    const int32_t cv = u0 + (((u1 - u0) * fy) >> 8);
    CLR[i] = cv <= clt ? 256 : cv >= clt + 48 ? 256 - cla : 256 - ((cv - clt) * cla) / 48;
  }
}

// the shade over columns x0..x1 of row y again, under the clouds as clouds() left them
static void shadeRun(int32_t y, int32_t x0, int32_t x1) {
  const int32_t b = BASE[y];
  for (int32_t x = x0; x <= x1; x++) {
    const int32_t o = y * W + x;
    const int32_t e = E[o];
    if (e < RLO)
      RLO = e;
    else if (e > RHI)
      RHI = e;
    const int32_t h = b + e;
    const int32_t sh = y > 0 && x > 0 ? M[o - W - 1] - DROP : -100000;
    const int32_t ds = sh - h;
    const int32_t shade = ds <= 0 ? 256 : ds >= 96 ? SHD : 256 - ((256 - SHD) * ds) / 96;
    const int32_t c0 = CLR[x >> 2];
    const int32_t cl = c0 + (((CLR[(x >> 2) + 1] - c0) * (x & 3)) >> 2);
    const int32_t sv = (shade * cl) >> 8;
    SH[o] = (uint8_t)(256 - sv);
    SCS[o * 3] = (uint8_t)((SC[o * 3] * sv) >> 8);
    SCS[o * 3 + 1] = (uint8_t)((SC[o * 3 + 1] * sv) >> 8);
    SCS[o * 3 + 2] = (uint8_t)((SC[o * 3 + 2] * sv) >> 8);
  }
}

static inline uint8_t c8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t ck = 30 + ((at3(A_RUN, k3) * 3) >> 9);  // how much a crest lifts the water
  const int32_t surf = at3(A_SURF, k3);
  const int32_t sa = 8 + (at3(A_RUN, k3) >> 9);  // the swell's height
  const int32_t rpa = at3(A_RIPW, k4), wc = at3(A_WCAP, k4), wcap = wc < 0 ? 0 : wc;  // the wind's ripples in dry sand, and its whitecaps
  // where the swell and the crests are between two ticks
  const int32_t fr = (accu * 256) / TICK;
  const int32_t sp = ((sph + ((SPH * fr) >> 8)) & 1048575) >> 10;
  for (int32_t x = 0; x < W; x++) PHX[x] = (((SIN[(x * 18 + (int32_t)(p2 >> 22)) & 1023] * 3) >> 6) * 455) >> 10;
  // crests on their way in over the shallows
  for (int32_t i = 0; i < NWV; i++) {
    CON_[i] = 0;
    if (!WON[i] || t >= WAT[i]) continue;
    const int32_t c = ys8 - (WAT[i] - t) * VSEA + ((VSEA * fr) >> 8);
    if (c < -2048) continue;
    CON_[i] = 1;
    int32_t b = surf - (ys8 - c);
    b = b < 0 ? 0 : b > 2560 ? 256 : (b * 256) / 2560;
    BRK[i] = b;
    int32_t mn = 1 << 30, mx = -(1 << 30);
    for (int32_t x = 0; x < W; x++) {
      const int32_t cw = c + ((SIN[(WP[i] + x * WK[i] * 16) & 1023] * 3) >> 6) + (((x - 32) * WS[i]) >> 2);
      CRW[i * W + x] = cw;
      if (cw < mn) mn = cw;
      if (cw > mx) mx = cw;
    }
    CMN[i] = mn - 640;
    CMX[i] = mx + 512;
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t b = BASE[y];
    const int32_t yc = y * 256 + 128;
    const int32_t xa = DA[y], xb = DB[y];
    if (DC[y])
      clouds(y, 0, 16);
    else if (xb >= 0)
      clouds(y, xa >> 2, (xb >> 2) + 1);
    if (xb >= 0) {
      // the sand where it changed, lit again: the sun on its slope, the shadow of what stands between
      // it and the sun, its wetness
      DA[y] = W;
      DB[y] = -1;
      int32_t ma = W, mb = -1, lo = 0, hi = 0;
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t o = y * W + x;
        const int32_t e = E[o];
        if (e < lo)
          lo = e;
        else if (e > hi)
          hi = e;
        const int32_t h = b + e;
        const int32_t hl = x > 0 ? b + E[o - 1] : h, hr = x < W - 1 ? b + E[o + 1] : h;
        const int32_t hu = y > 0 ? BASE[y - 1] + E[o - W] : h - 22, hd = y < H - 1 ? BASE[y + 1] + E[o + W] : h + 22;
        int32_t qx = (hr - hl) >> 6, qy = (hd - hu) >> 6;
        const int32_t w = WT[o];
        // the wind's ripples, in sand as dry as it gets
        if (rpa && w < 128 && e <= 24 && e >= -24) {
          const int32_t ra = (rpa * (128 - w)) >> 7;
          qx += (ra * ((x < W - 1 ? RP[o + 1] : RP[o]) - (x > 0 ? RP[o - 1] : RP[o])) + 8192) >> 14;
          qy += (ra * ((y < H - 1 ? RP[o + W] : RP[o]) - (y > 0 ? RP[o - W] : RP[o])) + 8192) >> 14;
        }
        qx = qx < -31 ? -31 : qx > 31 ? 31 : qx;
        qy = qy < -31 ? -31 : qy > 31 ? 31 : qy;
        const int32_t lit = LAM[(qy + 31) * 63 + qx + 31];
        const int32_t sh = y > 0 && x > 0 ? M[o - W - 1] - DROP : -100000;
        const int32_t m = sh > h ? sh : h;
        if (M[o] != m) {
          M[o] = (int16_t)m;
          if (x < ma) ma = x;
          mb = x;
        }
        const int32_t ds = sh - h;
        const int32_t shade = ds <= 0 ? 256 : ds >= 96 ? SHD : 256 - ((256 - SHD) * ds) / 96;
        const int32_t g = GR[((y & 31) << 5) | (x & 31)];
        // soaked sand is glazed where the air reaches it, and under the water only wet
        const int32_t wc = w > 224 && (h < tl || b + 44 < tl) ? 224 : w;
        const int32_t r = ((SR[wc] + g) * lit) >> 8, gg = ((SG[wc] + g) * lit) >> 8, bb = ((SB[wc] + g) * lit) >> 8;
        SC[o * 3] = (uint8_t)(r > 255 ? 255 : r);
        SC[o * 3 + 1] = (uint8_t)(gg > 255 ? 255 : gg);
        SC[o * 3 + 2] = (uint8_t)(bb > 255 ? 255 : bb);
        // and under the clouds
        const int32_t c0 = CLR[x >> 2];
        const int32_t cl = c0 + (((CLR[(x >> 2) + 1] - c0) * (x & 3)) >> 2);
        const int32_t sv = (shade * cl) >> 8;
        SH[o] = (uint8_t)(256 - sv);
        SCS[o * 3] = (uint8_t)((SC[o * 3] * sv) >> 8);
        SCS[o * 3 + 1] = (uint8_t)((SC[o * 3 + 1] * sv) >> 8);
        SCS[o * 3 + 2] = (uint8_t)((SC[o * 3 + 2] * sv) >> 8);
      }
      // where the shadow it passes down has moved, the next row is lit again below and right of it
      if (mb >= 0) relit(y + 1, y + 1, ma + 1, mb + 1);
      // the least and the most castle sand in the row: exact when the clouds have the rest of it
      // shaded again too, and otherwise widened by what this part holds
      RLO = lo;
      RHI = hi;
      if (DC[y]) {
        DC[y] = 0;
        shadeRun(y, 0, xa - 1);
        shadeRun(y, xb + 1, W - 1);
        RMN[y] = RLO;
        RMX[y] = RHI;
      } else {
        if (lo < RMN[y]) RMN[y] = lo;
        if (hi > RMX[y]) RMX[y] = hi;
      }
    } else if (DC[y]) {
      // a row the clouds have moved over: its shade again, the sand's colour in the sun as it was
      DC[y] = 0;
      RLO = 0;
      RHI = 0;
      shadeRun(y, 0, W - 1);
      RMN[y] = RLO;
      RMX[y] = RHI;
    }
    int32_t cm = 0;
    for (int32_t i = 0; i < NWV; i++)
      if (CON_[i] && yc >= CMN[i] && yc < CMX[i]) cm |= 1 << i;
    const int32_t phy = ((yc * 455) >> 10) - sp, gl0 = 230 - y * 3;
    const bool cvr = y >= cy0 && y <= cy1;
    if (!cvr && !FF[y] && RMN[y] == 0 && RMX[y] == 0 && b < tl) {
      // open sea, as deep all along the row
      const int32_t dd = tl - b;
      int32_t wi = dd >> 5;
      if (wi > 63) wi = 63;
      const int32_t ia = WI[wi], wr = WR[wi], wg = WG[wi], wb = WB[wi];
      int32_t am = sa - (dd >> 6);
      if (am < 3) am = 3;
      // past where the sun glitters, with no crest or whitecap in the row, the swell and the clouds
      // alone
      int32_t xs = W;
      if (!cm && !wcap) {
        xs = gl0 <= 0 ? 0 : (gl0 + 4) / 5;
        if (xs > W) xs = W;
        for (int32_t x = xs; x < W; x++) {
          const int32_t o = y * W + x;
          int32_t r = wr >> 8, gg = wg >> 8, bb = wb >> 8;
          if (ia) {
            r = (SC[o * 3] * ia + wr) >> 8;
            gg = (SC[o * 3 + 1] * ia + wg) >> 8;
            bb = (SC[o * 3 + 2] * ia + wb) >> 8;
          }
          const int32_t k0 = (SIN[(phy + PHX[x]) & 1023] * am) >> 14;
          r += k0;
          gg += k0;
          bb += k0;
          const int32_t sd = SH[o];
          if (sd) {
            const int32_t shade = 256 - sd;
            r = (r * shade) >> 8;
            gg = (gg * shade) >> 8;
            bb = (bb * shade) >> 8;
          }
          PFCanvas::setPixel(x, y, c8(r), c8(gg), c8(bb));
        }
      }
      for (int32_t x = 0; x < xs; x++) {
        const int32_t o = y * W + x;
        // the sand shows through until the water is about 13 rows deep
        int32_t r = wr >> 8, gg = wg >> 8, bb = wb >> 8;
        if (ia) {
          r = (SC[o * 3] * ia + wr) >> 8;
          gg = (SC[o * 3 + 1] * ia + wg) >> 8;
          bb = (SC[o * 3 + 2] * ia + wb) >> 8;
        }
        const int32_t ph = (phy + PHX[x]) & 1023;
        const int32_t k0 = (SIN[ph] * am) >> 14;
        r += k0;
        gg += k0;
        bb += k0;
        if (wcap && SIN[ph] > 12000 && NZ[(((y + 13) & 31) << 5) | ((x + 7) & 31)] < wcap) {
          r += ((FOAM[0] - r) * 3) >> 2;
          gg += ((FOAM[1] - gg) * 3) >> 2;
          bb += ((FOAM[2] - bb) * 3) >> 2;
        }
        const int32_t gl = gl0 - x * 5;
        const int32_t sd = SH[o];
        if (gl > 0 && !sd && SIN[(ph + 256) & 1023] > 11000 && NZ[((y & 31) << 5) | (((x + (sp >> 5)) >> 2) & 31)] < gl) {
          r += 70;
          gg += 66;
          bb += 50;
        }
        int32_t fo = 0;
        if (cm)
          for (int32_t i = 0; i < NWV; i++) {
            if (!((cm >> i) & 1)) continue;
            const int32_t e = yc - CRW[i * W + x];
            if (e >= -640 && e < 0) {
              const int32_t k = ((640 + e) * ck) / 640;
              r += k;
              gg += k;
              bb += k;
            } else if (e >= 0 && e < 512) {
              const int32_t f = ((256 - (e >> 1)) * BRK[i]) >> 8;
              if (f > fo) fo = f;
              const int32_t k = ck - (e * ck) / 512;
              r += k;
              gg += k;
              bb += k;
            }
          }
        if (fo) {
          const int32_t f = fo - NZ[((y & 31) << 5) | (x & 31)];
          if (f > 0) {
            const int32_t k = f * 3 > 230 ? 230 : f * 3;
            r += ((FOAM[0] - r) * k) >> 8;
            gg += ((FOAM[1] - gg) * k) >> 8;
            bb += ((FOAM[2] - bb) * k) >> 8;
          }
        }
        if (sd) {
          const int32_t shade = 256 - sd;
          r = (r * shade) >> 8;
          gg = (gg * shade) >> 8;
          bb = (bb * shade) >> 8;
        }
        PFCanvas::setPixel(x, y, c8(r), c8(gg), c8(bb));
      }
      continue;
    }
    if (!cvr && !FF[y] && b + RMN[y] >= tl) {
      // dry sand all along the row
      for (int32_t x = 0, o = y * W; x < W; x++, o++) PFCanvas::setPixel(x, y, SCS[o * 3], SCS[o * 3 + 1], SCS[o * 3 + 2]);
      continue;
    }
    // a wave's sheet is as thin at the shoreline as the sea there, and deepens up the beach
    int32_t sht = ((yc - ys8) * 13) >> 8;
    if (sht < 0) sht = 0;
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      const int32_t h = b + E[o];
      // the water over it: the sea and anything under the water table, and the sheet of a wave
      int32_t dd = -1;
      if (h < tl) dd = tl - h;
      const int32_t cv = CV[o];
      if (cv) {
        int32_t d = ((FR8[x] - yc) * 13) >> 8;
        if (d > DM[x]) d = DM[x];
        if (d > sht) d = sht;
        dd = (dd < 0 ? 0 : dd) + d + 24;
      }
      int32_t fo = FO[o];
      if (dd < 0 && !fo) {
        PFCanvas::setPixel(x, y, SCS[o * 3], SCS[o * 3 + 1], SCS[o * 3 + 2]);
        continue;
      }
      int32_t r = SC[o * 3], gg = SC[o * 3 + 1], bb = SC[o * 3 + 2];
      const int32_t w = WT[o];
      if (cv && w > 224 && h >= tl && b + 44 >= tl) {
        r = (bb * UR[w - 224]) >> 8;
        gg = (bb * UG[w - 224]) >> 8;
        bb = (bb * UB[w - 224]) >> 8;
      }
      const int32_t sd = SH[o];
      if (dd >= 0) {
        int32_t wi = dd >> 5;
        if (wi > 63) wi = 63;
        const int32_t ia = WI[wi];
        r = (r * ia + WR[wi]) >> 8;
        gg = (gg * ia + WG[wi]) >> 8;
        bb = (bb * ia + WB[wi]) >> 8;
        if (h < tl) {
          // the swell, stronger as it feels the bottom, and the low sun glittering on its faces
          const int32_t ph = (phy + PHX[x]) & 1023;
          int32_t am = sa - (dd >> 6);
          if (am < 3) am = 3;
          const int32_t k0 = (SIN[ph] * am) >> 14;
          r += k0;
          gg += k0;
          bb += k0;
          if (wcap && SIN[ph] > 12000 && NZ[(((y + 13) & 31) << 5) | ((x + 7) & 31)] < wcap) {
            r += ((FOAM[0] - r) * 3) >> 2;
            gg += ((FOAM[1] - gg) * 3) >> 2;
            bb += ((FOAM[2] - bb) * 3) >> 2;
          }
          const int32_t gl = gl0 - x * 5;
          if (gl > 0 && !sd && SIN[(ph + 256) & 1023] > 11000 && NZ[((y & 31) << 5) | (((x + (sp >> 5)) >> 2) & 31)] < gl) {
            r += 70;
            gg += 66;
            bb += 50;
          }
          // a crest coming in lifts the water ahead of it and breaks white behind it near the shore
          if (cm)
            for (int32_t i = 0; i < NWV; i++) {
              if (!((cm >> i) & 1)) continue;
              const int32_t e = yc - CRW[i * W + x];
              if (e >= -640 && e < 0) {
                const int32_t k = ((640 + e) * ck) / 640;
                r += k;
                gg += k;
                bb += k;
              } else if (e >= 0 && e < 512) {
                const int32_t f = ((256 - (e >> 1)) * BRK[i]) >> 8;
                if (f > fo) fo = f;
                const int32_t k = ck - (e * ck) / 512;
                r += k;
                gg += k;
                bb += k;
              }
            }
        }
      }
      // foam, as lace: it bursts from the thin places first
      if (fo) {
        const int32_t f = fo - NZ[((y & 31) << 5) | (x & 31)];
        if (f > 0) {
          const int32_t k = f * 3 > 230 ? 230 : f * 3;
          r += ((FOAM[0] - r) * k) >> 8;
          gg += ((FOAM[1] - gg) * k) >> 8;
          bb += ((FOAM[2] - bb) * k) >> 8;
        }
      }
      if (sd) {
        const int32_t shade = 256 - sd;
        r = (r * shade) >> 8;
        gg = (gg * shade) >> 8;
        bb = (bb * shade) >> 8;
      }
      PFCanvas::setPixel(x, y, c8(r), c8(gg), c8(bb));
    }
  }
  PFCanvas::present();
}

}  // namespace Sandcastles
