// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lensball
// Author:  patternflow-lab
// Lineage: the lensball of landscape photography, a glass sphere that shows the whole world behind it inverted in a wide fisheye; refraction through a sphere, the total deviation 2(i - t) of a ray that enters at incidence i and refracts to t (Snell, 1621, from memory); the paraxial focal length of a ball lens n R / (2 (n - 1)) and the burning glass that lights a fire at the spot where the sun is in focus; dispersion that gives red a longer focus than blue; the picture original, pattern round 362
// Twin:    incoming/pattern-study/patterns/lensball.js (the JavaScript is the source of truth)
//
// The device's copy of Lensball, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. A frame starts with the world: a 64 by 64 picture of the sky in a 130
// degree fisheye (the ball's contents) and a blurred 18 by 34 one for the sky
// outside it, each point asking envAt() for a ramp read, two noise reads for
// the cloud and a few table reads; then the cloud shade on the sand, an 18 by
// 19 grid. A LED outside the ball takes four reads and a blend from the
// blurred picture, or on the sand a shadow ellipse, the shade grid and three
// reads of the spot's profile. A LED inside the ball finds its radius and its
// direction in four tables, reads three channels' deviation from one table
// and blends four reads of the sky picture for each. No libm call runs after
// setup(), nothing is allocated after it, and the statics come to about 27 KB;
// the sky picture, the ball's tables and the sky's directions come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Lensball {
const char* NAME = "Lensball";
const char* const KNOB_LABELS[4] = {"Sun", "Haze", "Pan", "Index"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int R = 26;      // the ball's radius in LEDs
constexpr int BX = 56;     // the box a ball table covers
constexpr int SHORE = 58;  // the first row of sand
constexpr int HZ = 46;     // the row of the horizon
constexpr int DPL = 6;     // BAM (4096 to a turn) a LED is across
constexpr int YG0 = 69;    // the row the ball touches the sand
constexpr int NI = 50;     // index of the glass, 1.04 + 0.02 ni

// knobs, opening where the Lab opens them
float kSun = 0.0f;
float kHaze = 2.0f;
float kPan = 0.0f;
float kIndex = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int iabs(int v) { return v < 0 ? -v : v; }

// ---------------------------------------------------------------- tables
static int16_t SIN[4096];  // Q14, 4096 steps a turn (Bhaskara's rational formula)
static int16_t COSB[2049]; // cos of elevation, -1024..1024
static uint8_t NZ[64 * 64];
static int16_t LAND[1024];
static uint8_t AZG[257];
static uint8_t GCORE[256], GHALO[256], CBAND[256], TONE[1024];
static uint8_t CPROF[200], SHPROF[256], VIG[64], RIMG[64];
static int32_t COTR[257], ISIN[257], FH[NI];

static uint8_t* BCOV = nullptr;   // the ball's box: coverage, from PFMem
static uint8_t* BRI = nullptr;    // radius step
static int8_t* BCA = nullptr;     // direction out from the centre
static int8_t* BSA = nullptr;
static uint16_t* DTAB = nullptr;  // deviation by index of glass and radius step, 1/16 of a pixel of the sky picture
static int16_t* RAZ = nullptr;    // the sky picture's direction at each pixel, BAM
static int16_t* REL = nullptr;
static uint8_t* ENVB = nullptr;   // the sky picture, 64 by 64 by 3

static uint32_t hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h & 255u;
}

// value noise, 64 by 64 lattice that wraps, one lattice step is 256
static int vn2(int xq, int yq, int xm) {
  const int xi = (xq >> 8) & xm, yi = (yq >> 8) & 63;
  const int fx = xq & 255, fy = yq & 255;
  const int sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int x1 = (xi + 1) & xm, y1 = (yi + 1) & 63;
  const int a = NZ[yi * 64 + xi], b = NZ[yi * 64 + x1], c = NZ[y1 * 64 + xi], d = NZ[y1 * 64 + x1];
  const int t = a + (((b - a) * sx) >> 8), u = c + (((d - c) * sx) >> 8);
  return t + (((u - t) * sy) >> 8);
}

static int vn1(int i, int sh, int seed) {
  const int m = (1024 >> sh) - 1;
  const int ci = i >> sh, f = (i & ((1 << sh) - 1)) << (8 - sh);
  const int a = (int)hsh(ci & m, seed), b = (int)hsh((ci + 1) & m, seed);
  const int sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

// ---------------------------------------------------------------- state
static bool inited = false;
static uint32_t pa[4] = {0x21000000u, 0x9a000000u, 0x55000000u, 0xc0000000u};
static uint32_t wnd = 0, wnd2 = 0;
static int frame = 0;
static int ni = 23, se = 392, sa = -170, wsa = -170, pan = 0, haze = 128, warm = 128;
static int sunk = 255, sunk2 = 255, hk = 256, shk = 190, dsp = 1, cthr = 140;
static int irq[3] = {1000, 1000, 1000};
static int sunr = 255, sung = 240, sunb = 215;
static int xc = 0, zc = 0, iap = 100, iab = 100, sine = 150;
static int rq[3] = {20, 20, 20}, pk[3] = {256, 256, 256};
static uint8_t SKR[256 * 3];
static uint8_t BAK[18 * 34 * 3];
static uint16_t SHD[18 * 19];
static int16_t FM[64];
static int32_t RV[18], RV3[54];
static int32_t GX2[W];
static int16_t RC[W];
static int IZ = 200, QCUTX = 1;
static bool primed = false;
static uint8_t* FB = nullptr;  // the picture the panel gets every frame, from PFMem

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int e = -1024; e <= 1024; e++) COSB[e + 1024] = SIN[(e + 1024) & 4095];
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) NZ[y * 64 + x] = (uint8_t)hsh(x * 7 + 3, y * 13 + 5);
  // low headlands on the horizon, one height for every 4 BAM of azimuth
  for (int k = 0; k < 1024; k++) {
    const int n = (vn1(k, 6, 11) * 3 + vn1(k, 4, 23)) >> 2;
    int h = n > 150 ? (((n - 150) * 5) >> 3) + 2 : -100;
    const int c = k >> 5, f = k & 31;
    const int sv = (int)hsh(c, 41);
    if (sv > 150) {
      const int w = 7 + (sv & 7);
      const int d = iabs(f - 16 - (((sv >> 3) & 7) - 4));
      if (d < w) {
        const int th = 34 + (((sv - 150) * 3) >> 2);
        const int top = th - (d * d * th) / (w * w);
        if (top > h) h = top;
      }
    }
    if (k > 110 && k < 270) {
      const int t = 70 - iabs(k - 190);
      if (t > 0) {
        const int m = 14 + (((vn1(k, 3, 57) + vn1(k, 2, 71)) * t) >> 8);
        if (m > h) h = m;
      }
    }
    LAND[k] = (int16_t)h;
  }
  for (int i = 0; i < 257; i++) {
    const float t = (float)i / 256.0f;
    const float u = t * 4.5f;
    AZG[i] = (uint8_t)PFMath::ifloor(255.0f / (1.0f + u * u) + 0.5f);
  }
  for (int i = 0; i < 256; i++) {
    const float t = (float)i / 255.0f;
    GCORE[i] = (uint8_t)PFMath::ifloor(255.0f / (1.0f + powf(t * 5.0f, 3.0f)) + 0.5f);
    GHALO[i] = (uint8_t)PFMath::ifloor(255.0f / (1.0f + powf(t * 90.0f, 1.25f)) + 0.5f);
  }
  for (int k = 0; k < 256; k++) {
    const float e = ((float)(k * 4) * 360.0f) / 4096.0f;
    const float up = e < 3.0f ? 0.0f : e < 12.0f ? (e - 3.0f) / 9.0f : 1.0f;
    const float dn = e < 38.0f ? 1.0f : e < 70.0f ? 1.0f - (e - 38.0f) / 32.0f : 0.0f;
    CBAND[k] = (uint8_t)PFMath::ifloor(255.0f * up * dn + 0.5f);
  }
  for (int i = 0; i < 1024; i++) TONE[i] = (uint8_t)PFMath::ifloor(255.0f * (1.0f - expf(-(float)i / 190.0f)) + 0.5f);
  for (int i = 0; i < 200; i++) {
    const float tp = 1.0f - (float)i / 200.0f;
    CPROF[i] = (uint8_t)PFMath::ifloor((255.0f / (1.0f + powf(((float)i * 8.0f) / 256.0f, 1.5f))) * tp * tp + 0.5f);
  }
  for (int i = 0; i < 256; i++) {
    float w = 1.0f - (float)i / 256.0f;
    if (w < 0.0f) w = 0.0f;
    SHPROF[i] = (uint8_t)PFMath::ifloor(255.0f * w * w * (3.0f - 2.0f * w) + 0.5f);
  }
  for (int i = 0; i < 64; i++) {
    const float r = (float)i / 63.0f;
    const float r2 = r * r;
    VIG[i] = (uint8_t)PFMath::ifloor(255.0f - 105.0f * r2 * r2 + 0.5f);
    float q = (r - 0.84f) / 0.16f;
    if (q < 0.0f) q = 0.0f;
    RIMG[i] = (uint8_t)PFMath::ifloor(255.0f * q * q + 0.5f);
  }
  IZ = 200;
  while (IZ > 0 && CPROF[IZ - 1] == 0) IZ--;
  QCUTX = 1;
  while (((QCUTX * QCUTX) >> 8) < IZ * 8) QCUTX++;
  for (int x = 0; x < W; x++) {
    const int gx = x * 16 - 504;
    GX2[x] = gx * gx;
    RC[x] = (int16_t)((SIN[(gx * 5) & 4095] >> 7) + (int)hsh(x >> 3, 7) * 5);
  }
  for (int k = 1; k < 257; k++) {
    const float e = ((float)(k * 4 + 2) * 6.28318530718f) / 4096.0f;
    int c = PFMath::ifloor(((float)R / tanf(e)) * 16.0f + 0.5f);
    if (c > 4000) c = 4000;
    int s = PFMath::ifloor(256.0f / sinf(e) + 0.5f);
    if (s > 4000) s = 4000;
    COTR[k] = c;
    ISIN[k] = s;
  }
  COTR[0] = 4000;
  ISIN[0] = 4000;
  for (int i = 0; i < NI; i++) {
    const float n = 1.04f + 0.02f * (float)i;
    FH[i] = PFMath::ifloor((n / (2.0f * (n - 1.0f))) * 256.0f + 0.5f);
  }

  if (!BCOV) BCOV = (uint8_t*)PFMem::alloc(BX * BX);
  if (!BRI) BRI = (uint8_t*)PFMem::alloc(BX * BX);
  if (!BCA) BCA = (int8_t*)PFMem::alloc(BX * BX);
  if (!BSA) BSA = (int8_t*)PFMem::alloc(BX * BX);
  if (!DTAB) DTAB = (uint16_t*)PFMem::alloc(NI * 64 * sizeof(uint16_t));
  if (!RAZ) RAZ = (int16_t*)PFMem::alloc(4096 * sizeof(int16_t));
  if (!REL) REL = (int16_t*)PFMem::alloc(4096 * sizeof(int16_t));
  if (!ENVB) ENVB = (uint8_t*)PFMem::alloc(64 * 64 * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (BCOV && BRI && BCA && BSA && DTAB && RAZ && REL && ENVB) {
    for (int j = 0; j < BX; j++) {
      for (int i = 0; i < BX; i++) {
        const float ox = (float)i - 27.5f, oy = (float)j - 27.5f;
        const float r = sqrtf(ox * ox + oy * oy);
        const int k = j * BX + i;
        const float cov = r < (float)R - 0.5f ? 1.0f : r > (float)R + 0.5f ? 0.0f : (float)R + 0.5f - r;
        BCOV[k] = (uint8_t)PFMath::ifloor(cov * 255.0f + 0.5f);
        const float rr = r / (float)R > 1.0f ? 1.0f : r / (float)R;
        BRI[k] = (uint8_t)PFMath::ifloor(rr * 63.0f + 0.5f);
        BCA[k] = 0;
        BSA[k] = 0;
        if (r > 0.0f) {
          BCA[k] = (int8_t)PFMath::ifloor((ox / r) * 127.0f + 0.5f);
          BSA[k] = (int8_t)PFMath::ifloor((oy / r) * 127.0f + 0.5f);
        }
      }
    }
    const float fov = 130.0f * 3.14159265359f / 180.0f;
    for (int i = 0; i < NI; i++) {
      const float n = 1.04f + 0.02f * (float)i;
      for (int ri = 0; ri < 64; ri++) {
        const float r = (float)ri / 63.0f;
        const float d = 2.0f * (asinf(r) - asinf(r / n));
        DTAB[i * 64 + ri] = (uint16_t)PFMath::ifloor((d / fov) * 32.0f * 16.0f + 0.5f);
      }
    }
    for (int j = 0; j < 64; j++) {
      for (int i = 0; i < 64; i++) {
        const float px = (float)i - 31.5f, py = 31.5f - (float)j;
        const float rp = sqrtf(px * px + py * py);
        const int k = j * 64 + i;
        if (rp > 33.5f) {
          REL[k] = 32767;
          RAZ[k] = 0;
          continue;
        }
        const float rho = (rp / 32.0f) * fov;
        const float s = rp > 0.0f ? sinf(rho) / rp : 0.0f;
        const float dx = px * s;
        float dy = py * s;
        const float dz = cosf(rho);
        RAZ[k] = (int16_t)PFMath::ifloor((atan2f(dx, dz) * 4096.0f) / 6.28318530718f + 0.5f);
        dy = dy > 1.0f ? 1.0f : dy < -1.0f ? -1.0f : dy;
        REL[k] = (int16_t)PFMath::ifloor((asinf(dy) * 4096.0f) / 6.28318530718f + 0.5f);
      }
    }
  }
  inited = false;
  primed = false;
  pa[0] = 0x21000000u; pa[1] = 0x9a000000u; pa[2] = 0x55000000u; pa[3] = 0xc0000000u;
  wnd = 0; wnd2 = 0; frame = 0;
  ni = 23; se = 392; sa = -170; wsa = -170; pan = 0; haze = 128; warm = 128;
  sunk = 255; sunk2 = 255; hk = 256; shk = 190; dsp = 1; cthr = 140;
  sunr = 255; sung = 240; sunb = 215;
}

static inline int mixc(int a, int b, int t) { return a + (((b - a) * t) >> 8); }

static void buildSky() {
  const int w = warm, h = haze;
  int hr = mixc(255, 255, w), hg = mixc(214, 128, w), hb = mixc(150, 58, w);
  int zr = mixc(14, 40, w), zg = mixc(52, 38, w), zb = mixc(140, 112, w);
  hr = mixc(hr, 255, h >> 1); hg = mixc(hg, 226, h >> 1); hb = mixc(hb, 196, h >> 1);
  zr = mixc(zr, 110, h >> 1); zg = mixc(zg, 140, h >> 1); zb = mixc(zb, 190, h >> 1);
  for (int k = 0; k < 256; k++) {
    const int u = 255 - k;
    const int e = 255 - ((((u * u) >> 8) * u) >> 8);
    SKR[k * 3] = (uint8_t)mixc(hr, zr, e);
    SKR[k * 3 + 1] = (uint8_t)mixc(hg, zg, e);
    SKR[k * 3 + 2] = (uint8_t)mixc(hb, zb, e);
  }
}

// cloud in one direction, 0..255: az is the world's, el in BAM
static int cloudDens(int az, int el) {
  if (el < 12) return 0;
  const int k = el >> 2;
  const int wd = CBAND[k > 255 ? 255 : k];
  if (!wd) return 0;
  const int xq = (az + (int)(wnd >> 20)) * 2, yq = (el * 117) >> 5;
  const int x2 = (az + (int)(wnd2 >> 20)) * 4, y2 = ((el * 234) >> 5) + 3000;
  const int n1 = vn2(xq, yq, 31), n2 = vn2(x2 + 5000, y2, 63);
  const int n = (n1 * 5 + n2 * 3) >> 3;
  int dens = (n - cthr) * 6;
  dens = dens < 0 ? 0 : dens > 255 ? 255 : dens;
  return (dens * wd) >> 8;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kSun, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kHaze, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kPan, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &kIndex, -1.0f, 1.0f, 2.0f / 48.0f);

  const int eq = PFMath::ifloor((kSun + 1.0f) * 128.0f + 0.5f);
  const int hq = PFMath::ifloor(kHaze * 64.0f + 0.5f);
  const int pq = PFMath::ifloor((kPan + 1.0f) * 128.0f + 0.5f);
  const int iq = PFMath::ifloor((kIndex + 1.0f) * 128.0f + 0.5f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  pa[0] += us * 71u;
  pa[1] += us * 113u;
  pa[2] += us * 60u;
  pa[3] += us * 113u;
  wnd += us * 14u;
  wnd2 += us * 24u;
  frame++;

  ni = 3 + ((iq * 5) >> 5);
  const int s2 = SIN[(pa[2] >> 20) & 4095];
  se = 60 + ((eq * 620) >> 8) + ((s2 * 8) >> 14);
  haze = hq;
  warm = 255 - clampi(((se - 60) * 255) / 500, 0, 255);
  pan = (((pq - 128) * 900) >> 7) + ((SIN[(pa[3] >> 20) & 4095] * 14) >> 14);
  const int s0 = SIN[(pa[0] >> 20) & 4095], s1 = SIN[(pa[1] >> 20) & 4095];
  wsa = -50 + ((s0 * 90) >> 14) + ((s1 * 45) >> 14);
  sa = wsa - pan;
  cthr = 195 - ((hq * 130) >> 8);

  buildSky();
  sunr = 255; sung = 246 - ((warm * 70) >> 8); sunb = 228 - ((warm * 130) >> 8);

  const int k = clampi(se >> 2, 0, 256);
  const int cot = COTR[k], isn = ISIN[k];
  const int ca = SIN[(sa + 1024) & 4095], sn = SIN[sa & 4095];
  xc = (-(cot * sn)) >> 14;
  zc = (cot * ca) >> 14;
  sine = (256 * 256) / isn;
  iap = 6553600 / (R * 16 * 95);
  iab = 655360 / (((cot >> 1) * 10) + (R * 16 * 11) / 2);
  for (int c = 0; c < 3; c++) {
    const int fh = FH[clampi(ni + (c - 1) * dsp, 0, NI - 1)];
    int rh = (iabs(isn - fh) * 256) / fh;
    if (rh < 24) rh = 24;
    rq[c] = (rh * R * 16) >> 8;
    irq[c] = 65536 / rq[c];
    pk[c] = clampi((65536 * 20) / (rh * rh), 40, 4000);
  }
  const int dsun = cloudDens(wsa, se);
  dsp = 1 + (ni >> 4);
  hk = 256 - ((hq * 120) >> 8);
  shk = clampi(ni * 8 - 20, 0, 150);
  const int want = (((255 - ((hq * 150) >> 8)) * (255 - ((dsun * 90) >> 8))) >> 8);
  sunk += (want - sunk) >> 3;
  sunk2 = 255 - ((255 - sunk) >> 3);
  inited = true;
}

// the sky in one direction: az and el in BAM, az the world's
static void envAt(int az, int el, int& oR, int& oG, int& oB) {
  const int hz = haze;
  int r, g, b;
  const int da = ((az - wsa + 2048) & 4095) - 2048;
  const int dx = (da * COSB[el + 1024]) >> 14;
  const int aw = AZG[(da < 0 ? -da : da) >> 3];
  const int gm = 256 - (((255 - aw) * (100 + ((warm * 3) >> 2)) * (256 - (hz >> 1))) >> 16);
  const int gb = gm + ((256 - gm) >> 1);
  if (el >= 0) {
    const int k = el >> 2;
    r = (SKR[k * 3] * gm) >> 8; g = (SKR[k * 3 + 1] * gm) >> 8; b = (SKR[k * 3 + 2] * gb) >> 8;
    const int land = LAND[(az >> 2) & 1023];
    const int dens = cloudDens(az, el);
    if (dens > 0) {
      const int dy0 = el - se;
      const int d20 = dx * dx + dy0 * dy0;
      const int halo0 = GHALO[(d20 >> 11) > 255 ? 255 : d20 >> 11];
      const int light = clampi(70 + ((halo0 * 170) >> 8) - (dens >> 2), 0, 255);
      const int lr = 255, lg = 244 - ((warm * 44) >> 8), lb = 232 - ((warm * 100) >> 8);
      const int sr = 66 + ((warm * 60) >> 8) + ((hz * 80) >> 8), sg = 70 - ((warm * 40) >> 8) + ((hz * 70) >> 8), sb = 104 - ((warm * 40) >> 8) + ((hz * 50) >> 8);
      const int cr = sr + (((lr - sr) * light) >> 8), cg = sg + (((lg - sg) * light) >> 8), cb = sb + (((lb - sb) * light) >> 8);
      r += ((cr - r) * dens) >> 8; g += ((cg - g) * dens) >> 8; b += ((cb - b) * dens) >> 8;
    }
    const int dy = el - se;
    const int d2 = dx * dx + dy * dy;
    const int core = GCORE[(d2 >> 5) > 255 ? 255 : d2 >> 5];
    const int halo = GHALO[(d2 >> 11) > 255 ? 255 : d2 >> 11];
    int glow = core + ((halo * (60 + (hz >> 1))) >> 8);
    glow = (glow * (255 - ((dens * 150) >> 8))) >> 8;
    r += (sunr * glow) >> 8; g += (sung * glow) >> 8; b += (sunb * glow) >> 8;
    if (el < land) {
      const int t = 70 + (hz >> 2);
      r = 40 + (((r - 40) * t) >> 8); g = 30 + (((g - 30) * t) >> 8); b = 50 + (((b - 50) * t) >> 8);
    }
  } else if (el > -72) {
    const int land = LAND[(az >> 2) & 1023];
    if (el < land) {
      const int hr = (SKR[0] * gm) >> 8, hg = (SKR[1] * gm) >> 8, hb = (SKR[2] * gb) >> 8;
      const int t = 70 + (hz >> 2);
      r = 40 + (((hr - 40) * t) >> 8); g = 30 + (((hg - 30) * t) >> 8); b = 50 + (((hb - 50) * t) >> 8);
    } else {
      const int k = (-el) >> 2;
      const int hr = (SKR[0] * gm) >> 8, hg = (SKR[1] * gm) >> 8, hb = (SKR[2] * gb) >> 8;
      const int dr = (SKR[765] * 140) >> 8, dg = (SKR[766] * 140) >> 8, db = (SKR[767] * 140) >> 8;
      r = hr + (((dr - hr) * k) / 14); g = hg + (((dg - hg) * k) / 14); b = hb + (((db - hb) * k) / 14);
      if (k > 14) { r = dr; g = dg; b = db; }
      const int dy = el + se;
      const int d2 = dx * dx + dy * dy * 3;
      const int halo = GHALO[(d2 >> 10) > 255 ? 255 : d2 >> 10];
      const int gl = (((halo * 190) >> 8) * sunk) >> 8;
      r += (sunr * gl) >> 8; g += (sung * gl) >> 8; b += (sunb * gl) >> 8;
      const int hs = (int)hsh(az >> 3, (el >> 2) + (frame >> 3));
      if (hs > 230 && gl > 30) {
        const int sp = ((hs - 230) * gl) >> 4;
        r += sp; g += sp; b += sp;
      }
    }
  } else {
    const int dp = (-el - 72) >> 3;
    const int dd = dp > 100 ? 100 : dp;
    r = 214 - dd; g = 172 - dd; b = 128 - ((dd * 3) >> 2);
    const int dy = el + se;
    const int d2 = dx * dx + dy * dy;
    const int halo = GHALO[(d2 >> 12) > 255 ? 255 : d2 >> 12];
    r += (sunr * halo) >> 9; g += (sung * halo) >> 9; b += (sunb * halo) >> 9;
    const int rp = SIN[((el * 5) + (int)hsh(az >> 4, 3) * 3) & 4095] >> 11;
    r += rp; g += rp; b += rp;
  }
  oR = r > 255 ? 255 : r < 0 ? 0 : r;
  oG = g > 255 ? 255 : g < 0 ? 0 : g;
  oB = b > 255 ? 255 : b < 0 ? 0 : b;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !ENVB || !FB || !BCOV || !BRI || !BCA || !BSA || !DTAB || !RAZ || !REL) {
    PFCanvas::present();
    return;
  }
  const int phase = frame & 3;
  const bool all = !primed;
  int o0, o1, o2;
  // the picture of the sky that fills the ball
  for (int j = 0; j < 64; j++) {
    if (!all && (j & 7) != (frame & 7)) continue;
    for (int i = 0; i < 64; i++) {
      const int k = j * 64 + i;
      if (REL[k] == 32767) continue;
      envAt(RAZ[k] + pan, REL[k], o0, o1, o2);
      ENVB[k * 3] = (uint8_t)o0; ENVB[k * 3 + 1] = (uint8_t)o1; ENVB[k * 3 + 2] = (uint8_t)o2;
    }
  }
  // and the blurred sky outside it, one sample to every 4 by 4 LEDs
  for (int j = 0; j < 34; j++) {
    if (!all && (j & 3) != phase) continue;
    for (int i = 0; i < 18; i++) {
      const int xs = i * 4 - 2, ys = j * 4 - 2;
      const int az = (xs * 2 - 63) * 3;
      const int el = (2 * (HZ - ys) - 1) * 3;
      envAt(az + pan, clampi(el, -1000, 1000), o0, o1, o2);
      const int k = (j * 18 + i) * 3;
      BAK[k] = (uint8_t)o0; BAK[k + 1] = (uint8_t)o1; BAK[k + 2] = (uint8_t)o2;
    }
  }
  // cloud shadows drifting over the sand, one sample to every 4 by 4 LEDs
  const int wb = ((int)(wnd >> 20) * 3) >> 1;
  const int dep = 110 + ((255 - haze) >> 1);
  const int cpn = SIN[(pan + 1024) & 4095], spn = SIN[pan & 4095];
  for (int j = 0; j < 19; j++) {
    if (!all && (j & 3) != phase) continue;
    const int ys = SHORE + j * 4 - 2;
    const int gzq = ((ys * 16 + 8 - YG0 * 16) * 914) >> 8;
    for (int i = 0; i < 18; i++) {
      const int gx0 = (i * 4 - 2) * 16 + 8 - 512;
      const int gxq = (gx0 * cpn + gzq * spn) >> 14, gz2 = (-gx0 * spn + gzq * cpn) >> 14;
      const int xq = ((gxq * 6) >> 4) + wb, yq = ((gz2 * 4) >> 4) + 7000;
      const int n = (vn2(xq, yq, 63) * 6 + vn2(xq * 2 + 4000, yq * 2 + 900, 63) * 2) >> 3;
      int sh = (n - cthr + 8) * 5;
      sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
      SHD[j * 18 + i] = (uint16_t)(256 - ((sh * dep) >> 8));
    }
  }
  // the sand is brighter on the sun's side
  for (int x = 0; x < W; x++) {
    const int az = (((x * 2 - 63) * DPL) >> 1) + pan;
    const int da = ((az - wsa + 2048) & 4095) - 2048;
    const int aw = AZG[(da < 0 ? -da : da) >> 3];
    FM[x] = (int16_t)(256 - (((255 - aw) * (110 + ((warm * 3) >> 2)) * (256 - (haze >> 1))) >> 16));
  }
  const int trr = 300 - (ni - 3) * 3, tbb = trr - ((ni - 3) >> 1), tgg = trr - ((ni - 3) >> 2);
  const int ndr = (ni - dsp) * 64, ndg = ni * 64, ndb = (ni + dsp) * 64;
  const int ca = SIN[(sa + 1024) & 4095], sn = SIN[sa & 4095];
  int irmin = irq[0];
  if (irq[1] < irmin) irmin = irq[1];
  if (irq[2] < irmin) irmin = irq[2];
  const int skh = (sunk2 * hk) >> 8;
  const int X0 = -504 - (xc >> 1), Xc0 = -504 - xc;
  for (int y = 0; y < H; y++) {
    if (!all && (y & 3) != phase) continue;
    int gz = 0, rb = 0, gz2 = 0, xiq = 0, etaq = 0, xc2q = 0, eta2q = 0;
    if (y < SHORE) {
      const int jy = (y + 2) >> 2, fyy = ((y + 2) & 3) * 4;
      for (int i = 0; i < 54; i++) RV3[i] = BAK[jy * 54 + i] * (16 - fyy) + BAK[jy * 54 + 54 + i] * fyy;
    } else {
      gz = ((y * 16 + 8 - YG0 * 16) * 914) >> 8;
      rb = gz * 12;
      gz2 = gz * gz;
      const int dZ = gz - (zc >> 1), dZc = gz - zc;
      xiq = X0 * ca + dZ * sn;
      etaq = -X0 * sn + dZ * ca;
      xc2q = Xc0 * ca + dZc * sn;
      eta2q = -Xc0 * sn + dZc * ca;
      const int sj = (y - SHORE + 2) >> 2, sfy = ((y - SHORE + 2) & 3) * 4;
      for (int i = 0; i < 18; i++) RV[i] = SHD[sj * 18 + i] * (16 - sfy) + SHD[sj * 18 + 18 + i] * sfy;
    }
    const int bj = y - 16;
    for (int x = 0; x < W; x++) {
      int cov = 0, kb = 0;
      if (bj >= 0 && bj < BX) {
        const int bi = x - 4;
        if (bi >= 0 && bi < BX) {
          kb = bj * BX + bi;
          cov = BCOV[kb];
        }
      }
      int cr = 0, cg = 0, cb = 0;
      if (cov < 255) {
        if (y < SHORE) {
          const int bx = (x + 2) >> 2, fx = ((x + 2) & 3) * 4;
          const int k0 = bx * 3;
          cr = ((16 - fx) * RV3[k0] + fx * RV3[k0 + 3]) >> 8;
          cg = ((16 - fx) * RV3[k0 + 1] + fx * RV3[k0 + 4]) >> 8;
          cb = ((16 - fx) * RV3[k0 + 2] + fx * RV3[k0 + 5]) >> 8;
        } else {
          const int gr = NZ[(y & 63) * 64 + x];
          const int rip = SIN[(rb + RC[x]) & 4095] >> 10;
          const int gm = (gr >> 4) - 8 + rip;
          const int xa = ((xiq >> 14) * iap) >> 8, ea = ((etaq >> 14) * iab) >> 8;
          xiq += 16 * ca; etaq -= 16 * sn;
          const int q = (xa * xa + ea * ea) >> 8;
          int shd = SHPROF[q > 255 ? 255 : q];
          const int d2 = GX2[x] + gz2;
          if (d2 < 40800) {
            const int cst = SHPROF[d2 / 160];
            shd = shd + (((255 - shd) * cst) >> 8);
          }
          const int sx = (x + 2) >> 2, sfx = ((x + 2) & 3) * 4;
          const int sv = ((16 - sfx) * RV[sx] + sfx * RV[sx + 1]) >> 8;
          int sunl = (((skh * (256 - ((shd * shk) >> 8))) >> 8) * sine) >> 8;
          sunl = (sunl * sv) >> 8;
          int lr = 96 + ((sunr * sunl * 300) >> 16), lg = 104 + ((sung * sunl * 300) >> 16), lb = 128 + ((sunb * sunl * 300) >> 16);
          const int fm = FM[x];
          lr = (((224 + gm) * lr) >> 8) * fm >> 8; lg = (((184 + gm) * lg) >> 8) * fm >> 8; lb = (((132 + gm) * lb) >> 8) * fm >> 8;
          const int xc2 = xc2q >> 14;
          const int eta2 = eta2q >> 14;
          xc2q += 16 * ca; eta2q -= 16 * sn;
          int sp0 = 0, sp1 = 0, sp2 = 0;
          if ((((xc2 < 0 ? -xc2 : xc2) * irmin) >> 8) < QCUTX) {
            int spv[3];
            for (int c = 0; c < 3; c++) {
              const int ir = irq[c];
              const int qx = (xc2 * ir) >> 8;
              const int qy = (((eta2 * ir) >> 8) * sine) >> 8;
              int q2 = (qx * qx + qy * qy) >> 8;
              q2 = q2 > 1599 ? 1599 : q2;
              spv[c] = (pk[c] * CPROF[q2 >> 3]) >> 8;
            }
            sp0 = spv[0]; sp1 = spv[1]; sp2 = spv[2];
          }
          cr = TONE[clampi(lr + ((sp0 * sunr * sunk) >> 16), 0, 1023)];
          cg = TONE[clampi(lg + ((sp1 * sung * sunk) >> 16), 0, 1023)];
          cb = TONE[clampi(lb + ((sp2 * sunb * sunk) >> 16), 0, 1023)];
        }
      }
      if (cov) {
        const int ri = BRI[kb], cax = BCA[kb], sax = BSA[kb];
        int bv[3];
        for (int c = 0; c < 3; c++) {
          const int dq = DTAB[(c == 0 ? ndr : c == 1 ? ndg : ndb) + ri];
          const int u = 504 - ((cax * dq) >> 7), v = 504 - ((sax * dq) >> 7);
          const int i0 = clampi(u >> 4, 0, 62), j0 = clampi(v >> 4, 0, 62);
          const int fx = u & 15, fy2 = v & 15;
          const int k0 = (j0 * 64 + i0) * 3 + c;
          const int a = ENVB[k0], bq = ENVB[k0 + 3], cq = ENVB[k0 + 192], dq2 = ENVB[k0 + 195];
          const int t = a * (16 - fx) + bq * fx, u2 = cq * (16 - fx) + dq2 * fx;
          bv[c] = (t * (16 - fy2) + u2 * fy2) >> 8;
        }
        int br = (bv[0] * VIG[ri] * trr) >> 16, bg = (bv[1] * VIG[ri] * tgg) >> 16, bb = (bv[2] * VIG[ri] * tbb) >> 16;
        const int rg = RIMG[ri];
        br += (rg * 90) >> 8; bg += (rg * 80) >> 8; bb += (rg * 70) >> 8;
        {
          // a soft window glint high on the left of the glass
          const int gdx = (x - 4) * 2 - 42 + (pan >> 6), gdy = bj * 2 - 38;
          const int gq = (gdx * gdx * 2 + gdy * gdy * 3) >> 3;
          if (gq < 255) {
            const int gl = ((255 - gq) * (255 - gq)) >> 9;
            br += (gl * 230) >> 8; bg += (gl * 235) >> 8; bb += (gl * 255) >> 8;
          }
        }
        br = br > 255 ? 255 : br; bg = bg > 255 ? 255 : bg; bb = bb > 255 ? 255 : bb;
        if (cov == 255) {
          cr = br; cg = bg; cb = bb;
        } else {
          cr = cr + (((br - cr) * cov) >> 8);
          cg = cg + (((bg - cg) * cov) >> 8);
          cb = cb + (((bb - cb) * cov) >> 8);
        }
      }
      const int f = (y * W + x) * 3;
      FB[f] = (uint8_t)clampi(cr, 0, 255); FB[f + 1] = (uint8_t)clampi(cg, 0, 255); FB[f + 2] = (uint8_t)clampi(cb, 0, 255);
    }
  }
  primed = true;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int f = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[f], FB[f + 1], FB[f + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Lensball
