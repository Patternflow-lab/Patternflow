// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: String of Pearls
// Author:  patternflow-lab
// Lineage: the impacts of comet Shoemaker-Levy 9 on Jupiter in July 1994, its 21 fragments in a line the press called the string of pearls, the plumes Hubble saw rise about 3000 km over the limb from impacts just behind it, the dark sites with their crescent of fallen ejecta and the rings spreading from the largest, and the winds that sheared the sites into a dark belt over the following weeks (all from memory and not checked); the planet is invented, a Jupiter-like giant with paler belts, dark festoons, brown barges and white ovals but no great red spot, its north pole leaning 30 degrees toward the camera, seen from the night side of a moon in tidally locked orbit; a day is 100 seconds, the scars fade with a time constant near two and a half minutes where the real ones took weeks, the plumes rise about twenty-five times higher against the planet than the real ones so the panel can show them, and a train comes every one to three minutes; a plume is 128 parcels thrown on ballistic arcs, a third of them all round and the rest in a cone leaning one way, and the crescent is stamped where they come down on average, heaviest on the side of the lean; the Sun's place wobbles a few degrees on periods that never line up with the turn; original, pattern round 414
// Twin:    incoming/pattern-study/patterns/string-of-pearls.js (the JavaScript is the source of truth)
//
// The device's copy of String of Pearls, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine,
// e to the minus x, the planet's weather as 128 rows of 256 columns, the
// colour of each hue, albedo and depth of scar as one word, the moon's rock,
// and for each LED on the disc its row of the map, the longitude it sees and
// its height toward the camera. The scars are one byte a cell on the same
// 128 by 256 map. A slow sweep fades and spreads one row every 31 ms, so the
// map costs 256 small steps a frame. A plume is 128 parcels on closed arcs,
// height by a multiply and a square, so nothing is integrated; each parcel
// is five splats into a 16-bit overlay, and the overlay is cleared only in
// the box the last frame wrote. Four plumes at once is the most. A LED on the
// disc takes three table reads, one dot product for the Sun, a read of the
// scars, of the weather and of the noise, one word of colour, and a short
// test for each spreading ring near its row. A LED on the moon's ground takes
// two table reads and a few multiplies. A row with no disc, no ground and
// no overlay is skipped whole. The first update() runs the nine minutes
// before the opening in 100 ms steps so the old scars are on the planet when
// it opens: 5,580 steps, 4.9 ms on this PC, which is about 0.6 s on the board
// once, when the pattern opens. After that work.ts estimates 5.8 ms at the
// opening and 7.6 ms at the most, with twenty-one fragments. No libm call
// runs after setup() and nothing is allocated. PFMem gives 148.5 KB in one
// block, and the statics are 21.8 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace StringOfPearls {
const char* NAME = "String of Pearls";
const char* const KNOB_LABELS[4] = {"Fragments", "Phase", "Horizon", "Latitude"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int CX8 = 8192;    // the planet's centre, x 32 LEDs, Q8
constexpr int CY8 = 15872;   // y 62 LEDs, Q8
constexpr int R8 = 7168;     // radius 28 LEDs, Q8
constexpr int RQ = 200704;   // the radius squared in Q4
constexpr int NR = 128;      // rows of the scar map, south to north, 1.4 degrees each
constexpr int NPAR = 128;    // parcels in a plume
constexpr int NPL = 4;       // plumes at once
constexpr int NFR = 24;      // fragments in a train at most
constexpr int NRG = 6;       // spreading rings at once
constexpr int NFL = 4;       // flashes at once
constexpr int MAXD = 2700;   // LEDs on the disc, at most
// the planet's frame in the camera's, Q12: north pole, the equator toward the camera, the equator toward the right
constexpr int PX = 1213;
constexpr int PY = 3333;
constexpr int PZ = 2048;
constexpr int E1X = -700;
constexpr int E1Y = -1924;
constexpr int E1Z = 3547;
constexpr int E2X = 3849;
constexpr int E2Y = -1401;
constexpr int OMEGA = 42950;  // the planet's turn: 2^32 a turn over 100 seconds, per millisecond
constexpr int G20 = 131;      // gravity on a plume, Q20 of an LED per 8 ms squared
// base size of a piece by how many pieces, Q8 (one body 560, eleven 300, twenty-one 254)
static const int16_t SZN[22] = {0, 560, 468, 421, 391, 369, 351, 338, 326, 316, 308, 300, 293, 287, 282, 277, 272, 268, 264, 260, 257, 254};
// albedo knots: row, level (belts low, zones high)
static const uint8_t BK[36] = {0, 10, 21, 12, 28, 19, 34, 12, 40, 22, 46, 14, 52, 25, 58, 15, 64, 28, 69, 12, 75, 24, 80, 15, 85, 23, 90, 14, 97, 22, 103, 15, 109, 13, 127, 9};

// knobs, opening where the Lab opens them
float fragK = 0.0f;
float phaseK = 2.0f;
float horizK = 0.0f;
float latK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ATN[513];
static int32_t RCP[1024];
static int32_t EX[256];    // e^(-i/32), Q16
static uint8_t ASR[1025];  // the row of a sine
static int16_t LATC[NR];
static int16_t BAND[NR];
static uint8_t HUE[NR];
static uint8_t TF[NR];
static int16_t TPH[NR];
static uint8_t TAMP[NR];
static int16_t WIND[NR];
static uint8_t N1[1024];
static int16_t TERM[513];
static int16_t LIMB[257];
static int16_t DROP[321];
static int16_t FLI[101];
static uint8_t GLC[800];
static uint8_t GLH[800];
static int16_t HOT[76];
static int16_t HR[W];
static int16_t HL[W];
static int16_t FALL[40];
static int16_t XQ[W];
static int16_t YQ[H];
static int16_t XL[H];
static int16_t XR[H];
static int16_t DST[H];
static bool tablesBuilt = false;

// from PFMem: the weather, the colours, the scars, the overlay, the disc, the ground's rock, the parcels
static int8_t* FEAT = nullptr;
static int32_t* PAL = nullptr;
static uint8_t* scar = nullptr;
static uint16_t* ov = nullptr;
static uint8_t* ROWT = nullptr;
static uint8_t* LONT = nullptr;
static int16_t* ZT = nullptr;
static uint8_t* GT = nullptr;
static int32_t* qvv = nullptr;
static int32_t* qvh = nullptr;
static int32_t* qcs = nullptr;
static int32_t* qsn = nullptr;
static int32_t* qland = nullptr;

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0;
static uint32_t tms = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static uint8_t live[NR];
static int32_t tmp[256];
static uint32_t off[NR];
static int fz = 0, frow = 0, fpass = 0;
static int trOn = 0, nfr = 0;
static uint32_t nextTrain = 0, tc0 = 0;
static int psi0 = 0, dinx = 0, diny = 0, dinz = 0;
static uint32_t ft[NFR];
static int32_t fs[NFR], flat[NFR], frow2[NFR], flam[NFR], fnx[NFR], fny[NFR], fnz[NFR];
static uint8_t fd[NFR];
static uint8_t pOn[NPL];
static uint32_t pt0[NPL];
static int32_t prow[NPL], plat[NPL], plam[NPL], psz[NPL], ppsi[NPL], pmid[NPL], pend[NPL];
static uint8_t pst[NPL];
static uint8_t gOn[NRG];
static int32_t grow[NRG], gcol[NRG], ga[NRG];
static uint32_t gt0[NRG];
static uint8_t lOn[NFL];
static uint32_t lt0[NFL];
static int32_t lnx[NFL], lny[NFL], lnz[NFL], la[NFL];
static int sx = 0, sy = 0, sz = 4096, lift = 0;
static int ox0 = 0, ox1 = -1, oy0 = 0, oy1 = -1;
static int32_t rr[NRG * 9];
static int nvx = 0, nvy = 0, nvz = 0;

// the sine of an angle in 1/262144 of a turn, interpolated
static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static int isqrt(int n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x <<= 1;
  int64_t lo = x >> 1;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return (int)lo;
}
static int icbrt(int n) {
  int64_t lo = 0;
  int64_t hi = 2048;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m * m <= n) lo = m;
    else hi = m;
  }
  return (int)lo;
}
// a / b rounded down, b > 0, as Math.floor does it
static int floorDiv(int a, int b) {
  int q = a / b;
  if ((a % b) != 0 && a < 0) q--;
  return q;
}

// the angle of (u, v) in steps of a 4096 turn; u and v are Q12, below 8192
static int atan2q(int v, int u) {
  int ax = u < 0 ? -u : u;
  int ay = v < 0 ? -v : v;
  const int m = ax > ay ? ax : ay;
  if (m == 0) return 0;
  if (m > 1023) {
    ax >>= 3;
    ay >>= 3;
  } else if (m < 128) {
    ax <<= 3;
    ay <<= 3;
  }
  int a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 11];
  else a = 1024 - ATN[(ax * RCP[ay]) >> 11];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    int j = 0;
    for (int q = 0; q <= 512; q++) {
      while (j < 512 && sinA((j + 1) * 64) * 512 <= q * cosA((j + 1) * 64)) j++;
      int k = j;
      if (j < 512) {
        const int e0 = q * cosA(j * 64) - sinA(j * 64) * 512;
        const int e1 = sinA((j + 1) * 64) * 512 - q * cosA((j + 1) * 64);
        if (e1 < e0) k = j + 1;
      }
      ATN[q] = (int16_t)k;
    }
  }
  RCP[0] = 0;
  for (int i = 1; i < 1024; i++) RCP[i] = 1048576 / i;
  EX[0] = 65536;
  for (int i = 1; i < 256; i++) EX[i] = (EX[i - 1] * 31760) >> 15;
  {
    static int32_t SB[129];
    for (int k = 0; k <= 128; k++) SB[k] = sinA(-65536 + 1024 * k);
    int row = 0;
    for (int i = 0; i <= 1024; i++) {
      const int s = (i << 5) - 16384;
      while (row < 127 && SB[row + 1] <= s) row++;
      ASR[i] = (uint8_t)row;
    }
  }
  // value noise along a row, 1024 steps, two octaves
  {
    int SM[17];
    for (int t = 0; t <= 16; t++) SM[t] = (t * t * (48 - 2 * t)) >> 5;
    for (int i = 0; i < 1024; i++) {
      const int a = i >> 4;
      const int t = i & 15;
      const int v0 = (int)(hashv(a & 63, 11, 5) & 255u);
      const int v1 = (int)(hashv((a + 1) & 63, 11, 5) & 255u);
      const int b = i >> 2;
      const int u = i & 3;
      const int w0 = (int)(hashv(b & 255, 13, 7) & 255u);
      const int w1 = (int)(hashv((b + 1) & 255, 13, 7) & 255u);
      const int lo = v0 + (((v1 - v0) * SM[t]) >> 8);
      const int hi = w0 + (((w1 - w0) * SM[u * 4]) >> 8);
      N1[i] = (uint8_t)((lo * 7 + hi) >> 3);
    }
  }
  // rows: the cosine of the middle latitude, the cloud, the wind
  {
    int kn = 0;
    for (int k = 0; k < NR; k++) {
      const int phi = -65536 + 1024 * k + 512;
      LATC[k] = (int16_t)cosA(phi);
      while (kn < 36 - 4 && BK[kn + 2] <= k) kn += 2;
      const int r0 = BK[kn];
      const int r1 = BK[kn + 2];
      const int t = ((k - r0) * 256) / (r1 - r0);
      const int s = (t * t * (768 - 2 * t)) >> 16;
      BAND[k] = (int16_t)(BK[kn + 1] + (((BK[kn + 3] - BK[kn + 1]) * s) >> 8));
      const int ae = k < 64 ? 63 - k : k - 64;
      HUE[k] = (uint8_t)(ae < 17 ? 0 : ae < 23 ? 1 : ae < 44 ? 2 : ae < 47 ? 3 : ae < 50 ? 4 : 5);
      TF[k] = (uint8_t)(1 + (hashv(k >> 3, 7, 1) % 2u));
      TPH[k] = (int16_t)(((int)(hashv(k >> 3, 3, 2) & 1023u) + (k & 7) * 5) & 1023);
      TAMP[k] = (uint8_t)(BAND[k] < 18 ? 6 + (int)(hashv(k >> 1, 5, 3) & 3u) : 2 + (int)(hashv(k >> 1, 5, 3) & 1u));
      int w = (2400 * sinA(phi * 11)) >> 14;
      w = (w * LATC[k]) >> 14;
      const int c2 = (LATC[k] * LATC[k]) >> 14;
      const int c4 = (c2 * c2) >> 14;
      const int c8 = (c4 * c4) >> 14;
      WIND[k] = (int16_t)(w + ((4300 * c8) >> 14));
    }
  }
  // the planet's own weather: festoons, barges, white ovals
  {
    static const int16_t KIND[5][6] = {
        {67, 7, 24, 64, 32, -16},
        {80, 3, 22, 112, 0, -14},
        {97, 3, 34, 64, 0, 13},
        {52, 2, 30, 64, 0, 12},
        {40, 1, 40, 96, 0, 6},
    };
    for (int i = 0; i < NR * 256; i++) FEAT[i] = 0;
    for (int k = 0; k < 5; k++) {
      const int r0 = KIND[k][0], n = KIND[k][1], rr2 = KIND[k][2], rc = KIND[k][3], lean = KIND[k][4], A = KIND[k][5];
      const int sgn = A < 0 ? -1 : 1;
      const int amp = A < 0 ? -A : A;
      for (int j = 0; j < n; j++) {
        const int c0 = (j * 256) / n + (int)(hashv(k, j, 31) % 24u);
        const int R = (rr2 * 5) >> 5;
        const int C = ((rc * 5) >> 5) + ((lean * R) >> 4);
        for (int dr = -R; dr <= R; dr++) {
          const int r = r0 + dr;
          if (r < 0 || r >= NR) continue;
          for (int dc = -C; dc <= C; dc++) {
            const int u = dr * 16;
            const int w = dc * 16 - lean * dr;
            const int q = (u * u * 256) / (rr2 * rr2) + (w * w * 256) / (rc * rc);
            const int i = (q * 32) >> 8;
            if (i >= 256) continue;
            const int o = r * 256 + ((c0 + dc) & 255);
            int v = FEAT[o] + sgn * ((amp * EX[i]) >> 16);
            v = v < -40 ? -40 : v > 40 ? 40 : v;
            FEAT[o] = (int8_t)v;
          }
        }
      }
    }
  }
  // colour: [hue][albedo][scar] packed r | g << 8 | b << 16
  {
    static const int HA[3][9] = {
        {124, 80, 56, 204, 168, 132, 240, 232, 212},
        {118, 90, 70, 198, 176, 150, 236, 230, 216},
        {88, 90, 100, 158, 158, 166, 204, 204, 208},
    };
    int HC[6][9];
    for (int h = 0; h < 6; h++) {
      const int* a = h < 2 ? HA[0] : h < 5 ? HA[1] : HA[2];
      const int* b = h < 2 ? HA[1] : HA[2];
      const int t = h == 1 ? 128 : h == 3 ? 85 : h == 4 ? 170 : 0;
      for (int c = 0; c < 9; c++) HC[h][c] = a[c] + (((b[c] - a[c]) * t) >> 8);
    }
    static const int BR[3] = {100, 68, 46};
    static const int DK[3] = {26, 19, 16};
    static const int SCF[16] = {0, 46, 86, 120, 148, 172, 192, 208, 221, 231, 239, 245, 249, 252, 254, 256};
    for (int h = 0; h < 6; h++)
      for (int a = 0; a < 32; a++)
        for (int d = 0; d < 16; d++) {
          int word = 0;
          for (int c = 0; c < 3; c++) {
            const int c0 = HC[h][c];
            const int c1 = HC[h][3 + c];
            const int c2 = HC[h][6 + c];
            const int al = a < 16 ? c0 + (((c1 - c0) * a) >> 4) : c1 + (((c2 - c1) * (a - 16) * 273) >> 12);
            const int tg = BR[c] + (((DK[c] - BR[c]) * d) >> 4);
            const int v = al + (((tg - al) * SCF[d]) >> 8);
            word |= v << (8 * c);
          }
          PAL[(h * 32 + a) * 16 + d] = word;
        }
  }
  for (int i = 0; i <= 512; i++) {
    const int m = i - 256;
    if (m <= -10) TERM[i] = 0;
    else if (m < 6) TERM[i] = (int16_t)(((m + 10) * (m + 10) * 15) >> 8);
    else TERM[i] = (int16_t)isqrt(m * isqrt(m * 256));
  }
  for (int z = 0; z <= 256; z++) LIMB[z] = (int16_t)(128 + ((108 * isqrt(z * 256)) >> 8));
  for (int k = 0; k <= 320; k++) DROP[k] = (int16_t)((501 * icbrt(k * k * 4096)) >> 4);
  for (int i = 0; i <= 100; i++) {
    if (i < 6) FLI[i] = (int16_t)((i * 256) / 6);
    else {
      int e = ((i - 6) * 16 * 32) / 350;
      if (e > 255) e = 255;
      FLI[i] = (int16_t)((256 * EX[e]) >> 16);
    }
  }
  for (int i = 0; i < 800; i++) {
    const int a = i * 5 > 255 ? 255 : i * 5;
    const int b = ((i * 455) >> 10) > 255 ? 255 : ((i * 455) >> 10);
    GLC[i] = (uint8_t)((255 * EX[a]) >> 16);
    GLH[i] = (uint8_t)((130 * EX[b]) >> 16);
  }
  for (int i = 0; i < 75; i++) HOT[i] = (int16_t)((256 * (75 - i) * (75 - i)) / 5625);
  HOT[75] = 0;
  // the moon's ground
  for (int x = 0; x < W; x++)
    HR[x] = (int16_t)((((N1[(x * 5 + 600) & 1023] - 128) * 5) >> 3) + (((N1[(x * 13 + 300) & 1023] - 128) * 2) >> 4));
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < W; x++) {
      const int gx = x >> 2;
      const int gy = y >> 2;
      const int a = (int)(hashv(gx, gy, 21) & 255u);
      const int b = (int)(hashv(gx + 1, gy, 21) & 255u);
      const int c = (int)(hashv(gx, (gy + 1) & 15, 21) & 255u);
      const int d = (int)(hashv(gx + 1, (gy + 1) & 15, 21) & 255u);
      const int fx = (x & 3) * 64;
      const int fy = (y & 3) * 64;
      const int top = a + (((b - a) * fx) >> 8);
      const int bot = c + (((d - c) * fx) >> 8);
      const int v = top + (((bot - top) * fy) >> 8);
      GT[y * W + x] = (uint8_t)(150 + ((v * 105) >> 8));
    }
  for (int i = 0; i < 40; i++) FALL[i] = (int16_t)(256 - (i * 136) / 40);
  // the disc: which LEDs, and for each the map row, the longitude seen, and the height toward the camera
  for (int x = 0; x < W; x++) XQ[x] = (int16_t)(((2 * x - 63) * 18725) >> 8);
  for (int y = 0; y < H; y++) YQ[y] = (int16_t)(((123 - 2 * y) * 18725) >> 8);
  {
    int n = 0;
    for (int y = 0; y < H; y++) {
      XL[y] = 1;
      XR[y] = 0;
      DST[y] = (int16_t)n;
      for (int x = 0; x < W; x++) {
        const int X = XQ[x];
        const int Y = YQ[y];
        const int r2 = X * X + Y * Y;
        if (r2 >= 16777216) continue;
        if (XL[y] > XR[y]) XL[y] = (int16_t)x;
        XR[y] = (int16_t)x;
        const int Z = isqrt(16777216 - r2);
        const int sp = (X * PX + Y * PY + Z * PZ) >> 12;
        int si = (sp + 4096) >> 3;
        si = si < 0 ? 0 : si > 1024 ? 1024 : si;
        const int c1 = (X * E1X + Y * E1Y + Z * E1Z) >> 12;
        const int c2 = (X * E2X + Y * E2Y) >> 12;
        ROWT[n] = ASR[si];
        LONT[n] = (uint8_t)((atan2q(c2, c1) >> 4) & 255);
        ZT[n] = (int16_t)Z;
        n++;
      }
    }
  }
  tablesBuilt = true;
}

// the point of the planet at latitude phi and longitude lam seen (a8 angles), Q12
static void surf(int phi, int lam) {
  const int cp = cosA(phi) >> 2;
  const int sp = sinA(phi) >> 2;
  const int cl = cosA(lam) >> 2;
  const int sl = sinA(lam) >> 2;
  const int a = (cp * cl) >> 12;
  const int b = (cp * sl) >> 12;
  nvx = (a * E1X + b * E2X + sp * PX) >> 12;
  nvy = (a * E1Y + b * E2Y + sp * PY) >> 12;
  nvz = (a * E1Z + sp * PZ) >> 12;
}
static int zOfLimb(int cp, int zp, int lam) { return ((((cp * (cosA(lam) >> 2)) >> 12) * E1Z) >> 12) + zp; }
// the longitude seen where latitude phi meets the left limb, a8
static int limbLam(int phi) {
  const int cp = cosA(phi) >> 2;
  const int zp = ((sinA(phi) >> 2) * PZ) >> 12;
  int lam = -65536;
  if (zOfLimb(cp, zp, lam) > 0) {
    while (lam > -131072 && zOfLimb(cp, zp, lam) > 0) lam -= 256;
  } else {
    while (lam < 0 && zOfLimb(cp, zp, lam) <= 0) lam += 256;
    lam -= 256;
  }
  return lam;
}

// a train of pieces, the first to strike 14 s after tc
static void makeTrain(uint32_t tc, int k1, int k4) {
  int n = 1 + (((k1 + 4096) * 10) >> 12);
  n = n < 1 ? 1 : n > 21 ? 21 : n;
  const int base = SZN[n];
  const int gap = (int)((60000u + (rnd() % 60000u)) / (uint32_t)n);
  const int lat0 = 29127 - ((k4 * 50972) >> 12) + ((int)(rnd() & 1023u) - 512) * 5;
  psi0 = (int)(rnd() & 262143u);
  dinx = -1167 + ((int)(rnd() & 255u) - 128) * 2;
  diny = -2163 + ((int)(rnd() & 255u) - 128) * 2;
  dinz = 3277;
  nfr = n;
  trOn = 1;
  tc0 = tc;
  uint32_t t = tc + 14000u;
  for (int j = 0; j < n; j++) {
    if (j > 0) t = t + (uint32_t)((gap * (180 + (((int)(rnd() & 255u) * 152) >> 8))) >> 8);
    ft[j] = t;
    fs[j] = (base * (154 + (((int)(rnd() & 255u) * 205) >> 8))) >> 8;
    int phi = lat0 + ((int)(rnd() & 255u) - 128) * 6;
    phi = phi < -60000 ? -60000 : phi > 60000 ? 60000 : phi;
    flat[j] = phi;
    int row = (phi + 65536) >> 10;
    row = row < 0 ? 0 : row > 127 ? 127 : row;
    frow2[j] = row;
    const int lam = limbLam(phi) - (4400 + (int)(rnd() % 5800u));
    flam[j] = lam;
    surf(phi, lam);
    fnx[j] = nvx;
    fny[j] = nvy;
    fnz[j] = nvz;
    fd[j] = 0;
  }
}

// add darkness to one cell of the map
static inline void darken(int r, int c, int v) {
  if (v <= 0) return;
  const int i = r * 256 + (c & 255);
  const int s = scar[i] + v;
  scar[i] = (uint8_t)(s > 255 ? 255 : s);
  live[r] = 1;
}

// a scar round row r0 and column col8 (Q8, in row r0's frame): the black core where the piece went in,
// or the crescent of what fell back, heaviest on the side the plume leaned to (psi)
static void stamp(int r0, int col8, int size, int psi, bool core) {
  const int sq = isqrt(size * 256);
  const int rc = (700 * sq) >> 8;
  const int rcr = (1450 * sq) >> 8;
  const int wc = (400 * sq) >> 8;
  const int rc2 = (rc * rc) >> 8;
  const int wc2 = (wc * wc) >> 8;
  const int reach = core ? (rc * 2) >> 8 : (rcr + 2 * wc) >> 8;
  const int cosr = LATC[r0];
  const int dcm = ((reach + 1) * 16384) / cosr + 1;
  for (int k = -reach - 1; k <= reach + 1; k++) {
    const int r = r0 + k;
    if (r < 0 || r > 127) continue;
    const int colr8 = (col8 + (int)((uint32_t)(off[r0] - off[r]) >> 16)) & 65535;
    const int cc = colr8 >> 8;
    const int dn = k * 256;
    for (int dc = -dcm; dc <= dcm; dc++) {
      const int de = (((cc + dc) * 256 + 128 - colr8) * cosr) >> 14;
      const int d2 = (dn * dn + de * de) >> 8;
      int v = 0;
      if (core) {
        const int i = (d2 * 32) / rc2;
        if (i < 256) v = (255 * EX[i]) >> 16;
      } else {
        const int d = isqrt(d2 * 256);
        const int e = d - rcr;
        const int i = (((e * e) >> 8) * 32) / wc2;
        if (i < 256) {
          const int th = atan2q(dn, de);
          const int c = cosA(th * 64 - psi);
          const int lean = c > 0 ? (c * c) >> 14 : 0;
          v = (((180 * EX[i]) >> 16) * (3277 + ((lean * 13107) >> 14))) >> 14;
        }
      }
      darken(r, cc + dc, v);
    }
  }
}

static void impact(int j, uint32_t t) {
  fd[j] = 1;
  const int row = frow2[j];
  const int lmap = (flam[j] - (int)(off[row] >> 14)) & 262143;
  // a plume: a free slot, or the oldest
  int p = 0;
  int64_t oldest = -1;
  for (int i = 0; i < NPL; i++) {
    if (!pOn[i]) {
      p = i;
      break;
    }
    const int64_t age = (int64_t)(uint32_t)(t - pt0[i]);
    if (age > oldest) {
      oldest = age;
      p = i;
    }
  }
  const int size = fs[j];
  pOn[p] = 1;
  pt0[p] = t;
  prow[p] = row;
  plat[p] = flat[j];
  plam[p] = lmap;
  psz[p] = size;
  ppsi[p] = psi0;
  pst[p] = 0;
  const int sq = isqrt(size * 256);
  const int vv = (86355 * sq) >> 8;
  const int vh = (24000 * sq) >> 8;
  int pe = 0;
  for (int k = 0; k < NPAR; k++) {
    const uint32_t r1 = rnd();
    const uint32_t r2 = rnd();
    const uint32_t r3 = rnd();
    const bool ring = k < 50;
    const int psi = ring ? (int)(r1 & 262143u) : psi0 + ((int)(r1 & 1023u) - (int)(r2 & 1023u)) * 50;
    const int q = p * NPAR + k;
    qcs[q] = cosA(psi) >> 2;
    qsn[q] = sinA(psi) >> 2;
    qvv[q] = (vv * (ring ? 70 + (((int)(r3 & 255u) * 186) >> 8) : 90 + (((int)(r3 & 255u) * 166) >> 8))) >> 8;
    qvh[q] = (vh * (ring ? 40 + ((int)((r3 >> 8) & 255u) >> 1) : 77 + (int)((r3 >> 8) & 255u))) >> 8;
    qland[q] = (2 * qvv[q]) / G20;
    if (qland[q] > pe) pe = qland[q];
  }
  pend[p] = pe;
  pmid[p] = (2 * ((vv * 190) >> 8)) / G20;
  // a flash over the limb
  int f = 0;
  int64_t fo = -1;
  for (int i = 0; i < NFL; i++) {
    if (!lOn[i]) {
      f = i;
      break;
    }
    const int64_t age = (int64_t)(uint32_t)(t - lt0[i]);
    if (age > fo) {
      fo = age;
      f = i;
    }
  }
  lOn[f] = 1;
  lt0[f] = t;
  lnx[f] = fnx[j];
  lny[f] = fny[j];
  lnz[f] = fnz[j];
  la[f] = 150 + (size >> 2) > 255 ? 255 : 150 + (size >> 2);
  // the core, and a ring that spreads from it
  stamp(row, lmap >> 2, size, 0, true);
  int g = 0;
  int64_t go = -1;
  for (int i = 0; i < NRG; i++) {
    if (!gOn[i]) {
      g = i;
      break;
    }
    const int64_t age = (int64_t)(uint32_t)(t - gt0[i]);
    if (age > go) {
      go = age;
      g = i;
    }
  }
  gOn[g] = 1;
  grow[g] = row;
  gcol[g] = lmap >> 2;
  gt0[g] = t + 600u;
  ga[g] = ((size * 150) >> 8) > 200 ? 200 : (size * 150) >> 8;
}

// one row of the map: spread along the row and to its neighbours as they lie now, and fade
static void sweepRow(int r) {
  if (!live[r] && !(r > 0 && live[r - 1]) && !(r < 127 && live[r + 1])) return;
  const int base = r * 256;
  for (int c = 0; c < 256; c++) tmp[c] = scar[base + c];
  const int ru = r < 127 ? r + 1 : r;
  const int rd = r > 0 ? r - 1 : r;
  const int su = (int)((uint32_t)(off[r] - off[ru]) >> 24);
  const int sd = (int)((uint32_t)(off[r] - off[rd]) >> 24);
  int any = 0;
  for (int c = 0; c < 256; c++) {
    const int up = ru == r ? tmp[c] : scar[ru * 256 + ((c + su) & 255)];
    const int dn = rd == r ? tmp[c] : scar[rd * 256 + ((c + sd) & 255)];
    const uint32_t h = hashv(c, r, fpass);
    int v = (tmp[(c - 1) & 255] + 28 * tmp[c] + tmp[(c + 1) & 255] + up + dn + (int)(h & 31u)) >> 5;
    v -= (v * 7 + (int)((h >> 8) & 255u)) >> 8;
    v = v < 0 ? 0 : v;
    scar[base + c] = (uint8_t)v;
    any |= v;
  }
  live[r] = any ? 1 : 0;
}

// everything that happens over ms milliseconds, drawn or not
static void advance(int ms, int k1, int k4) {
  tms += (uint32_t)ms;
  const uint32_t t = tms;
  for (int r = 0; r < NR; r++) off[r] += (uint32_t)((OMEGA + WIND[r]) * ms);
  if (!trOn && (int32_t)(t - nextTrain) >= 0) makeTrain(t, k1, k4);
  if (trOn) {
    int left = 0;
    for (int j = 0; j < nfr; j++) {
      if (fd[j]) continue;
      if ((int32_t)(t - ft[j]) >= 0) impact(j, t);
      else left++;
    }
    if (!left) {
      trOn = 0;
      nextTrain = t + 2000u + (rnd() % 28000u);
    }
  }
  for (int p = 0; p < NPL; p++) {
    if (!pOn[p]) continue;
    const int a8 = (int)((uint32_t)(t - pt0[p]) >> 3);
    if (!pst[p] && a8 >= pmid[p]) {
      pst[p] = 1;
      stamp(prow[p], plam[p] >> 2, psz[p], ppsi[p], false);
    }
    if (a8 >= pend[p]) pOn[p] = 0;
  }
  for (int i = 0; i < NRG; i++)
    if (gOn[i] && (int32_t)(t - gt0[i]) > 30000) gOn[i] = 0;
  for (int i = 0; i < NFL; i++)
    if (lOn[i] && (uint32_t)(t - lt0[i]) > 1600u) lOn[i] = 0;
  // the slow sweep: every row once in 4 s
  fz += ms * 128;
  while (fz >= 4000) {
    fz -= 4000;
    sweepRow(frow);
    frow = (frow + 1) & 127;
    if (!frow) fpass++;
  }
}

void setup() {
  if (!scar) {
    const size_t bytes = (size_t)NR * 256 * 2 + (size_t)W * H * 3 * 2 + (size_t)6 * 32 * 16 * 4 + (size_t)NPL * NPAR * 4 * 5 +
                         (size_t)MAXD * 4 + (size_t)W * 64;
    uint8_t* mem = (uint8_t*)PFMem::alloc(bytes);
    if (!mem) return;
    PAL = (int32_t*)mem;
    qvv = PAL + 6 * 32 * 16;
    qvh = qvv + NPL * NPAR;
    qcs = qvh + NPL * NPAR;
    qsn = qcs + NPL * NPAR;
    qland = qsn + NPL * NPAR;
    ov = (uint16_t*)(qland + NPL * NPAR);
    ZT = (int16_t*)(ov + W * H * 3);
    FEAT = (int8_t*)(ZT + MAXD);
    scar = (uint8_t*)(FEAT + NR * 256);
    ROWT = scar + NR * 256;
    LONT = ROWT + MAXD;
    GT = LONT + MAXD;
  }
  if (!tablesBuilt) buildTables();
  for (int i = 0; i < NR * 256; i++) scar[i] = 0;
  for (int i = 0; i < W * H * 3; i++) ov[i] = 0;
  for (int i = 0; i < NPL * NPAR; i++) qvv[i] = qvh[i] = qcs[i] = qsn[i] = qland[i] = 0;
  for (int r = 0; r < NR; r++) {
    live[r] = 0;
    off[r] = 0u;
  }
  for (int c = 0; c < 256; c++) tmp[c] = 0;
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  fz = frow = fpass = 0;
  trOn = nfr = 0;
  nextTrain = tc0 = 0u;
  psi0 = dinx = diny = dinz = 0;
  for (int j = 0; j < NFR; j++) {
    ft[j] = 0u;
    fs[j] = flat[j] = frow2[j] = flam[j] = fnx[j] = fny[j] = fnz[j] = 0;
    fd[j] = 0;
  }
  for (int p = 0; p < NPL; p++) {
    pOn[p] = pst[p] = 0;
    pt0[p] = 0u;
    prow[p] = plat[p] = plam[p] = psz[p] = ppsi[p] = pmid[p] = pend[p] = 0;
  }
  for (int i = 0; i < NRG; i++) {
    gOn[i] = 0;
    grow[i] = gcol[i] = ga[i] = 0;
    gt0[i] = 0u;
  }
  for (int i = 0; i < NFL; i++) {
    lOn[i] = 0;
    lt0[i] = 0u;
    lnx[i] = lny[i] = lnz[i] = la[i] = 0;
  }
  sx = sy = 0;
  sz = 4096;
  lift = 0;
  ox0 = 0;
  ox1 = -1;
  oy0 = 0;
  oy1 = -1;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 30000u + (rnd() & 8191u);
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fragK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &phaseK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &horizK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &latK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !scar) return;
  const float k1 = fragK < -1.0f ? -1.0f : fragK > 1.0f ? 1.0f : fragK;
  const float k2 = phaseK < 0.0f ? 0.0f : phaseK > 4.0f ? 4.0f : phaseK;
  const float k3 = horizK < 0.0f ? 0.0f : horizK > 1.0f ? 1.0f : horizK;
  const float k4 = latK < 0.0f ? 0.0f : latK > 1.0f ? 1.0f : latK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  int ms = (int)(tr / 1000u);
  if (ms > 250) ms = 250;
  tr -= (tr / 1000u) * 1000u;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 1024.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    // the minutes before the opening, so the belt is there; the train that is falling at the opening comes last
    const uint32_t now0 = tms;
    tms = now0 - 600000u;
    nextTrain = tms + 2000u;
    while ((int32_t)(now0 - tms) > 42000) advance(100, t1, t4);
    for (int j = 0; j < nfr; j++) fd[j] = 1;
    trOn = 0;
    makeTrain(now0 - 50000u, t1, t4);
    int js = nfr - 1;
    for (int j = 0; j < nfr; j++)
      if ((int32_t)(ft[j] - (now0 - 3000u)) >= 0) {
        js = j;
        break;
      }
    const int32_t sh = (int32_t)(now0 - 800u - ft[js]);
    for (int j = 0; j < nfr; j++) ft[j] = ft[j] + (uint32_t)sh;
    while ((int32_t)(now0 - tms) > 0) advance(100, t1, t4);
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    advance(ms, k1s, k4s);
  }
  lift = (k3s * 62) >> 12;
  const uint32_t t = tms;
  // the Sun: the knob's phase, wandering a few degrees on slow sines
  int al = 7282 + ((k2s * 14564) >> 10);
  al += (SIN[((t % 71000u) * 1024u) / 71000u] * 6554) >> 14;
  al += (SIN[((t % 163000u) * 1024u) / 163000u] * 4369) >> 14;
  const int be = 10923 + ((SIN[((t % 200000u) * 1024u) / 200000u] * 7282) >> 14);
  const int sa = sinA(al);
  const int ca = cosA(al);
  sx = (sa * cosA(be)) >> 16;
  sy = (sa * sinA(be)) >> 16;
  sz = ca >> 2;
}

// add a colour at a point (Q8 LEDs) over 2 by 2 LEDs; behind the planet it is hidden on the disc
static void splat(int x8, int y8, int r, int g, int b, bool behind) {
  const int x0 = x8 >> 8;
  const int y0 = y8 >> 8;
  const int fx = x8 & 255;
  const int fy = y8 & 255;
  for (int j = 0; j < 2; j++) {
    const int y = y0 + j;
    if (y < 0 || y >= H) continue;
    const int wy = j ? fy : 256 - fy;
    for (int i = 0; i < 2; i++) {
      const int x = x0 + i;
      if (x < 0 || x >= W) continue;
      if (behind && x >= XL[y] && x <= XR[y]) continue;
      const int w = (wy * (i ? fx : 256 - fx)) >> 8;
      if (!w) continue;
      const int o = (y * W + x) * 3;
      ov[o] = (uint16_t)(ov[o] + ((r * w) >> 8));
      ov[o + 1] = (uint16_t)(ov[o + 1] + ((g * w) >> 8));
      ov[o + 2] = (uint16_t)(ov[o + 2] + ((b * w) >> 8));
      if (x < ox0) ox0 = x;
      if (x > ox1) ox1 = x;
      if (y < oy0) oy0 = y;
      if (y > oy1) oy1 = y;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !scar) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  // clear what the overlay touched last frame
  for (int y = oy0; y <= oy1; y++)
    for (int x = ox0; x <= ox1; x++) {
      const int o = (y * W + x) * 3;
      ov[o] = 0;
      ov[o + 1] = 0;
      ov[o + 2] = 0;
    }
  ox0 = W;
  ox1 = -1;
  oy0 = H;
  oy1 = -1;
  int flashSum = 0;
  // plumes
  for (int p = 0; p < NPL; p++) {
    if (!pOn[p]) continue;
    const uint32_t age = t - pt0[p];
    const int a8 = (int)(age >> 3);
    const int row = prow[p];
    const int phi = plat[p];
    const int lam = plam[p] + (int)(off[row] >> 14);
    const int cp = cosA(phi) >> 2;
    const int sp = sinA(phi) >> 2;
    const int cl = cosA(lam) >> 2;
    const int sl = sinA(lam) >> 2;
    // up, east and north at the site, Q12
    const int ua = (cp * cl) >> 12;
    const int ub = (cp * sl) >> 12;
    const int ux = (ua * E1X + ub * E2X + sp * PX) >> 12;
    const int uy = (ua * E1Y + ub * E2Y + sp * PY) >> 12;
    const int uz = (ua * E1Z + sp * PZ) >> 12;
    const int ex = (-sl * E1X + cl * E2X) >> 12;
    const int ey = (-sl * E1Y + cl * E2Y) >> 12;
    const int ez = (-sl * E1Z) >> 12;
    const int na = (-sp * cl) >> 12;
    const int nb = (-sp * sl) >> 12;
    const int nx = (na * E1X + nb * E2X + cp * PX) >> 12;
    const int ny = (na * E1Y + nb * E2Y + cp * PY) >> 12;
    const int nz = (na * E1Z + cp * PZ) >> 12;
    // the dust thins as the plume spreads: down to two fifths by the time the last of it lands
    const int wt = (((psz[p] * 70) >> 8) * (256 - (a8 * 154) / pend[p])) >> 8;
    const int hot = age < 4800u ? HOT[age >> 6] : 0;
    const int hg = 50 + ((hot * 140) >> 8);
    const int hb = 10 + ((hot * 60) >> 8);
    for (int k = 0; k < NPAR; k++) {
      const int q = p * NPAR + k;
      if (a8 >= qland[q]) continue;
      const int h8 = (qvv[q] * a8 - ((G20 * a8 * a8) >> 1)) >> 12;
      const int d8 = (qvh[q] * a8) >> 12;
      const int de = (d8 * qcs[q]) >> 12;
      const int dn = (d8 * qsn[q]) >> 12;
      const int rh = R8 + h8;
      const int Px = (rh * ux + de * ex + dn * nx) >> 12;
      const int Py = (rh * uy + de * ey + dn * ny) >> 12;
      const int Pz = (rh * uz + de * ez + dn * nz) >> 12;
      const int x8 = CX8 + Px;
      const int y8 = CY8 - Py;
      if (x8 < -768 || x8 > 17152 || y8 < -768 || y8 > 33536) continue;  // off the panel
      // in sunlight, or in the planet's shadow: how far from the shadow's axis, in Q4 so the squares fit 32 bits
      const int ps = (Px * sx + Py * sy + Pz * sz) >> 12;
      bool lit = ps >= 0;
      if (!lit) {
        const int qx = Px >> 4;
        const int qy = Py >> 4;
        const int qz = Pz >> 4;
        const int qs = ps >> 4;
        lit = qx * qx + qy * qy + qz * qz - qs * qs > RQ;
      }
      int r = 0;
      int g = 0;
      int b = 0;
      if (lit) {
        r = (wt * 244) >> 8;
        g = (wt * 226) >> 8;
        b = (wt * 196) >> 8;
      }
      if (hot) {
        const int hw = (wt * hot) >> 8;
        r += hw;
        g += (hw * hg) >> 8;
        b += (hw * hb) >> 8;
      }
      if (!r && !g && !b) continue;
      // a soft parcel: two by two, and a third of it a little way round
      const bool bh = Pz < 0;
      splat(x8, y8, r, g, b, bh);
      const int r3 = (r * 85) >> 8;
      const int g3 = (g * 85) >> 8;
      const int b3 = (b * 85) >> 8;
      splat(x8 - 170, y8, r3, g3, b3, bh);
      splat(x8 + 170, y8, r3, g3, b3, bh);
      splat(x8, y8 - 170, r3, g3, b3, bh);
      splat(x8, y8 + 170, r3, g3, b3, bh);
    }
  }
  // flashes: the fireball rising over the limb
  for (int f = 0; f < NFL; f++) {
    if (!lOn[f]) continue;
    const uint32_t ageu = t - lt0[f];
    if (ageu > 1600u) continue;
    const int age = (int)ageu;
    const int I = (la[f] * FLI[age >> 4]) >> 8;
    flashSum += I;
    const int h8 = 300 + ((age * 1536) >> 10);
    const int rh = R8 + h8;
    const int fx8 = CX8 + ((rh * lnx[f]) >> 12);
    const int fy8 = CY8 - ((rh * lny[f]) >> 12);
    const bool behind = lnz[f] < 0;
    const int cx = fx8 >> 8;
    const int cy = fy8 >> 8;
    for (int y = cy - 7; y <= cy + 7; y++) {
      if (y < 0 || y >= H) continue;
      for (int x = cx - 7; x <= cx + 7; x++) {
        if (x < 0 || x >= W) continue;
        if (behind && x >= XL[y] && x <= XR[y]) continue;
        const int dx = x * 256 + 128 - fx8;
        const int dy = y * 256 + 128 - fy8;
        const int i = (dx * dx + dy * dy) >> 13;
        if (i >= 800) continue;
        const int c = GLC[i];
        const int hh = GLH[i];
        const int o = (y * W + x) * 3;
        ov[o] = (uint16_t)(ov[o] + ((I * (c + hh)) >> 8));
        ov[o + 1] = (uint16_t)(ov[o + 1] + ((I * ((c * 235 + hh * 140) >> 8)) >> 8));
        ov[o + 2] = (uint16_t)(ov[o + 2] + ((I * ((c * 200 + hh * 50) >> 8)) >> 8));
        if (x < ox0) ox0 = x;
        if (x > ox1) ox1 = x;
        if (y < oy0) oy0 = y;
        if (y > oy1) oy1 = y;
      }
    }
  }
  // the pearls still falling
  if (trOn) {
    int tdx = 0;
    int tdy = 0;
    const int sl = isqrt(sx * sx + sy * sy);
    if (sl > 400) {
      tdx = floorDiv(-sx * 384, sl);
      tdy = floorDiv(sy * 384, sl);
    }
    for (int j = 0; j < nfr; j++) {
      if (fd[j]) continue;
      const int tau = (int32_t)(ft[j] - t);
      if (tau <= 0 || tau >= 30000) continue;
      const int dist = DROP[tau >> 7];
      const int Px = ((R8 * fnx[j]) >> 12) - ((dist * dinx) >> 12);
      const int Py = ((R8 * fny[j]) >> 12) - ((dist * diny) >> 12);
      int fade = tau > 22000 ? ((30000 - tau) * 256) / 8000 : 256;
      const uint32_t born = t - tc0;
      if (born < 3000u) fade = (fade * (((int)born * 87) >> 10)) >> 8;
      const int pb = (((fs[j] * 120) >> 8) * fade) >> 8;
      const int x8 = CX8 + Px;
      const int y8 = CY8 - Py;
      // a soft head over three by three LEDs, and a short tail away from the Sun
      splat(x8, y8, (pb * 196) >> 8, (pb * 200) >> 8, (pb * 214) >> 8, true);
      const int pc = (pb * 80) >> 8;
      const int cr = (pc * 196) >> 8;
      const int cg = (pc * 200) >> 8;
      const int cb = (pc * 214) >> 8;
      splat(x8 - 180, y8, cr, cg, cb, true);
      splat(x8 + 180, y8, cr, cg, cb, true);
      splat(x8, y8 - 180, cr, cg, cb, true);
      splat(x8, y8 + 180, cr, cg, cb, true);
      for (int k = 1; k <= 3; k++) {
        const int w = k == 1 ? 72 : k == 2 ? 40 : 18;
        const int pw = (pb * w) >> 8;
        splat(x8 + ((tdx * k * 3) >> 2), y8 + ((tdy * k * 3) >> 2), (pw * 196) >> 8, (pw * 200) >> 8, (pw * 214) >> 8, true);
      }
    }
  }
  // rings this frame
  int nring = 0;
  for (int i = 0; i < NRG; i++) {
    if (!gOn[i]) continue;
    const int age = (int32_t)(t - gt0[i]);
    if (age <= 0 || age >= 30000) continue;
    const int rho = (age * 105) >> 10;
    const int A = (ga[i] * (30000 - age)) / 30000;
    const int band = 2 * rho * 300;
    if (rho < 64 || band <= 0) continue;
    const int o = nring * 9;
    rr[o] = grow[i];
    rr[o + 1] = rho;
    rr[o + 2] = rho * rho;
    rr[o + 3] = 16777216 / band;
    rr[o + 4] = A;
    rr[o + 5] = (gcol[i] + (int)(off[grow[i]] >> 16)) & 65535;  // the ring's centre in longitude seen, Q8 columns
    rr[o + 6] = LATC[grow[i]];
    rr[o + 7] = (rho + 300) >> 8;
    rr[o + 8] = band;
    nring++;
  }
  // the light on the ground: the planet's lit face, and the flashes
  const int EP = (46 * (4096 + sz)) >> 13;
  const int EF = (flashSum * 40) >> 8;
  // the ridge: higher, nearer and more rugged as Horizon turns up
  const int rel = 256 + lift * 8;
  int hmin = H;
  for (int x = 0; x < W; x++) {
    const int h = 110 - lift + ((HR[x] * rel) >> 12);
    HL[x] = (int16_t)h;
    if (h < hmin) hmin = h;
  }
  for (int y = 0; y < H; y++) {
    const bool inOv = y >= oy0 && y <= oy1;
    const int xl = XL[y];
    const int xr = XR[y];
    const bool disc = xl <= xr;
    const bool ground = y >= hmin;
    if (!inOv && !disc && !ground) continue;
    const int Y = YQ[y];
    const int ys = Y * sy;
    const int n0 = DST[y] - xl;
    const int gy = ((y + lift - 96) & 63) * W;
    for (int x = 0; x < W; x++) {
      int r = 0;
      int g = 0;
      int b = 0;
      if (ground && y >= HL[x]) {
        // the moon's hills, in front of everything
        const int dy = y - HL[x];
        const int fl = FALL[dy > 39 ? 39 : dy];
        int e = (EP * GT[gy + x] * fl) >> 16;
        if (dy == 0) e = (e * 345) >> 8;
        const int ef = (EF * fl) >> 8;
        r = ((e * 214) >> 8) + ef;
        g = ((e * 200) >> 8) + ((ef * 150) >> 8);
        b = ((e * 178) >> 8) + ((ef * 70) >> 8);
        if (r | g | b) PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
        continue;
      }
      if (disc && x >= xl && x <= xr) {
        const int n = n0 + x;
        const int row = ROWT[n];
        const int lon = LONT[n];
        const int Z = ZT[n];
        const int mu = (XQ[x] * sx + ys + Z * sz) >> 12;
        int mi = mu >> 4;
        mi = mi < -256 ? 0 : mi > 256 ? 512 : mi + 256;
        const int L = (TERM[mi] * LIMB[Z >> 4]) >> 8;
        if (L > 0) {
          const int col = (lon - (int)(off[row] >> 24)) & 255;
          int d = scar[row * 256 + col];
          for (int k = 0; k < nring; k++) {
            const int o = k * 9;
            const int dr = row - rr[o];
            const int lim = rr[o + 7] + 1;
            if (dr > lim || dr < -lim) continue;
            int dc = ((lon << 8) - rr[o + 5]) & 65535;
            if (dc > 32767) dc -= 65536;
            const int dx = (dc * rr[o + 6]) >> 14;
            const int ext = rr[o + 1] + 300;
            if (dx > ext || dx < -ext) continue;
            const int dr8 = dr * 256;
            int e = dx * dx + dr8 * dr8 - rr[o + 2];
            e = e < 0 ? -e : e;
            if (e >= rr[o + 8]) continue;
            const int qq = (e * rr[o + 3]) >> 16;
            if (qq < 256) d += (rr[o + 4] * (256 - qq)) >> 8;
          }
          d = d > 255 ? 15 : d >> 4;
          int a = BAND[row] + FEAT[row * 256 + col] + (((N1[((col * TF[row]) * 4 + TPH[row]) & 1023] - 128) * TAMP[row]) >> 7);
          a = a < 0 ? 0 : a > 31 ? 31 : a;
          const int c = PAL[(HUE[row] * 32 + a) * 16 + d];
          r = ((c & 255) * L) >> 8;
          g = (((c >> 8) & 255) * L) >> 8;
          b = (((c >> 16) & 255) * L) >> 8;
        }
      }
      if (inOv && x >= ox0 && x <= ox1) {
        const int o = (y * W + x) * 3;
        r += ov[o];
        g += ov[o + 1];
        b += ov[o + 2];
      }
      if (r | g | b) PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace StringOfPearls
