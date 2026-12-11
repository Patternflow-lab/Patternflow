// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Opposition Surge
// Author:  patternflow-lab
// Lineage: the picture Hayabusa2's wide camera took of its own shadow on Ryugu in a patch of brighter ground, from about 80 m up during a descent in 2018, and the footage of its touchdowns in 2019, chips flying out over their own shadows and a dark stain left where it touched (dates and heights from memory, not checked); the opposition effect by shadow hiding, in the form B = 1 + B0 / (1 + tan(a/2) / h) (Hapke, 1986); Lommel-Seeliger shading for a dark surface, which is why a stone's top is as flat as the full Moon; the sizes of the stones a power law as counted on Ryugu and Bennu, the slope from memory; the probe's outline, the colours and the timing are invented; original, pattern round 408
// Twin:    incoming/pattern-study/patterns/opposition-surge.js (the JavaScript is the source of truth)
//
// The device's copy of Opposition Surge, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// sixteen outlines a stone can have, the tone curve, and the angle from the
// point opposite the Sun by the distance on the panel. A frame draws the
// field afresh in a quarter of the panel and keeps the rest from the frames
// before. While the probe touches and climbs it is a half, unless the stones
// lie thick. For that part it turns the panel's corners back into the field,
// asks a hash of each cell under them whether a stone lies there, seven
// sizes of cell at most, and draws the ones a LED and a quarter across or
// more, the small ones first: the shadow, the sides in sight and the top,
// each a piece with straight sides. A piece ten LEDs wide or more finds where
// each row runs clear inside it by one 64-bit multiply a side and fills that
// with memset, so only the LEDs along an edge are asked about each side. A
// stone under five LEDs in radius asks every LED of its box about all its
// sides with running sums. The last pass gives every LED its light by the
// distance from the shadow, one multiply and one table read. The surge's
// table of 1024 distances is built again only while the Surge knob moves. No
// libm call runs after setup() and nothing is allocated. PFMem gives the
// 47.5 KB the two field buffers, what each LED was last given, the surge
// table and the colour table take.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OppositionSurge {
const char* const NAME = "Opposition Surge";
const char* const KNOB_LABELS[4] = {"Sun", "Stones", "Relief", "Surge"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int F_PX = 64;      // the lens: LEDs from the middle to where a ray stands 45 degrees off
constexpr int INVF = 1024;    // 65536 / F_PX
constexpr int NO = 9;         // sizes of stone, each half the one before; the two biggest are left out
constexpr int K0 = 2;
constexpr int ZMAX = 10588;   // log2 of how much closer the ground comes, Q12: six times
constexpr int GROUND = 92;    // the dust between the stones; 170 is a stone of plain rock
constexpr int HALF = 1 << 17; // half a LED, in the units the edges are measured in
constexpr int NC = 30;        // chips thrown up at a touch
constexpr int CRAFT_YAW = 2300;  // how the probe's shadow lies on the panel: the lens is fixed to the probe
constexpr int NSH = 16;
static const int DW[9] = {0, 0, 200, 256, 256, 256, 256, 256, 256};

static float sunK = 0.0f;
static float stonesK = 2.0f;
static float reliefK = 0.0f;
static float surgeK = 0.06f;

static int16_t SIN[1024];
static int16_t SANG[NSH * 6], SDD[NSH * 6], SVX[NSH * 6], SVY[NSH * 6];
static uint8_t ALB[256];
static uint8_t TONE[256];
static int16_t TA2[1024], DEG[1024];
static int32_t PHI[208];
static const int TINT[27] = {
    255, 244, 228, 240, 244, 255, 255, 250, 242, 255, 236, 212, 255, 226,
    198, 255, 255, 252, 226, 236, 255, 255, 246, 230, 255, 252, 244,
};
static const int TK[16] = {0, 0, 5, 24, 14, 46, 36, 84, 72, 130, 120, 180, 176, 222, 255, 255};
static const int CRAFT[24] = {
    0, 0, 158, 218, -550, 0, 307, 184, 550, 0, 307, 184, -205, 0, 64, 31, 205, 0, 64, 31, 150, 330, 36, 150,
};
static const int DISCS[6] = {52, -242, 140, 190, 470, 62};

// one block from PFMem: the light of each LED before the surge, the colour of its rock, the surge by
// the distance, and what the panel is given for each colour of rock at each light
constexpr size_t MEM_BYTES = (size_t)W * H * 2 + 1024 * 2 + (size_t)W * H * 2 + 9 * 512 * 3;
static uint8_t* MEM = nullptr;
static uint8_t* V = nullptr;
static uint8_t* T = nullptr;
static uint16_t* GN = nullptr;
static uint16_t* IX = nullptr;
static uint8_t* LUT = nullptr;

static bool built = false;
static bool first = true;
static uint32_t tr = 0, tms = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0, gk = 99999;
static int nwx = 0, nwy = 0, zl = 0, sx = 0, sy = 0, fx = 0, fy = 0;
static int ph = 1, pt = 0, plen = 1;
static uint32_t o1 = 0, o2 = 0, o3 = 0, o4 = 0, o5 = 0;
static int bx = 0, by = 0, tb = -1;
static int16_t cvx[NC], cvy[NC], cvz[NC], crr[NC], cal[NC], cdl[NC];
static int fr = 0, dr = -1, ya = 0, yb = H - 1;
static int s = 4096, nx = 0, ny = 0, ax = 0, ay = 0, dx = 0, dy = -4096, tanI = 0, sinI = 0, dens = 0, rel = 256, rc = 4096, rsn = 0, ry = 0;
static int bnx[6], bny[6], bd[6], bvx[6], bvy[6], bq[6], wl[6];
static int pnx[8], pny[8], pd[8], prn[8], e0[8], pxc[8], psl[8], cxc[8], ab[8], am[8];
static int Bx = 0, By = 0, Bhr = 0, Brot = 0, Bsh = 0, Balb = 0, Btint = 0;
static uint32_t SH1 = 0;
static int SRR = 0;
static uint32_t rs = 1;

static inline int sin16(int a) {
  const int i = (a >> 6) & 1023;
  const int f = a & 63;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
static inline int cos16(int a) { return sin16(a + 16384); }

static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static inline uint32_t hash(int x, int y, int k) {
  uint32_t h = ((uint32_t)x * 0x27d4eb2du) ^ ((uint32_t)y * 0x165667b1u) ^ ((uint32_t)k * 0x9e3779b1u);
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// the whole square root of a number under 2^31, a bit at a time
static int isqrt(int n) {
  if (n <= 0) return 0;
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// 2 to the power x, x in Q12 below one, as Q16
static inline int exp2q(int x) {
  int acc = 729;
  acc = 3637 + ((acc * x) >> 12);
  acc = 15744 + ((acc * x) >> 12);
  acc = 45426 + ((acc * x) >> 12);
  return 65536 + ((acc * x) >> 12);
}

static int knot(const int* arr, int len, int v) {
  int k = 0;
  while (k + 2 < len && arr[k + 2] <= v) k += 2;
  if (k + 2 >= len) return arr[k + 1];
  const int v0 = arr[k];
  const int v1 = arr[k + 2];
  return arr[k + 1] + ((arr[k + 3] - arr[k + 1]) * (v - v0)) / (v1 - v0);
}

// a length in the field's units (Q8) to LEDs (Q8) at the scale s (Q12), and back
static inline int toPx(int d, int sc) { return (int)(((int64_t)d * sc) >> 12); }
static inline int unPx(int d, int sc) {
  const int64_t n = (int64_t)d * 4096;
  int64_t q = n / sc;
  if (n < 0 && n % sc != 0) q--;
  return (int)q;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  // Sixteen stones. Each is six half planes: where each faces (a step of the sine table), how far
  // out it lies (Q12 of the stone's radius), and the six corners between them (Q12). A stone is
  // kept only if all six sides show and no corner pokes far out.
  {
    uint32_t ss = 0x9e3779b9u;
    auto srnd = [&ss]() -> uint32_t {
      ss = ss * 1664525u + 1013904223u;
      return ss >> 8;
    };
    int sh = 0;
    while (sh < NSH) {
      const int asp = 140 + (int)(srnd() % 116u);
      const int phi = (int)(srnd() & 1023u);
      for (int k = 0; k < 6; k++) {
        const int ang = (k * 1024) / 6 + (int)(srnd() % 86u) - 43;
        const int jit = 3100 + (int)(srnd() % 996u);
        const int c = SIN[(ang - phi + 256) & 1023];
        const int sn = (SIN[(ang - phi) & 1023] * asp) >> 8;
        SANG[sh * 6 + k] = (int16_t)(ang & 1023);
        SDD[sh * 6 + k] = (int16_t)((jit * isqrt(c * c + sn * sn)) >> 14);
      }
      bool ok = true;
      for (int k = 0; k < 6; k++) {
        const int k1 = (k + 1) % 6;
        const int ax_ = SIN[(SANG[sh * 6 + k] + 256) & 1023], ay_ = SIN[SANG[sh * 6 + k]];
        const int bx_ = SIN[(SANG[sh * 6 + k1] + 256) & 1023], by_ = SIN[SANG[sh * 6 + k1]];
        const int det = (ax_ * by_ - ay_ * bx_) >> 14;
        if (det < 2000) {
          ok = false;
          break;
        }
        SVX[sh * 6 + k] = (int16_t)((SDD[sh * 6 + k] * by_ - SDD[sh * 6 + k1] * ay_) / det);
        SVY[sh * 6 + k] = (int16_t)((ax_ * SDD[sh * 6 + k1] - bx_ * SDD[sh * 6 + k]) / det);
      }
      for (int k = 0; ok && k < 6; k++) {
        const int vx = SVX[sh * 6 + k], vy = SVY[sh * 6 + k];
        if (vx * vx + vy * vy > 5325 * 5325) ok = false;
        for (int j = 0; ok && j < 6; j++) {
          if (j == k || j == (k + 1) % 6) continue;
          const int e = ((SIN[(SANG[sh * 6 + j] + 256) & 1023] * vx + SIN[SANG[sh * 6 + j]] * vy) >> 14) - SDD[sh * 6 + j];
          if (e > -120) ok = false;
        }
      }
      if (ok) sh++;
    }
  }
  // How bright a stone's rock is, by a byte of its hash: a few are dark, a few pale.
  for (int b = 0; b < 256; b++) ALB[b] = (uint8_t)(b < 20 ? 40 + b : b < 232 ? 118 + ((b - 20) * 84) / 212 : 208 + (b - 232) * 2);
  // What the panel is given for a level of light: the dim end is lifted, and past full it stays full.
  for (int i = 0; i < 256; i++) TONE[i] = (uint8_t)knot(TK, 16, i);
  // and that for each colour of rock, by the light on it up to twice full: three bytes
  for (int c = 0; c < 9; c++)
    for (int i = 0; i < 512; i++)
      for (int ch = 0; ch < 3; ch++) {
        const int v = (i * TINT[c * 3 + ch]) >> 8;
        LUT[(c * 512 + i) * 3 + ch] = TONE[v > 255 ? 255 : v];
      }
  // By how far a LED is from the point opposite the Sun: the tangent of half the angle there (Q12),
  // and the angle in sixteenths of a degree.
  for (int i = 0; i < 1024; i++) {
    const int d2 = i < 512 ? i * 8 + 4 : 4096 + (i - 512) * 256 + 128;
    const int d4 = isqrt(d2 << 6);
    const int tn = (d4 << 8) / F_PX;
    const int sq = isqrt(16777216 + tn * tn);
    const int t2 = (tn << 12) / (4096 + sq);
    TA2[i] = (int16_t)t2;
    const int at = (t2 << 12) / (4096 + ((((t2 * t2) >> 12) * 1147) >> 12));
    DEG[i] = (int16_t)((at * 1833) >> 12);
  }
  // The slow dimming with angle: 0.024 magnitudes a degree, Q16.
  PHI[0] = 65536;
  for (int n = 1; n < 208; n++) PHI[n] = (int32_t)(((int64_t)PHI[n - 1] * 64103) >> 16);
}

// One stone of the field: is it there, and how big (Q8 of the field's units). The rest of it after.
static inline int stoneR(int ix, int iy, int k, int dn) {
  const uint32_t h1 = hash(ix, iy, k);
  const int g = (((dn * DW[k]) >> 8) - (int)(h1 & 255u)) * 6;
  if (g <= 0) return 0;
  const int u = (int)((h1 >> 8) & 255u);
  const int rr = 60 + ((u * u * 66) >> 16);
  SH1 = h1;
  SRR = rr;
  return (((rr * (32768 >> k)) >> 8) * (g > 256 ? 256 : g)) >> 8;
}
static inline void stoneAt(int ix, int iy, int k) {
  const int cell = 32768 >> k;
  const int jx = (int)((SH1 >> 16) & 255u) - 128;
  const int jy = (int)((SH1 >> 24) & 255u) - 128;
  Bx = ix * cell + (((128 + ((jx * (256 - 2 * SRR)) >> 8)) * cell) >> 8);
  By = iy * cell + (((128 + ((jy * (256 - 2 * SRR)) >> 8)) * cell) >> 8);
  const uint32_t h2 = hash(ix, iy, k + 16);
  Brot = (int)(h2 & 255u) << 2;
  Bsh = (int)((h2 >> 8) & 15u);
  Bhr = 80 + (((int)((h2 >> 12) & 255u) * 240) >> 8);
  Balb = ALB[(h2 >> 20) & 255u];
  Btint = 1 + (((int)(h2 >> 28) * 7) >> 4);
}

// the stones round a place in the field: how far it is to the nearest of the big ones
static int clearance(int cx, int cy) {
  int clear = 1 << 30;
  for (int k = K0; k <= 5; k++) {
    const int sh = 15 - k;
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        const int r = stoneR((cx >> sh) + i, (cy >> sh) + j, k, dens);
        if (r == 0) continue;
        stoneAt((cx >> sh) + i, (cy >> sh) + j, k);
        const int ex = (Bx - cx) >> 4, ey = (By - cy) >> 4;
        const int d = (isqrt(ex * ex + ey * ey) << 4) - r;
        if (d < clear) clear = d;
      }
  }
  return clear;
}

// the next place to come down: a hop away, clear of the big stones
static void pick() {
  int best = -(1 << 30), px = 0, py = 0;
  for (int c = 0; c < 10; c++) {
    const int ang = (int)(rnd() & 65535u);
    const int len = 150 + (int)(rnd() % 170u);
    const int cx = sx + ((cos16(ang) * len) >> 6);
    const int cy = sy + ((sin16(ang) * len) >> 6);
    const int clear = clearance(cx, cy);
    if (clear > best) {
      best = clear;
      px = cx;
      py = cy;
    }
    if (clear > 420) break;
  }
  fx = px;
  fy = py;
}

void setup() {
  if (!MEM) MEM = (uint8_t*)PFMem::alloc(MEM_BYTES);
  if (!MEM) return;
  V = MEM;
  T = MEM + W * H;
  GN = (uint16_t*)(MEM + W * H * 2);
  IX = (uint16_t*)(MEM + W * H * 2 + 1024 * 2);
  LUT = MEM + W * H * 2 + 1024 * 2 + W * H * 2;
  buildTables();
  first = true;
  fr = 0;
  dr = -1;
  tr = 0;
  tms = 0;
  gk = 99999;
  zl = 0;
  tb = -1;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  sx = (int)((rnd() & 0xfffffu) - 0x80000u) << 4;
  sy = (int)((rnd() & 0xfffffu) - 0x80000u) << 4;
  dens = 128;
  pick();
  nwx = fx;
  nwy = fy;
  sx = fx;
  sy = fy;
  o1 = rnd();
  o2 = rnd();
  o3 = rnd();
  o4 = rnd();
  o5 = rnd();
  ph = 1;
  plen = 30000;
  pt = 9000;
  built = true;
}

static void gains(int k4) {
  // how much the surge adds at the point itself, and how wide it is, Q12
  const int b0 = k4 < 0 ? ((4096 + k4) * 5325) >> 12 : 5325 + ((k4 * 7800) >> 12);
  const int hs = k4 < 0 ? 348 + ((-k4 * 200) >> 12) : 348 - ((k4 * 210) >> 12);
  // and how steeply the ground dims with the angle after that, Q8: dust that stands in towers hides
  // more of itself in its own shadows than dust that is packed flat
  const int steep = k4 < 0 ? 256 + ((k4 * 170) >> 12) : 256 + ((k4 * 300) >> 12);
  // the whole of it is set so the pool goes over full and no further
  const int norm = 4096 + ((b0 * 1640) >> 12);
  for (int i = 0; i < 1024; i++) {
    const int surge = 4096 + (b0 << 12) / (4096 + (TA2[i] << 12) / hs);
    const int dg = ((DEG[i] > 1500 ? 1500 : DEG[i]) * steep) >> 8;
    const int n = dg >> 4;
    const int f = dg & 15;
    const int phi = PHI[n] + (((PHI[n + 1] - PHI[n]) * f) >> 4);
    const int g = (((phi >> 4) * surge) / norm) >> 4;  // Q8
    GN[i] = (uint16_t)(g > 512 ? 512 : g);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stonesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &reliefK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &surgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !MEM) return;
  const float k1 = sunK < -1.0f ? -1.0f : sunK > 1.0f ? 1.0f : sunK;
  const float k2 = stonesK < 0.0f ? 0.0f : stonesK > 4.0f ? 4.0f : stonesK;
  const float k3 = reliefK < -1.0f ? -1.0f : reliefK > 1.0f ? 1.0f : reliefK;
  const float k4 = surgeK < -1.0f ? -1.0f : surgeK > 1.0f ? 1.0f : surgeK;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  fr = (fr + 1) & 0xffffff;
  const int ms = (int)msu;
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
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (k4s != gk) {
    gk = k4s;
    gains(k4s);
  }
  o1 += msu * 14317u;
  o2 += msu * 70409u;
  o3 += msu * 30034u;
  o4 += msu * 52891u;
  o5 += msu * 91127u;

  dens = 30 + ((k2s * 55) >> 10);
  rel = k3s < 0 ? 256 + ((k3s * 205) >> 12) : 256 + ((k3s * 300) >> 12);

  // the way down and back up: across, down, hang, touch, up
  if (tb >= 0) {
    tb += ms;
    if (tb > 16000) tb = -1;
  }
  pt += ms;
  if (pt >= plen) {
    pt = 0;
    ph = ph == 4 ? 0 : ph + 1;
    if (ph == 0) {
      sx = nwx;
      sy = nwy;
      pick();
      plen = 5000 + (int)(rnd() % 3500u);
    } else if (ph == 1) {
      plen = 26000 + (int)(rnd() % 12000u);
    } else if (ph == 2) {
      plen = 1300 + (int)(rnd() % 1200u);
    } else if (ph == 3) {
      plen = 1100;
      tb = 0;
      bx = nwx;
      by = nwy;
      for (int i = 0; i < NC; i++) {
        const int ang = (int)(rnd() & 65535u);
        const int v = 500 + (int)(rnd() % 3300u);
        cvx[i] = (int16_t)((cos16(ang) * v) >> 14);
        cvy[i] = (int16_t)((sin16(ang) * v) >> 14);
        cvz[i] = (int16_t)(300 + (int)(rnd() % 2600u));
        const int u = (int)(rnd() & 255u);
        crr[i] = (int16_t)(30 + ((u * u * 110) >> 16));
        cal[i] = (int16_t)(120 + (int)(rnd() % 100u));
        cdl[i] = (int16_t)(rnd() % 700u);
      }
    } else {
      plen = 5200 + (int)(rnd() % 1800u);
    }
  }
  const int u = (pt << 12) / plen;                           // Q12
  const int smi = (((u * u) >> 12) * (12288 - 2 * u)) >> 12;  // smoothstep, Q12
  if (ph == 0) {
    zl = 0;
    nwx = sx + ((((fx - sx) >> 4) * smi) >> 8);
    nwy = sy + ((((fy - sy) >> 4) * smi) >> 8);
  } else if (ph == 1) {
    // down in two stages: slow, fast, slow, fast, slow
    const int wob = (sin16((u << 5) & 65535) * 228) >> 14;
    int g = u - wob;
    g = g < 0 ? 0 : g > 4096 ? 4096 : g;
    zl = (ZMAX * g) >> 12;
  } else if (ph == 2) {
    zl = ZMAX;
  } else if (ph == 3) {
    zl = ZMAX + ((sin16(u << 3) * 560) >> 14);
  } else {
    zl = (ZMAX * (4096 - smi)) >> 12;
  }

  s = (exp2q(zl & 4095) << (zl >> 12)) >> 4;

  // the Sun: its height by the knob. The probe turns about its own axis as it works, once in five
  // minutes, and the ground and the Sun's bearing go round the panel with it
  const int tI = k1s < 0 ? 1331 + ((k1s * 1045) >> 12) : 1331 + ((k1s * 3219) >> 12);
  tanI = tI;
  sinI = (tI << 12) / isqrt(16777216 + tI * tI);
  const int an = (F_PX * tI) >> 4;                        // from under the probe to its shadow, Q8 LEDs
  const int turn = (int)(o1 >> 16);
  rc = cos16(turn) >> 2;
  rsn = sin16(turn) >> 2;
  ry = turn >> 6;
  dx = rsn;
  dy = -rc;
  // the probe hangs a little unsteady, less so near the ground
  const int steady = 4096 - ((zl > ZMAX ? ZMAX : zl) * 3300) / ZMAX;
  const int wx = (((sin16((int)(o3 >> 16)) * 5 + sin16((int)(o5 >> 16)) * 2) >> 8) * steady) >> 12;
  const int wy = (((sin16((int)(o4 >> 16)) * 6 + cos16((int)(o5 >> 16)) * 2) >> 8) * steady) >> 12;
  const int mx = 32 * 256 + wx, my = 64 * 256 + wy;
  // the lens looks straight down, so the ground under the probe is the middle of the panel and the
  // shadow goes round it; with the Sun low the lens leans after the shadow, to keep it ten LEDs in
  int hx = (dx * an) >> 12, hy = (dy * an) >> 12;
  const int lx = hx < 0 ? -hx : hx, ly = hy < 0 ? -hy : hy;
  int fit = 4096;
  if (lx > 5632) fit = 23068672 / lx;
  if (ly > 13312 && 54525952 / ly < fit) fit = 54525952 / ly;
  hx = (hx * fit) >> 12;
  hy = (hy * fit) >> 12;
  ax = mx + hx;
  ay = my + hy;
  nx = ax - ((dx * an) >> 12);
  ny = ay - ((dy * an) >> 12);
}

// A piece with straight sides, np of them, each a half plane about (ox, oy) in Q6 LEDs: every LED
// inside is shaded (mode 0) or painted val with the colour tint (mode 1), as far as it is covered.
// Each row finds where it runs clear inside and fills that; only the LEDs at its two ends are asked
// how far inside they are, and only about the sides that cut there.
static void poly(int np, int ox, int oy, int x0, int x1, int y0, int y1, int mode, int val, int tint, int alpha) {
  if (x0 < 0) x0 = 0;
  if (y0 < ya) y0 = ya;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > yb) y1 = yb;
  if (x0 > x1 || y0 > y1) return;
  int* const er = e0;
  const bool full = alpha >= 256;
  const int span = x1 - x0;
  const int px0 = (x0 << 6) + 32 - ox, py0 = (y0 << 6) + 32 - oy;
  // each side: how far the row's first LED is outside it, where it crosses the row (Q12 LEDs from
  // x0), and how far that moves from one row to the next
  for (int k = 0; k < np; k++) {
    const int e = pnx[k] * px0 + pny[k] * py0 - pd[k];
    er[k] = e;
    const int n = pnx[k];
    if (n > 31 || n < -31) {
      const int rn = 16777216 / n;
      prn[k] = rn;
      int64_t xl = -(((int64_t)e * rn) >> 18);
      if (xl > (1 << 27)) xl = 1 << 27;
      else if (xl < -(1 << 27)) xl = -(1 << 27);
      pxc[k] = (int)xl;
      psl[k] = (int)-(((int64_t)(pny[k] * 64) * rn) >> 18);
    } else {
      prn[k] = 0;
    }
  }
  for (int y = y0; y <= y1; y++) {
    int lo = -(1 << 29), hi = 1 << 29, ilo = lo, ihi = hi;
    bool none = false, solid = true;
    for (int k = 0; k < np; k++) {
      const int rn = prn[k];
      if (rn > 0) {
        const int xc = pxc[k], hw = rn >> 1;
        pxc[k] = xc + psl[k];
        cxc[k] = xc;
        if (xc + hw < hi) hi = xc + hw;
        if (xc - hw < ihi) ihi = xc - hw;
      } else if (rn < 0) {
        const int xc = pxc[k], hw = -rn >> 1;
        pxc[k] = xc + psl[k];
        cxc[k] = xc;
        if (xc - hw > lo) lo = xc - hw;
        if (xc + hw > ilo) ilo = xc + hw;
      } else {
        const int e = er[k], eb = e + pnx[k] * 64 * span;
        er[k] = e + (pny[k] << 6);
        cxc[k] = e;
        if ((e < eb ? e : eb) >= HALF) none = true;
        else if ((e < eb ? eb : e) > -HALF) solid = false;
      }
    }
    int xa = (lo >> 12) + 1, xb = hi >> 12;
    if (xa < 0) xa = 0;
    if (xb > span) xb = span;
    if (none || xa > xb) continue;
    int ia = 1, ib = 0;
    if (solid) {
      ia = (ilo >> 12) + 1;
      ib = ihi >> 12;
      if (ia < xa) ia = xa;
      if (ib > xb) ib = xb;
    }
    // the sides that cut somewhere between xa and xb, each as a line in x; the rest are clear here
    int na = 0;
    for (int k = 0; k < np; k++) {
      const int rn = prn[k];
      if (rn == 0) {
        ab[na] = cxc[k];
        am[na++] = pnx[k] << 6;
      } else if (rn > 0 ? cxc[k] - (rn >> 1) < xb << 12 : cxc[k] + (-rn >> 1) > xa << 12) {
        ab[na] = -((pnx[k] * cxc[k]) >> 6);
        am[na++] = pnx[k] << 6;
      }
    }
    const int row = y * W + x0;
    for (int x = xa; x <= xb; x++) {
      if (x == ia && ib >= ia) {
        if (mode == 0) {
          if (full) {
            memset(V + row + ia, 0, (size_t)(ib - ia + 1));
          } else {
            for (int c = row + ia; c <= row + ib; c++) V[c] = (uint8_t)((V[c] * (256 - alpha)) >> 8);
          }
        } else if (full) {
          memset(V + row + ia, val, (size_t)(ib - ia + 1));
          memset(T + row + ia, tint, (size_t)(ib - ia + 1));
        } else {
          for (int c = row + ia; c <= row + ib; c++) {
            V[c] = (uint8_t)(V[c] + (((val - V[c]) * alpha) >> 8));
            if (alpha >= 128) T[c] = (uint8_t)tint;
          }
        }
        x = ib;
        continue;
      }
      int m = -(1 << 30);
      for (int j = 0; j < na; j++) {
        const int e = ab[j] + am[j] * x;
        if (e > m) m = e;
      }
      if (m >= HALF) continue;
      int cov = m <= -HALF ? 256 : (HALF - m) >> 10;
      if (!full) cov = (cov * alpha) >> 8;
      const int c = row + x;
      if (mode == 0) {
        V[c] = (uint8_t)((V[c] * (256 - cov)) >> 8);
      } else {
        V[c] = (uint8_t)(V[c] + (((val - V[c]) * cov) >> 8));
        if (cov >= 128) T[c] = (uint8_t)tint;
      }
    }
  }
}

// The same for a small piece of six sides: every LED of its box is asked about all six, which is
// less work than finding the runs when a row is a handful of LEDs.
static void hexa(int np, int ox, int oy, int x0, int x1, int y0, int y1, int mode, int val, int tint, int alpha) {
  if (x0 < 0) x0 = 0;
  if (y0 < ya) y0 = ya;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > yb) y1 = yb;
  if (x0 > x1 || y0 > y1) return;
  const int px0 = (x0 << 6) + 32 - ox, py0 = (y0 << 6) + 32 - oy;
  const int s0 = pnx[0] << 6, s1 = pnx[1] << 6, s2 = pnx[2] << 6, s3 = pnx[3] << 6, s4 = pnx[4] << 6, s5 = pnx[5] << 6;
  int r0 = pnx[0] * px0 + pny[0] * py0 - pd[0], r1 = pnx[1] * px0 + pny[1] * py0 - pd[1], r2 = pnx[2] * px0 + pny[2] * py0 - pd[2];
  int r3 = pnx[3] * px0 + pny[3] * py0 - pd[3], r4 = pnx[4] * px0 + pny[4] * py0 - pd[4], r5 = pnx[5] * px0 + pny[5] * py0 - pd[5];
  const bool eight = np == 8;
  const int s6 = eight ? pnx[6] << 6 : 0, s7 = eight ? pnx[7] << 6 : 0;
  int r6 = eight ? pnx[6] * px0 + pny[6] * py0 - pd[6] : 0, r7 = eight ? pnx[7] * px0 + pny[7] * py0 - pd[7] : 0;
  const bool full = alpha >= 256;
  for (int y = y0; y <= y1; y++) {
    int e0_ = r0, e1 = r1, e2 = r2, e3 = r3, e4 = r4, e5 = r5, e6 = r6, e7 = r7;
    int c = y * W + x0;
    for (int x = x0; x <= x1; x++, c++) {
      int m = e0_ > e1 ? e0_ : e1;
      if (e2 > m) m = e2;
      if (e3 > m) m = e3;
      if (e4 > m) m = e4;
      if (e5 > m) m = e5;
      e0_ += s0;
      e1 += s1;
      e2 += s2;
      e3 += s3;
      e4 += s4;
      e5 += s5;
      if (eight) {
        if (e6 > m) m = e6;
        if (e7 > m) m = e7;
        e6 += s6;
        e7 += s7;
      }
      if (m >= HALF) continue;
      int cov = m <= -HALF ? 256 : (HALF - m) >> 10;
      if (!full) cov = (cov * alpha) >> 8;
      if (mode == 0) {
        V[c] = (uint8_t)((V[c] * (256 - cov)) >> 8);
      } else {
        V[c] = (uint8_t)(V[c] + (((val - V[c]) * cov) >> 8));
        if (cov >= 128) T[c] = (uint8_t)tint;
      }
    }
    if (eight) {
      r6 += pny[6] << 6;
      r7 += pny[7] << 6;
    }
    r0 += pny[0] << 6;
    r1 += pny[1] << 6;
    r2 += pny[2] << 6;
    r3 += pny[3] << 6;
    r4 += pny[4] << 6;
    r5 += pny[5] << 6;
  }
}

// A round piece, middle and radius in Q6 LEDs.
static void disc(int mx, int my, int r, int mode, int val, int tint, int alpha) {
  if (r < 10 || r > 4000 || mx < -10000 || mx > 14000 || my < -10000 || my > 18000) return;
  const int inv = 1048576 / r;
  int x0 = (mx - r - 32) >> 6, x1 = (mx + r + 32) >> 6, y0 = (my - r - 32) >> 6, y1 = (my + r + 32) >> 6;
  if (x0 < 0) x0 = 0;
  if (y0 < ya) y0 = ya;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > yb) y1 = yb;
  for (int y = y0; y <= y1; y++) {
    const int py = (y << 6) + 32 - my;
    int c = y * W + x0;
    for (int x = x0; x <= x1; x++, c++) {
      const int px = (x << 6) + 32 - mx;
      int cov = 128 + ((((r * r - px * px - py * py) >> 4) * inv) >> 15);
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      cov = (cov * alpha) >> 8;
      if (mode == 0) {
        V[c] = (uint8_t)((V[c] * (256 - cov)) >> 8);
      } else {
        V[c] = (uint8_t)(V[c] + (((val - V[c]) * cov) >> 8));
        if (cov >= 128) T[c] = (uint8_t)tint;
      }
    }
  }
}

// A chip in the air: the outline of a stone, turning as it flies. Middle and radius in Q6 LEDs.
static void chip(int mx, int my, int r, int sh, int rot, int mode, int val, int alpha) {
  if (r < 10 || r > 2400 || mx < -10000 || mx > 14000 || my < -10000 || my > 18000) return;
  for (int k = 0; k < 6; k++) {
    const int a = (SANG[sh * 6 + k] + rot) & 1023;
    pnx[k] = SIN[(a + 256) & 1023] >> 2;
    pny[k] = SIN[a] >> 2;
    pd[k] = SDD[sh * 6 + k] * r;
  }
  const int e = r + (r >> 1) + 32;
  if (r < 320) hexa(6, mx, my, (mx - e) >> 6, (mx + e) >> 6, (my - e) >> 6, (my + e) >> 6, mode, val, 8, alpha);
  else poly(6, mx, my, (mx - e) >> 6, (mx + e) >> 6, (my - e) >> 6, (my + e) >> 6, mode, val, 8, alpha);
}

// A stone's shadow: its foot swept along the way the light goes, as far as (wx, wy) in Q6 LEDs.
static void sweep(bool small, int cx6, int cy6, int minx, int maxx, int miny, int maxy, int wx, int wy, int alpha) {
  const int mx = -dy, my = dx;
  int m1 = -(1 << 30), m2 = -(1 << 30);
  for (int k = 0; k < 6; k++) {
    const int p = mx * bvx[k] + my * bvy[k];
    if (p > m1) m1 = p;
    if (-p > m2) m2 = -p;
    const int nw = bnx[k] * wx + bny[k] * wy;
    pnx[k] = bnx[k];
    pny[k] = bny[k];
    pd[k] = bd[k] + (nw > 0 ? nw : 0);
  }
  pnx[6] = mx;
  pny[6] = my;
  pd[6] = m1;
  pnx[7] = -mx;
  pny[7] = -my;
  pd[7] = m2;
  const int x0 = (cx6 + minx + (wx < 0 ? wx : 0) - 32) >> 6, x1 = (cx6 + maxx + (wx > 0 ? wx : 0) + 32) >> 6;
  const int y0 = (cy6 + miny + (wy < 0 ? wy : 0) - 32) >> 6, y1 = (cy6 + maxy + (wy > 0 ? wy : 0) + 32) >> 6;
  if (small) hexa(8, cx6, cy6, x0, x1, y0, y1, 0, 0, 0, alpha);
  else poly(8, cx6, cy6, x0, x1, y0, y1, 0, 0, 0, alpha);
}

// One stone onto the field: its shadow, then the sides you can see, then its top.
// (cx, cy) its middle, R its radius and Hp its height, all Q8 LEDs.
static void drawStone(int cx, int cy, int R, int Hp, int rot, int sh, int alb, int tint, int alpha) {
  const int cx6 = cx >> 2, cy6 = cy >> 2, R6 = R >> 2;
  const int cr = SIN[(rot + 256) & 1023], sr = SIN[rot];
  int minx = 1 << 30, maxx = -(1 << 30), miny = 1 << 30, maxy = -(1 << 30);
  for (int k = 0; k < 6; k++) {
    const int a = (SANG[sh * 6 + k] + rot) & 1023;
    bnx[k] = SIN[(a + 256) & 1023] >> 2;
    bny[k] = SIN[a] >> 2;
    bd[k] = SDD[sh * 6 + k] * R6;
    const int vx = (((SVX[sh * 6 + k] * cr - SVY[sh * 6 + k] * sr) >> 14) * R6) >> 12;
    const int vy = (((SVX[sh * 6 + k] * sr + SVY[sh * 6 + k] * cr) >> 14) * R6) >> 12;
    bvx[k] = vx;
    bvy[k] = vy;
    if (vx < minx) minx = vx;
    if (vx > maxx) maxx = vx;
    if (vy < miny) miny = vy;
    if (vy > maxy) maxy = vy;
  }

  // how far the shadow reaches, and how far the top leans from under the probe, Q6 LEDs
  const int wlen = (tanI * Hp) >> 14;  // Q6
  const int wx = (dx * wlen) >> 12, wy = (dy * wlen) >> 12;
  const int hrel = (Hp * INVF) >> 8;
  const int qx = (int)(((int64_t)(cx - nx) * hrel) >> 16) >> 2;
  const int qy = (int)(((int64_t)(cy - ny) * hrel) >> 16) >> 2;
  // how dark its shadow lies: not at all within six LEDs of the point opposite the Sun, where the
  // stone hides it, and black from thirty-six
  const int ddx = (cx - ax) >> 4, ddy = (cy - ay) >> 4;
  const int dd2 = ddx * ddx + ddy * ddy;
  int sa = dd2 >= 331776 ? 256 : dd2 <= 9216 ? 0 : ((isqrt(dd2) - 96) * 8) / 15;
  sa = (sa * alpha) >> 8;
  if (R6 < 320) {
    // a small stone: its shadow, and its top over that
    const int ex = wx - qx, ey = wy - qy;
    const int e2 = ex * ex + ey * ey;
    if (sa > 0 && e2 >= 676) {
      if (e2 * 16 <= R6 * R6 * 25) {
        // a short one is the outline again where the shadow ends
        for (int k = 0; k < 6; k++) {
          pnx[k] = bnx[k];
          pny[k] = bny[k];
          pd[k] = bd[k] + bnx[k] * wx + bny[k] * wy;
        }
        hexa(6, cx6, cy6, (cx6 + minx + wx - 32) >> 6, (cx6 + maxx + wx + 32) >> 6, (cy6 + miny + wy - 32) >> 6, (cy6 + maxy + wy + 32) >> 6, 0, 0, 0, sa);
      } else {
        sweep(true, cx6, cy6, minx, maxx, miny, maxy, wx, wy, sa);
      }
    }
    for (int k = 0; k < 6; k++) {
      pnx[k] = bnx[k];
      pny[k] = bny[k];
      pd[k] = bd[k] + bnx[k] * qx + bny[k] * qy;
    }
    hexa(6, cx6, cy6, (cx6 + minx + qx - 32) >> 6, (cx6 + maxx + qx + 32) >> 6, (cy6 + miny + qy - 32) >> 6, (cy6 + maxy + qy + 32) >> 6, 1, alb, tint, alpha);
    return;
  }

  if (sa > 0 && wlen >= 26) sweep(false, cx6, cy6, minx, maxx, miny, maxy, wx, wy, sa);

  // the way it leans
  int ux = cx - nx, uy = cy - ny;
  while (ux > 16383 || ux < -16383 || uy > 16383 || uy < -16383) {
    ux >>= 1;
    uy >>= 1;
  }
  const int ulen = isqrt(ux * ux + uy * uy);
  if (qx * qx + qy * qy >= 400 && ulen > 0) {
    const int hx = (ux * 4096) / ulen, hy = (uy * 4096) / ulen;
    const int mx = -hy, my = hx;
    // each side you can see by the light on it over the light that comes back: a side that faces the
    // Sun as squarely as it faces you is as bright as the top, a side turned from the Sun is black
    int dn = cx - nx, dm = cy - ny;
    dn = dn < 0 ? -dn : dn;
    dm = dm < 0 ? -dm : dm;
    int d4 = dn > 300000 || dm > 300000 ? 32000 : isqrt((dn >> 4) * (dn >> 4) + (dm >> 4) * (dm >> 4));
    if (d4 > 32000) d4 = 32000;
    const int sinE = (d4 << 12) / isqrt(d4 * d4 + F_PX * F_PX * 256);
    for (int k = 0; k < 6; k++) {
      const int f = (bnx[k] * hx + bny[k] * hy) >> 12;  // toward the lean, Q12
      bq[k] = bnx[k] * qx + bny[k] * qy;
      if (f >= 0) {
        wl[k] = -1;
        continue;
      }
      const int mu = (-f * sinE) >> 12;
      int mu0 = (-(bnx[k] * dx + bny[k] * dy)) >> 12;
      mu0 = mu0 <= 0 ? 0 : (mu0 * sinI) >> 12;
      int l = mu0 == 0 ? 0 : (512 * mu0) / (mu0 + mu);
      if (l > 400) l = 400;
      l = (alb * l) >> 8;
      wl[k] = l > 255 ? 255 : l;
    }
    {
      for (int k = 0; k < 6; k++) {
        if (wl[k] < 0) continue;
        // this side: from its edge of the foot to the same edge of the top
        const int ka = (k + 5) % 6, kb = (k + 1) % 6;
        const int pa = mx * bvx[ka] + my * bvy[ka], pb = mx * bvx[k] + my * bvy[k];
        pnx[0] = bnx[k];
        pny[0] = bny[k];
        pd[0] = bd[k];
        pnx[1] = -bnx[k];
        pny[1] = -bny[k];
        pd[1] = -(bd[k] + bq[k]);
        pnx[2] = mx;
        pny[2] = my;
        pnx[3] = -mx;
        pny[3] = -my;
        // where it meets the next side the two overlap by half a LED, so no seam shows
        if (pa > pb) {
          pd[2] = pa + (wl[ka] >= 0 ? HALF : 0);
          pd[3] = -pb + (wl[kb] >= 0 ? HALF : 0);
        } else {
          pd[2] = pb + (wl[kb] >= 0 ? HALF : 0);
          pd[3] = -pa + (wl[ka] >= 0 ? HALF : 0);
        }
        int ex0 = bvx[ka] < bvx[k] ? bvx[ka] : bvx[k], ex1 = bvx[ka] < bvx[k] ? bvx[k] : bvx[ka];
        int ey0 = bvy[ka] < bvy[k] ? bvy[ka] : bvy[k], ey1 = bvy[ka] < bvy[k] ? bvy[k] : bvy[ka];
        if (qx < 0) ex0 += qx;
        else ex1 += qx;
        if (qy < 0) ey0 += qy;
        else ey1 += qy;
        poly(4, cx6, cy6, (cx6 + ex0 - 64) >> 6, (cx6 + ex1 + 64) >> 6, (cy6 + ey0 - 64) >> 6, (cy6 + ey1 + 64) >> 6, 1, wl[k], tint, alpha);
      }
    }
    for (int k = 0; k < 6; k++) {
      pnx[k] = bnx[k];
      pny[k] = bny[k];
      pd[k] = bd[k] + bq[k];
    }
    poly(6, cx6, cy6, (cx6 + minx + qx - 32) >> 6, (cx6 + maxx + qx + 32) >> 6, (cy6 + miny + qy - 32) >> 6, (cy6 + maxy + qy + 32) >> 6, 1, alb, tint, alpha);
  } else {
    for (int k = 0; k < 6; k++) {
      pnx[k] = bnx[k];
      pny[k] = bny[k];
      pd[k] = bd[k];
    }
    poly(6, cx6, cy6, (cx6 + minx - 32) >> 6, (cx6 + maxx + 32) >> 6, (cy6 + miny - 32) >> 6, (cy6 + maxy + 32) >> 6, 1, alb, tint, alpha);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !MEM) {
    PFCanvas::present();
    return;
  }
  // A frame draws the field afresh in one quarter of the panel, in turn, and leaves the rest as the
  // frames before drew it. While the probe touches and climbs the ground moves fast, and it is a half,
  // unless the stones lie thick. The first frame, and any frame after one that was not drawn, draws
  // it all.
  const bool both = fr - dr != 1 && fr != dr;
  dr = fr;
  if (both) {
    ya = 0;
    yb = H - 1;
  } else if (dens > 170 || ph < 3) {
    ya = (fr & 3) << 5;
    yb = ya + 31;
  } else {
    ya = (fr & 1) << 6;
    yb = ya + 63;
  }
  memset(V + ya * W, GROUND, (size_t)(yb + 1 - ya) * W);
  memset(T + ya * W, 0, (size_t)(yb + 1 - ya) * W);
  // the field under the part being drawn: its four corners turned back into the field
  int wx0 = 1 << 30, wx1 = -(1 << 30), wy0 = 1 << 30, wy1 = -(1 << 30);
  for (int i = 0; i < 4; i++) {
    const int ux = unPx((i & 1 ? W * 256 : 0) - nx, s), uy = unPx((i & 2 ? (yb + 1) * 256 : ya * 256) - ny, s);
    const int px = nwx + ((ux * rc + uy * rsn) >> 12), py = nwy + ((uy * rc - ux * rsn) >> 12);
    if (px < wx0) wx0 = px;
    if (px > wx1) wx1 = px;
    if (py < wy0) wy0 = py;
    if (py > wy1) wy1 = py;
  }
  // no stone stands higher than this, or the probe could not come down beside it
  const int cap = (((820 * rel) >> 8) * (s >> 4)) >> 8;
  // the stones, the smallest first, so a big one stands on the small ones round it
  for (int k = NO - 1; k >= K0; k--) {
    const int sh = 15 - k;
    if ((((32768 >> k) * (s >> 4)) >> 8) < 1113) continue;  // none of this size is four LEDs across yet
    const int ix0 = (wx0 >> sh) - 1, ix1 = (wx1 >> sh) + 1, iy0 = (wy0 >> sh) - 1, iy1 = (wy1 >> sh) + 1;
    for (int iy = iy0; iy <= iy1; iy++)
      for (int ix = ix0; ix <= ix1; ix++) {
        const int r = stoneR(ix, iy, k, dens);
        if (r == 0) continue;
        const int R = (r * (s >> 4)) >> 8;
        if (R < 512) continue;
        stoneAt(ix, iy, k);
        const int ex = Bx - nwx, ey = By - nwy;
        const int cx = nx + toPx((ex * rc - ey * rsn) >> 12, s);
        const int cy = ny + toPx((ex * rsn + ey * rc) >> 12, s);
        int Hp = (((R * Bhr) >> 8) * rel) >> 8;
        if (Hp > cap) Hp = cap;
        // not one that lies clear of the part being drawn
        const int ext = ((R * 22) >> 4) + (Hp << 1) + 256;
        if (cx + ext < 0 || cx - ext > W * 256 || cy + ext < ya * 256 || cy - ext > (yb + 1) * 256) continue;
        // a stone comes into sight faint, two LEDs in radius, and fills in as it grows
        drawStone(cx, cy, R, Hp, (Brot + ry) & 1023, Bsh, Balb, Btint, R >= 704 ? 256 : ((R - 512) * 4) / 3);
      }
  }
  if (tb >= 0) {
    // where it touched, the dust is turned over and dark
    const int tx = bx - nwx, ty = by - nwy;
    const int mx = (nx + toPx((tx * rc - ty * rsn) >> 12, s)) >> 2, my = (ny + toPx((tx * rsn + ty * rc) >> 12, s)) >> 2;
    const int grow = tb > 900 ? 256 : (tb * 256) / 900;
    for (int i = 0; i < 3; i++) disc(mx, my, ((((900 + i * 420) * grow) >> 8) * (s >> 4)) >> 10, 0, 0, 0, 64);
    // the chips: each one's shadow on the ground, then the chip, nearer the lens than the ground is
    const int A = 94371840 / s;  // how high the probe is, Q8 of the field's units
    for (int pass = 0; pass < 2; pass++)
      for (int i = 0; i < NC; i++) {
        const int tt = tb - cdl[i];
        if (tt <= 0) continue;
        const int h = (cvz[i] * tt) / 1000;
        if (h * 5 >= A * 4) continue;
        const int gx = bx - nwx + (cvx[i] * tt) / 1000, gy = by - nwy + (cvy[i] * tt) / 1000;
        const int rp = (crr[i] * (s >> 4)) >> 8;
        const int rot = (i * 97 + ((tt * (i & 1 ? 37 : -29)) >> 6) + ry) & 1023;
        if (pass == 0) {
          // its shadow lies up the field from under it, by its height
          const int fy_ = gy - ((tanI * h) >> 12);
          chip((nx + toPx((gx * rc - fy_ * rsn) >> 12, s)) >> 2, (ny + toPx((gx * rsn + fy_ * rc) >> 12, s)) >> 2, rp >> 2, i & 15, rot, 0, 0, 230 - (h * 200) / A);
        } else {
          const int mag = (A << 8) / (A - h);
          // it shows a brighter and a duller face in turn
          const int face = cal[i] + ((sin16((tt * (40 + (i & 7) * 9) + i * 9000) & 65535) * 28) >> 14);
          chip((nx + ((toPx((gx * rc - gy * rsn) >> 12, s) * mag) >> 8)) >> 2, (ny + ((toPx((gx * rsn + gy * rc) >> 12, s) * mag) >> 8)) >> 2, (rp * mag) >> 10, i & 15, rot, 1, face, 256);
        }
      }
  }
  // the probe's own shadow, at the point opposite the Sun
  {
    const int cr = cos16(CRAFT_YAW) >> 2, sr = sin16(CRAFT_YAW) >> 2;
    const int ax6 = ax >> 2, ay6 = ay >> 2;
    for (int i = 0; i < 24; i += 4) {
      const int ox = (CRAFT[i] * (s >> 4)) >> 10, oy = (CRAFT[i + 1] * (s >> 4)) >> 10;  // Q6 LEDs
      const int hx = (CRAFT[i + 2] * (s >> 4)) >> 10, hy = (CRAFT[i + 3] * (s >> 4)) >> 10;
      pnx[0] = cr;
      pny[0] = sr;
      pd[0] = (ox + hx) * 4096;
      pnx[1] = -cr;
      pny[1] = -sr;
      pd[1] = (hx - ox) * 4096;
      pnx[2] = -sr;
      pny[2] = cr;
      pd[2] = (oy + hy) * 4096;
      pnx[3] = sr;
      pny[3] = -cr;
      pd[3] = (hy - oy) * 4096;
      const int mx = ax6 + ((ox * cr - oy * sr) >> 12), my = ay6 + ((ox * sr + oy * cr) >> 12);
      const int ext = hx + hy + 64;
      poly(4, ax6, ay6, (mx - ext) >> 6, (mx + ext) >> 6, (my - ext) >> 6, (my + ext) >> 6, 0, 0, 0, 256);
    }
    for (int i = 0; i < 6; i += 3) {
      const int ox = (DISCS[i] * (s >> 4)) >> 10, oy = (DISCS[i + 1] * (s >> 4)) >> 10;
      disc(ax6 + ((ox * cr - oy * sr) >> 12), ay6 + ((ox * sr + oy * cr) >> 12), (DISCS[i + 2] * (s >> 4)) >> 10, 0, 0, 0, 256);
    }
  }

  // every LED its light by how far it is from the point opposite the Sun; the part that was not
  // drawn afresh is shown as it was
  const int ax2 = ax >> 7, ay2 = ay >> 7;
  for (int y = 0; y < H; y++) {
    int c = y * W;
    if (y < ya || y > yb) {
      for (int x = 0; x < W; x++, c++) {
        const uint8_t* p = LUT + IX[c] * 3;
        if ((p[0] | p[1] | p[2]) != 0) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
      }
      continue;
    }
    const int ddy = 2 * y + 1 - ay2;
    int ddx = 1 - ax2;
    int d2 = ddx * ddx + ddy * ddy;
    for (int x = 0; x < W; x++, c++) {
      int i = d2 < 4096 ? d2 >> 3 : 512 + ((d2 - 4096) >> 8);
      if (i > 1023) i = 1023;
      const int q = T[c] * 512 + ((V[c] * GN[i]) >> 8);
      IX[c] = (uint16_t)q;
      const uint8_t* p = LUT + q * 3;
      if ((p[0] | p[1] | p[2]) != 0) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
      d2 += 4 * ddx + 4;
      ddx += 2;
    }
  }
  PFCanvas::present();
}

}  // namespace OppositionSurge
