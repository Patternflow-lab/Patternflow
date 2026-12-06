// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Black Opal
// Author:  patternflow-lab
// Lineage: play of colour in precious opal, Bragg diffraction from ordered silica spheres (J. V. Sanders, 1964; P. J. Darragh, A. J. Gaskin and J. V. Sanders, 1976); the picture original, pattern round 360
// Twin:    incoming/pattern-study/patterns/black-opal.js (the JavaScript is the source of truth)
//
// The device's copy of Black Opal, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Once a frame every patch of the mosaic that is in view gets its seed
// and lattice for this instant (four sine reads, at most 720 patches). Which
// patch a LED belongs to is the costly part, nine seeds compared, so two rows
// a frame are redone and the rest wait. All of them are redone in the frame
// the Cells knob moves the mosaic. The owner and its distance from the seam
// sit in two buffers taken from PFMem in setup(). A LED then reads its patch.
// Its colour comes from a 256 entry spectrum and its brightness from a 256
// entry bump. No libm call runs after setup(). Nothing is allocated after it.
// The statics come to about 26 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BlackOpal {
const char* NAME = "Black Opal";
const char* const KNOB_LABELS[4] = {"Cells", "Roll", "Dome", "Body"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int GI = 20;  // cells across and down the table; the finest mosaic needs 16 by 29
constexpr int GJ = 36;
constexpr int NC = GI * GJ;

// knobs, opening where the Lab opens them
float kCells = 0.0f;
float kRoll = 2.0f;
float kDome = 0.0f;
float kBody = 0.06f;

// ---------------------------------------------------------------- tables
static int16_t SIN[4096];  // Q14, 4096 steps a turn (Bhaskara's rational formula)
static uint8_t PAL[256 * 3];
static uint8_t BUMP[256];
static uint16_t SEAM[16];
static uint8_t LAMT[256];

static const int SK[10][4] = {
    {0, 70, 0, 130},   {30, 100, 30, 255}, {60, 0, 70, 255},   {90, 0, 210, 255},  {115, 0, 255, 130},
    {135, 50, 255, 0}, {160, 235, 255, 0}, {185, 255, 150, 0}, {215, 255, 30, 0},  {255, 150, 0, 20},
};
static const int CWK[5] = {1280, 1920, 2816, 3328, 2304};
static const int CHK[5] = {1280, 1920, 2816, 6144, 12800};
static const int RXK[3] = {1232, 800, 560};

static uint32_t hsh(uint32_t a, uint32_t b) {
  uint32_t h = a * 374761393u + b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

// ---------------------------------------------------------------- state
static bool inited = false;
static uint32_t T = 0;  // microseconds, wraps
static uint32_t ph[8];
static uint32_t seed = 0;
static uint8_t JX[NC], JY[NC], D0X[NC], D0Y[NC], LAM[NC], RA[NC], RB[NC], PA[NC], PB[NC];
static int8_t GXA[NC], GYA[NC], CG[NC];  // CG: how far a patch's colour runs across it, whichever way the dome and the strain tilt it
static uint8_t BSC[NC], LTC[NC];  // each patch's body shade and its colour's place in the spectrum
static int16_t SX[NC], SY[NC], DX[NC], DY[NC];
static int invW = 5000, invH = 5000, cwm = 2816, ni = 8, nj = 14;
static int kxq = 82, kyq = 41;
static int hx = 0, hy = 0, hsx = 0, hsy = 0, fq = 128, bam = 72, wm = -1;
static int DV2[3 * GI];
static int XQ[W];
// which patch a LED belongs to, and how far it is from the seam: from PFMem in
// setup(), refreshed two rows a frame
static uint16_t* OWN = nullptr;
static uint8_t* E8 = nullptr;
static int gk = -1, gd = -2, fc = 0;
static uint8_t PW[256 * 3];  // the spectrum, paler as the body goes milky
static int32_t evt = 40000000;
static int evk = 0, eve = -1, evx = 0, evy = 0;
static int bR = 4, bG = 5, bB = 12, sgl = 100;

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int s = 0; s < 9; s++) {
    const int* a = SK[s];
    const int* b = SK[s + 1];
    for (int i = a[0]; i <= b[0]; i++) {
      const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
      PAL[i * 3] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
      PAL[i * 3 + 1] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
      PAL[i * 3 + 2] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
    }
  }
  for (int i = 0; i < 256; i++) BUMP[i] = (uint8_t)(((256 - i) * (256 - i) * 255) >> 16);
  for (int i = 0; i < 16; i++) {
    const int t = i > 8 ? 8 : i;
    SEAM[i] = (uint16_t)(6 + ((((t * t * (24 - 2 * t)) >> 1) * 250) >> 8));
  }
  for (int i = 0; i < 256; i++) LAMT[i] = (uint8_t)(40 + ((i * i) >> 9) + ((i * 51) >> 8));

  inited = false;
  T = 0;
  ph[0] = 0x20000000u; ph[1] = 0x50000000u; ph[2] = 0x08000000u; ph[3] = 0x70000000u;
  ph[4] = 0x30000000u; ph[5] = 0x68000000u; ph[6] = 0x40000000u; ph[7] = 0x10000000u;
  invW = 5000; invH = 5000; cwm = 2816; ni = 8; nj = 14;
  kxq = 82; kyq = 41;
  hx = 0; hy = 0; hsx = 0; hsy = 0; fq = 128; bam = 72; wm = -1;
  evt = 40000000; evk = 0; eve = -1; evx = 0; evy = 0;
  bR = 4; bG = 5; bB = 12; sgl = 100;

  if (!OWN) OWN = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * W * H);
  if (!E8) E8 = (uint8_t*)PFMem::alloc(W * H);
  gk = -1; gd = -2; fc = 0;
  seed = esp_random();
  for (int c = 0; c < NC; c++) {
    const uint32_t h1 = hsh((uint32_t)(c * 2 + 1), seed);
    const uint32_t h2 = hsh((uint32_t)(c * 2 + 2), seed ^ 0x5bd1e995u);
    const uint32_t h3 = hsh((uint32_t)(c * 2 + 3), seed ^ 0x2545f491u);
    JX[c] = (uint8_t)(h1 & 255u);
    JY[c] = (uint8_t)((h1 >> 8) & 255u);
    D0X[c] = (uint8_t)((h1 >> 16) & 255u);
    D0Y[c] = (uint8_t)((h1 >> 24) & 255u);
    GXA[c] = (int8_t)((int)(h2 & 255u) - 128);
    GYA[c] = (int8_t)((int)((h2 >> 8) & 255u) - 128);
    LAM[c] = (uint8_t)((h2 >> 16) & 255u);
    BSC[c] = (uint8_t)(160 + (LAM[c] >> 2));
    LTC[c] = LAMT[LAM[c]];
    const int cv = (int)(h2 >> 24), cm = 40 + (((cv & 127) * 64) >> 7);
    CG[c] = (int8_t)((cv & 128) ? -cm : cm);
    RA[c] = (uint8_t)(60u + (h3 % 100u));
    RB[c] = (uint8_t)(55u + ((h3 >> 8) % 100u));
    PA[c] = (uint8_t)((h3 >> 16) & 255u);
    PB[c] = (uint8_t)((h3 >> 24) & 255u);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kCells, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kRoll, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kDome, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &kBody, -1.0f, 1.0f, 2.0f / 48.0f);

  const int kq1 = PFMath::ifloor((kCells + 1.0f) * 128.0f + 0.5f);
  const int rq = PFMath::ifloor(kRoll * 64.0f + 0.5f);
  const int kq3 = PFMath::ifloor((kDome + 1.0f) * 128.0f + 0.5f);
  const int kq4 = PFMath::ifloor((kBody + 1.0f) * 128.0f + 0.5f);

  // the mosaic
  {
    const int s = kq1 >> 6, f = kq1 & 63;  // segment 0..4, 64 steps each
    const int s1 = s > 3 ? 4 : s + 1;
    const int f6 = s > 3 ? 0 : f;
    const int cwq = CWK[s] + (((CWK[s1] - CWK[s]) * f6) >> 6);
    const int chq = CHK[s] + (((CHK[s1] - CHK[s]) * f6) >> 6);
    invW = 16777216 / cwq;
    invH = 16777216 / chq;
    cwm = cwq < chq ? cwq : chq;
    ni = (GI - 2) < ((W * 256) / cwq + 2) ? (GI - 2) : ((W * 256) / cwq + 2);
    nj = (GJ - 2) < ((H * 256) / chq + 2) ? (GJ - 2) : ((H * 256) / chq + 2);
    gk = invW * 16384 + invH;
  }
  // the dome
  {
    const int s = kq3 >> 7, f = kq3 & 127;
    const int s1 = s > 1 ? 2 : s + 1;
    const int f7 = s > 1 ? 0 : f;
    const int rxq = RXK[s] + (((RXK[s1] - RXK[s]) * f7) >> 7);
    kxq = 65536 / rxq;
    kyq = kxq >> 1;
  }
  bam = (kq4 * kq4 * kq4) >> 16;
  {
    const int w = bam >> 1;
    if (w != wm) {
      wm = w;
      for (int i = 0; i < 768; i++) PW[i] = (uint8_t)(((PAL[i] * (256 - wm)) >> 8) + ((255 * wm) >> 8));
    }
  }
  fq = 110 + (bam >> 1);
  bR = 3 + ((bam * 107) >> 8);
  bG = 4 + ((bam * 108) >> 8);
  bB = 10 + ((bam * 120) >> 8);
  sgl = 255 - (bam >> 1);

  // the stone turns
  const int spd = 30 + ((rq * 147) >> 7) + ((rq * rq * 5) >> 10);
  const int amp = 150 + ((rq * 106) >> 8);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  T += us;
  const int ue = (int)((us * (uint32_t)spd) >> 8);
  ph[0] += (uint32_t)ue * 81u;
  ph[1] += (uint32_t)ue * 137u;
  ph[2] += (uint32_t)ue * 240u;
  ph[3] += (uint32_t)ue * 60u;
  ph[4] += (uint32_t)ue * 116u;
  ph[5] += (uint32_t)ue * 328u;
  ph[6] += (uint32_t)ue * 105u;
  ph[7] += (uint32_t)ue * 70u;
  const int hxr = (90 * SIN[ph[0] >> 20] + 60 * SIN[ph[1] >> 20] + 25 * SIN[ph[2] >> 20]) >> 12;  // positions run in quarters of a unit, so the sum of a few slow terms steps a quarter at a time
  const int hyr = (140 * SIN[ph[3] >> 20] + 60 * SIN[ph[4] >> 20] + 20 * SIN[ph[5] >> 20]) >> 12;
  hx = (hxr * amp) >> 8;
  hy = (hyr * amp) >> 8;
  // the glint the polish throws, on a path of its own
  hsx = (150 * SIN[ph[6] >> 20]) >> 12;
  hsy = (190 * SIN[ph[7] >> 20]) >> 12;

  // now and then the stone is rocked and the flash runs across it
  evt -= ue;
  if (eve < 0 && evt <= 0) {
    evk++;
    const uint32_t hh = hsh((uint32_t)evk, seed ^ 0x1b873593u);
    const int a = (int)(hh & 4095u);
    evx = (SIN[(a + 1024) & 4095] * 190) >> 12;
    evy = (SIN[a] * 190) >> 12;
    eve = 0;
    evt = 45000000 + (int)(((int64_t)(hh >> 8) * 70000000) / 16777216);
  }
  int evb = 0;
  if (eve >= 0) {
    eve += (int)us;
    if (eve >= 4500000) eve = -1;
    else evb = SIN[(int)(((int64_t)eve * 2048) / 4500000)];
  }
  hx += (evx * evb) >> 14;
  hy += (evy * evb) >> 14;
  fq += (evb * 50) >> 14;
  fc++;
  inited = true;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !OWN || !E8) {
    PFCanvas::present();
    return;
  }
  const int tI = (int)T;

  // where every patch's seed and lattice are this frame
  for (int cj = 0; cj <= nj; cj++) {
    for (int ci = 0; ci <= ni; ci++) {
      const int c = cj * GI + ci;
      const uint32_t ra = RA[c], rb = RB[c];
      const uint32_t pa = (uint32_t)PA[c] << 24, pb = (uint32_t)PB[c] << 24;
      const int sa = SIN[((uint32_t)tI * ra + pa) >> 20];
      const int sb = SIN[((uint32_t)tI * rb + pb) >> 20];
      const int da = SIN[((uint32_t)tI * (rb + 37u) + pb + 0x55000000u) >> 20];
      const int db = SIN[((uint32_t)tI * (ra + 53u) + pa + 0x2a000000u) >> 20];
      SX[c] = (int16_t)(((ci - 1) << 8) + 40 + ((JX[c] * 176) >> 8) + ((sa * 18) >> 14));
      SY[c] = (int16_t)(((cj - 1) << 8) + 40 + ((JY[c] * 176) >> 8) + ((sb * 18) >> 14));
      DX[c] = (int16_t)((((int)D0X[c] - 128) * 282 >> 6) + ((da * 82) >> 12));
      DY[c] = (int16_t)((((int)D0Y[c] - 128) * 282 >> 6) + ((db * 82) >> 12));
    }
  }

  // which patch each LED belongs to: all of them when the mosaic has changed, else two rows a frame.
  // The seeds drift a few units a second, a LED is twenty units wide, so a row can wait a whole turn of sixty-four frames
  const bool full = gk != gd;
  gd = gk;
  const int ya = full ? 0 : (fc & 63) * 2;
  const int yb = full ? H : ya + 2;
  for (int y = ya; y < yb; y++) {
    const int V = (y * invH) >> 8;
    const int cj = V >> 8;
    // the seeds above, level with and below this row are each a fixed distance from it
    for (int dj = 0; dj < 3; dj++) {
      const int row = (cj + dj) * GI;
      for (int ci = 0; ci <= ni; ci++) {
        const int dv = V - SY[row + ci];
        DV2[dj * GI + ci] = dv * dv;
      }
    }
    for (int x = 0; x < W; x++) {
      const int U = (x * invW) >> 8;
      const int ci = U >> 8;
      int d1 = 1 << 30, d2 = 1 << 30, c1 = 0;
      for (int dj = 0; dj < 3; dj++) {
        const int row = (cj + dj) * GI + ci;
        const int rv = dj * GI + ci;
        for (int di = 0; di < 3; di++) {
          const int du = U - SX[row + di];
          const int d = du * du + DV2[rv + di];
          if (d < d1) { d2 = d1; d1 = d; c1 = row + di; } else if (d < d2) d2 = d;
        }
      }
      const int e8 = ((((d2 - d1) >> 9) * cwm) >> 13);
      OWN[y * W + x] = (uint16_t)c1;
      E8[y * W + x] = (uint8_t)(e8 > 15 ? 15 : e8);
    }
  }

  for (int x = 0; x < W; x++) XQ[x] = (((x - 32) * kxq) >> 2) - hx;
  for (int y = 0; y < H; y++) {
    const int V = (y * invH) >> 8;
    const int Nyr = ((y - 64) * kyq) >> 2;
    const int Ny = Nyr - hy;
    const int sy = Nyr - hsy;
    const int sy4 = 4 * sy * sy;
    const int yo = y * W;
    // along a row the same patch holds for a dozen LEDs, and all that is about the patch is read once
    int cl = -1, sx0 = 0, dxr = 0, gxa = 0, cg = 0, ey = 0, ey2 = 0, ep = 0, ltc = 0, br = 0, bg = 0, bb = 0;
    for (int x = 0; x < W; x++) {
      const int U = (x * invW) >> 8;
      const int c1 = OWN[yo + x];
      if (c1 != cl) {
        cl = c1;
        sx0 = SX[c1];
        dxr = DX[c1];
        gxa = GXA[c1];
        ey = Ny + DY[c1] + ((GYA[c1] * (V - SY[c1])) >> 6);
        ey2 = ey * ey;
        ep = ey * 154;
        ltc = LTC[c1];
        cg = CG[c1];
        // the body itself, each patch a little different
        const int bs = BSC[c1];
        br = (bR * bs) >> 8; bg = (bG * bs) >> 8; bb = (bB * bs) >> 8;
      }
      const int ex = XQ[x] + dxr + ((gxa * (U - sx0)) >> 6);
      const int m = ex * ex + ey2;
      int r = br, g = bg, b = bb;
      if (m < 262144) {
        // and glowing round the flash
        const int bw = (BUMP[m >> 10] * bam) >> 8;
        r += (bw * 70) >> 8; g += (bw * 90) >> 8; b += (bw * 130) >> 8;
      }
      if (m < 611200) {
        const int idx = (m * fq) >> 18;
        if (idx < 256) {
          const int I = (BUMP[idx] * SEAM[E8[yo + x]]) >> 8;
          int li = ltc - (((ex * 205 + ep) * 300) >> 18) + ((cg * (U - sx0)) >> 8);
          li = li < 0 ? 0 : (li > 255 ? 255 : li);
          r += (PW[li * 3] * I) >> 8; g += (PW[li * 3 + 1] * I) >> 8; b += (PW[li * 3 + 2] * I) >> 8;
        }
      }
      // and the polish's glint, over everything
      if (sy4 < 16384) {
        const int sx = XQ[x] + hx - hsx;
        const int ms = (sx * sx + sy4) >> 6;
        if (ms < 256) {
          const int gb = BUMP[ms];
          const int gl = (((gb * gb) >> 8) * sgl) >> 8;
          r += (gl * 255) >> 8; g += (gl * 244) >> 8; b += (gl * 228) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace BlackOpal
