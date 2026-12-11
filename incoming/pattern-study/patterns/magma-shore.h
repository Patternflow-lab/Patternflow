// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Magma Shore
// Author:  patternflow-lab
// Lineage: the Spitzer 4.5 micron phase curve of 55 Cancri e (Demory and others, 2016): a day side near 2700 K, a night side near 1380 K and the hottest point 41 degrees east of the point under the star (from memory, not checked); the star's disc 32 degrees wide in that sky, from a ratio of orbit to star radius near 3.5, so the terminator is a band and not a line; crust plates on a lava lake, bright cracks and plates that founder, as filmed at Kilauea and Erta Ale; the rafts, the vents and the sizes are invented; original, pattern round 406
// Twin:    incoming/pattern-study/patterns/magma-shore.js (the JavaScript is the source of truth)
//
// The device's copy of Magma Shore, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// depth of the sphere, the arc cosine, the colour of heat, the heat of melt,
// plate and crack by the distance from the hot spot, daylight by the star's
// height, and a 64 by 64 tile of noise. The planet changes slowly, so a frame
// works out a quarter of the 72 plates and 64 rafts, turns into the view the
// ones that moved, and every fourth frame drops each site into the 4 by 4 LED
// bins its patch could touch. draw() works out one LED of every square of
// four and shows the other three as they last were: a fresh LED finds its
// point on the planet, its distance from the hot spot by one table, and the
// two nearest plates among the twenty at most its bin holds. No libm call
// runs after setup() and nothing is allocated. PFMem gives the 50.5 KB the
// bins, the tile, the arc cosine, the distance tables and the last frame take.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace MagmaShore {
const char* NAME = "Magma Shore";
const char* const KNOB_LABELS[4] = {"Orbit", "Sea", "Tide", "Rafts"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int DUH = 293;      // half an LED in Q14 of the radius: the planet is 28 LEDs in radius
constexpr int RPX8 = 224;     // that radius in eighths of an LED
constexpr int CXQ = 63;       // u = (2x - CXQ) * DUH
constexpr int CYQ = 133;      // v = (CYQ - 2y) * DUH: the middle of the disc at row 66.5
constexpr int NS = 72;        // crust plates fixed on the planet
constexpr int NR = 64;        // rafts on the sea
constexpr int RS10 = 368;     // a fixed plate's reach in Q10 radians
constexpr int LIFE = 76000;   // a raft's drift from the hot spot to the shore, ms
constexpr int W0SQ = 241592;  // where a raft is born, 0.12 of the way out, squared (Q24)
constexpr int NP = 8;         // vents
constexpr int NSITE = NS + NR;
constexpr int NALL = NSITE + NP;
constexpr int BW = 16;  // bins of 4 x 4 LEDs
constexpr int BH = 32;
constexpr int BCAP = 20;
constexpr int RLIM = 18187;  // r squared (Q14) the disc and its thin glow reach: a LED and a half past the limb
constexpr int RAFT = 195;    // a raft's reach over the shore's distance, Q10
constexpr int HOT = 7464;    // the hot spot, 41 degrees east of the point under the star
constexpr int LAT = 2913;    // you sit 16 degrees north of the equator
constexpr int ROLL = -2185;  // and the view is rolled 12 degrees

// knobs, opening where the Lab opens them
float orbitK = 0.0f;
float seaK = 2.0f;
float tideK = 0.0f;
float raftsK = 0.06f;

static int16_t SIN[1024];
static int16_t ZT[1026];
static int16_t SM[257];
static uint8_t RAMP[256 * 3];
static uint8_t VAP[256];
static int16_t NIGHTW[1024];
static int16_t THK[1024];
static int16_t SRT[65];
static uint8_t GLOW[64];
static uint8_t ZF[257];
static int16_t ZW[257];
static int16_t DAY[1025];
static int16_t HZ[257];
static uint8_t EVE[160], EVS[160], EVH[160];
static uint8_t PG[64];
static uint8_t ROWLO[FRAME_H], ROWHI[FRAME_H];
// each bin of 4 x 4 LEDs: the point of the sphere under its middle, and the widest angle from it to any of its LEDs
static int16_t BU[BW * BH], BV[BW * BH], BZ[BW * BH], BD[BW * BH];
static int HX = 0, HY = 0;
static bool tabled = false;

// one block from PFMem, cut into these
static uint8_t* MEM = nullptr;
static int16_t* ACS = nullptr;   // 2050
static uint8_t* MOT = nullptr;   // 4096
static uint8_t* SEAB = nullptr;  // 1024 each
static uint8_t* PLB = nullptr;
static uint8_t* EDB = nullptr;
static uint8_t* SWB = nullptr;
static uint8_t* tpl = nullptr;  // 1024 each, rebuilt every frame
static uint8_t* ted = nullptr;
static uint8_t* tsw = nullptr;
static uint8_t* tnw = nullptr;
static uint8_t tgr[1024];
static uint8_t* bins = nullptr;  // BW * BH * BCAP
static uint8_t* bcnt = nullptr;  // BW * BH
static uint8_t* last = nullptr;  // what every LED last showed, W * H * 3
constexpr size_t MEM_BYTES = 2050 * 2 + 4096 + 1024 * 8 + (size_t)BW * BH * BCAP + (size_t)BW * BH + (size_t)FRAME_W * FRAME_H * 3;

// sites: the planet's own frame, then the view's, then what the frame needs of each
static int16_t spx[NALL], spy[NALL], spz[NALL];
static int16_t vx[NALL], vy[NALL], vz[NALL];
static int16_t ssize[NSITE];
static int16_t sph[NS];
static int16_t sth[NS];
static int tp = 0;
static int32_t sinv[NSITE];
static int16_t ddm[NSITE], rpx[NSITE];
static uint8_t hb[NSITE], eb[NSITE], sxa[NSITE], tb[NSITE];
static uint8_t son[NALL], dirty[NALL], vis[NALL];
static int16_t sta[NALL];
static uint8_t bb0[NALL], bb1[NALL], bb2[NALL], bb3[NALL];
static int32_t ev[NS];
static int32_t rphi[NR], rage[NR];
static int16_t rjit[NR], rjw[NR];
static int32_t acc[4];
static int32_t pt[NP], pdur[NP], pnext[NP];
static int16_t pint[NP];
static int evnext = 0;
static bool built = false;
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static int fr = 0;   // frames updated
static int dr = -8;  // the last frame drawn
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int llam = 0, lk2 = 0, lk3 = 0, lk4 = 0;
static int Xx = 0, Xy = 0, Xz = 0, Yx = 0, Yy = 0, Yz = 0, Ox = 0, Oy = 0, Oz = 0;
static int invRs = 0, rs10 = 0, w1 = 0, w2 = 0, ma = 0, mf = 0, mb = 0, mg = 0;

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
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// the sine of an angle in 1/65536 of a turn, interpolated
static int sin16(int a) {
  const int i = (a >> 6) & 1023;
  const int f = a & 63;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
static int cos16(int a) { return sin16(a + 16384); }

// the depth of the sphere under a point of the disc by its r squared (Q14)
static int zOf(int rr) {
  const int zi = rr >> 4;
  return ZT[zi] + (((ZT[zi + 1] - ZT[zi]) * (rr & 15)) >> 4);
}

static int knot(const int* arr, int len, int v) {
  int k = 0;
  while (k + 2 < len && arr[k + 2] <= v) k += 2;
  if (k + 2 >= len) return arr[k + 1];
  const int v0 = arr[k];
  const int v1 = arr[k + 2];
  return arr[k + 1] + ((arr[k + 3] - arr[k + 1]) * (v - v0)) / (v1 - v0);
}

// The colour of heat: what a surface at that heat gives off, black through deep red and orange to a
// pale yellow. Dark steps are pure red, since a dark orange reads brown on the panel.
static const int RK[] = {0, 0, 24, 12, 48, 40, 76, 84, 104, 140, 132, 196, 160, 236, 190, 252, 255, 255};
static const int GK[] = {0, 0, 76, 0, 104, 8, 132, 30, 160, 66, 190, 112, 222, 164, 240, 204, 255, 236};
static const int BK[] = {0, 0, 132, 0, 160, 2, 190, 10, 222, 36, 240, 84, 255, 168};
// the heat of the vapour's glow at the limb by the distance from the hot spot, to the shore
static const int VAPK[] = {0, 190, 128, 176, 205, 130, 256, 0};
// By the distance from the hot spot over the shore's (Q8, 256 at the shore), to four times it:
// the heat of open melt, of a plate's skin, and of the melt in a crack.
static const int SEAK[] = {0, 255, 40, 246, 128, 222, 215, 200, 245, 150, 266, 58, 300, 0, 1023, 0};
static const int PLK[] = {0, 110, 64, 96, 128, 74, 205, 52, 256, 38, 300, 0, 1023, 0};
static const int ZFK[] = {0, 192, 35, 192, 51, 173, 77, 146, 102, 121, 128, 98, 154, 77, 179, 57, 205, 37, 230, 18, 256, 0};
static const int EDK[] = {0, 252, 40, 244, 128, 220, 256, 192, 284, 164, 333, 122, 435, 90, 640, 70, 1023, 62};
// Half the width of the melt between two plates, in eighths of an LED, by the same distance: near the
// hot spot wider than any plate, so there is no crust; thin at the shore; a hairline past it.
static const int SWK[] = {0, 240, 38, 240, 56, 60, 72, 16, 96, 6, 128, 3, 192, 1, 256, 0, 1023, 0};

#define MS_LEN(a) ((int)(sizeof(a) / sizeof((a)[0])))

static void buildTables() {
  if (tabled) return;
  // sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  // z of the unit sphere by r squared (Q14) over 16, Q14
  for (int i = 0; i <= 1024; i++) ZT[i] = (int16_t)isqrt((16384 - 16 * i) * 16384);
  ZT[1025] = 0;
  // the angle from an axis by its cosine (Q14, shifted up) over 16; half a turn is 16384
  for (int i = 0; i <= 2048; i++) {
    const int c = i * 16 - 16384;
    int lo = 0;
    int hi = 32768;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (cos16(m) >= c) lo = m;
      else hi = m;
    }
    ACS[i] = (int16_t)(lo >> 1);
  }
  ACS[2049] = ACS[2048];
  // smoothstep over 256
  for (int i = 0; i <= 256; i++) SM[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i < 256; i++) {
    RAMP[i * 3] = (uint8_t)knot(RK, MS_LEN(RK), i);
    RAMP[i * 3 + 1] = (uint8_t)knot(GK, MS_LEN(GK), i);
    RAMP[i * 3 + 2] = (uint8_t)knot(BK, MS_LEN(BK), i);
    VAP[i] = (uint8_t)knot(VAPK, MS_LEN(VAPK), i);
  }
  for (int i = 0; i < 1024; i++) {
    SEAB[i] = (uint8_t)knot(SEAK, MS_LEN(SEAK), i);
    PLB[i] = (uint8_t)knot(PLK, MS_LEN(PLK), i);
    EDB[i] = (uint8_t)knot(EDK, MS_LEN(EDK), i);
    SWB[i] = (uint8_t)knot(SWK, MS_LEN(SWK), i);
    // how far past the shore, 0 at it and 256 from 1.15 shore radii on
    NIGHTW[i] = (int16_t)(i <= 256 ? 0 : i >= 294 ? 256 : SM[((i - 256) * 256) / 38]);
    // how thick the crust is by the distance from the hot spot (a little thinner on the sea)
    THK[i] = (int16_t)(i <= 205 ? 208 : i >= 282 ? 256 : 208 + ((48 * SM[((i - 205) * 256) / 77]) >> 8));
  }
  // Past a quarter turn from the hot spot the drifting rafts crowd together, since the sphere narrows:
  // a raft's reach shrinks by the square root of sin(rho)/rho, by rho (16384 half a turn) over 256, Q8
  for (int i = 0; i <= 64; i++) {
    if (i == 0) {
      SRT[i] = 256;
      continue;
    }
    const int v = (sin16(i * 512) * 64) / (i * 201);
    const int q = isqrt(v * 256);
    SRT[i] = (int16_t)(v <= 0 ? 0 : q < 96 ? 96 : q);
  }
  // the glow of a crack by the distance from its edge in eighths of an LED: full at the edge, gone a LED in
  for (int i = 0; i < 64; i++) GLOW[i] = (uint8_t)(i <= 1 ? 255 : i >= 8 ? 0 : 255 - ((SM[((i - 1) * 256) / 7] * 255) >> 8));
  // A crack lies in a groove in the crust, so the more the ground leans away from you the less of its
  // floor you see: about z to the power 0.7, and never less than a quarter. How much is lost by z (Q14) over 64
  for (int i = 0; i <= 256; i++) ZF[i] = (uint8_t)knot(ZFK, 22, i);
  // Toward the limb the ground is seen side on, and a crack that runs along the limb is narrower than a
  // LED there. Its glow is spread over the ground the LED covers: the distance into the plate counts
  // for less by z (Q14) over 64, all of it from z = 0.5 on and a quarter of it at the limb, Q8
  for (int i = 0; i <= 256; i++) ZW[i] = (int16_t)(i >= 128 ? 256 : 64 + ((192 * i) >> 7));
  // Daylight by the cosine of the star's height (Q14, shifted up) over 32. The star is 32 degrees wide
  // from here, so it sets over a band: none below -0.28, all of it above 0.28.
  for (int i = 0; i <= 1024; i++) {
    const int c = i * 32 - 16384;
    const int part = c <= -4587 ? 0 : c >= 4587 ? 256 : SM[((c + 4587) * 256) / 9174];
    const int mu = c < 0 ? 0 : c;
    DAY[i] = (int16_t)((part * (60 + ((196 * mu) >> 14))) >> 8);
  }
  // The star lights the rock vapour over the day side. A sight line near the limb runs through more of
  // it: by z (Q14) over 64, about 0.16 / (z + 0.16), Q8
  for (int i = 0; i <= 256; i++) HZ[i] = (int16_t)((41 * 256) / (i + 41));
  // a smooth tile of noise, 64 x 64, wrapping, cells of 8
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) {
      const int gx = x >> 3;
      const int gy = y >> 3;
      const int wx = SM[(x & 7) * 32];
      const int wy = SM[(y & 7) * 32];
      const int a = (int)(hashv(gx, gy, 77) & 255u);
      const int b = (int)(hashv((gx + 1) & 7, gy, 77) & 255u);
      const int c = (int)(hashv(gx, (gy + 1) & 7, 77) & 255u);
      const int d = (int)(hashv((gx + 1) & 7, (gy + 1) & 7, 77) & 255u);
      const int top = a + (((b - a) * wx) >> 8);
      const int bot = c + (((d - c) * wx) >> 8);
      MOT[y * 64 + x] = (uint8_t)(top + (((bot - top) * wy) >> 8));
    }
  // A founder on a fixed plate by its age over 256 ms. The cracks round it flare and the melt spreads in
  // from them for four seconds until the plate is under; then the new skin cools, fast at first. EVH is
  // how much of the melt's heat the skin still has, over 256.
  {
    int e = 0;
    int h = 255 << 8;
    for (int i = 0; i < 160; i++) {
      if (i < 6) e += 8;
      else e -= (e * 6) >> 8;
      EVE[i] = (uint8_t)e;
      EVS[i] = (uint8_t)(i <= 16 ? i * 4 : 0);
      if (i < 16) EVH[i] = 0;
      else {
        EVH[i] = (uint8_t)(h >> 8);
        h -= (h * 9) >> 8;
      }
    }
  }
  // a vent's light round it by the squared chord: a core a LED and a half wide, a halo to three and a half
  for (int i = 0; i < 64; i++) PG[i] = (uint8_t)(i < 3 ? 255 : (255 * 9) / (i * i));
  HX = cos16(HOT);
  HY = sin16(HOT);
  // the LEDs of each row the disc and its glow reach; lo is past hi on a row they miss
  for (int y = 0; y < H; y++) {
    const int v = (CYQ - 2 * y) * DUH;
    const int lim = RLIM * 16384 - v * v;
    ROWLO[y] = 1;
    ROWHI[y] = 0;
    if (lim <= 0) continue;
    const int m = isqrt(lim) / DUH;
    const int lo = (64 - m) >> 1;
    const int hi = (63 + m) >> 1;
    ROWLO[y] = (uint8_t)(lo < 0 ? 0 : lo);
    ROWHI[y] = (uint8_t)(hi > W - 1 ? W - 1 : hi);
  }
  // Each bin: the point of the sphere under its middle, and the widest angle (Q10 radians) from that
  // point to the point under any of its LEDs, -1 where none of them is on the disc. A plate goes into
  // a bin only if it could reach that far.
  for (int by = 0; by < BH; by++)
    for (int bx = 0; bx < BW; bx++) {
      const int b = by * BW + bx;
      int uc = (8 * bx + 3 - CXQ) * DUH;
      int vc = (CYQ - 8 * by - 3) * DUH;
      int rr = (uc * uc + vc * vc) >> 14;
      if (rr > 16000) {
        // off the disc or on its rim: pull the point in to just inside the limb
        const int len = isqrt(uc * uc + vc * vc);
        uc = (uc * 16200) / len;
        vc = (vc * 16200) / len;
        rr = (uc * uc + vc * vc) >> 14;
      }
      const int zc = zOf(rr);
      int dmax = -1;
      for (int y = by * 4; y < by * 4 + 4; y++)
        for (int x = bx * 4; x < bx * 4 + 4; x++) {
          const int u = (2 * x - CXQ) * DUH;
          const int v = (CYQ - 2 * y) * DUH;
          const int r2 = (u * u + v * v) >> 14;
          if (r2 >= 16384) continue;
          const int dd = 16384 - ((u * uc + v * vc + zOf(r2) * zc) >> 14);
          int d = isqrt((dd < 0 ? 0 : dd) << 7);
          d += (d >> 5) + 3;
          if (d > dmax) dmax = d;
        }
      BU[b] = (int16_t)uc;
      BV[b] = (int16_t)vc;
      BZ[b] = (int16_t)zc;
      BD[b] = (int16_t)dmax;
    }
  tabled = true;
}

// how far out a point of the planet is over the shore's distance (Q8), with the shore's slow lobes
static int seaOf(int x, int y, int z) {
  const int ch = (x * HX + y * HY) >> 14;
  const int j = ch + 16384;
  const int i = j < 0 ? 0 : j > 32767 ? 2047 : j >> 4;
  const int rho = ACS[i] + (((ACS[i + 1] - ACS[i]) * (j & 15)) >> 4);
  int wq = (rho * invRs) >> 14;
  wq += ((SIN[(((y * 5) >> 6) + w1) & 1023] + SIN[(((z * 7) >> 6) + w2) & 1023]) * 13) >> 15;
  return wq < 0 ? 0 : wq > 1023 ? 1023 : wq;
}

// Where a site stands in the view, and the bins of the panel its patch can reach. A plate's round
// patch is an ellipse on the screen, narrow toward the limb, so its box is the reach times the root
// of one less the square of that coordinate.
static void place(int i) {
  const int x = spx[i], y = spy[i], z = spz[i];
  const int ax0 = (x * Xx + y * Xy + z * Xz) >> 14;
  const int ay0 = (x * Yx + y * Yy + z * Yz) >> 14;
  const int az0 = (x * Ox + y * Oy + z * Oz) >> 14;
  vx[i] = (int16_t)ax0;
  vy[i] = (int16_t)ay0;
  vz[i] = (int16_t)az0;
  vis[i] = 0;
  if (!son[i]) return;
  const int reach8 = i < NSITE ? ((rpx[i] * 19) >> 4) + 4 : 40;
  if (az0 < -(reach8 * 74 + 400)) return;
  // the patch's middle on the screen sits inside the site's own point by the cosine of the reach
  const int ca = 16384 - ((reach8 * reach8 * 168) >> 10);
  const int ax = (ax0 * ca) >> 14, ay = (ay0 * ca) >> 14;
  int jx = (ax0 * ax0) >> 18, jy = (ay0 * ay0) >> 18;
  if (jx > 1024) jx = 1024;
  if (jy > 1024) jy = 1024;
  const int rx8 = ((reach8 * ZT[jx]) >> 14) + 8;
  const int ry8 = ((reach8 * ZT[jy]) >> 14) + 8;
  const int cx8 = CXQ * 4 + (ax * 4) / DUH;
  const int cy8 = CYQ * 4 - (ay * 4) / DUH;
  int bx0 = (cx8 - rx8) >> 5, bx1 = (cx8 + rx8) >> 5, by0 = (cy8 - ry8) >> 5, by1 = (cy8 + ry8) >> 5;
  // a patch that holds the limb's own point on an axis runs out to the limb there
  if (ax0 >= ca) bx1 = BW - 1;
  if (ax0 <= -ca) bx0 = 0;
  if (ay0 >= ca) by0 = 0;
  if (ay0 <= -ca) by1 = BH - 1;
  if (bx1 < 0 || by1 < 0 || bx0 >= BW || by0 >= BH) return;
  bb0[i] = (uint8_t)(bx0 < 0 ? 0 : bx0);
  bb1[i] = (uint8_t)(bx1 >= BW ? BW - 1 : bx1);
  bb2[i] = (uint8_t)(by0 < 0 ? 0 : by0);
  bb3[i] = (uint8_t)(by1 >= BH ? BH - 1 : by1);
  vis[i] = 1;
}

void setup() {
  if (!MEM) MEM = (uint8_t*)PFMem::alloc(MEM_BYTES);
  if (!MEM) return;
  ACS = (int16_t*)MEM;
  MOT = MEM + 2050 * 2;
  SEAB = MOT + 4096;
  PLB = SEAB + 1024;
  EDB = PLB + 1024;
  SWB = EDB + 1024;
  tpl = SWB + 1024;
  ted = tpl + 1024;
  tsw = ted + 1024;
  tnw = tsw + 1024;
  bins = tnw + 1024;
  bcnt = bins + BW * BH * BCAP;
  last = bcnt + BW * BH;
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  // the fixed plates: a spiral round the planet's axis, each pushed off its place a little
  for (int k = 0; k < NS; k++) {
    const int zq = 16384 - ((2 * k + 1) * 16384) / NS;
    const int rxy = isqrt(268435456 - zq * zq);
    const int ang = (k * 40503 + (int)(rnd() & 2047u)) & 65535;
    int x = ((rxy * cos16(ang)) >> 14) + (int)(rnd() & 4095u) - 2048;
    int y = ((rxy * sin16(ang)) >> 14) + (int)(rnd() & 4095u) - 2048;
    int z = zq + (int)(rnd() & 4095u) - 2048;
    const int len = isqrt(x * x + y * y + z * z);
    x = (x * 16384) / len;
    y = (y * 16384) / len;
    z = (z * 16384) / len;
    spx[k] = (int16_t)x;
    spy[k] = (int16_t)y;
    spz[k] = (int16_t)z;
    ssize[k] = (int16_t)(218 + (int)(rnd() & 63u));
    sph[k] = (int16_t)(rnd() & 1023u);
    sth[k] = (int16_t)(124 + (int)(rnd() & 255u));
    ev[k] = -1;
  }
  // rafts, each somewhere along its life already
  for (int j = 0; j < NR; j++) {
    rphi[j] = (j * 40503) & 65535;
    rjit[j] = (int16_t)((int)(rnd() & 8191u) - 4096);
    rjw[j] = (int16_t)((int)(rnd() & 511u) - 256);
    rage[j] = (j * LIFE) / NR;
    ssize[NS + j] = (int16_t)(196 + (int)(rnd() & 127u));
  }
  // vents, anywhere on the planet; only those on crust show
  for (int p = 0; p < NP; p++) {
    const int x = (int)(rnd() & 32767u) - 16384;
    const int y = (int)(rnd() & 32767u) - 16384;
    const int z = (int)(rnd() & 32767u) - 16384;
    const int len = isqrt(x * x + y * y + z * z) + 1;
    spx[NSITE + p] = (int16_t)((x * 16384) / len);
    spy[NSITE + p] = (int16_t)((y * 16384) / len);
    spz[NSITE + p] = (int16_t)((z * 16384) / len);
    pt[p] = -1;
    sta[NSITE + p] = 135;
    pnext[p] = 2000 + (int)(rnd() % 30000u);
    pdur[p] = 6000;
    pint[p] = 0;
  }
  evnext = 6000 + (int)(rnd() % 9000u);
  tms = rnd() & 0xfffffu;
  tr = 0u;
  tp = 0;
  first = true;
  fr = 0;
  dr = -8;
  k1s = k2s = k3s = k4s = 0;
  llam = lk2 = lk3 = lk4 = 0;
  for (int i = 0; i < NSITE; i++) {
    sinv[i] = 0;
    ddm[i] = 0;
    rpx[i] = 0;
    hb[i] = eb[i] = sxa[i] = tb[i] = 0;
  }
  for (int i = 0; i < NALL; i++) son[i] = dirty[i] = vis[i] = 0;
  for (int i = 0; i < 4; i++) acc[i] = 0;
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &orbitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &seaK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tideK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &raftsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !MEM) return;
  const float k1 = orbitK < -1.0f ? -1.0f : orbitK > 1.0f ? 1.0f : orbitK;
  const float k2 = seaK < 0.0f ? 0.0f : seaK > 4.0f ? 4.0f : seaK;
  const float k3 = tideK < -1.0f ? -1.0f : tideK > 1.0f ? 1.0f : tideK;
  const float k4 = raftsK < -1.0f ? -1.0f : raftsK > 1.0f ? 1.0f : raftsK;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 1024.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  // The planet changes slowly, so a frame works out a quarter of the plates and rafts and the next
  // frame the next quarter. The first frame works out all of them.
  const bool full = first;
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
  fr = (fr + 1) & 0xffffff;
  const int ph = fr & 3;

  // where you are: 30 degrees east of the point under the star, to 120 past the evening edge, to 180
  const int lam = 21845 + ((k1s * (k1s < 0 ? 16384 : 10923)) >> 12);
  const bool moved = full || lam != llam || k2s != lk2;
  llam = lam;
  lk2 = k2s;
  const int cl = cos16(lam), sl = sin16(lam), cb = cos16(LAT), sb = sin16(LAT), cg = cos16(ROLL & 65535), sg = sin16(ROLL & 65535);
  Ox = (cb * cl) >> 14;
  Oy = (cb * sl) >> 14;
  Oz = sb;
  const int x0x = (sb * cl) >> 14, x0y = (sb * sl) >> 14, x0z = -cb;
  Xx = (x0x * cg - sl * sg) >> 14;
  Xy = (x0y * cg + cl * sg) >> 14;
  Xz = (x0z * cg) >> 14;
  Yx = (-x0x * sg - sl * cg) >> 14;
  Yy = (-x0y * sg + cl * cg) >> 14;
  Yz = (-x0z * sg) >> 14;

  // the sea: its shore 30 degrees from the hot spot, to 90 where it opens, to 150
  const int rhoS = 2731 + ((k2s * 2731) >> 10);
  invRs = (256 * 16384) / rhoS;
  rs10 = (rhoS * 201) >> 10;
  // the shore's lobes and the melt's mottle drift, each on a rate of its own
  w1 = (int)((t * 2731u) >> 16) & 1023;
  w2 = (1023 - ((int)((t * 1913u) >> 16) & 1023)) & 1023;
  const int m1 = (int)((t * 107u) >> 8);  // texels in Q8: one texel in 610 ms
  const int m2 = (int)((t * 73u) >> 8);
  ma = m1 >> 8;
  mf = m1 & 255;
  mb = m2 >> 8;
  mg = m2 & 255;

  if (full || k3s != lk3 || k4s != lk4) {
    lk3 = k3s;
    lk4 = k4s;
    // the tide: how hot the cracks and plates past the shore are, and how far the cracks stand open
    const int tg = k3s < 0 ? ((4096 + k3s) * 256) >> 12 : 256;  // cracks, Q8
    const int tu = k3s > 0 ? k3s >> 4 : 0;  // how far the cracks' melt has risen toward the sea's own heat, Q8
    tp = k3s > 0 ? (k3s * 165) >> 12 : 0;   // plates
    const int tw = k3s > 0 ? (k3s * 18) >> 12 : 0;  // eighths of an LED
    // rafts: how wide the melt between plates stands. Below 0 it widens by the square of the turn, so
    // halfway down the rafts are small and far apart and at -1 none stands anywhere on the sea. Above 0
    // the seams thin and the crust closes in on the hot spot, to half as far out at 1.
    const int a2 = k4s < 0 ? (k4s * k4s) >> 12 : 0;
    const int sg4 = k4s < 0 ? 256 + ((a2 * 1400) >> 12) : 256 - ((k4s * 236) >> 12);
    const int op = (a2 * 48) >> 12;
    const int fi = k4s > 0 ? 256 + (k4s >> 4) : 256;
    for (int i = 0; i < 1024; i++) {
      const int nw = NIGHTW[i];
      const int ii = (i * fi) >> 8;
      const int sw = ((SWB[ii > 1023 ? 1023 : ii] * sg4) >> 8) + ((tw * nw) >> 8) + ((op * (256 - nw)) >> 8);
      tsw[i] = (uint8_t)(sw > 255 ? 255 : sw);
      tpl[i] = PLB[i];
      tnw[i] = (uint8_t)(nw > 255 ? 255 : nw);
      // melt that stands three LEDs wide or more has no groove to hide in
      const int gr = sw >= 24 ? 0 : (THK[i] * (24 - sw)) / 24;
      tgr[i] = (uint8_t)(gr > 255 ? 255 : gr);
      int e = EDB[i];
      e += ((((e * tg) >> 8) - e) * nw) >> 8;
      if (e < 200) e += ((((200 - e) * tu) >> 8) * nw) >> 8;
      ted[i] = (uint8_t)(e > 232 ? 232 : e);
    }
  }

  // the fixed plates: gone where the sea is, whole from the shore on; their cracks breathe with the tide
  const int pa = k3s < 0 ? ((4096 + k3s) * 26) >> 12 : 26 + ((k3s * 22) >> 12);
  // the night side is near 1380 K, so its crust glows a dull red of its own unless the tide is still
  const int tf = k3s < 0 ? ((4096 + k3s) * 256) >> 12 : 256;
  for (int k = 0; k < NS; k++) {
    if (!full && (k & 3) != ph && ev[k] < 0) continue;
    const int wq = seaOf(spx[k], spy[k], spz[k]);
    const int pres = wq <= 212 ? 0 : wq >= 262 ? 256 : SM[((wq - 212) * 256) / 50];
    int e = 0;
    int h = 0;
    int sx = 0;
    if (ev[k] >= 0) {
      ev[k] += ms;
      const int i = ev[k] >> 8;
      if (i >= 159 || pres == 0) ev[k] = -1;
      else {
        e = EVE[i];
        if (i >= 16) h = EVH[i];
        else sx = EVS[i] + (((EVS[i + 1] - EVS[i]) * (ev[k] & 255)) >> 8);
      }
    }
    // each plate's cracks breathe at a rate of their own, and the tide warms each plate by its own share
    const int tph = (int)((t * (uint32_t)(3600 + sph[k] * 4)) >> 16);
    eb[k] = (uint8_t)(e + (((SIN[(sph[k] + tph) & 1023] + 16384) * pa) >> 15));
    // no plate past the shore is hotter than the melt at the shore
    const int tbk = (((30 + (sth[k] >> 4)) * tf) >> 8) + ((tp * sth[k]) >> 8);
    tb[k] = (uint8_t)(tbk > 212 ? 212 : tbk);
    // the new skin of a plate that went under starts as hot as the melt that covered it
    if (h > 0) {
      const int hm = ted[wq] + 40 - tpl[wq] - ((tb[k] * tnw[wq]) >> 8);
      h = hm <= 0 ? 0 : (hm * h) >> 8;
    }
    hb[k] = (uint8_t)h;
    sxa[k] = (uint8_t)sx;
    son[k] = 0;
    dirty[k] = 1;
    if (pres > 0) {
      const int r10 = (((RS10 * ssize[k]) >> 8) * pres) >> 8;
      if (r10 >= 24) {
        son[k] = 1;
        sta[k] = (int16_t)(((r10 * 1210) >> 10) + 8);
        sinv[k] = 2147483647 / (r10 * r10);
        ddm[k] = (int16_t)(((1400 * r10 * r10) >> 17) + 1);
        rpx[k] = (int16_t)((r10 * RPX8) >> 10);
      }
    }
  }

  // rafts: born at the hot spot, drifting out along their bearing, growing, going under at the shore.
  // The melt spreads from a source, so a raft's distance squared grows evenly with its age.
  const int swirl = ((SIN[(int)((t * 1637u) >> 16) & 1023] * 3600) >> 14) + ((SIN[(int)((t * 1002u) >> 16) & 1023] * 2600) >> 14);
  // a small sea holds fewer rafts, each as wide as it would be on a sea a quarter turn across
  int nact = (((rs10 * rs10) >> 8) * NR * 16) / 10100;  // rafts on, in sixteenths
  if (nact > NR * 16) nact = NR * 16;
  if (nact < 12 * 16) nact = 12 * 16;
  const int grow = isqrt((NR * 16 * 65536) / nact);  // Q8
  for (int q = 0; q < 4; q++) acc[q] += ms;
  for (int j = 0; j < NR; j++) {
    if (!full && (j & 3) != ph) continue;
    const int s = NS + j;
    rage[j] += acc[j & 3];
    if (rage[j] >= LIFE) {
      rage[j] -= LIFE;
      rjit[j] = (int16_t)((int)(rnd() & 8191u) - 4096);
      rjw[j] = (int16_t)((int)(rnd() & 511u) - 256);
      ssize[s] = (int16_t)(196 + (int)(rnd() & 127u));
    }
    const int age = rage[j];
    int f = (age * 4096) / LIFE + rjw[j];
    if (f < 0) f = 0;
    const int wj = isqrt(W0SQ + (((16777216 - W0SQ) >> 12) * f));  // Q12
    const int rhoj = (wj * rhoS) >> 12;
    int r10 = (((((RAFT * rs10) >> 10) * ssize[s]) >> 8) * SRT[rhoj >> 8]) >> 8;
    r10 = (r10 * grow) >> 8;
    const int frc = nact - ((j * 77) % NR) * 16;
    if (frc < 16) r10 = frc <= 0 ? 0 : (r10 * frc) >> 4;
    // the last three and a half seconds it goes under: its rim flares and it shrinks away
    const int left = LIFE - age;
    int e = 0;
    if (left < 3500) {
      const int g = (left * 256) / 3500;
      r10 = (r10 * SM[g]) >> 8;
      e = 255 - g;
    }
    eb[s] = (uint8_t)(e >> 2);
    hb[s] = 0;
    sxa[s] = (uint8_t)(e >> 3);
    son[s] = 0;
    dirty[s] = 1;
    if (r10 >= 24) {
      const int rho16 = (rhoj * 2) & 65535;
      const int c = cos16(rho16), sn = sin16(rho16);
      const int phi = (rphi[j] + (rjit[j] * 600) / wj + swirl) & 65535;
      const int ca = (sn * cos16(phi)) >> 14, cbz = (sn * sin16(phi)) >> 14;
      spx[s] = (int16_t)((c * HX - ca * HY) >> 14);
      spy[s] = (int16_t)((c * HY + ca * HX) >> 14);
      spz[s] = (int16_t)cbz;
      son[s] = 1;
      sta[s] = (int16_t)(((r10 * 1210) >> 10) + 8);
      sinv[s] = 2147483647 / (r10 * r10);
      ddm[s] = (int16_t)(((1400 * r10 * r10) >> 17) + 1);
      rpx[s] = (int16_t)((r10 * RPX8) >> 10);
    }
  }
  if (full) acc[0] = acc[1] = acc[2] = acc[3] = 0;
  else acc[ph] = 0;

  // the view of every site that moved, or of all of them when you did
  for (int i = 0; i < NSITE; i++) {
    if (moved || dirty[i]) {
      dirty[i] = 0;
      place(i);
    }
  }

  // a plate founders: its cracks flare and melt floods it
  evnext -= ms;
  if (evnext <= 0) {
    const int gap = k3s < 0 ? 16000 + ((-k3s * 40000) >> 12) : 16000 - ((k3s * 11000) >> 12);
    evnext = gap + (int)(rnd() % (uint32_t)gap);
    if (k3s > -3900) {
      for (int tries = 0; tries < 8; tries++) {
        const int k = (int)(rnd() % (uint32_t)NS);
        if (son[k] && rpx[k] > 46 && vz[k] > 6500 && ev[k] < 0) {
          ev[k] = 0;
          break;
        }
      }
    }
  }
  // vents: asleep, then a rise, a burn and a long cooling
  for (int p = 0; p < NP; p++) {
    const int s = NSITE + p;
    son[s] = 0;
    pint[p] = 0;
    if (pt[p] < 0) {
      pnext[p] -= ms;
      if (pnext[p] <= 0) {
        const int gap = k3s < 0 ? 40000 + ((-k3s * 90000) >> 12) : 40000 - ((k3s * 30000) >> 12);
        pnext[p] = (gap >> 1) + (int)(rnd() % (uint32_t)gap);
        pdur[p] = 4000 + (int)(rnd() % 7000u);
        if (k3s > -3900) pt[p] = 0;
      }
    } else {
      pt[p] += ms;
      const int tt = pt[p];
      int v;
      if (tt < 1200) v = (tt * 255) / 1200;
      else if (tt < 1200 + pdur[p]) v = 225 + ((SIN[(tt >> 2) & 1023] * 30) >> 14);
      else {
        const int d = tt - 1200 - pdur[p];
        v = d >= 14000 ? 0 : (255 * (14000 - d)) / 14000;
        v = (v * v) >> 8;
        if (d >= 14000) pt[p] = -1;
      }
      const int wq = seaOf(spx[s], spy[s], spz[s]);
      if (wq > 268 && v > 0) {
        son[s] = 1;
        pint[p] = (int16_t)v;
      }
    }
    place(s);
  }

  // The bins each site can reach, made anew every fourth frame, and every frame while you turn Orbit
  // or Sea. A site goes into the bins of its box whose LEDs it could touch: the angle from the bin's
  // own point to the site is no more than the site's reach and the bin's spread together.
  if (moved || ph == 0) {
    for (int i = 0; i < BW * BH; i++) bcnt[i] = 0;
    for (int i = 0; i < NALL; i++) {
      if (!vis[i]) continue;
      const int bx0 = bb0[i], bx1 = bb1[i], by1 = bb3[i];
      const int sx = vx[i], sy = vy[i], sz = vz[i], ta = sta[i];
      for (int by = bb2[i]; by <= by1; by++)
        for (int bx = bx0; bx <= bx1; bx++) {
          const int b = by * BW + bx;
          const int bd = BD[b];
          if (bd < 0) continue;
          const int dd = 16384 - ((BU[b] * sx + BV[b] * sy + BZ[b] * sz) >> 14);
          const int reach = ta + bd;
          if (dd * 128 > reach * reach) continue;
          const int n = bcnt[b];
          if (n < BCAP) {
            bins[b * BCAP + n] = (uint8_t)i;
            bcnt[b] = (uint8_t)(n + 1);
          }
        }
    }
  }
}

// the colour of one LED, red, green and blue packed into one number; 0 where the panel stays dark
static int shade(int x, int y) {
  const int u = (2 * x - CXQ) * DUH;
  const int v = (CYQ - 2 * y) * DUH;
  const int rr = (u * u + v * v) >> 14;
  if (rr >= 16384) {
    // past the limb: rock vapour over the sea glows a LED and a half out, hotter over hotter melt,
    // and on the day side it is lit by the star
    if (rr >= RLIM) return 0;
    const int lx = (u * Xx + v * Yx) >> 14, ly = (u * Xy + v * Yy) >> 14;
    const int lch = (lx * HX + ly * HY) >> 14;
    const int lj = lch + 16384;
    const int li = lj < 0 ? 0 : lj > 32767 ? 2047 : lj >> 4;
    int lw = (ACS[li] * invRs) >> 14;
    if (lw > 255) lw = 255;
    const int fall = ((RLIM - rr) * 256) / (RLIM - 16384);
    const int vh = (((VAP[lw] * fall) >> 8) * fall) >> 8;
    const int ld = (lx + 16384) >> 5;
    const int lday = (DAY[ld < 0 ? 0 : ld > 1024 ? 1024 : ld] * fall) >> 8;
    if (vh < 20 && lday < 24) return 0;
    const int kk = (lday * 150) >> 8;
    const int lr = RAMP[vh * 3] + ((kk * 250) >> 8), lg = RAMP[vh * 3 + 1] + ((kk * 226) >> 8), lb = RAMP[vh * 3 + 2] + ((kk * 190) >> 8);
    return ((lr > 255 ? 255 : lr) << 16) | ((lg > 255 ? 255 : lg) << 8) | (lb > 255 ? 255 : lb);
  }
  const int z = zOf(rr);
  // the point of the planet under this LED, in the planet's own frame
  const int px = (u * Xx + v * Yx + z * Ox) >> 14;
  const int py = (u * Xy + v * Yy + z * Oy) >> 14;
  const int pz = (u * Xz + v * Yz + z * Oz) >> 14;
  const int ch = (px * HX + py * HY) >> 14;
  const int j = ch + 16384;
  const int ji = j < 0 ? 0 : j > 32767 ? 2047 : j >> 4;
  const int rho = ACS[ji] + (((ACS[ji + 1] - ACS[ji]) * (j & 15)) >> 4);
  int wq = (rho * invRs) >> 14;
  wq += ((SIN[(((py * 5) >> 6) + w1) & 1023] + SIN[(((pz * 7) >> 6) + w2) & 1023]) * 13) >> 15;
  wq = wq < 0 ? 0 : wq > 1023 ? 1023 : wq;
  const int ix = px >> 8, iy = py >> 8, iz = pz >> 8;
  // a plate's edge wanders by a noise of its own, read where this LED is on the planet
  const int ny = py >> 9, nx = (pz + px) >> 9;
  // the two plates nearest by their own measure, and the light of any vent
  int q1 = 4096, q2 = 4096, i1 = -1, i2 = -1, pg = 0;
  const int b = (y >> 2) * BW + (x >> 2);
  const int n = bcnt[b];
  const uint8_t* bp = bins + b * BCAP;
  for (int c = 0; c < n; c++) {
    const int i = bp[c];
    const int dd = 16384 - ((u * vx[i] + v * vy[i] + z * vz[i]) >> 14);
    if (i >= NSITE) {
      if (dd < 126) pg += (pint[i - NSITE] * PG[dd < 0 ? 0 : dd >> 1]) >> 8;
      continue;
    }
    if (dd >= ddm[i]) continue;
    int q = (dd * sinv[i]) >> 14;
    q += ((MOT[(((ny + i * 7) & 63) << 6) + ((nx + i * 13) & 63)] - 128) * q) >> 9;
    if (q < q1) {
      q2 = q1;
      i2 = i1;
      q1 = q;
      i1 = i;
    } else if (q < q2) {
      q2 = q;
      i2 = i;
    }
  }
  int hx;
  int crust = 0;  // how much of this LED is plate skin, 0..256
  if (q1 >= 1024) {
    // the melt's slow mottle: two layers sliding against each other
    const int r0 = ((iy + ma) & 63) << 6, r1 = ((iy + ma + 1) & 63) << 6, c0 = (iz + 9) & 63;
    const int s0 = ((ix + 21) & 63) << 6, d0 = (iy - mb) & 63, d1 = (iy - mb - 1) & 63;
    const int mo = MOT[r0 + c0] + (((MOT[r1 + c0] - MOT[r0 + c0]) * mf) >> 8) + MOT[s0 + d0] + (((MOT[s0 + d1] - MOT[s0 + d0]) * mg) >> 8);
    hx = SEAB[wq] - ((mo * 16) >> 8) + 16;
    // past the shore a gap between plates is a crack like any other
    if (wq >= 262 && hx < ted[wq]) hx = ted[wq];
  } else {
    int e = 1024 - q1;
    int ebb = eb[i1];
    if (q2 < 1024) {
      if (q2 - q1 < e) e = q2 - q1;
      ebb = (ebb + eb[i2]) >> 1;
    }
    // eighths of an LED from the melt's edge into the plate
    const int d0 = ((e * rpx[i1]) >> 11) - tsw[wq] - sxa[i1];
    const int d = d0 <= 0 ? d0 : (d0 * ZW[z >> 6]) >> 8;
    const int g = d <= 0 ? 255 : d > 63 ? 0 : GLOW[d];
    const int hp = tpl[wq] + hb[i1] + ((tb[i1] * tnw[wq]) >> 8);
    // a flare shows fresh melt, and fresh melt is no hotter than the sea round the hot spot
    const int he = ted[wq] + ebb > 236 ? 236 : ted[wq] + ebb;
    const int gz = (g * (256 - ((ZF[z >> 6] * tgr[wq]) >> 8))) >> 8;
    hx = he > hp ? hp + (((he - hp) * gz) >> 8) : hp;
    crust = 256 - g;
  }
  hx += pg;
  // daylight: rock takes the star's colour and its own dull glow is lost in it; melt takes a little
  const int di = (px + 16384) >> 5;
  const int day = DAY[di < 0 ? 0 : di > 1024 ? 1024 : di];
  if (day > 0 && crust > 0) hx -= (((day * crust) >> 8) * 70) >> 8;
  hx = hx < 0 ? 0 : hx > 255 ? 255 : hx;
  int r = RAMP[hx * 3], g2 = RAMP[hx * 3 + 1], bl = RAMP[hx * 3 + 2];
  if (day > 0) {
    const int al = 20 + ((crust * 84) >> 8) + ((HZ[z >> 6] * 150) >> 8);
    const int k = (day * al) >> 8;
    r += (k * 250) >> 8;
    g2 += (k * 226) >> 8;
    bl += (k * 190) >> 8;
  }
  return ((r > 255 ? 255 : r) << 16) | ((g2 > 255 ? 255 : g2) << 8) | (bl > 255 ? 255 : bl);
}

// A frame works out one LED of every square of four and shows the other three as they last were, so
// each LED is worked out afresh every fourth frame. Nothing on the planet moves a LED in that time.
// The first frame, and any frame that follows one that was not drawn, works out them all.
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !MEM) {
    PFCanvas::present();
    return;
  }
  const bool full = fr - dr != 1 && fr != dr;
  dr = fr;
  const int ph = fr & 3;
  const int ox = ph == 1 || ph == 2 ? 1 : 0;
  const int oy = ph & 1;
  for (int y = 0; y < H; y++) {
    const int lo = ROWLO[y];
    const int hi = ROWHI[y];
    const bool rowFresh = full || (y & 1) == oy;
    uint8_t* c = last + (y * W + lo) * 3;
    for (int x = lo; x <= hi; x++, c += 3) {
      if (rowFresh && (full || (x & 1) == ox)) {
        const int p = shade(x, y);
        c[0] = (uint8_t)(p >> 16);
        c[1] = (uint8_t)((p >> 8) & 255);
        c[2] = (uint8_t)(p & 255);
        if (p != 0) PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
      } else if ((c[0] | c[1] | c[2]) != 0) {
        PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
      }
    }
  }
  PFCanvas::present();
}

#undef MS_LEN
}  // namespace MagmaShore
