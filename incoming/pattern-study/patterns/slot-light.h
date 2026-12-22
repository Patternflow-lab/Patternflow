// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slot Light
// Author:  patternflow-lab
// Lineage: the light shafts of Lower Antelope Canyon, where guides throw sand into the beam so that visitors can see it; sandstone strata cut by flash floods; the picture original, pattern round 359
// Twin:    incoming/pattern-study/patterns/slot-light.js (the JavaScript is the source of truth)
//
// The device's copy of Slot Light, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. A frame goes down the panel a row at a time. Each row starts with the
// edges of the four wall layers (two sine reads a layer and one for the
// roughness) and the row's share of the sand that was thrown. A LED finds its
// layer by comparing against the edges, takes the band phase from one sine
// read, the light from three table reads and the colour from the 256 entry
// ramp; only LEDs inside the shaft read the noise and blend the haze. The
// grains, at most 48, are splashed into a byte map first and each LED takes
// what is on it. No libm call runs after setup(), nothing is allocated after
// it, and the statics come to about 25 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SlotLight {
const char* NAME = "Slot Light";
const char* const KNOB_LABELS[4] = {"Strata", "Sun", "Sand", "Narrows"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NL = 4;   // wall layers, nearest first
constexpr int NG = 48;  // sand grains

// knobs, opening where the Lab opens them
float kStrata = 0.0f;
float kSun = 2.0f;
float kSand = 0.0f;
float kNarrows = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int iabs(int v) { return v < 0 ? -v : v; }

// ---------------------------------------------------------------- tables
static int16_t SIN[4096];  // Q14, 4096 steps a turn (Bhaskara's rational formula)
static uint8_t RAMP[256 * 3];
static uint8_t ALBT[256];
static uint8_t GL[256];
static uint8_t PROF[128];
static uint16_t PINCH[H];
static uint16_t HF[H];
static uint8_t NZ[64 * 64];
static uint8_t NK[1024];  // knots of the canyon's bends
static uint8_t DEC[64];

static const int RK[8][4] = {
    {0, 6, 2, 14},     {40, 46, 10, 56},   {80, 110, 22, 74},   {120, 190, 48, 50},
    {160, 240, 104, 38}, {200, 255, 168, 70}, {230, 255, 214, 130}, {255, 255, 244, 205},
};
static const int CLD[15] = {256, 190, 110, 70, 55, 55, 55, 55, 55, 55, 70, 120, 190, 240, 256};

static const int PN1[NL] = {0, 56, 112, 168};
static const int PA1[NL] = {96, 72, 52, 34};
static const int PN2[NL] = {0, 11, 23, 34};
static const int PA2[NL] = {50, 38, 28, 18};
static const int WF[NL] = {14, 18, 12, 16};
static const int HWQ[NL] = {384, 280, 184, 104};
static const int AMB[NL] = {80, 120, 155, 190};
static const int CUK[NL] = {86, 100, 118, 136};
static const int SKY[3] = {214, 230, 255};

static uint32_t hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h & 255u;
}

// ---------------------------------------------------------------- state
// 0..255 along the canyon at yq Q4 LEDs, a knot every 1 << sh of them, smoothly between
static int vnoise(int yq, int sh, int mul, int add) {
  const int i = yq >> sh;
  const int f = ((yq & ((1 << sh) - 1)) << 8) >> sh;
  const int sm = (f * f * (768 - 2 * f)) >> 16;
  const int a = NK[(i * mul + add) & 1023], b = NK[((i + 1) * mul + add) & 1023];
  return a + (((b - a) * sm) >> 8);
}

static bool inited = false;
static uint32_t sc = 0, sch = 0;
static uint32_t sd[3] = {0x13000000u, 0x67000000u, 0xb2000000u};
static uint32_t nw[2] = {0, 0};
static int fog = 0, cu = 40, wamp = 40, con = 120, nf = 256, slope = 40, hx = 20, hy = 90, bw = 6;
static int suni = 150, patch = 180, ambk = 90, warm = 235, evamp = 120, bhaze = 20, ngr = 20;
static int gapmin = 60000000, gapspan = 50000000;
static int32_t ev[2] = {-1, -1};
static int32_t evt = 9000000;
static int32_t cl = -1;
static int32_t clt = 70000000;
static int clk = 256;
static int32_t gx[NG], gy[NG], gvx[NG], gvy[NG], gl[NG];
static uint16_t gp[NG];
static int16_t XL[H * NL], XR[H * NL];
static uint8_t ENV[H];
static uint8_t GM[W * H];
static uint8_t GR[H];     // the rows a grain has touched this frame
static uint8_t KS[W], DS[W];  // a row's layer and its depth into it
static uint8_t RB[W * 3];     // and its colours before they go to the panel
static uint8_t EG[16];    // the bright rim a wall has at its edge, by layer and depth 0..3
static uint16_t ALBG[256]; // the sand floor's strata, Q8
static uint8_t ALBC[256], ALBF[256];  // this frame's strata at its contrast
static uint16_t TRI[600], TRF[256];   // a light's way to a colour of the ramp
static uint8_t SH[16];    // the shade a wall takes by depth, flat past 15 LEDs

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int s = 0; s < 7; s++) {
    const int* a = RK[s];
    const int* b = RK[s + 1];
    for (int i = a[0]; i <= b[0]; i++) {
      const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
      RAMP[i * 3] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
      RAMP[i * 3 + 1] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
      RAMP[i * 3 + 2] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
    }
  }
  for (int i = 0; i < 256; i++) {
    const int t = i < 128 ? i * 2 : (255 - i) * 2;
    const int sm = (t * t) >> 8;
    const int seam = i < 20 ? 255 - i * 12 : 0;
    ALBT[i] = (uint8_t)clampi(sm + (seam > 0 ? seam >> 1 : 0), 0, 255);
  }
  for (int i = 0; i < 256; i++) {
    const int g = (255 * 4096) / (4096 + i * i) - (i >> 4);
    GL[i] = (uint8_t)(g < 0 ? 0 : g);
  }
  for (int i = 0; i < 128; i++) {
    const int t = 127 - i;
    PROF[i] = (uint8_t)((t * t) >> 6);
  }
  for (int y = 0; y < H; y++) {
    const int t = y < 56 ? y : 56;
    PINCH[y] = (uint16_t)(96 + (((t * (112 - t)) * 160) >> 12));
    HF[y] = (uint16_t)(330 - ((y * 170) >> 7));
  }
  {
    uint8_t CN[16 * 16];
    for (int j = 0; j < 16; j++)
      for (int i = 0; i < 16; i++) CN[j * 16 + i] = (uint8_t)hsh(i, j + 40);
    for (int y = 0; y < 64; y++) {
      for (int x = 0; x < 64; x++) {
        const int i = x >> 2, j = y >> 2;
        int fx = (x & 3) * 64, fy = (y & 3) * 64;
        fx = (fx * fx * (768 - 2 * fx)) >> 16;
        fy = (fy * fy * (768 - 2 * fy)) >> 16;
        const int i1 = (i + 1) & 15, j1 = (j + 1) & 15;
        const int a = CN[j * 16 + i], b = CN[j * 16 + i1], c = CN[j1 * 16 + i], d = CN[j1 * 16 + i1];
        const int top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
        NZ[y * 64 + x] = (uint8_t)((top * 256 + (bot - top) * fy) >> 16);
      }
    }
  }
  for (int i = 0; i < 1024; i++) NK[i] = (uint8_t)hsh(i, 91);
  for (int i = 0; i < 64; i++) {
    const int g = (255 * 6) / (6 + i);
    DEC[i] = (uint8_t)((g * (64 - i)) >> 6);
  }
  inited = false;
  sc = 0; sch = 0;
  sd[0] = 0x13000000u; sd[1] = 0x67000000u; sd[2] = 0xb2000000u;
  nw[0] = 0; nw[1] = 0;
  ev[0] = -1; ev[1] = -1;
  evt = 9000000;
  cl = -1;
  clt = 70000000;
  clk = 256;
  memset(GM, 0, sizeof(GM));
  memset(GR, 0, sizeof(GR));
  for (int k = 0; k < 4; k++)
    for (int d = 0; d < 4; d++) EG[k * 4 + d] = (uint8_t)(d < 3 ? (3 - d) * (k + 1) * 6 : 0);
  for (int i = 0; i < 256; i++) ALBG[i] = (uint16_t)(205 + (ALBT[i] >> 2));
  for (int i = 0; i < 16; i++) SH[i] = (uint8_t)(255 - (i * 8 > 120 ? 120 : i * 8));
}

static void spawn(int i, bool anywhere) {
  const int top = 4;
  const int xt = hx + (((hy - top) * slope) >> 8);
  const uint32_t r = esp_random() >> 8;
  gx[i] = (xt + ((int)(r % 11) - 5)) << 4;
  gy[i] = (top << 4) + (int)((r >> 4) % 64);
  gvx[i] = (int)((r >> 8) % 61) - 30 - (slope >> 4);
  gvy[i] = 150 + (int)((r >> 12) % 110);
  gp[i] = (uint16_t)((r >> 3) & 4095);
  gl[i] = 5000000 + (int)((r >> 6) % 4000000);
  if (anywhere) {
    const uint32_t u = esp_random() >> 8;
    const int dy = (int)(u % (uint32_t)(hy - top)) << 4;
    gy[i] += dy;
    gx[i] -= ((dy >> 4) * slope) >> 4;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kStrata, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kSun, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kSand, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &kNarrows, -1.0f, 1.0f, 2.0f / 48.0f);

  const int sv = PFMath::ifloor((kStrata + 1.0f) * 128.0f + 0.5f);
  const int eq = PFMath::ifloor(kSun * 64.0f + 0.5f);
  const int aq = PFMath::ifloor((kSand + 1.0f) * 128.0f + 0.5f);
  const int nq = PFMath::ifloor((kNarrows + 1.0f) * 128.0f + 0.5f);

  cu = 14 + ((sv * 44) >> 8);
  wamp = 16 + ((sv * 90) >> 8);
  con = 110 + ((sv * 120) >> 8);
  nf = 397 - ((nq * 282) >> 8);
  slope = 72 - ((eq * 55) >> 8);
  suni = 120 + ((eq * 100) >> 8);
  patch = 120 + ((eq * 60) >> 8);
  ambk = 200 + ((eq * 110) >> 8);
  warm = 215 + ((eq * 40) >> 8);
  fog = aq > 128 ? ((aq - 128) * (aq - 128)) >> 7 : 0;
  evamp = 60 + ((aq * 195) >> 8);
  bhaze = 4 + ((aq * 40) >> 8);
  ngr = 10 + ((aq * 34) >> 8);
  gapmin = 110000000 - (int)(((int64_t)aq * 94000000) / 256);
  gapspan = gapmin / 2;

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  {
    const uint32_t nsc = sc + us * 12u;
    if (nsc < sc) sch++;
    sc = nsc;
  }
  sd[0] += us * 7u;
  sd[1] += us * 11u;
  sd[2] += us * 5u;
  nw[0] += us * 3u;
  nw[1] += us * 41u;

  // the sun creeps along its way
  const int s0 = SIN[(sd[0] >> 20) & 4095], s1 = SIN[(sd[1] >> 20) & 4095];
  const int e = 84 + ((eq * 20) >> 8);
  hy = e + ((s1 * 3) >> 14);
  slope += (s0 * 8) >> 14;
  hx = 34 + ((s0 * 4) >> 14) - (((hy - 3) * slope) >> 8);
  bw = 4 + ((256 - eq) >> 6);

  // a handful of sand is thrown now and then
  const int32_t usi = (int32_t)us;
  for (int s = 0; s < 2; s++) {
    if (ev[s] >= 0) {
      ev[s] += usi;
      if (ev[s] > 24000000) ev[s] = -1;
    }
  }
  evt -= usi;
  if (evt <= 0) {
    const int s = ev[0] < 0 ? 0 : (ev[1] < 0 ? 1 : (ev[0] > ev[1] ? 0 : 1));
    ev[s] = 0;
    evt = gapmin + (int)(((int64_t)(esp_random() >> 8) * gapspan) / 16777216);
  }
  // and a cloud crosses the sun
  if (cl >= 0) {
    cl += usi;
    if (cl >= 14000000) cl = -1;
  }
  clt -= usi;
  if (clt <= 0) {
    if (cl < 0) cl = 0;
    clt = 50000000 + (int)(((int64_t)(esp_random() >> 8) * 60000000) / 16777216);
  }
  clk = cl < 0 ? 256 : CLD[cl / 1000000 > 14 ? 14 : cl / 1000000];

  // the grains
  int hot = 0;
  for (int s = 0; s < 2; s++)
    if (ev[s] >= 0 && ev[s] < 2400000) hot = 1;
  if (!inited) {
    ev[0] = 1500000;
    evt = 40000000;
    cl = -1;
    for (int i = 0; i < NG; i++) {
      spawn(i, true);
      gl[i] = 300000 + (int)((esp_random() >> 8) % 6000000u);
    }
  }
  for (int i = 0; i < NG; i++) {
    gl[i] -= usi;
    const int sway = (SIN[(gp[i] + (sd[2] >> 21)) & 4095] * 24) >> 14;
    gx[i] += ((gvx[i] + sway) * usi) / 1000000;
    gy[i] += (gvy[i] * usi) / 1000000;
    if (gl[i] <= 0 || gy[i] > ((hy + 6) << 4) || gx[i] < 0 || gx[i] > ((W - 1) << 4)) {
      if (i < ngr && (hot || (esp_random() >> 8) % 100u < 4u)) {
        spawn(i, false);
      } else {
        gl[i] = 0;
        gy[i] = 4000;
      }
    }
  }
  inited = true;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited) {
    PFCanvas::present();
    return;
  }
  const int yo = (int)(sch * 4096u + (sc >> 20));
  const int off = yo & 8191;
  const int scy = cu;
  const int wnx = (int)(nw[0] >> 20), wny = (int)(nw[1] >> 20);
  const int yt = 4;
  const int ex = 236 + ((SIN[(sd[1] >> 20) & 4095] * 20) >> 14);

  // what is left of the sand that was thrown, at each row, Q8
  for (int y = 0; y < H; y++) {
    int a = bhaze;
    for (int s = 0; s < 2; s++) {
      const int age = ev[s];
      if (age < 0) continue;
      const int tp = age - (y - yt) * 40000;
      if (tp < 0) continue;
      const int q = tp >> 18;
      a += (DEC[q > 63 ? 63 : q] * evamp) >> 8;
    }
    ENV[y] = (uint8_t)(a > 255 ? 255 : a);
  }

  // the edges of every layer
  for (int y = 0; y < H; y++) {
    const int Y = (y << 4) + off;
    const int Yn = (y << 4) + yo;
    int pl = -1, pr = 100;
    for (int k = 0; k < NL; k++) {
      const int pa = vnoise(Yn + PN1[k], 9, 1, 0) - 128;
      const int pb = vnoise(Yn + PN2[k], 8, 5, 333) - 128;
      const int pw = SIN[(((Y * 36) >> 2) + k * 777) & 4095];
      const int path = (pa * PA1[k] * 5 + pb * PA2[k] * 5) >> 9;
      const int hw = (((HWQ[k] * nf) >> 8) * PINCH[y]) >> 8;
      const int wob = (pw * WF[k]) >> 14;
      int l = (512 + path - hw + wob) >> 4;
      int r = (512 + path + hw + wob) >> 4;
      if (l < pl + 2) l = pl + 2;
      if (r > pr - 2) r = pr - 2;
      if (r < l + 2) r = l + 2;
      pl = l;
      pr = r;
      XL[y * NL + k] = (int16_t)l;
      XR[y * NL + k] = (int16_t)r;
    }
  }

  const int bi = suni, patchk = patch;
  const int fw = fog;
  // the grains are splashed into a map of light first, and each LED takes what is on it
  for (int i = 0; i < NG; i++) {
    if (gl[i] <= 0) continue;
    const int px = gx[i], py = gy[i];
    const int x0 = px >> 4, y0 = py >> 4;
    if (y0 < yt || y0 >= H - 1 || x0 < 0 || x0 >= W - 1) continue;
    const int fx = px & 15, fy = py & 15;
    const int xbg = hx + (((hy - y0) * slope) >> 8);
    const int ax = iabs(x0 - xbg);
    const int wd = bw + ((hy - y0) >> 5) + (fw >> 4);
    if (ax >= wd) continue;
    const int u = (ax * 127) / wd;
    const int lit = (PROF[u] * bi * clk) >> 16;
    GR[y0] = 1;
    GR[y0 + 1] = 1;
    for (int q = 0; q < 4; q++) {
      const int wx = (q & 1) ? fx : 16 - fx, wy = (q & 2) ? fy : 16 - fy;
      const int a = (wx * wy * lit) >> 8;
      const int p = (y0 + (q >> 1)) * W + x0 + (q & 1);
      const int v = GM[p] + a;
      GM[p] = (uint8_t)(v > 255 ? 255 : v);
    }
  }

  const int wamp4 = wamp >> 2, con4 = con >> 2;
  const int warm2 = warm + 20 > 255 ? 255 : warm + 20;
  for (int i = 0; i < 256; i++) {
    ALBC[i] = (uint8_t)(255 - ((ALBT[i] * con) >> 8));
    ALBF[i] = (uint8_t)(255 - ((ALBT[i] * con4) >> 8));
    TRF[i] = (uint16_t)(((i * warm2) >> 8) * 3);
  }
  for (int i = 0; i < 600; i++) {
    const int l = (i * ex) >> 8;
    TRI[i] = (uint16_t)((((l > 255 ? 255 : l) * warm) >> 8) * 3);
  }
  int WB[NL], PB[NL], AH[NL], CS[NL];
  for (int k = 0; k < NL; k++) CS[k] = (scy * CUK[k]) >> 6;
  for (int y = 0; y < H; y++) {
    const int rb = y * NL;
    const int dy2 = (y - hy) * (y - hy) * 3;
    const int hf = (HF[y] * ambk) >> 8;
    const int Y = (y << 4) + off;
    // which layer each LED of the row is in, and how far into it. The nearest wins.
    memset(KS, 255, sizeof(KS));
    int xl = 0;
    for (int q = 0; q < NL; q++) {
      const int e = XL[rb + q];
      for (; xl < e && xl < W; xl++) {
        KS[xl] = (uint8_t)q;
        DS[xl] = (uint8_t)(e - xl);
      }
    }
    int xr = W - 1, prm = 1000;
    for (int q = 0; q < NL; q++) {
      const int e = XR[rb + q];
      if (e < prm) {
        prm = e;
        for (; xr > e; xr--) {
          if (KS[xr] > q) {
            KS[xr] = (uint8_t)q;
            DS[xr] = (uint8_t)(xr - e);
          }
        }
      }
    }
    for (int k = 0; k < NL; k++) {
      WB[k] = (Y >> 1) * 5 + k * 600;
      PB[k] = ((Y * 3) >> 4) + k * 70;
      AH[k] = (AMB[k] * hf) >> 8;
    }
    const bool inBeam = y >= yt && y <= hy;
    const int xb = hx + (((hy - y) * slope) >> 8);
    const int wd = bw + ((hy - y) >> 5) + (fw >> 4);
    const int bx0 = inBeam ? xb - wd + 1 : 1000, bx1 = inBeam ? xb + wd - 1 : -1000;
    const int env = ENV[y];
    const int bf = (hy - y + 1) * 32 > 256 ? 256 : (hy - y + 1) * 32;
    const bool gpr = dy2 < 1024;
    const bool fr = y >= 113;
    const int fL0 = y < 14 ? 255 - y * 8 : 143 - (((y - 14) * 70) >> 6);
    const int fL = (fL0 * (200 + (clk >> 3))) >> 8;
    const int sw = y < 40 ? 200 - y * 5 : 0;
    const int fph = y * scy, fsx = (Y >> 1) * 3;
    for (int x = 0; x < W; x++) {
      const int k = KS[x] == 255 ? -1 : KS[x];
      const int d = DS[x];
      int r, g, b;
      int glw = 0;
      if (gpr) {
        const int t = (x - hx) * (x - hx) * 2 + dy2;
        if (t < 1024) glw = (GL[t >> 2] * patchk) >> 8;
      }
      int dxc = 0;
      if (fr) dxc = iabs(x - 32);
      if (fr && y >= 113 + ((dxc * dxc) >> 6)) {
        // the sand floor
        const int ph = (y * 22 + ((SIN[(x * 43 + y * 9) & 4095] * 30) >> 14)) & 255;
        const int L = ((150 + ((glw * 5) >> 2) - dxc - ((y - 113) >> 1)) * ALBG[ph]) >> 8;
        const int ri = TRI[L];
        r = RAMP[ri]; g = RAMP[ri + 1]; b = RAMP[ri + 2];
      } else if (k < 0) {
        // the far wall at the end of the passage, banded across
        const int ph = (fph + ((SIN[(x * 29 + fsx) & 4095] * wamp4) >> 14)) & 255;
        int L = (((fL + (glw >> 1)) * ALBF[ph]) >> 8);
        if (L > 255) L = 255;
        const int ri = TRF[L];
        r = RAMP[ri]; g = RAMP[ri + 1]; b = RAMP[ri + 2];
        if (sw > 0) {
          r = (r * (256 - sw) + SKY[0] * sw) >> 8;
          g = (g * (256 - sw) + SKY[1] * sw) >> 8;
          b = (b * (256 - sw) + SKY[2] * sw) >> 8;
        }
      } else {
        // a wall: bands that run with the edge, bent by the swirl of the rock
        const int wr = SIN[(WB[k] + d * 59) & 4095];
        const int ph = (d * CS[k] + PB[k] + ((wr * wamp) >> 14)) & 255;
        const int sh = SH[d > 15 ? 15 : d];
        const int al = ALBC[ph];
        const int al2 = glw ? al + (((255 - al) * glw) >> 8) : al;
        const int L = (((AH[k] * sh) >> 8) + glw + EG[k * 4 + (d > 3 ? 3 : d)]) * al2 >> 8;
        const int ri = TRI[L];
        r = RAMP[ri]; g = RAMP[ri + 1]; b = RAMP[ri + 2];
      }
      RB[x * 3] = (uint8_t)r; RB[x * 3 + 1] = (uint8_t)g; RB[x * 3 + 2] = (uint8_t)b;
    }
    // sand in the air: a warm fog, hottest by the shaft, over everything but the nearest wall
    if (fw) {
      for (int x = 0; x < W; x++) {
        if (KS[x] == 0) continue;
        const int pr = 100 - (iabs(x - xb) << 2);
        const int fi = (150 + (pr > 0 ? pr >> 1 : 0)) * 3;
        RB[x * 3] = (uint8_t)((RB[x * 3] * (256 - fw) + RAMP[fi] * fw) >> 8);
        RB[x * 3 + 1] = (uint8_t)((RB[x * 3 + 1] * (256 - fw) + RAMP[fi + 1] * fw) >> 8);
        RB[x * 3 + 2] = (uint8_t)((RB[x * 3 + 2] * (256 - fw) + RAMP[fi + 2] * fw) >> 8);
      }
    }
    // the shaft, in front of everything but the nearest wall
    for (int x = bx0 < 0 ? 0 : bx0, xz = bx1 > W - 1 ? W - 1 : bx1; x <= xz; x++) {
      if (KS[x] == 0) continue;
      const int ax = iabs(x - xb);
      const int u = (ax * 127) / wd;
      const int nz = (NZ[((y - (wny >> 3)) & 63) * 64 + ((x + (wnx >> 4)) & 63)] +
                      NZ[((((y * 2 - (wny >> 2))) & 63) * 64) + (((x * 2) + (wnx >> 3)) & 63)]) >> 1;
      int hz = (env * (96 + nz)) >> 8;
      hz = (hz * PROF[u]) >> 8;
      hz = (hz * bi * clk) >> 13;
      hz = (hz * bf) >> 8;
      if (hz > 255) hz = 255;
      const int br = (hz * 255) >> 8, bg = (hz * 224) >> 8, bb = (hz * 160) >> 8;
      RB[x * 3] = (uint8_t)(255 - (((255 - RB[x * 3]) * (255 - br)) >> 8));
      RB[x * 3 + 1] = (uint8_t)(255 - (((255 - RB[x * 3 + 1]) * (255 - bg)) >> 8));
      RB[x * 3 + 2] = (uint8_t)(255 - (((255 - RB[x * 3 + 2]) * (255 - bb)) >> 8));
    }
    if (GR[y]) {
      for (int x = 0; x < W; x++) {
        const int gm = GM[y * W + x];
        if (!gm) continue;
        GM[y * W + x] = 0;
        if (KS[x] == 0) continue;
        RB[x * 3] = (uint8_t)(255 - (((255 - RB[x * 3]) * (255 - gm)) >> 8));
        RB[x * 3 + 1] = (uint8_t)(255 - (((255 - RB[x * 3 + 1]) * (255 - ((gm * 232) >> 8))) >> 8));
        RB[x * 3 + 2] = (uint8_t)(255 - (((255 - RB[x * 3 + 2]) * (255 - ((gm * 190) >> 8))) >> 8));
      }
    }
    for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, RB[x * 3], RB[x * 3 + 1], RB[x * 3 + 2]);
    GR[y] = 0;
  }
  PFCanvas::present();
}
}  // namespace SlotLight
