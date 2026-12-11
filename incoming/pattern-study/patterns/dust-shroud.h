// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dust Shroud
// Author:  patternflow-lab
// Lineage: Mariner 9 arriving at Mars in November 1971 inside a planet-wide dust storm, when the first pictures showed nothing but four dark spots, the summits of Olympus Mons and the three Tharsis volcanoes, and the planet-encircling storm of June 2018 that the Mars Reconnaissance Orbiter's daily global maps followed from one regional storm to the whole planet (from memory, not checked), and the aphelion belt of water-ice cloud over the tropics in northern summer from Hubble's pictures of the 1990s (from memory); albedo markings, volcano heights, basins and the canyon are placed from memory and rounded; a storm front spreads by travel times, a chamfer sweep over a 64 by 32 cost grid where east is cheaper than west and high ground is dear, the dust lies by a 7 km scale height so it is three times as thick on the floor of Hellas and the summits stand above it, and it scatters light as a single-scattering slab with a forward lobe; original, pattern round 419
// Twin:    incoming/pattern-study/patterns/dust-shroud.js (the JavaScript is the source of truth)
//
// The device's copy of Dust Shroud, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds Mars once: the albedo, height,
// billow and cloud maps (128 by 64 each), the dust grid's crossing costs and
// noise, and the tables for the sine, the arcsine, the arctangent, the
// reciprocals, exp(-x), the air mass, Minnaert's law, the slab's scattering
// and the dust's scale height. Each LED on the ball keeps its latitude,
// longitude, height toward you and its rows in the maps and the dust grid,
// and the haze ring past the limb keeps its limb points; that list is rebuilt
// only when the orbiter's latitude moves by a quarter degree, about twice a
// second at most, with one square root, arcsine and arctangent per LED from
// the tables. A new storm, one every ten seconds or so, sweeps its
// travel-time map: six passes over 2048 cells. Each frame then builds the
// dust grid from the storms' fronts, a storm only over the rows its front
// has reached. A LED on the day side reads four bilinear pairs: albedo and
// height side by side in 16-bit lanes, the dust and the front's activity the
// same way, and the billows and the cloud each with the row below packed
// beside it, so one pair of multiplies does what two did. Past the
// terminator a LED reads only the dust grid, and on the night side nothing.
// The maps, the storms' travel times and the per-LED lists come from one
// PFMem block in setup() (219 KB, PSRAM where there is some). No libm call
// runs after setup(), nothing is allocated after it, and the static tables
// and state come to about 24 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DustShroud {
const char* NAME = "Dust Shroud";
const char* const KNOB_LABELS[4] = {"Dust", "Tilt", "Sun", "Season"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

float dustK = 0.0f, tiltK = 2.0f, sunK = 0.0f, seasonK = 0.06f;  // where the Lab opens them

static const int W = 64;
static const int H = 128;
static const int CX = 512;
static const int CY = 1024;
static const int R16 = 448;
static const int RING16 = 56;
static const int TW = 128;
static const int TH = 64;
static const int DW = 64;
static const int DH = 32;
static const int NC = DW * DH;
static const int NS = 6;
static const int NDCAP = 3100;
static const int NRCAP = 800;
static const int BIG = 65535;
static const int NRCP = 2240;

// ---- tables, as the JavaScript builds them at load ----
static int16_t SIN[1024];
static int16_t ASN[2049];
static int16_t ATN[1026];
static int16_t SM[257];
static bool tabled = false;

static int sin16(int a) {
  const int i = (a >> 6) & 1023;
  const int f = a & 63;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
static int cos16(int a) { return sin16(a + 16384); }

static int isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n && x < 46341) x <<= 1;
  int64_t lo = x >> 1;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return (int)lo;
}

static uint32_t hash3(int x, int y, int s) {
  uint32_t h = ((uint32_t)x * 0x27d4eb2du) ^ ((uint32_t)y * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b1u);
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
static int rmod(int n) { return (int)(rnd() % (uint32_t)n); }

static int asinq(int s) {
  int v = s + 16384;
  if (v < 0) v = 0;
  if (v > 32767) v = 32767;
  const int j = v >> 4;
  const int f = v & 15;
  return ASN[j] + (((ASN[j + 1] - ASN[j]) * f) >> 4);
}

static int32_t* RCP = nullptr;  // in the PFMem block
static int atan2q(int y, int x) {
  const int ax = x < 0 ? -x : x;
  const int ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) {
    const int r = (ay * RCP[(ax >> 3) + 1]) >> 11;
    const int q = r >> 6;
    a = ATN[q] + (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  } else {
    const int r = (ax * RCP[(ay >> 3) + 1]) >> 11;
    const int q = r >> 6;
    a = 16384 - ATN[q] - (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int j = 0; j <= 2048; j++) {
    const int s = j * 16 - 16384;
    int lo = -16384;
    int hi = 16384;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sin16(m) <= s) lo = m;
      else hi = m;
    }
    ASN[j] = (int16_t)lo;
  }
  for (int q = 0; q <= 1025; q++) {
    int lo = 0;
    int hi = 8192;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sin16(m) * 1024 <= q * cos16(m)) lo = m;
      else hi = m;
    }
    ATN[q] = (int16_t)lo;
  }
  for (int i = 0; i <= 256; i++) SM[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  tabled = true;
}

// value noise on a lattice that wraps every pw cells across and ph down, 0..255
static int vnoise(int x8, int y8, int cell, int pw, int ph, int seed) {
  const int gx = x8 / cell;
  const int gy = y8 / cell;
  const int fx = SM[((x8 - gx * cell) * 256) / cell];
  const int fy = SM[((y8 - gy * cell) * 256) / cell];
  const int x0 = ((gx % pw) + pw) % pw;
  const int x1 = (x0 + 1) % pw;
  const int y0 = ((gy % ph) + ph) % ph;
  const int y1 = (y0 + 1) % ph;
  const int a = (int)(hash3(x0, y0, seed) & 255u);
  const int b = (int)(hash3(x1, y0, seed) & 255u);
  const int c = (int)(hash3(x0, y1, seed) & 255u);
  const int d = (int)(hash3(x1, y1, seed) & 255u);
  const int top = a * 256 + (b - a) * fx;
  const int bot = c * 256 + (d - c) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}

// Mars, in whole degrees: lon east, lat, the half-widths across and down, the change in albedo and in height
static const int16_t FEAT[] = {
    68,  4,   14, 16, -110, 0,  74,  18,  9,  12, -95, 0,  4,   -6,  20, 9,  -90, 0,  26,  -8,  20, 9,  -90, 0,
    46,  -6,  16, 9,  -80,  0,  108, -18, 24, 13, -88, 0,  148, -24, 26, 12, -88, 0,  196, -31, 24, 11, -82, 0,
    330, -24, 24, 14, -88,  0,  309, -12, 12, 9,  -76, 0,  270, -27, 7,  6,  -80, 0,  331, 46,  24, 14, -100, 0,
    115, 46,  24, 13, -62,  0,  90,  -22, 60, 14, -30, 0,  240, -38, 50, 12, -28, 0,  0,   -28, 40, 14, -30, 0,
    70,  -42, 21, 15, 85,   0,  317, -50, 10, 8,  60,  0,  22,  20,  28, 16, 30,  0,  250, 6,   32, 26, 28,  0,
    147, 22,  14, 11, 25,   0,  200, 10,  22, 15, 22,  0,  226, 18,  4,  4,  -40, 0,  256, 12,  3,  3,  -35, 0,
    247, 1,   3,  3,  -35,  0,  239, -8,  3,  3,  -35, 0,  172, -27, 16, 9,  -70, 0,  168, 12,  13, 4,  -62, 0,
    252, 0,   36, 34, 0,    44, 226, 18,  7,  7,  0,   128, 256, 12, 4,  4,  0,   96, 247, 1,   4,  4,  0,   72,
    239, -8,  5,  5,  0,    92, 250, 40,  12, 12, 0,   36, 147, 25,  4,  4,  0,   76, 70,  -42, 21, 17, 0,   -64,
    317, -50, 10, 8,  0,    -40,
};
static const int NFEAT = (int)(sizeof(FEAT) / sizeof(FEAT[0])) / 6;
static const int16_t VALLES[8] = {262, -6, 280, -8, 298, -10, 312, -14};
static const int16_t ORG[20] = {-25, 272, -36, 58, -45, 345, 22, 318, 52, 335, 46, 112, -22, 232, -48, 330, -18, 105, 10, 25};
static const int NORG = 10;

static const int DARKC[3] = {66, 44, 34};
static const int BRIGHTC[3] = {196, 118, 70};
static const int DUSTC[3] = {234, 196, 132};
static const int ICEC[3] = {236, 242, 250};
static const int HOODC[3] = {150, 172, 214};
static const int LIMBC[3] = {96, 132, 210};
static const int CLOUDC[3] = {206, 222, 250};

// ---- the world, the dust and the view ----
static uint8_t COST[NC];
static int16_t CF[384];
static int16_t CL[DH];
static uint8_t FR[NC];
static int16_t WOB[64];
static int16_t EH[1024];
static int16_t EXN[321];
static uint8_t IM[257];
static int16_t MN0[257];
static int16_t MN1[257];
static int16_t GQ[33 * 33];
static int16_t DEC[257];
static int16_t PROF[57];
static int16_t PROD[57];
static uint8_t SCOL[256 * 3];
static int16_t NXT[W];
static int16_t NYT[H];
static int8_t X0[H];
static int8_t X1[H];
static int16_t NB[H + 1];
static int16_t HB[W];
static uint8_t CLDZ[TH];
static uint16_t RMIN[NS * DH];
static int16_t DB[W];
static int32_t MX[W];
static int wobMax = 0;
static int nring = 0;

// the PFMem block
static uint8_t* MEM = nullptr;
static uint32_t* AH = nullptr;  // albedo and height side by side in 16-bit lanes, so one pair of multiplies lerps both
static uint32_t* TF = nullptr;  // the dust and the front's activity, the same way
static uint32_t* BV = nullptr;  // the billows, a row and the row below it side by side the same way
static uint32_t* CV = nullptr;  // the cloud, the same way
static uint16_t* ARR = nullptr;
static int16_t* LAT = nullptr;
static uint16_t* LON = nullptr;
static int16_t* MU = nullptr;
static int16_t* VQ = nullptr;
static int16_t* DQ = nullptr;  // the dust grid's row, as VQ is the maps'
static int16_t* RUX = nullptr;
static int16_t* RUY = nullptr;
static int16_t* RD = nullptr;
static int16_t* RLAT = nullptr;
static uint16_t* RLON = nullptr;
static int16_t* CST = nullptr;
static uint8_t* ALB = nullptr;
static uint8_t* HGT = nullptr;
static uint8_t* BIL = nullptr;
static uint8_t* CLD = nullptr;
static uint8_t* NOI = nullptr;
static uint8_t* RX = nullptr;
static uint8_t* RY = nullptr;
static uint8_t* CZ = nullptr;  // 1 where both cloud rows a LED reads are empty

// the state, as the JavaScript's
static bool built = false;
static bool first = true;
static uint32_t tr = 0;
static int32_t tms = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int bqNow = 99999;
static int32_t sOn[NS], sT0[NS], sSpd[NS], sMax[NS], sAmp[NS], sLift[NS], sDecI[NS], sRiseI[NS], sFadeI[NS], sKind[NS],
    sLon[NS];
static int32_t nextAt = 0, lastAt = 0;
static uint32_t rotAcc = 0, bilAcc = 0, cldAcc = 0;
static int rot0 = 0;
static int sx = 0, sy = 0, sz = 16384, cbv = 16384, sbv = 0, kP = 256;
static int tauBg = 0, gAmp = 256, gReach = 256, capN = 0, capS = 0, hoodN = 0, hoodS = 0;
static int rot = 0, bdrift = 0, cdrift = 0, cloud = 0;

// a smooth bump inside an ellipse of half-widths rx, ry (1/32 degree), Q8, from a distance in 1/32 degree
static int bump(int dl, int dp, int rx, int ry, int cl8, int nq) {
  const int qx = (((dl * cl8) >> 8) * 256) / rx;
  const int qy = (dp * 256) / ry;
  if (qx > 400 || qx < -400 || qy > 400 || qy < -400) return 0;
  int q = ((qx * qx + qy * qy) >> 8) + nq;
  if (q < 0) q = 0;
  if (q >= 256) return 0;
  return SM[256 - q];
}

static void buildWorld() {
  int CLT[TH];
  for (int j = 0; j < TH; j++) {
    const int lat = -16384 + ((j * 2 + 1) * 16384) / TH;
    CLT[j] = cos16(lat) >> 6;
  }
  for (int j = 0; j < DH; j++) {
    const int lat = -16384 + ((j * 2 + 1) * 16384) / DH;
    CL[j] = (int16_t)(cos16(lat) >> 6);
  }
  for (int j = 0; j < TH; j++) {
    const int lat32 = -2880 + j * 90 + 45;
    for (int i = 0; i < TW; i++) {
      const int lon32 = i * 90 + 45;
      int a = 150 * 256;
      int h = 0;
      const int nq = ((vnoise(i * 16, j * 16, 64, 32, 16, 31) - 128) * 3 + (vnoise(i * 16, j * 16, 32, 64, 32, 37) - 128)) >> 1;
      for (int f = 0; f < NFEAT; f++) {
        const int o = f * 6;
        int dl = lon32 - FEAT[o] * 32;
        if (dl > 5760) dl -= 11520;
        if (dl < -5760) dl += 11520;
        const int dp = lat32 - FEAT[o + 1] * 32;
        const int b = bump(dl, dp, FEAT[o + 2] * 32, FEAT[o + 3] * 32, CLT[j], FEAT[o + 4] != 0 ? nq : 0);
        if (b == 0) continue;
        a += FEAT[o + 4] * b;
        h += FEAT[o + 5] * b;
      }
      const int wl = vnoise(i * 16, 0, 128, 16, 1, 77) - 128;
      const int edge = 25 * 32 + wl * 2;
      if (lat32 > edge - 640) {
        int k = lat32 - (edge - 640);
        if (k > 1280) k = 1280;
        h -= (k * 6656) / 1280;
      }
      int dmin = 999999;
      for (int s = 0; s < 3; s++) {
        const int ax = VALLES[s * 2] * 32;
        const int ay = VALLES[s * 2 + 1] * 32;
        const int bx = VALLES[s * 2 + 2] * 32;
        const int by = VALLES[s * 2 + 3] * 32;
        const int vx = bx - ax;
        const int vy = by - ay;
        const int px = lon32 - ax;
        const int py = lat32 - ay;
        const int vv = vx * vx + vy * vy;
        int tq = (int)(((int64_t)(px * vx + py * vy) * 256) / vv);
        if (tq < 0) tq = 0;
        if (tq > 256) tq = 256;
        const int qx = px - ((vx * tq) >> 8);
        const int qy = py - ((vy * tq) >> 8);
        const int d2 = qx * qx + qy * qy;
        if (d2 < dmin) dmin = d2;
      }
      if (dmin < 112 * 112) {
        const int d = isqrt(dmin);
        const int u = SM[256 - (d * 256) / 112];
        a -= 120 * u;
        h -= 52 * u;
      }
      const int n1 = vnoise(i * 16, j * 16, 128, 16, 8, 11) - 128;
      const int n2 = vnoise(i * 16, j * 16, 32, 64, 32, 23) - 128;
      a += n1 * 44 + n2 * 22;
      h += n1 * 6;
      int av = a >> 8;
      if (av < 0) av = 0;
      if (av > 255) av = 255;
      ALB[j * TW + i] = (uint8_t)av;
      int hv = 64 + (h >> 8);
      if (hv < 0) hv = 0;
      if (hv > 255) hv = 255;
      HGT[j * TW + i] = (uint8_t)hv;
    }
  }
  // billows
  for (int j = 0; j < TH; j++) {
    for (int i = 0; i < TW; i++) {
      int best = 0;
      for (int sc = 0; sc < 2; sc++) {
        const int cs = sc == 0 ? 4 : 2;
        const int nw = TW / cs;
        const int nh = TH / cs;
        const int ci = i / cs;
        const int cj = j / cs;
        int dm = 1 << 30;
        for (int oy = -1; oy <= 1; oy++) {
          const int gy = cj + oy;
          if (gy < 0 || gy >= nh) continue;
          for (int ox = -1; ox <= 1; ox++) {
            const int gx = (ci + ox + nw) % nw;
            const uint32_t hh = hash3(gx, gy, 41 + sc);
            const int fx = (gx * cs * 16) + (((int)(hh & 255u) * cs * 16) >> 8);
            const int fy = (gy * cs * 16) + (((int)((hh >> 8) & 255u) * cs * 16) >> 8);
            int dx = i * 16 + 8 - fx;
            if (dx > TW * 8) dx -= TW * 16;
            if (dx < -TW * 8) dx += TW * 16;
            const int dy = j * 16 + 8 - fy;
            const int d2 = dx * dx + dy * dy;
            if (d2 < dm) dm = d2;
          }
        }
        const int r2 = cs * cs * 256;
        int v = 256 - (dm * 256) / r2;
        if (v < 0) v = 0;
        v = sc == 0 ? v : (v * 150) >> 8;
        if (v > best) best = v;
      }
      BIL[j * TW + i] = (uint8_t)(best > 255 ? 255 : best);
    }
  }
  // the aphelion cloud belt and the plumes off the volcanoes
  for (int j = 0; j < TH; j++) {
    const int lat32 = -2880 + j * 90 + 45;
    int bw = lat32 - 320;
    bw = bw < 0 ? -bw : bw;
    const int belt = bw >= 800 ? 0 : SM[256 - (bw * 256) / 800];
    for (int i = 0; i < TW; i++) {
      const int lon32 = i * 90 + 45;
      const int n = (vnoise(i * 8, j * 16, 64, 16, 16, 51) * 3 + vnoise(i * 8, j * 16, 32, 32, 32, 53) * 2) / 5;
      int c = (n - 100) * 2;
      if (c < 0) c = 0;
      if (c > 150) c = 150;
      c = (c * belt) >> 8;
      for (int v = 0; v < 4; v++) {
        const int o = (22 + v) * 6;
        int dl = lon32 - (FEAT[o] - 7) * 32;
        if (dl > 5760) dl -= 11520;
        if (dl < -5760) dl += 11520;
        const int pb = bump(dl, lat32 - FEAT[o + 1] * 32, 320, 176, 256, 0);
        c += (pb * 150) >> 8;
      }
      CLD[j * TW + i] = (uint8_t)(c > 255 ? 255 : c);
    }
  }
  // softened twice; the storms' map space stands in for the JavaScript's scratch array, then is cleared
  {
    uint16_t* T = ARR;
    for (int pass = 0; pass < 2; pass++) {
      for (int j = 0; j < TH; j++)
        for (int i = 0; i < TW; i++)
          T[j * TW + i] = (uint16_t)(CLD[j * TW + ((i + TW - 1) & (TW - 1))] + CLD[j * TW + i] * 2 + CLD[j * TW + ((i + 1) & (TW - 1))]);
      for (int j = 0; j < TH; j++) {
        const int ju = j > 0 ? j - 1 : 0;
        const int jd = j < TH - 1 ? j + 1 : TH - 1;
        for (int i = 0; i < TW; i++) CLD[j * TW + i] = (uint8_t)((T[ju * TW + i] + T[j * TW + i] * 2 + T[jd * TW + i]) >> 4);
      }
    }
    memset(ARR, 0, NS * NC * sizeof(uint16_t));
    for (int j = 0; j < TH; j++) {
      uint8_t z = 1;
      for (int i = 0; i < TW; i++)
        if (CLD[j * TW + i]) z = 0;
      CLDZ[j] = z;
    }
  }
  // the cost of crossing each dust cell
  for (int j = 0; j < DH; j++) {
    for (int i = 0; i < DW; i++) {
      const int h = (HGT[(j * 2) * TW + i * 2] + HGT[(j * 2 + 1) * TW + i * 2 + 1]) >> 1;
      int c = 26 + ((h - 64) >> 1);
      if (c < 14) c = 14;
      const int pl = j < 4 ? 4 - j : j > DH - 5 ? j - (DH - 5) : 0;
      c += pl * 12;
      COST[j * DW + i] = (uint8_t)(c > 255 ? 255 : c);
    }
  }
  for (int q = 0; q < TW * TH; q++) {
    const int qd = q < (TH - 1) * TW ? q + TW : q;
    AH[q] = (uint32_t)ALB[q] | ((uint32_t)HGT[q] << 16);
    BV[q] = (uint32_t)BIL[q] | ((uint32_t)BIL[qd] << 16);
    CV[q] = (uint32_t)CLD[q] | ((uint32_t)CLD[qd] << 16);
  }
  for (int j = 0; j < 64; j++)
    for (int i = 0; i < 64; i++) NOI[j * 64 + i] = (uint8_t)((vnoise(i * 16, j * 16, 128, 8, 8, 5) + vnoise(i * 16, j * 16, 64, 16, 16, 6)) >> 1);
  {
    int e = 4096;
    for (int i = 128; i < 384; i++) {
      CF[i] = (int16_t)(e >> 4);
      e = (e * 4156) >> 12;
    }
    e = 4096;
    for (int i = 128; i >= 0; i--) {
      CF[i] = (int16_t)(e >> 4);
      e = (e * 4037) >> 12;
    }
    for (int i = 0; i < 384; i++)
      if (CF[i] < 4) CF[i] = 4;
  }
  wobMax = 0;
  for (int i = 0; i < 64; i++) {
    WOB[i] = (int16_t)(vnoise(i * 16, 0, 128, 8, 1, 9) - 128);
    const int w = (WOB[i] < 0 ? -WOB[i] : WOB[i]) * 5;
    if (w > wobMax) wobMax = w;
  }
  {
    int32_t EH16[256];
    EH16[64] = 65536;
    for (int k = 65; k < 256; k++) EH16[k] = (int32_t)(((int64_t)EH16[k - 1] * 64376) / 65536);
    for (int k = 63; k >= 0; k--) {
      int64_t v = ((int64_t)EH16[k + 1] * 65536) / 64376;
      if (v > 4 * 65536) v = 4 * 65536;
      EH16[k] = (int32_t)v;
    }
    // read at a quarter step of the 256, so a LED reads one entry and lerps nothing
    for (int k = 0; k < 1024; k++) {
      const int a = EH16[k >> 2] >> 8;
      const int b = EH16[k < 1020 ? (k >> 2) + 1 : 255] >> 8;
      EH[k] = (int16_t)(a + (((b - a) * (k & 3) * 64) >> 8));
    }
  }
  {
    int e = 16777216;
    for (int i = 0; i <= 320; i++) {
      EXN[i] = (int16_t)(e >> 16);
      e -= (e >> 6) + (e >> 7) + (e >> 10) + (e >> 12);
    }
  }
  for (int i = 0; i <= 256; i++) {
    int v = i == 0 ? 192 : 8192 / i;
    if (v > 192) v = 192;
    IM[i] = (uint8_t)v;
  }
  for (int i = 0; i <= 256; i++) {
    const int r2 = isqrt(i << 8);
    const int r4 = isqrt(r2 << 8);
    MN0[i] = (int16_t)((r2 * r4) >> 8);
    MN1[i] = (int16_t)(r4 == 0 ? 512 : 65536 / r4 > 512 ? 512 : 65536 / r4);
  }
  for (int a = 0; a <= 32; a++)
    for (int b = 0; b <= 32; b++) GQ[a * 33 + b] = (int16_t)(a + b == 0 ? 0 : (512 * a) / (a + b));
  {
    int e = 16777216;
    for (int i = 0; i <= 256; i++) {
      DEC[i] = (int16_t)(e >> 16);
      e -= (e >> 6) - (e >> 11);
    }
  }
  {
    int e = 16777216;
    int f = 16777216;
    for (int i = 0; i <= 56; i++) {
      PROF[i] = (int16_t)(e >> 16);
      PROD[i] = (int16_t)(f >> 16);
      e -= (e >> 4) - (e >> 9);
      f -= (f >> 5) - (f >> 10);
    }
  }
  for (int a = 0; a < 256; a++) {
    const int g = SM[a];
    for (int c = 0; c < 3; c++) SCOL[a * 3 + c] = (uint8_t)(DARKC[c] + (((BRIGHTC[c] - DARKC[c]) * g) >> 8));
  }
  for (int x = 0; x < W; x++) NXT[x] = (int16_t)(((x * 16 + 8 - CX) * 16384) / R16);
  for (int y = 0; y < H; y++) NYT[y] = (int16_t)(((CY - y * 16 - 8) * 16384) / R16);
}

// each LED's latitude and longitude on the ball for the orbiter's latitude, and the haze ring's limb points
static void bake(int bq) {
  const int beta = bq * 46;
  const int cb = cos16(beta);
  const int sb = sin16(beta);
  cbv = cb;
  sbv = sb;
  int n = 0;
  int nr = 0;
  const int yTop = (CY - R16 - RING16) >> 4;
  const int yBot = (CY + R16 + RING16) >> 4;
  const int rr2 = ((R16 + RING16) * 16384) / R16;
  for (int y = 0; y < H; y++) {
    NB[y] = (int16_t)n;
    X0[y] = 1;
    X1[y] = 0;
    if (y < yTop || y > yBot) continue;
    const int ny = NYT[y];
    for (int x = 0; x < W; x++) {
      const int nx = NXT[x];
      const int r2 = nx * nx + ny * ny;
      if (r2 < 268435456) {
        if (X1[y] < X0[y]) X0[y] = (int8_t)x;
        X1[y] = (int8_t)x;
        const int nz = isqrt(268435456 - r2);
        const int sp = (ny * cb + nz * sb) >> 14;
        const int lat = asinq(sp);
        const int lon = atan2q(nx, (nz * cb - ny * sb) >> 14);
        LAT[n] = (int16_t)lat;
        LON[n] = (uint16_t)lon;
        MU[n] = (int16_t)nz;
        int vq = ((lat + 16384) >> 1) - 128;
        if (vq < 0) vq = 0;
        if (vq > (TH - 1) * 256) vq = (TH - 1) * 256;
        VQ[n] = (int16_t)vq;
        DQ[n] = (int16_t)(((vq + 128) >> 1) - 128 < 0 ? 0 : ((vq + 128) >> 1) - 128);
        CZ[n] = (uint8_t)(CLDZ[vq >> 8] && CLDZ[(vq >> 8) < TH - 1 ? (vq >> 8) + 1 : TH - 1]);
        n++;
      } else if (r2 < rr2 * rr2 && nr < NRCAP) {
        const int r = isqrt(r2);
        const int ux = (nx * 16384) / r;
        const int uy = (ny * 16384) / r;
        RX[nr] = (uint8_t)x;
        RY[nr] = (uint8_t)y;
        RUX[nr] = (int16_t)ux;
        RUY[nr] = (int16_t)uy;
        int d = ((r - 16384) * R16) >> 14;
        if (d > 56) d = 56;
        RD[nr] = (int16_t)d;
        RLAT[nr] = (int16_t)asinq((uy * cb) >> 14);
        RLON[nr] = (uint16_t)atan2q(ux, -((uy * sb) >> 14));
        nr++;
      }
    }
  }
  NB[H] = (int16_t)n;
  nring = nr;
  bqNow = bq;
}

// a storm's travel-time map: a chamfer sweep over the cost grid from where it was lifted
static void sweep(int k, int oi, int oj, int ox, int oy, int nAmp) {
  uint16_t* A = ARR + k * NC;
  for (int j = 0; j < DH; j++) {
    for (int i = 0; i < DW; i++) {
      const int c = j * DW + i;
      const int nz = NOI[((j + oy) & 63) * 64 + ((i + ox) & 63)];
      CST[c] = (int16_t)((COST[c] * CF[128 + (((nz - 128) * nAmp) >> 7)]) >> 8);
      A[c] = BIG;
    }
  }
  A[oj * DW + oi] = 0;
  for (int it = 0; it < 3; it++) {
    for (int j = 0; j < DH; j++) {
      const int cl = CL[j];
      for (int i = 0; i < DW; i++) {
        const int c = j * DW + i;
        const int w = CST[c];
        const int we = (w * cl * 11) >> 12;
        const int wn = (w * 18) >> 4;
        const int wd = we > wn ? we + ((wn * 106) >> 8) : wn + ((we * 106) >> 8);
        int best = A[c];
        const int iw = (i + DW - 1) & (DW - 1);
        const int ie = (i + 1) & (DW - 1);
        int v = A[j * DW + iw] + we;
        if (v < best) best = v;
        if (j > 0) {
          const int r = (j - 1) * DW;
          v = A[r + i] + wn;
          if (v < best) best = v;
          v = A[r + iw] + wd;
          if (v < best) best = v;
          v = A[r + ie] + wd;
          if (v < best) best = v;
        }
        A[c] = (uint16_t)(best > BIG ? BIG : best);
      }
    }
    for (int j = DH - 1; j >= 0; j--) {
      const int cl = CL[j];
      for (int i = DW - 1; i >= 0; i--) {
        const int c = j * DW + i;
        const int w = CST[c];
        const int ww = (w * cl * 21) >> 12;
        const int wn = (w * 18) >> 4;
        const int wd = ww > wn ? ww + ((wn * 106) >> 8) : wn + ((ww * 106) >> 8);
        int best = A[c];
        const int iw = (i + DW - 1) & (DW - 1);
        const int ie = (i + 1) & (DW - 1);
        int v = A[j * DW + ie] + ww;
        if (v < best) best = v;
        if (j < DH - 1) {
          const int r = (j + 1) * DW;
          v = A[r + i] + wn;
          if (v < best) best = v;
          v = A[r + iw] + wd;
          if (v < best) best = v;
          v = A[r + ie] + wd;
          if (v < best) best = v;
        }
        A[c] = (uint16_t)(best > BIG ? BIG : best);
      }
    }
  }
  for (int j = 0; j < DH; j++) {
    int m = BIG;
    for (int i = 0; i < DW; i++)
      if (A[j * DW + i] < m) m = A[j * DW + i];
    RMIN[k * DH + j] = (uint16_t)m;
  }
}

// lift a storm: kind 0 local, 1 regional, 2 planet-encircling
static int spawn(int32_t t, int kind, int org) {
  int k = -1;
  int oldest = 0;
  for (int i = 0; i < NS; i++) {
    if (!sOn[i]) {
      k = i;
      break;
    }
    const int age = ((int32_t)((uint32_t)t - (uint32_t)sT0[i]) >> 1) + (sKind[i] == 2 && kind != 2 ? -(1 << 29) : 0);
    if (k < 0 || age > oldest) {
      k = i;
      oldest = age;
    }
  }
  int o = org;
  const int want = (rot - (kind == 0 ? 5461 : 9102)) & 65535;
  int lat = 0;
  int lon = 0;
  if (o < 0 && kind == 0 && (rnd() & 1u)) {
    lat = -52 + rmod(88);
    lon = ((want * 360) >> 16) - 24 + rmod(48);
  } else if (o < 0) {
    int bd = 1 << 30;
    for (int c = 0; c < 3; c++) {
      const int q = rmod(NORG);
      int d = (int16_t)((((ORG[q * 2 + 1] * 65536) / 360) - want) & 65535);
      if (d < 0) d = -d;
      if (d < bd) {
        bd = d;
        o = q;
      }
    }
  }
  if (o >= 0) {
    lat = ORG[o * 2] + rmod(9) - 4;
    lon = ORG[o * 2 + 1] + rmod(13) - 6;
  }
  lon = ((lon % 360) + 360) % 360;
  const int oi = (lon * 64) / 360;
  int oj = ((lat + 90) * 32) / 180;
  if (oj < 1) oj = 1;
  if (oj > DH - 2) oj = DH - 2;
  const int ox = (int)(rnd() & 63u);
  const int oy = (int)(rnd() & 63u);
  sweep(k, oi, oj, ox, oy, 70 + rmod(57));
  sOn[k] = 1;
  sKind[k] = kind;
  sLon[k] = (lon * 65536) / 360;
  sT0[k] = t;
  if (kind == 0) {
    sSpd[k] = 2500 + rmod(1000);
    sMax[k] = 60 + rmod(50);
    sAmp[k] = 90 + rmod(40);
    sLift[k] = 8000 + rmod(4000);
    sDecI[k] = 16777216 / (10000 + rmod(6000));
  } else if (kind == 1) {
    sSpd[k] = 3500 + rmod(1500);
    sMax[k] = 130 + rmod(100);
    sAmp[k] = 95 + rmod(45);
    sLift[k] = 22000 + rmod(14000);
    sDecI[k] = 16777216 / (18000 + rmod(14000));
  } else {
    sSpd[k] = 4500 + rmod(1500);
    sMax[k] = 4000;
    sAmp[k] = 150 + rmod(50);
    sLift[k] = 40000 + rmod(16000);
    sDecI[k] = 16777216 / (40000 + rmod(30000));
  }
  sRiseI[k] = 16777216 / (kind == 2 ? 90 : 70);
  sFadeI[k] = 16777216 / 80;
  return k;
}

static inline int32_t since(int32_t t, int32_t then) { return (int32_t)((uint32_t)t - (uint32_t)then); }

static bool liftingOf(int32_t t, int kind) {
  for (int i = 0; i < NS; i++)
    if (sOn[i] && sKind[i] >= kind && since(t, sT0[i]) < sLift[i]) return true;
  return false;
}
static bool globalOn(int32_t t) { return liftingOf(t, 2); }

static bool faceOn(int32_t t) {
  for (int i = 0; i < NS; i++) {
    if (!sOn[i] || sKind[i] < 1 || since(t, sT0[i]) >= sLift[i]) continue;
    const int d = (int16_t)((sLon[i] - rot) & 65535);
    if (d > -20025 && d < 7282) return true;
  }
  return false;
}

static int stormy() {
  const int sea = k4s > 1024 ? -(((k4s - 1024) * 3) >> 2) : k4s < -1024 ? ((-1024 - k4s) * 3) >> 2 : 0;
  return k1s + sea;
}

static void schedule(int32_t t) {
  const int k1 = stormy();
  const uint32_t r = rnd();
  int kind;
  const int rr = (int)(r & 255u);
  if (k1 < -2048) kind = 0;
  else if (k1 < 0) kind = rr < 190 ? 0 : 1;
  else {
    const int pg = k1 < 1024 ? 0 : ((k1 - 1024) * 150) >> 12;
    kind = rr < pg && !globalOn(t) ? 2 : rr < pg + 80 ? 1 : 0;
  }
  if (k1 > -2048 && kind == 0 && !faceOn(t)) kind = 1;
  if (k1 > 3500 && !globalOn(t)) kind = 2;
  spawn(t, kind, -1);
  lastAt = t;
  const int gap = k1 < 0 ? 9000 - ((k1 * 16000) >> 12) : 9000 - ((k1 * 3000) >> 12);
  nextAt = (int32_t)((uint32_t)t + (uint32_t)gap + (uint32_t)rmod(8000));
}

static void dustMap(int32_t t) {
  int live = 0;
  int kk[NS], sF[NS], env[NS], act[NS], mx[NS];
  for (int k = 0; k < NS; k++) {
    if (!sOn[k]) continue;
    const int s = since(t, sT0[k]);
    if (s < 0) continue;
    int e = 256;
    int a = 256;
    if (s > sLift[k]) {
      const int q = ((s - sLift[k]) * (sDecI[k] >> 6)) >> 12;
      if (q >= 256) {
        sOn[k] = 0;
        continue;
      }
      e = DEC[q];
      a = 0;
    }
    kk[live] = k;
    const int sl = s < sLift[k] ? s : sLift[k];
    sF[live] = (sl * sSpd[k]) / 1000;
    env[live] = (e * gAmp) >> 8;
    act[live] = a;
    mx[live] = (sMax[k] * gReach) >> 8;
    live++;
  }
  // storm by storm, only over the rows each one reaches; the sweep's cost array holds the sums
  int16_t* TACC = CST;
  for (int c = 0; c < NC; c++) TACC[c] = (int16_t)tauBg;
  memset(FR, 0, sizeof(FR));
  for (int n = 0; n < live; n++) {
    const int k = kk[n];
    const int m = mx[n];
    const uint16_t* A = ARR + k * NC;
    const int riseI = sRiseI[k] >> 8;
    const int fadeI = sFadeI[k] >> 8;
    const int amp = (sAmp[k] * env[n]) >> 8;
    const int f0 = sF[n];
    for (int j = 0; j < DH; j++) {
      if (RMIN[k * DH + j] >= m) continue;
      for (int i = 0; i < DW; i++) {
        const int c = j * DW + i;
        const int a = A[c];
        if (a >= m) continue;
        const int p = f0 - a * 256;
        if (p <= 0) continue;
        int r = (p * riseI) >> 16;
        if (r > 256) r = 256;
        int ef = ((m - a) * fadeI) >> 8;
        if (ef > 256) ef = 256;
        TACC[c] = (int16_t)(TACC[c] + ((((amp * r) >> 8) * ef) >> 8));
        if (act[n]) {
          int f = (256 - r) * 3;
          const int fe = 256 - ef;
          if (fe * 2 > f) f = fe * 2;
          if (f < 140) f = 140;
          if (f > 256) f = 256;
          f = (f * (ef < 64 ? ef * 4 : 256)) >> 8;
          if (f > 255) f = 255;
          if (f > FR[c]) FR[c] = (uint8_t)f;
        }
      }
    }
  }
  for (int c = 0; c < NC; c++) {
    TF[c] = (uint32_t)(TACC[c] > 255 ? 255 : TACC[c]) | ((uint32_t)FR[c] << 16);
  }
}

void setup() {
  buildTables();
  if (!MEM) {
    const size_t bytes = TW * TH * 4 * 3 + NC * 4 + NRCP * 4 + NS * NC * 2 + NDCAP * 2 * 5 + NRCAP * 2 * 5 + NC * 2 + TW * TH * 4 + 4096 + NRCAP * 2 + NDCAP;
    MEM = (uint8_t*)PFMem::alloc(bytes);
    if (MEM) {
      uint8_t* p = MEM;
      AH = (uint32_t*)p;
      p += TW * TH * 4;
      BV = (uint32_t*)p;
      p += TW * TH * 4;
      CV = (uint32_t*)p;
      p += TW * TH * 4;
      TF = (uint32_t*)p;
      p += NC * 4;
      RCP = (int32_t*)p;
      p += NRCP * 4;
      ARR = (uint16_t*)p;
      p += NS * NC * 2;
      LAT = (int16_t*)p;
      p += NDCAP * 2;
      LON = (uint16_t*)p;
      p += NDCAP * 2;
      MU = (int16_t*)p;
      p += NDCAP * 2;
      VQ = (int16_t*)p;
      p += NDCAP * 2;
      DQ = (int16_t*)p;
      p += NDCAP * 2;
      RUX = (int16_t*)p;
      p += NRCAP * 2;
      RUY = (int16_t*)p;
      p += NRCAP * 2;
      RD = (int16_t*)p;
      p += NRCAP * 2;
      RLAT = (int16_t*)p;
      p += NRCAP * 2;
      RLON = (uint16_t*)p;
      p += NRCAP * 2;
      CST = (int16_t*)p;
      p += NC * 2;
      ALB = p;
      p += TW * TH;
      HGT = p;
      p += TW * TH;
      BIL = p;
      p += TW * TH;
      CLD = p;
      p += TW * TH;
      NOI = p;
      p += 4096;
      RX = p;
      p += NRCAP;
      RY = p;
      p += NRCAP;
      CZ = p;
      RCP[0] = 0;
      for (int i = 1; i < NRCP; i++) RCP[i] = 16777216 / i;
    }
  }
  built = false;
  if (!MEM) return;
  first = true;
  tr = 0;
  tms = 0;
  k1s = k2s = k3s = k4s = 0;
  bqNow = 99999;
  for (int i = 0; i < NS; i++) {
    sOn[i] = sT0[i] = sSpd[i] = sMax[i] = sAmp[i] = sLift[i] = sDecI[i] = sRiseI[i] = sFadeI[i] = sKind[i] = sLon[i] = 0;
  }
  nextAt = 0;
  lastAt = 0;
  rotAcc = bilAcc = cldAcc = 0;
  sx = 0;
  sy = 0;
  sz = 16384;
  cbv = 16384;
  sbv = 0;
  kP = 256;
  tauBg = 0;
  gAmp = 256;
  gReach = 256;
  capN = capS = hoodN = hoodS = 0;
  rot = bdrift = cdrift = cloud = 0;
  memset(TF, 0, NC * sizeof(uint32_t));
  memset(FR, 0, sizeof(FR));
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildWorld();
  bake(8);
  rot0 = (262 * 65536) / 360;
  built = true;
}

static int wv(int k, int a, int32_t tt) { return (SIN[(((uint32_t)k * (uint32_t)tt) >> 20) & 1023u] * a) >> 14; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &dustK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tiltK, -60.0f, 60.0f, 120.0f / 48.0f);
  PFParams::apply(input, 2, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &seasonK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built) return;
  const float k1 = dustK < -1.0f ? -1.0f : dustK > 1.0f ? 1.0f : dustK;
  const float k2 = tiltK < -60.0f ? -60.0f : tiltK > 60.0f ? 60.0f : tiltK;
  const float k3 = sunK < -1.0f ? -1.0f : sunK > 1.0f ? 1.0f : sunK;
  const float k4 = seasonK < -1.0f ? -1.0f : seasonK > 1.0f ? 1.0f : seasonK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  tms = (int32_t)((uint32_t)tms + msu);
  const int32_t t = tms;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 64.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    tms = 200000;
    spawn(200000 - 60000, 0, 1);
    const int ok = stormy() < -2048 ? 0 : 1;
    const int k = spawn(200000 - 2000, ok, 0);
    sLift[k] += 8000;
    spawn(200000 - 3000, ok, 6);
    nextAt = 200000 + 10000 + rmod(6000);
    lastAt = 200000;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  const int32_t tt = tms;
  if (stormy() > -2048 && since(tt, lastAt) >= 6000 && since(nextAt, tt) > 0 && !faceOn(tt)) nextAt = tt;
  if (since(tt, nextAt) >= 0) schedule(tt);
  const int bq = ((k2s * 4) >> 6) + wv(5742, 48, tt) + wv(3453, 20, tt);
  if (bq != bqNow) bake(bq);
  const int s4 = k4s;
  const int dl = (s4 * 4588) >> 12;
  capN = s4 < 0 ? 10376 - ((-s4 * 1274) >> 12) : 10376 + ((s4 * 4551) >> 12);
  capS = s4 < 0 ? -11833 - ((-s4 * 3641) >> 12) : -11833 + ((s4 * 3094) >> 12);
  const int hn = 819 - s4;
  hoodN = hn < 0 ? 0 : hn > 4096 ? 4096 : hn;
  const int hs = 819 + s4;
  hoodS = hs < 0 ? 0 : hs > 4096 ? 4096 : hs;
  const int ca = s4 + 820;
  cloud = ca <= 0 ? 0 : ca >= 4916 ? 256 : (ca * 256) / 4916;
  const int s3 = k3s;
  int alpha = s3 < 0 ? 10923 + ((s3 * 9102) >> 12) : 10923 + ((s3 * 16384) >> 12);
  alpha += wv(4689, 2548, tt) + wv(11070, 1274, tt);
  if (alpha < 1200) alpha = 1200;
  if (alpha > 28000) alpha = 28000;
  const int szv = cos16(alpha);
  const int sd = sin16(dl);
  int syv = ((sd - ((szv * sbv) >> 14)) * 16384) / cbv;
  int64_t rem = (int64_t)268435456 - (int64_t)syv * syv - (int64_t)szv * szv;
  if (rem < 0) {
    const int lim = isqrt(268435456 - szv * szv);
    syv = syv < 0 ? -lim : lim;
    rem = 0;
  }
  sx = isqrt(rem);
  sy = syv;
  sz = szv;
  {
    const int cth = -sz;
    const int g = 11469;
    const int b = 16384 + ((g * g) >> 14) - ((2 * g * (cth >> 2)) >> 12);
    const int b15 = (b * isqrt((int64_t)b << 14)) >> 14;
    const int hg = (8356 * 16384) / (b15 < 400 ? 400 : b15);
    const int back = 1701;
    int kp = 256 + (((hg * 256) / back - 256) >> 3);
    if (kp > 900) kp = 900;
    kP = kp;
  }
  const int k1q = k1s;
  int tb;
  if (k1q < 0) tb = 4 + (((k1q + 4096) * 8) >> 12);
  else tb = 12 + ((((k1q * k1q) >> 12) * 236) >> 12);
  const int sl = (SIN[((t >> 7) * 3) & 1023] * 3 + SIN[((t >> 8) * 5 + 300) & 1023] * 2) >> 14;
  tauBg = tb + ((tb * sl) >> 4);
  if (s4 < 0) tauBg += (-s4 * 40) >> 12;
  else tauBg -= (tauBg * s4) >> 13;
  gAmp = 150 + (((k1q + 4096) * 70) >> 12);
  gReach = 140 + (((k1q + 4096) * 116) >> 12);
  if (k1q > 3000) gReach += (k1q - 3000) * 8;
  rotAcc += (uint32_t)ms * 30035u;
  rot = (rot0 - (int)(rotAcc >> 16)) & 65535;
  bilAcc += (uint32_t)ms * 9000u;
  bdrift = (int)(bilAcc >> 16);
  cldAcc += (uint32_t)ms * 5000u;
  cdrift = (int)(cldAcc >> 16);
  dustMap(tt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  for (int x = 0; x < W; x++) {
    HB[x] = -1;
    DB[x] = -1;
    MX[x] = NXT[x] * sx;
  }
  const int iceHi = capN - wobMax - 540;
  const int iceLo = capS + wobMax + 540;
  for (int y = 0; y < H; y++) {
    const int x0 = X0[y];
    const int x1 = X1[y];
    if (x1 < x0) continue;
    const int nys = NYT[y] * sy;
    int i = NB[y];
    int hPrev = -1;
    int dPrev = -1;
    for (int x = x0; x <= x1; x++, i++) {
      const int mu = MU[i];
      const int m0 = (MX[x] + nys + mu * sz) >> 14;
      if (m0 <= -3000) {
        hPrev = -1;
        dPrev = -1;
        HB[x] = -1;
        DB[x] = -1;
        continue;
      }
      const int lat = LAT[i];
      const int lon = (LON[i] + rot) & 65535;
      const int vq = VQ[i];
      const int v0 = vq >> 8;
      const int fv = vq & 255;
      const int uq = ((lon >> 1) + 32768 - 128) & 32767;
      const int dvq = DQ[i];
      const int d0 = dvq >> 8;
      const int fdv = dvq & 255;
      const int d1 = d0 < DH - 1 ? d0 + 1 : d0;
      const int duq = ((lon >> 2) + 16384 - 128) & 16383;
      const int e0 = duq >> 8;
      const int fdu = duq & 255;
      const int e1 = (e0 + 1) & (DW - 1);
      const uint32_t gd = (uint32_t)(256 - fdu);
      const uint32_t ta = TF[d0 * DW + e0] * gd + TF[d0 * DW + e1] * (uint32_t)fdu;
      const uint32_t tb = TF[d1 * DW + e0] * gd + TF[d1 * DW + e1] * (uint32_t)fdu;
      int at = (int)(ta & 0xffffu);
      int ab = (int)(tb & 0xffffu);
      const int tau = (at * 256 + (ab - at) * fdv) >> 16;
      int r = 0;
      int g = 0;
      int b = 0;
      const int mu8 = mu >> 6;
      const int muc = mu8 > 256 ? 256 : mu8;
      if (m0 < 0) {
        hPrev = -1;
        dPrev = -1;
        HB[x] = -1;
        DB[x] = -1;
      } else {
        at = (int)(ta >> 16);
        ab = (int)(tb >> 16);
        const int fr = (at * 256 + (ab - at) * fdv) >> 16;
        const int v1 = v0 < TH - 1 ? v0 + 1 : v0;
        const int u0 = uq >> 8;
        const int fu = uq & 255;
        const int u1 = (u0 + 1) & (TW - 1);
        // a00 * 256 + (a01 - a00) * fu is a00 * (256 - fu) + a01 * fu, and neither lane passes 65280
        const uint32_t gu = (uint32_t)(256 - fu);
        const uint32_t qa = AH[v0 * TW + u0] * gu + AH[v0 * TW + u1] * (uint32_t)fu;
        const uint32_t qb = AH[v1 * TW + u0] * gu + AH[v1 * TW + u1] * (uint32_t)fu;
        at = (int)(qa & 0xffffu);
        ab = (int)(qb & 0xffffu);
        const int alb = (at * 256 + (ab - at) * fv) >> 16;
        at = (int)(qa >> 16);
        ab = (int)(qb >> 16);
        const int hq = (at * 256 + (ab - at) * fv) >> 8;
        const int bu = (uq + 32768 - bdrift) & 32767;
        const int b0 = bu >> 8;
        const int fb = bu & 255;
        const int b1 = (b0 + 1) & (TW - 1);
        const uint32_t qbl = BV[v0 * TW + b0] * (uint32_t)(256 - fb) + BV[v0 * TW + b1] * (uint32_t)fb;
        at = (int)(qbl & 0xffffu);
        ab = (int)(qbl >> 16);
        const int bil = (at * 256 + (ab - at) * fv) >> 16;
        const int eh = EH[hq >> 6];
        int te = (tau * eh) >> 8;
        const int fq = fr > 72 ? fr : 72;
        te = (te * (256 + ((fq * (bil - 100) * 5) >> 10))) >> 8;
        if (te < 0) te = 0;
        const int hh = hq >> 4;
        const int gx = hPrev < 0 ? 0 : hh - hPrev;
        const int hu = HB[x];
        const int gy = hu < 0 ? 0 : hu - hh;
        hPrev = hh;
        HB[x] = (int16_t)hh;
        const int dc = (tau * (48 + ((fr * bil) >> 8))) >> 6;
        const int dgx = dPrev < 0 ? 0 : dc - dPrev;
        const int du = DB[x];
        const int dgy = du < 0 ? 0 : du - dc;
        dPrev = dc;
        DB[x] = (int16_t)dc;
        const int m08 = m0 >> 6;
        int lit = m0 - ((gx * sx + gy * sy) >> 12);
        lit = lit < 0 ? 0 : lit > 16384 ? 16384 : lit;
        int cr = SCOL[alb * 3];
        int cg = SCOL[alb * 3 + 1];
        int cbl = SCOL[alb * 3 + 2];
        int ice = 0;
        if (lat > iceHi || lat < iceLo) {
          const int wob = WOB[lon >> 10] * 5;
          if (lat > capN + wob - 540) ice = lat > capN + wob + 540 ? 256 : ((lat - capN - wob + 540) * 15534) >> 16;
          if (lat < capS - wob + 540) {
            const int v = lat < capS - wob - 540 ? 256 : ((capS - wob + 540 - lat) * 15534) >> 16;
            if (v > ice) ice = v;
          }
        }
        if (ice > 0) {
          cr += ((ICEC[0] - cr) * ice) >> 8;
          cg += ((ICEC[1] - cg) * ice) >> 8;
          cbl += ((ICEC[2] - cbl) * ice) >> 8;
        }
        const int im = IM[muc] + IM[m08 > 256 ? 256 : m08];
        int xe = (te * im) >> 7;
        if (xe > 320) xe = 320;
        const int trn = EXN[xe];
        const int lv = ((MN0[lit >> 6] * MN1[muc]) >> 8) * trn;
        r = (cr * lv) >> 16;
        g = (cg * lv) >> 16;
        b = (cbl * lv) >> 16;
        int rel = (dgx * sx + dgy * sy) >> 10;
        const int rlim = m0 >> 1;
        if (rel > rlim) rel = rlim;
        if (rel < -rlim) rel = -rlim;
        int dl = m0 - rel;
        if (dl > 0) {
          if (dl > 16384) dl = 16384;
          const int gq = GQ[(dl >> 9) * 33 + (mu >> 9)];
          int ds = (((((gq * (256 - trn)) >> 8) * kP) >> 8) * 3) >> 2;
          ds = (ds * (256 + ((fq * (bil - 110) * 3) >> 9))) >> 8;
          r += (DUSTC[0] * ds) >> 8;
          g += (DUSTC[1] * ds) >> 8;
          b += (DUSTC[2] * ds) >> 8;
        }
      }
      if (m0 < 3000) {
        const int tw = m0 < 0 ? ((m0 + 3000) * 5592) >> 16 : ((3000 - m0) * 5592) >> 16;
        int a = tau - 16;
        if (a > 0) {
          a = (((a * tw) >> 8) * tw) >> 8;
          a = (a * kP) >> 8;
          if (a > 180) a = 180;
          r += (DUSTC[0] * a) >> 9;
          g += (DUSTC[1] * a) >> 9;
          b += (DUSTC[2] * a) >> 9;
        }
      }
      int hz = 0;
      if (lat > 8192) hz = ((lat - 8192) * hoodN) >> 13;
      else if (lat < -8192) hz = ((-8192 - lat) * hoodS) >> 13;
      if (hz > 0) {
        int hl = m0 + 3000;
        hl = hl > 16384 ? 256 : hl >> 6;
        const int lb = 256 + ((256 - mu8 < 0 ? 0 : 256 - mu8) >> 1);
        const int a = ((((hz >> 4) * hl) >> 8) * lb) >> 8;
        r += (HOODC[0] * a) >> 9;
        g += (HOODC[1] * a) >> 9;
        b += (HOODC[2] * a) >> 9;
      }
      if (cloud > 0 && m0 > -1200 && !CZ[i]) {
        const int cu = (uq + cdrift) & 32767;
        const int c0 = cu >> 8;
        const int fc = cu & 255;
        const int c1 = (c0 + 1) & (TW - 1);
        const uint32_t qc = CV[v0 * TW + c0] * (uint32_t)(256 - fc) + CV[v0 * TW + c1] * (uint32_t)fc;
        at = (int)(qc & 0xffffu);
        ab = (int)(qc >> 16);
        int cl = (((at * 256 + (ab - at) * fv) >> 16) * cloud) >> 8;
        cl = (cl * (32 + IM[muc])) >> 6;
        if (cl > 230) cl = 230;
        if (cl > 0) {
          int cm = m0 + 1200;
          cm = cm > 13600 ? 256 : (cm * 4935) >> 18;
          cm = (cm * MN1[muc]) >> 8;
          r += ((((CLOUDC[0] * cm) >> 8) - r) * cl) >> 8;
          g += ((((CLOUDC[1] * cm) >> 8) - g) * cl) >> 8;
          b += ((((CLOUDC[2] * cm) >> 8) - b) * cl) >> 8;
        }
      }
      if (r > 0 || g > 0 || b > 0) PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  const int tbg = tauBg;
  for (int n = 0; n < nring; n++) {
    const int m0 = (RUX[n] * sx + RUY[n] * sy) >> 14;
    int lt = m0 + 2600;
    if (lt <= 0) continue;
    const int lat = RLAT[n];
    const int lon = (RLON[n] + rot) & 65535;
    int vq = ((lat + 16384) >> 2) - 128;
    if (vq < 0) vq = 0;
    if (vq > (DH - 1) * 256) vq = (DH - 1) * 256;
    const int d0 = vq >> 8;
    const int fdv = vq & 255;
    const int d1 = d0 < DH - 1 ? d0 + 1 : d0;
    const int duq = ((lon >> 2) + 16384 - 128) & 16383;
    const int e0 = duq >> 8;
    const int fdu = duq & 255;
    const int e1 = (e0 + 1) & (DW - 1);
    const int t00 = (int)(TF[d0 * DW + e0] & 0xffffu);
    const int t10 = (int)(TF[d1 * DW + e0] & 0xffffu);
    const int at = t00 * 256 + ((int)(TF[d0 * DW + e1] & 0xffffu) - t00) * fdu;
    const int ab = t10 * 256 + ((int)(TF[d1 * DW + e1] & 0xffffu) - t10) * fdu;
    const int tau = (at * 256 + (ab - at) * fdv) >> 16;
    lt = lt > 8192 ? 256 : (lt * 256) >> 13;
    const int pr = PROF[RD[n]];
    const int dust = tau - (tbg >> 1) < 0 ? 0 : tau;
    const int a = (((pr * lt) >> 8) * kP) >> 8;
    const int ad = (((PROD[RD[n]] * lt) >> 8) * kP) >> 8;
    const int dA = (ad * (dust > 120 ? 120 : dust)) >> 7;
    const int cA = (a * 80) >> 8;
    const int r = ((LIMBC[0] * cA) >> 8) + ((DUSTC[0] * dA) >> 8);
    const int g = ((LIMBC[1] * cA) >> 8) + ((DUSTC[1] * dA) >> 8);
    const int b = ((LIMBC[2] * cA) >> 8) + ((DUSTC[2] * dA) >> 8);
    if (r > 0 || g > 0 || b > 0) PFCanvas::setPixel(RX[n], RY[n], r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
  }
  PFCanvas::present();
}
}  // namespace DustShroud
