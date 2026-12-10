// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Flash Spectrum
// Author:  patternflow-lab
// Lineage: Pierre Janssen and Norman Lockyer seeing prominences without an eclipse by setting a spectroscope's slit on the solar limb (1868), the yellow D3 line of helium that has no dark line under it in the Sun's spectrum, William Huggins widening the slit to see a prominence's form (1869) and Charles Young's flash spectrum of the reversing layer (1870); wavelengths, line strengths, the telluric bands and the limb darkening are from memory and rounded; original, pattern round 402
// Twin:    incoming/pattern-study/patterns/flash-spectrum.js (the JavaScript is the source of truth)
//
// The device's copy of Flash Spectrum, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine,
// e to the minus x, the window's width over 257 steps of the dispersion knob,
// the colour of each nanometre and the disc's brightness there, the cosine
// out of the disc by depth, and the 330 dark lines with the width each one
// takes out of the spectrum. The spectrum itself, 576 quarter rows of it, is
// rebuilt only when the dispersion or the slit moves: each line is laid into
// the bins whole when it is narrower than a bin and sampled when it is wider,
// then two box filters stand for the slit and the LED. A frame clears the
// part of the 82 by 32 sky grid the panel can see and lays into it the
// prominences of the three stretches of limb round the slit: a sheet, six
// threads and a loop each, two surges and a row of spicules, each a few
// multiplies a cell. Each of the twelve bright lines gets its own mask up the
// height, value noise read in order so that neighbouring rows share the
// corners they hash. Then one pass over the panel. What a column holds is
// worked out once a frame and the lines a row sees once a row, with the
// row's dimming folded into their colours. A disc LED is a row colour times
// the limb darkening times the spectrum at its Doppler shift; a sky LED adds
// at most six bright lines, each read from the grid at its own shift. No libm
// call runs after setup() and nothing is allocated. PFMem gives the 46 KB the
// lines, the bins, the sky grid and the masks take.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace FlashSpectrum {
const char* NAME = "Flash Spectrum";
const char* const KNOB_LABELS[4] = {"Dispersion", "Slit", "Limb", "Activity"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NB = 576;  // quarter-row bins, rows -8 to 135
constexpr int B0 = 32;   // the bin where row 0 begins
constexpr int PR = 82;   // heights above the limb kept in the sky grid, LEDs
constexpr int PT = 32;   // positions across the slit kept in the sky grid
constexpr int SPMAX = 5040000;  // the whole window, 385 to 700 nm, in sixteenths of a pm
constexpr int L0 = 588600;      // pm, where the dispersion closes in
constexpr int LM = 542500;      // pm, the middle of the whole window
constexpr int NT = 6;    // threads in one prominence
constexpr int NSG = 2;   // surges
constexpr int LC8 = 48 * 256;  // a stretch of limb that may hold a prominence, Q8 LEDs
constexpr int LA8 = 40 * 256;  // a stretch that may hold a spot

// knobs, opening where the Lab opens them
float dispK = 0.0f;
float slitK = 2.0f;
float limbK = 0.0f;
float actK = 0.06f;

static int16_t SIN[1024];
static uint16_t EXPN[4096];
static int32_t SPN[258];
static int SPMIN = 0;
static int16_t SQ1[257];
static int16_t BUMP[65];
static int16_t COLR[321], COLG[321], COLB[321], SUN[321], ULD[321], EXW[321];
static int16_t MUQ[401];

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
  int x = 1;
  while (x * x <= n) x <<= 1;
  int lo = x >> 1;
  int hi = x;
  while (hi - lo > 1) {
    const int m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// a sine of the clock with period p ms and a phase in 1024ths of a turn
static inline int sinT(uint32_t t, uint32_t p, int ph) {
  return SIN[((int)(((t % p) * 1024u) / p) + ph) & 1023];
}

static inline int floorDiv(int a, int b) {
  int q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

// value noise along a line, 0 to 255
static int vn1(int p, int sp, int seed) {
  const int i = floorDiv(p, sp);
  const int f = ((p - i * sp) * 256) / sp;
  const int s = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  const int a = (int)(hashv(i, 5, seed) & 255u);
  const int b = (int)(hashv(i + 1, 5, seed) & 255u);
  return a + (((b - a) * s) >> 8);
}
// value noise on a plane, 0 to 255, positions in Q8 of the lattice
static int vn2(int px, int py, int seed) {
  const int ix = px >> 8;
  const int iy = py >> 8;
  const int fx = px & 255;
  const int fy = py & 255;
  const int sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const int sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const int a = (int)(hashv(ix, iy, seed) & 255u);
  const int b = (int)(hashv(ix + 1, iy, seed) & 255u);
  const int c = (int)(hashv(ix, iy + 1, seed) & 255u);
  const int d = (int)(hashv(ix + 1, iy + 1, seed) & 255u);
  const int ab = a + (((b - a) * sx) >> 8);
  const int cd = c + (((d - c) * sx) >> 8);
  return ab + (((cd - ab) * sy) >> 8);
}

// vn2 read along a row or a column of the lattice in order: the corners two neighbouring
// cells share are hashed once, the answer is vn2's to the last bit
struct VCell {
  int ix, iy, a, b, c, d;
  bool ok;
};
static int vn2c(int px, int py, int seed, VCell& m) {
  const int ix = px >> 8;
  const int iy = py >> 8;
  if (!m.ok || ix != m.ix || iy != m.iy) {
    if (m.ok && iy == m.iy && ix == m.ix + 1) {
      m.a = m.b;
      m.c = m.d;
      m.b = (int)(hashv(ix + 1, iy, seed) & 255u);
      m.d = (int)(hashv(ix + 1, iy + 1, seed) & 255u);
    } else if (m.ok && ix == m.ix && iy == m.iy + 1) {
      m.a = m.c;
      m.b = m.d;
      m.c = (int)(hashv(ix, iy + 1, seed) & 255u);
      m.d = (int)(hashv(ix + 1, iy + 1, seed) & 255u);
    } else {
      m.a = (int)(hashv(ix, iy, seed) & 255u);
      m.b = (int)(hashv(ix + 1, iy, seed) & 255u);
      m.c = (int)(hashv(ix, iy + 1, seed) & 255u);
      m.d = (int)(hashv(ix + 1, iy + 1, seed) & 255u);
    }
    m.ix = ix;
    m.iy = iy;
    m.ok = true;
  }
  const int fx = px & 255;
  const int fy = py & 255;
  const int sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const int sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const int ab = m.a + (((m.b - m.a) * sx) >> 8);
  const int cd = m.c + (((m.d - m.c) * sx) >> 8);
  return ab + (((cd - ab) * sy) >> 8);
}

static void ramp(int16_t* out, const int* knots, int nk, int stride, int col) {
  const int n = nk / stride;
  for (int nm = 380; nm <= 700; nm++) {
    int k = 0;
    while (k + 2 < n && knots[(k + 1) * stride] <= nm) k++;
    const int x0 = knots[k * stride];
    const int x1 = knots[(k + 1) * stride];
    const int v0 = knots[k * stride + col];
    const int v1 = knots[(k + 1) * stride + col];
    int t = nm - x0;
    if (t < 0) t = 0;
    if (t > x1 - x0) t = x1 - x0;
    out[nm - 380] = (int16_t)(v0 + ((v1 - v0) * t) / (x1 - x0));
  }
}
// the colour of each wavelength as the eye sees a spectrum
static const int CK[] = {
  380, 70, 0, 120, 400, 120, 0, 210, 420, 95, 0, 255, 440, 35, 20, 255, 460, 0, 90, 255, 480, 0, 185, 235,
  495, 0, 250, 165, 510, 0, 255, 70, 530, 70, 255, 0, 555, 165, 255, 0, 575, 255, 232, 0, 590, 255, 165, 0,
  610, 255, 90, 0, 630, 255, 38, 0, 660, 255, 0, 0, 690, 205, 0, 0, 700, 175, 0, 0,
};
// how bright the disc is at each wavelength, and how much darker its edge is there, Q8
static const int SK[] = {380, 120, 400, 160, 430, 195, 460, 236, 500, 250, 550, 255, 600, 246, 650, 226, 700, 196};
static const int UK[] = {380, 226, 700, 122};
// how much more the air takes out of the blue than the red, Q8
static const int EXK[] = {380, 120, 450, 78, 550, 42, 700, 16};

// absorption lines: wavelength pm, core optical depth Q8, Doppler width pm, wing optical depth Q8, wing width in Doppler widths Q4, telluric
static const int32_t NL0[] = {
  393366, 7680, 12, 1536, 640, 0,  // Ca II K
  396847, 6400, 12, 1280, 640, 0,  // Ca II H
  397007, 768, 25, 154, 128, 0,    // H epsilon
  410175, 1024, 25, 205, 160, 0,   // H delta
  422673, 3072, 6, 307, 240, 0,    // Ca I g
  429620, 384, 4, 0, 0, 0, 429910, 512, 4, 0, 0, 0, 430250, 448, 4, 0, 0, 0, 430470, 640, 4, 0, 0, 0,
  430790, 768, 5, 0, 0, 0, 431040, 512, 4, 0, 0, 0, 431420, 448, 4, 0, 0, 0, 431660, 384, 4, 0, 0, 0,  // G band
  434047, 1024, 25, 230, 160, 0,  // H gamma
  438355, 2560, 5, 256, 192, 0,   // Fe I d
  440475, 2048, 5, 154, 160, 0,
  486134, 1280, 25, 307, 160, 0,  // H beta
  489150, 1280, 5, 77, 128, 0, 492050, 1280, 5, 77, 128, 0, 495760, 1280, 5, 77, 128, 0,
  516733, 3072, 6, 384, 320, 0, 517270, 3072, 6, 384, 320, 0, 518362, 3840, 6, 512, 320, 0,  // Mg b
  526955, 2048, 5, 128, 160, 0, 527036, 1792, 5, 128, 160, 0,  // Fe E
  532805, 1536, 5, 0, 0, 0, 537149, 1536, 5, 0, 0, 0, 539713, 1280, 5, 0, 0, 0,
  588995, 5120, 6, 408, 144, 0,  // Na D2
  589592, 4096, 6, 330, 144, 0,  // Na D1
  610272, 1280, 6, 77, 128, 0, 612222, 1280, 6, 77, 128, 0, 616217, 1536, 6, 77, 128, 0,
  630150, 1024, 5, 0, 0, 0, 630250, 1024, 5, 0, 0, 0,
  643907, 1280, 6, 0, 0, 0, 646263, 1024, 6, 0, 0, 0, 649499, 1024, 6, 0, 0, 0,
  656281, 1536, 35, 410, 160, 0,  // H alpha
  // the air's own lines, which do not move with the Sun
  586840, 64, 2, 0, 0, 1, 587730, 77, 2, 0, 0, 1, 588420, 96, 2, 0, 0, 1, 589160, 128, 2, 0, 0, 1,
  589450, 77, 2, 0, 0, 1, 590040, 102, 2, 0, 0, 1, 590610, 64, 2, 0, 0, 1,
  627700, 256, 2, 0, 0, 1, 628000, 307, 2, 0, 0, 1, 628300, 307, 2, 0, 0, 1, 628700, 256, 2, 0, 0, 1,
  629000, 256, 2, 0, 0, 1, 629400, 205, 2, 0, 0, 1, 629800, 154, 2, 0, 0, 1, 630200, 256, 2, 0, 0, 1, 630280, 230, 2, 0, 0, 1,
  649000, 102, 2, 0, 0, 1, 651200, 128, 2, 0, 0, 1, 652400, 102, 2, 0, 0, 1, 653400, 128, 2, 0, 0, 1, 654300, 102, 2, 0, 0, 1,
  686720, 768, 2, 0, 0, 1, 686900, 1024, 2, 0, 0, 1, 687050, 1024, 2, 0, 0, 1, 687250, 896, 2, 0, 0, 1, 687500, 896, 2, 0, 0, 1,
  687800, 768, 2, 0, 0, 1, 688100, 768, 2, 0, 0, 1, 688450, 640, 2, 0, 0, 1, 688800, 512, 2, 0, 0, 1, 689200, 384, 2, 0, 0, 1,
  694400, 384, 2, 0, 0, 1, 695500, 512, 2, 0, 0, 1, 697000, 512, 2, 0, 0, 1, 698500, 384, 2, 0, 0, 1, 699600, 384, 2, 0, 0, 1,
};
constexpr int N0 = (int)(sizeof(NL0) / sizeof(NL0[0])) / 6;
constexpr int NFOREST = 220;
constexpr int NLN = N0 + NFOREST;

// lines that shine above the limb: wavelength pm, weight in the prominence body and in the chromosphere Q8, in a flare Q8, and which atom: 0 hydrogen, 1 the corona's iron, 2 calcium, 3 helium
static const int32_t EM0[] = {
  393366, 100, 235, 200, 2,  // Ca II K
  396847, 90, 215, 180, 2,  // Ca II H
  397007, 40, 60, 40, 0,     // H epsilon
  410175, 62, 82, 60, 0,     // H delta
  434047, 92, 112, 100, 0,   // H gamma
  447148, 34, 30, 30, 3,     // He I
  486134, 132, 152, 150, 0,  // H beta
  501568, 16, 15, 10, 3,     // He I
  530286, 0, 0, 0, 1,        // Fe XIV, the green coronal line
  587562, 96, 72, 120, 3,    // He I D3
  656281, 255, 255, 255, 0,  // H alpha
  667815, 26, 20, 40, 3,     // He I
};
constexpr int NEM = (int)(sizeof(EM0) / sizeof(EM0[0])) / 5;
static int EMR[NEM], EMG[NEM], EMB[NEM];

// the lines, the bins and the sky grid, from PFMem
static int32_t* LLAM = nullptr;
static int32_t* LTC = nullptr;
static int32_t* LWD = nullptr;
static int32_t* LTL = nullptr;
static int32_t* LGW = nullptr;
static int32_t* LTEL = nullptr;
static int32_t* LEWC = nullptr;
static int32_t* LXW = nullptr;
static int32_t* acc = nullptr;
static int32_t* act = nullptr;
static int32_t* psum = nullptr;
static int32_t* tA = nullptr;
static int32_t* tB = nullptr;
static int32_t* pb = nullptr;
static int32_t* pv = nullptr;
static int32_t* ml = nullptr;

static int16_t ts[NB], tt[NB];
static int16_t rowR[H], rowG[H], rowB[H], rowU[H], rowE[H], pureR[H], pureG[H], pureB[H];
static int yi8[NEM], kd[NEM];
static uint8_t rowN[H], rowL[H * 6];
static int16_t swt[1024];
static int16_t hs[PT];
static int cs[W], shf[W], spx[W], flx[W];
static int covx[W], dqx[W], r16x[W], rrx[W];
static int corF[PR];
static int glr[PR], cor[PR];
static int gsp[4], gds[4], grr[4], gbs[4];
static int qz = 256, qh = 256;
static int jcell = 0;
static int cC8[3], cE8[3], cHp[3];
static int gCa = 256, gHe = 256, gFe = 256, gBa = 256, gC = 256, ext = 0;

static bool built = false;
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int keyLo = -1, keyDq = -1, keySq = -1;
static int lo16 = 0, dq16 = 0, dl16 = 0, sq = 1;
static int lx16 = 480, lxs16 = 480, am = 256, haze = 0, fdop = 0;

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  EXPN[0] = 32768;
  for (int i = 0; i < 4095; i++) EXPN[i + 1] = (uint16_t)(((int)EXPN[i] * 32640) >> 15);
  SPN[0] = SPMAX;
  for (int i = 0; i < 257; i++) SPN[i + 1] = (int32_t)(((int64_t)SPN[i] * 64428) / 65536);
  SPMIN = SPN[256];
  for (int u = 0; u <= 256; u++) SQ1[u] = (int16_t)isqrt(65536 - u * u);
  for (int i = 0; i <= 64; i++) BUMP[i] = (int16_t)((16384 + SIN[(i * 8 + 256) & 1023]) >> 7);
  ramp(COLR, CK, (int)(sizeof(CK) / sizeof(CK[0])), 4, 1);
  ramp(COLG, CK, (int)(sizeof(CK) / sizeof(CK[0])), 4, 2);
  ramp(COLB, CK, (int)(sizeof(CK) / sizeof(CK[0])), 4, 3);
  ramp(SUN, SK, (int)(sizeof(SK) / sizeof(SK[0])), 2, 1);
  ramp(ULD, UK, (int)(sizeof(UK) / sizeof(UK[0])), 2, 1);
  ramp(EXW, EXK, (int)(sizeof(EXK) / sizeof(EXK[0])), 2, 1);
  for (int dq = 0; dq <= 400; dq++) {
    const int dd = dq * 565;
    const int m2 = 2 * dd - (((dd >> 4) * (dd >> 4)) >> 12);
    MUQ[dq] = (int16_t)isqrt(m2 >> 4);
  }
  for (int i = 0; i < NEM; i++) {
    const int nm = EM0[i * 5] / 1000 - 380;
    EMR[i] = COLR[nm];
    EMG[i] = COLG[nm];
    EMB[i] = COLB[nm];
  }
}

static void buildLines() {
  for (int i = 0; i < N0; i++) {
    LLAM[i] = NL0[i * 6];
    LTC[i] = NL0[i * 6 + 1];
    LWD[i] = NL0[i * 6 + 2];
    LTL[i] = NL0[i * 6 + 3];
    LGW[i] = (NL0[i * 6 + 4] * NL0[i * 6 + 2]) >> 4;
    LTEL[i] = NL0[i * 6 + 5];
  }
  // the forest of weak lines, thicker toward the violet
  for (int k = 0; k < NFOREST; k++) {
    const int i = N0 + k;
    const uint32_t u = hashv(k, 11, 7001) & 65535u;
    const int w = (int)((u + ((u * u) >> 16)) >> 1);
    LLAM[i] = 385000 + (((w >> 4) * 19687) >> 8);
    const int t = (int)(hashv(k, 12, 7001) & 255u);
    LTC[i] = 18 + ((t * t * t) >> 15);
    LWD[i] = 3 + (int)(hashv(k, 13, 7001) & 3u);
    LTL[i] = 0;
    LGW[i] = 0;
    LTEL[i] = 0;
  }
  for (int i = 0; i < NLN; i++) {
    int s = 0;
    for (int k = -48; k <= 48; k++) {
      const int uq = (k < 0 ? -k : k) * 4;
      const int g = EXPN[(uq * uq) >> 4];
      int tau = (LTC[i] * g) >> 15;
      if (tau > 4095) tau = 4095;
      s += 32768 - EXPN[tau];
    }
    LEWC[i] = (int32_t)((((int64_t)s * (LWD[i] * 16)) >> 4) >> 15);
    LXW[i] = 0;
    if (LTL[i] > 0) {
      const int ratio = (LTL[i] * 256) / 5 - 256;
      const int x = (LGW[i] * isqrt(ratio * 256)) >> 8;
      LXW[i] = x > 4000 ? 4000 : x;
    }
  }
}

void setup() {
  buildTables();
  if (!LLAM) {
    const size_t n = (size_t)NLN * 8 + (size_t)NB * 4 + (size_t)(NB + 1) + (size_t)PR * PT * 2 + (size_t)NEM * PR;
    LLAM = (int32_t*)PFMem::alloc(n * sizeof(int32_t));
    if (!LLAM) return;
    LTC = LLAM + NLN;
    LWD = LTC + NLN;
    LTL = LWD + NLN;
    LGW = LTL + NLN;
    LTEL = LGW + NLN;
    LEWC = LTEL + NLN;
    LXW = LEWC + NLN;
    acc = LXW + NLN;
    act = acc + NB;
    tA = act + NB;
    tB = tA + NB;
    psum = tB + NB;
    pb = psum + (NB + 1);
    pv = pb + PR * PT;
    ml = pv + PR * PT;
    buildLines();
  }
  for (int i = 0; i < PR * PT; i++) pb[i] = pv[i] = 0;
  for (int i = 0; i < NEM * PR; i++) ml[i] = 0;
  for (int i = 0; i < PT; i++) hs[i] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 200000u + (rnd() & 65535u);
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  qz = 256;
  qh = 256;
  keyLo = keyDq = keySq = -1;
  lx16 = lxs16 = 480;
  am = 256;
  haze = 0;
  fdop = 0;
  gCa = gHe = gFe = gBa = gC = 256;
  ext = 0;
  jcell = 0;
  built = true;
}

static void deposit(int32_t* a, int c, int amt) {
  const int c2 = c - 128;
  const int b = c2 >> 8;
  const int fr = c2 & 255;
  if (b < 0 || b >= NB - 1) return;
  a[b] += amt * (256 - fr);
  a[b + 1] += amt * fr;
}

static void boxf(const int32_t* src, int32_t* dst, int n) {
  psum[0] = 0;
  for (int b = 0; b < NB; b++) psum[b + 1] = psum[b] + src[b];
  const int h = n >> 1;
  for (int b = 0; b < NB; b++) {
    int lo = b - h;
    int hi = lo + n;
    if (lo < 0) lo = 0;
    if (hi > NB) hi = NB;
    dst[b] = (psum[hi] - psum[lo]) / (hi - lo);
  }
}

// the dark lines for this window, binned a quarter row at a time, then seen through the slit and one LED
static void buildSpectrum() {
  for (int b = 0; b < NB; b++) acc[b] = act[b] = 0;
  const int lwLo = (lo16 >> 4) - ((B0 * dq16) >> 4);
  const int lwHi = (lo16 >> 4) + (((NB - B0) * dq16) >> 4);
  for (int i = 0; i < NLN; i++) {
    const int lw = LLAM[i];
    const int xc = LWD[i] * 3;
    const int ext = xc > LXW[i] ? xc : LXW[i];
    if (lw + ext < lwLo || lw - ext > lwHi) continue;
    int32_t* a = LTEL[i] ? act : acc;
    const int pb8 = (int)((((int64_t)lw * 16 - lo16) * 256) / dq16) + B0 * 256;
    const int wd16 = LWD[i] * 16;
    const int xc16 = xc * 16;
    if (xc16 * 2 <= dq16) {
      deposit(a, pb8, LEWC[i]);
    } else {
      int step = wd16 >> 2;
      if (step > dq16 >> 1) step = dq16 >> 1;
      if (step < 1) step = 1;
      for (int d = -xc16; d <= xc16; d += step) {
        const int ad = d < 0 ? -d : d;
        const int uq = (ad * 64) / wd16;
        if (uq > 255) continue;
        int tau = (LTC[i] * (int)EXPN[(uq * uq) >> 4]) >> 15;
        if (tau > 4095) tau = 4095;
        const int ab = 32768 - EXPN[tau];
        deposit(a, pb8 + (d * 256) / dq16, (ab * step) >> 15);
      }
    }
    if (LTL[i] > 0) {
      const int g = LGW[i];
      const int g2 = g * g;
      const int xw16 = LXW[i] * 16;
      int step = g * 8;
      if (step > dq16 >> 1) step = dq16 >> 1;
      if (step < 1) step = 1;
      for (int d = -xw16; d <= xw16; d += step) {
        const int dp = d >> 4;
        const int l12 = (int)(((int64_t)4096 * g2) / (g2 + dp * dp));
        int tau = (LTL[i] * l12) >> 12;
        if (tau > 4095) tau = 4095;
        const int ab = 32768 - EXPN[tau];
        deposit(a, pb8 + (d * 256) / dq16, (ab * step) >> 15);
      }
    }
  }
  // the eye resolves the lines finer than an LED does, so a wide window deepens them, seven times at the widest
  const int lc = 256 + ((dq16 - 125) * 256) / 1600;
  for (int pass = 0; pass < 2; pass++) {
    const int32_t* src = pass == 0 ? acc : act;
    for (int b = 0; b < NB; b++) {
      int v = src[b];
      if (v > 100000000) v = 100000000;
      int64_t ab = ((int64_t)v * 16) / dq16;
      ab = (ab * lc) >> 8;
      if (ab > 3890) ab = 3890;
      tA[b] = 4096 - (int)ab;
    }
    boxf(tA, tB, sq);
    boxf(tB, tA, 4);
    int16_t* o = pass == 0 ? ts : tt;
    for (int b = 0; b < NB; b++) o[b] = (int16_t)tA[b];
  }
  // the colour and the edge darkening of each row
  for (int y = 0; y < H; y++) {
    const int l16 = lo16 + y * dl16 + (dl16 >> 1);
    const int nmq = l16 / 4000;
    int n = (nmq >> 2) - 380;
    int f = (nmq & 3) * 64;
    if (n < 0) {
      n = 0;
      f = 0;
    }
    if (n >= 320) {
      n = 319;
      f = 256;
    }
    const int s = SUN[n] + (((SUN[n + 1] - SUN[n]) * f) >> 8);
    const int pr = COLR[n] + (((COLR[n + 1] - COLR[n]) * f) >> 8);
    const int pg = COLG[n] + (((COLG[n + 1] - COLG[n]) * f) >> 8);
    const int pbl = COLB[n] + (((COLB[n + 1] - COLB[n]) * f) >> 8);
    pureR[y] = (int16_t)pr;
    pureG[y] = (int16_t)pg;
    pureB[y] = (int16_t)pbl;
    rowR[y] = (int16_t)((pr * s) >> 8);
    rowG[y] = (int16_t)((pg * s) >> 8);
    rowB[y] = (int16_t)((pbl * s) >> 8);
    rowU[y] = (int16_t)(ULD[n] + (((ULD[n + 1] - ULD[n]) * f) >> 8));
    rowE[y] = (int16_t)(EXW[n] + (((EXW[n + 1] - EXW[n]) * f) >> 8));
  }
  // where each bright line falls, how far a km/s moves it, and which lines can touch each row
  const int s8 = sq * 64;
  const int reach = (s8 >> 1) + 640;
  for (int i = 0; i < NEM; i++) {
    yi8[i] = (int)((((int64_t)EM0[i * 5] * 16 - lo16) * 256) / dl16);
    kd[i] = ((EM0[i * 5] * 7) >> 1) / dl16;
  }
  for (int y = 0; y < H; y++) {
    int n = 0;
    const int yc = y * 256 + 128;
    for (int i = 0; i < NEM && n < 6; i++) {
      int d = yc - yi8[i];
      if (d < 0) d = -d;
      const int dm = (80 * kd[i]) >> 8;
      if (d < reach + dm) rowL[y * 6 + n++] = (uint8_t)i;
    }
    rowN[y] = (uint8_t)n;
  }
  // the slit's window across a line: a box sq quarter rows wide seen through one LED, by distance in 64ths of a row
  const int outer = (s8 + 256) >> 1;
  const int inner = s8 > 256 ? (s8 - 256) >> 1 : (256 - s8) >> 1;
  const int peak = s8 < 256 ? s8 : 256;
  for (int k = 0; k < 1024; k++) {
    const int d = k * 4 + 2;
    int v;
    if (d <= inner) v = peak;
    else if (d >= outer) v = 0;
    else v = (peak * (outer - d)) / (outer - inner);
    swt[k] = (int16_t)v;
  }
}

// a slow wander that never comes back the same, -128 to 127, its lattice spacing in steps of 16 ms
static inline int drift(uint32_t t, int sp, int s) { return vn1((int)(t >> 4), sp, s) - 128; }
// where the slit crosses the limb: it walks along the limb a LED and a half a second, as Lockyer went round it looking for prominences, and the guiding wobbles it
static int thC(uint32_t t, int sd) { return (int)((t >> 4) * 6u) + ((drift(t, 560, sd + 62) * 512) >> 7); }

static inline int envClamp(int a, int b) {
  int e = b < a ? b : a;
  return e > 256 ? 256 : e;
}

// the prominences in the three stretches round the slit: the middle of each, its half width, its height
static void cells(int thc8, int k4) {
  const int seed = seedv;
  const int jc = floorDiv(thc8, LC8);
  jcell = jc;
  for (int m = 0; m < 3; m++) {
    const int j = jc - 1 + m;
    const uint32_t h = hashv(j, 51, seed);
    cC8[m] = j * LC8 + (LC8 >> 1) + (((int)((h >> 8) & 255u) - 128) * 12);
    cE8[m] = (27 + (int)((h >> 16) & 15u) + ((k4 * 10) >> 12)) * 256;
    cHp[m] = ((((30 + (int)((h >> 20) & 15u)) * (256 + ((k4 * 160) >> 12))) >> 8) * qh) >> 8;
  }
}

// lay the prominences, their threads, loops and surges, and the spicules into the sky grid
static void frameSky(uint32_t t, int k4, int thc8, int rlo, int rhi, int tlo, int thi) {
  for (int r = rlo; r <= rhi + 1 && r < PR; r++) {
    for (int k = tlo; k <= thi; k++) {
      pb[r * PT + k] = 0;
      pv[r * PT + k] = 0;
    }
  }
  const int seed = seedv;
  const int qa = 150 + ((k4 * 130) >> 12);
  const int ql = ((k4 * 330) >> 12) - 50;
  const int fdn = (int)(t / 9u);
  const int fth = (int)(t / 40u);
  const int reach8 = (16 - tlo + 3) * 256;
  // the prominence's height and brightness hold steady; what changes is how each line sees it
  const int gH = 270;
  const int gB = (((280 * (256 + ((k4 * 256) >> 12))) >> 8) * qz) >> 8;
  for (int m = 0; m < 3; m++) {
    const int j = jcell - 1 + m;
    const int cc8 = cC8[m];
    const int ce8 = cE8[m];
    const int hp = (cHp[m] * gH) >> 8;
    int dc = thc8 - cc8;
    if (dc < 0) dc = -dc;
    if (dc > ce8 + reach8) continue;
    // the body: a sheet of fine radial strands with a ragged top, sliding slowly down
    for (int k = tlo; k <= thi; k++) {
      const int th8 = thc8 + (k - 16) * 256;
      int dth = th8 - cc8;
      if (dth < 0) dth = -dth;
      int eth = ((ce8 - dth) * 256) / 1280;
      if (eth <= 0) continue;
      if (eth > 256) eth = 256;
      const int top8 = hp * (190 + ((vn1(th8 + 262144 + fth, 2400, seed + 11) * 66) >> 8));
      const int sx = (th8 >> 3) * 5;
      VCell vc;
      vc.ok = false;
      for (int r = rlo; r <= rhi + 1 && r < PR; r++) {
        const int r8 = r * 256 + 128;
        if (r8 >= top8) break;
        int er = ((top8 - r8) * 256) / 1024;
        if (er > 256) er = 256;
        const int sv = vn2c(sx, ((int32_t)((uint32_t)(r8 + fdn) * 37u)) >> 8, seed + 13, vc);
        const int v = (((((((80 + ((sv * sv) >> 8)) * eth) >> 8) * er) >> 8) * gB) >> 8);
        pb[r * PT + k] += v;
      }
    }
    // threads, each lives one cycle of its own length and comes back elsewhere in its prominence
    for (int q = 0; q < NT; q++) {
      const int id = j * 8 + q;
      const int lj = 19000 + q * 2903 + (j & 7) * 1171;
      const uint32_t ttj = t + hashv(id, 31, seed) % (uint32_t)lj;
      const int n = (int)(ttj / (uint32_t)lj);
      const int ph = (int)(ttj - (uint32_t)n * (uint32_t)lj);
      const uint32_t h = hashv(id, n, seed ^ 0x5bd1);
      const int rank = (int)(h >> 24);
      int ga = (qa - rank) * 4;
      if (ga <= 0) continue;
      if (ga > 256) ga = 256;
      const int env = envClamp((ph * 256) / 4000, ((lj - ph) * 256) / 5000);
      const int amp = ((((((160 + (int)((h >> 13) & 127u)) * env) >> 8) * ga) >> 8) * gB) >> 8;
      if (amp <= 0) continue;
      const int th8 = cc8 + ((((int)(h & 4095u) - 2048) * ce8) >> 11);
      const int w8 = 170 + (((int)((h >> 5) & 255u) * 359) >> 8);
      const int rt = ((hp * (140 + (int)((h >> 12) & 127u))) >> 8) + 2;
      const int rb = ((h >> 21) & 3u) == 0 ? 4 + (int)((h >> 23) & 7u) : (int)((h >> 19) & 3u);
      const int vk = 200 + (int)((h >> 7) & 511u);
      const int vlos = (int)((h >> 3) & 31u) - 16;
      const int kseed = (int)(hashv(id, n, 17) & 0xffffu);
      const int flow = (vk * ph) / 1000;
      for (int k = tlo; k <= thi; k++) {
        int d = thc8 + (k - 16) * 256 - th8;
        if (d < 0) d = -d;
        if (d >= w8) continue;
        const int tw = BUMP[(d * 64) / w8];
        const int a0 = (amp * tw) >> 8;
        const int r0 = rb > rlo ? rb : rlo;
        const int r1 = rt < rhi + 1 ? rt : rhi + 1;
        for (int r = r0; r <= r1 && r < PR; r++) {
          int e = (r - rb + 1) * 80;
          const int e2 = (rt - r) * 60 + 40;
          if (e2 < e) e = e2;
          if (e > 256) e = 256;
          if (e <= 0) continue;
          const int kn = 70 + ((vn1(r * 256 + flow, 700, kseed) * 186) >> 8);
          const int v = (((a0 * e) >> 8) * kn) >> 8;
          pb[r * PT + k] += v;
          if (v > 40) pv[r * PT + k] = vlos;
        }
      }
    }
    // a loop arching over the threads when the limb is active
    {
      const int lj = 31000 + (j & 3) * 7919;
      const uint32_t ttj = t + hashv(j, 61, seed) % (uint32_t)lj;
      const int n = (int)(ttj / (uint32_t)lj);
      const int ph = (int)(ttj - (uint32_t)n * (uint32_t)lj);
      const uint32_t h = hashv(j, n, seed ^ 0x2c9b);
      int ga = (ql - (int)((h >> 24) & 255u)) * 3;
      if (ga > 256) ga = 256;
      const int env = envClamp((ph * 256) / 5000, ((lj - ph) * 256) / 6000);
      const int amp = ga > 0 ? ((((150 + (int)((h >> 20) & 63u)) * env) >> 8) * ga) >> 8 : 0;
      if (amp > 0) {
        const int thm8 = cc8 + (((int)(h & 2047u) - 1024) * 3);
        const int a8 = (6 + (int)((h >> 11) % 9u)) * 256;
        const int hl8 = (9 + (int)((h >> 15) % 18u)) * (154 + ((k4 * 102) >> 12));
        const int kseed = (int)(hashv(j, n, 23) & 0xffffu);
        const int flow = (700 * ph) / 1000;
        for (int k = tlo; k <= thi; k++) {
          const int dt8 = thc8 + (k - 16) * 256 - thm8;
          const int ad = dt8 < 0 ? -dt8 : dt8;
          if (ad >= a8 + 384) continue;
          const int kn = 80 + ((vn1(dt8 + 65536 + flow, 600, kseed) * 176) >> 8);
          for (int r = rlo; r <= rhi + 1 && r < PR; r++) {
            const int r8 = r * 256 + 128;
            if (r8 > hl8 + 512) break;
            int best = 0;
            if (ad < a8) {
              const int rc8 = (hl8 * SQ1[(ad * 256) / a8]) >> 8;
              int dr = r8 - rc8;
              if (dr < 0) dr = -dr;
              if (dr < 384) best = BUMP[(dr * 64) / 384];
            }
            if (r8 < hl8) {
              const int tl8 = (a8 * SQ1[(r8 * 256) / hl8]) >> 8;
              int dl = ad - tl8;
              if (dl < 0) dl = -dl;
              if (dl < 384) {
                const int w = BUMP[(dl * 64) / 384];
                if (w > best) best = w;
              }
            }
            if (best > 0) pb[r * PT + k] += (((amp * best) >> 8) * kn) >> 8;
          }
        }
      }
    }
  }
  // surges: a blob thrown up through the slit, its light shifted by its speed; the observer stops to follow it
  const int qs = 70 + ((k4 * 160) >> 12);
  for (int j = 0; j < NSG; j++) {
    const int lj = 26000 + j * 9137;
    const uint32_t ttj = t + hashv(j, 71, seed) % (uint32_t)lj;
    const int n = (int)(ttj / (uint32_t)lj);
    const int ph = (int)(ttj - (uint32_t)n * (uint32_t)lj);
    if (ph >= 15000) continue;
    const uint32_t h = hashv(j, n, seed ^ 0x71e3);
    int ga = (qs - (int)((h >> 24) & 255u)) * 3;
    if (ga <= 0) continue;
    if (ga > 256) ga = 256;
    int env = (ph * 256) / 800;
    if (ph > 8000) env = ((15000 - ph) * 256) / 7000;
    if (env > 256) env = 256;
    const int amp = ((((170 + (int)((h >> 16) & 63u)) * env) >> 8) * ga) >> 8;
    const int v0 = 768 + (int)((h >> 4) & 1023u);
    const int re8 = 512 + (v0 * ph) / 1000 - (((ph * ph) / 1000) * v0) / 26000;
    const int te8 = thc8 + (((int)(h & 511u) - 256) * 4);
    const int rho8 = 512 + (int)((h >> 9) & 255u) + (ph * 256) / 10000;
    const int v1 = (int)((h >> 12) & 127u) - 64;
    const int vl = (v1 * (256 - (ph * 512) / 15000)) >> 8;
    for (int k = tlo; k <= thi; k++) {
      const int dt8 = thc8 + (k - 16) * 256 - te8;
      const int ad = dt8 < 0 ? -dt8 : dt8;
      if (ad >= rho8 + 256) continue;
      for (int r = rlo; r <= rhi + 1 && r < PR; r++) {
        const int dr = r * 256 + 128 - re8;
        int wgt = 0;
        const int q = (dr >> 4) * (dr >> 4) + (dt8 >> 4) * (dt8 >> 4);
        const int dd = isqrt(q) * 16;
        if (dd < rho8) wgt = BUMP[(dd * 64) / rho8];
        // the thin trail it leaves behind it
        if (dr < 0 && ad < 200) {
          const int tw = (BUMP[(ad * 64) / 200] * 70) >> 8;
          if (tw > wgt) wgt = tw;
        }
        if (wgt > 0) {
          pb[r * PT + k] += (amp * wgt) >> 8;
          if (wgt > 60) pv[r * PT + k] = vl;
        }
      }
    }
  }
  // spicules: one per LED along the limb, each rising and falling on its own clock
  const int c0 = thc8 >> 8;
  const int f0 = thc8 & 255;
  const int hk = 256 + ((k4 * 110) >> 12);
  int hPrev = 0;
  for (int k = -1; k < PT; k++) {
    const int c = c0 + k - 16 + 1;
    const int p = 4200 + (int)(hashv(c, 41, seed) % 4600u);
    const uint32_t ttc = t + hashv(c, 42, seed) % (uint32_t)p;
    const int n = (int)(ttc / (uint32_t)p);
    const int ph = (int)(ttc - (uint32_t)n * (uint32_t)p);
    const int hm = ((768 + (int)(hashv(c, n, seed) & 1023u)) * hk) >> 8;
    const int hv = (hm * SIN[(ph * 512) / p]) >> 14;
    if (k >= 0) hs[k] = (int16_t)(hPrev + (((hv - hPrev) * f0) >> 8));
    hPrev = hv;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &dispK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &slitK, 1.0f, 6.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &limbK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &actK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !LLAM) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(dispK * 4096.0f);
  const int t2 = PFMath::ifloor(slitK * 1024.0f);
  const int t3 = PFMath::ifloor(limbK * 4096.0f);
  const int t4 = PFMath::ifloor(actK * 4096.0f);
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
  // the window: its width by the dispersion, its middle sliding from the whole spectrum to the D lines
  const int k1c = k1s < 0 ? 0 : k1s > 4096 ? 4096 : k1s;
  const int si = k1c >> 4;
  const int sf = k1c & 15;
  const int span16 = SPN[si] + (((SPN[si + 1] - SPN[si]) * sf) >> 4);
  const int ndq = span16 >> 9;
  const int ndl = ndq * 4;
  const int q12 = (int)(((int64_t)((span16 - SPMIN) >> 4) * 4096) / ((SPMAX - SPMIN) >> 4));
  const int lc16 = L0 * 16 + (((LM - L0) * q12) >> 12) * 16;
  const int nlo = lc16 - 64 * ndl;
  // the slit, in quarter rows
  int nsq = k2s < 2048 ? 3 + (((k2s - 1024) * 21) >> 10) : 24 + (((k2s - 2048) * 12) >> 10);
  if (nsq < 1) nsq = 1;
  if (nlo != keyLo || ndq != keyDq || nsq != keySq) {
    keyLo = nlo;
    keyDq = ndq;
    keySq = nsq;
    lo16 = nlo;
    dq16 = ndq;
    dl16 = ndl;
    sq = nsq;
    buildSpectrum();
  }
  // below 0 the Sun goes quiet: the prominences sink lower and fade; from 0 up it grows more active
  const int k4q = k4s < -4096 ? -4096 : k4s > 4096 ? 4096 : k4s;
  const int k4c = k4q < 0 ? 0 : k4q;
  qz = k4q < 0 ? 256 + ((k4q * 200) >> 12) : 256;
  qh = k4q < 0 ? 256 + ((k4q * 130) >> 12) : 256;
  const int seed = seedv;
  // the limb: where the knob puts it, a slow wander, and the seeing's quick dance
  const int sa = 90 + ((drift(t, 800, seed + 67) * 166) >> 8) + 83;
  const int jit = (sa * (9 * sinT(t, 2300u, 0) + 5 * sinT(t, 1130u, 333))) >> 22;
  lxs16 = 480 - ((k3s * 640) >> 12) + ((drift(t, 1100, seed + 64) * 24) >> 7) + ((drift(t, 330, seed + 65) * 10) >> 7);
  lx16 = lxs16 + jit;
  am = 256 + ((70 * sinT(t, 307000u, 120)) >> 14);
  // the Sun's height drifts, and the air reddens it
  ext = drift(t, 1600, seed + 76) + 128;
  gC = 140 + (((drift(t, 1350, seed + 77) + 128) * 230) >> 8);
  // the Balmer decrement: how bright the higher hydrogen lines are against H alpha, with the prominence's density
  gBa = 120 + (((drift(t, 1050, seed + 79) + 128) * 300) >> 8);
  // thin cloud drifting over: more scattered light off the disc, everything a little dimmer
  haze = drift(t, 1300, seed + 66) + 128;
  const int thc8 = thC(t, seed);
  cells(thc8, k4c);
  // which part of the sky grid the panel can see
  const int lx = lx16 >> 4;
  int rlo = -lx - 1;
  if (rlo < 0) rlo = 0;
  int rhi = 64 - lx;
  if (rhi > PR - 2) rhi = PR - 2;
  const int hw = (sq >> 3) + 6;
  int tlo = 16 - hw;
  int thi = 16 + hw;
  if (tlo < 0) tlo = 0;
  if (thi > PT - 1) thi = PT - 1;
  if (rhi >= rlo) frameSky(t, k4c, thc8, rlo, rhi, tlo, thi);
  // each line sees the prominence its own way, brighter here and fainter there up its height, and each atom brightens and fades on its own clock
  {
    gCa = 110 + (((drift(t, 1150, seed + 73) + 128) * 290) >> 8);
    gHe = 90 + (((drift(t, 1450, seed + 74) + 128) * 330) >> 8);
    // the green coronal line: faint at solar minimum, strong at maximum
    gFe = ((60 + (((drift(t, 1900, seed + 75) + 128) * 400) >> 8)) * (qz + ((k4c * 160) >> 12))) >> 8;
    const int fl8 = (int)(t / 120u);
    const int sl = (thc8 >> 6) * 3;
    for (int i = 0; i < NEM; i++) {
      VCell vc;
      vc.ok = false;
      for (int r = rlo; r <= rhi + 1 && r < PR; r++) {
        ml[i * PR + r] = 20 + ((vn2c(r * 40 + i * 4000, sl + fl8, seed + 100 + i, vc) * 440) >> 8);
      }
    }
  }
  // scattered light off the disc and the coronal glow, by height
  const int sf2 = sq < 8 ? 256 : sq > 40 ? 768 : 256 + (((sq - 8) * 512) >> 5);
  const int gk = (sf2 * (256 + haze)) >> 8;
  for (int r = 0; r < PR; r++) {
    glr[r] = (((gk * 30) >> 8) * (int)EXPN[r * 51 > 4095 ? 4095 : r * 51]) >> 15;
    cor[r] = (50 * (int)EXPN[r * 12]) >> 15;
  }
  // along the slit on the disc: faculae near the edge, a spot where the slit crosses one, a flare now and then
  // the two spot groups nearest the slit, each in its own stretch of limb: a leader, and when the Sun is
  // active a smaller follower trailing it, both bigger and more often the more active
  const int ja = floorDiv(thc8, LA8);
  const int j0 = thc8 - ja * LA8 < (LA8 >> 1) ? ja - 1 : ja;
  for (int g = 0; g < 2; g++) {
    const int j = j0 + g;
    const uint32_t hsp = hashv(j, 82, seed);
    int spa = ((k4c * 330) >> 12) - 80 + (int)((hsp >> 24) & 63u);
    spa = spa < 0 ? 0 : spa > 256 ? 256 : spa;
    const int ds8 = (5 + (int)((hsp >> 16) % 24u)) * 256;
    const int tsp8 = j * LA8 + (LA8 >> 1) + (((int)((hsp >> 8) & 255u) - 128) * 24);
    const uint32_t hf = hashv(j, 85, seed);
    int fsa = spa - 90 + (int)((hf >> 24) & 63u);
    fsa = fsa < 0 ? 0 : fsa;
    for (int sp = 0; sp < 2; sp++) {
      const int a = sp == 0 ? spa : fsa;
      const int dsx = sp == 0 ? ds8 : ds8 + (((int)((hf >> 8) & 7u) - 3) * 256);
      const int dqs = (dsx < 0 ? 0 : dsx) >> 6;
      // round on the Sun, foreshortened to a sliver across the slit this near the edge
      const int rt8 = sp == 0 ? 3 * 256 + a * 10 : 2 * 256 + a * 7;
      int rr8 = (rt8 * (MUQ[dqs > 400 ? 400 : dqs] + 90)) >> 8;
      if (rr8 < 300) rr8 = 300;
      const int tc8 = sp == 0 ? tsp8 : tsp8 + (12 + (int)((hf >> 16) % 8u)) * 256;
      gsp[g * 2 + sp] = a;
      gds[g * 2 + sp] = dsx;
      grr[g * 2 + sp] = rr8;
      gbs[g * 2 + sp] = ((thc8 - tc8) * 64) / rt8;
    }
  }
  // faculae, bright where the edge is dim, thicker and brighter the more active
  const int fk0 = ((48 + ((k4c * 140) >> 12)) * (100 + drift(t, 1250, seed + 78) + 128)) >> 8;
  const int fk = (fk0 * qz) >> 8;
  const int fth = 110 - ((k4c * 90) >> 12);
  const int lf = 47000;
  const uint32_t tfl = t + hashv(6, 83, seed) % (uint32_t)lf;
  const int nfl = (int)(tfl / (uint32_t)lf);
  const int phf = (int)(tfl - (uint32_t)nfl * (uint32_t)lf);
  const uint32_t hfl = hashv(nfl, 84, seed);
  int fla = ((40 + ((k4c * 200) >> 12)) - (int)(hfl >> 24)) * 3;
  fla = fla < 0 ? 0 : fla > 256 ? 256 : fla;
  int flv = 0;
  if (phf < 1500) flv = (phf * 256) / 1500;
  else if (phf < 24000) flv = EXPN[((phf - 1500) * 256) / 6000] >> 7;
  flv = (flv * fla) >> 8;
  const int wl = phf < 3000 ? ((3000 - phf) * flv) / 3000 : 0;
  const int df8 = (3 + (int)(hfl & 7u)) * 256;
  const int wf8 = 512 + (int)((hfl >> 3) & 511u);
  fdop = 25;
  // what lies on the disc stays put on it; only the edge dances in the seeing
  for (int x = 0; x < W; x++) {
    const int d8 = (lxs16 - x * 16 - 8) * 16;  // depth inside the limb, Q8
    int c = 256;
    int spv = 0;
    int fl = 0;
    int shv = 0;
    if (d8 > -256) {
      if (d8 < 32 * 256) {
        const int fv = vn2(((d8 < 0 ? 0 : d8) * 43) >> 8, (thc8 >> 4) * 3, seed + 7) - fth;
        if (fv > 0) c += (((fv * fk) >> 7) * (32 * 256 - d8)) / (32 * 256);
      }
      for (int g = 0; g < 4; g++) {
        const int bsp = gbs[g];
        if (gsp[g] <= 0 || bsp <= -72 || bsp >= 72) continue;
        const int a = ((d8 - gds[g]) * 64) / grr[g];
        if (a <= -72 || a >= 72) continue;
        const int dn = isqrt(a * a + bsp * bsp);  // 64 is the edge of the penumbra
        if (dn >= 72) continue;
        const int pen = dn < 56 ? 256 : ((72 - dn) * 256) >> 4;
        const int umb = dn < 22 ? 256 : dn < 30 ? ((30 - dn) * 256) >> 3 : 0;
        c = (c * (256 - ((pen * 80) >> 8) - ((umb * 112) >> 8))) >> 8;
        if (pen > spv) spv = pen;
      }
      shv = (spv * 3) >> 8;
      if (flv > 0) {
        int dd = d8 - df8;
        if (dd < 0) dd = -dd;
        if (dd < wf8) {
          fl = (flv * BUMP[(dd * 64) / wf8]) >> 8;
          c += (wl * BUMP[(dd * 64) / wf8]) >> 10;
        }
      }
      // the five-minute ringing and the granules move the lines a fraction of a quarter row
      const int v = ((sinT(t + (uint32_t)(x * 977), 5300u, 0) * 3) >> 14) +
                    (((vn1(x * 256 + (int)(t / 4u), 900, seed + 3) - 128) * 3) >> 7);
      shv += v;
    }
    cs[x] = c;
    spx[x] = spv;
    flx[x] = fl;
    shf[x] = (((shv * kd[NEM - 2]) >> 8) * 4) / 256;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !LLAM) {
    PFCanvas::present();
    return;
  }
  const int dimv = 256 - ((haze * 30) >> 8);
  // setPixel writes through a byte pointer, which could be any of these, so they are read into locals once
  const int gCv = gC;
  const int gCav = gCa;
  const int gHev = gHe;
  const int gBav = gBa;
  const int extv = ext;
  const int amv = am;
  const int fdv = fdop;
  const int32_t* const pbv = pb;
  const int32_t* const pvv = pv;
  const int32_t* const mlv = ml;
  // what a column holds is the same all the way down the panel, so it is worked out once a frame
  const int lxv = lx16;
  const int lxsv = lxs16;
  int c0x[W];
  int xs = W;
  for (int x = 0; x < W; x++) {
    const int dd16 = lxv - x * 16 - 8;
    int cov = dd16 + 8;
    cov = cov < 0 ? 0 : cov > 16 ? 16 : cov;
    covx[x] = cov;
    if (cov < 16 && xs == W) xs = x;
    int dq = (lxsv - x * 16 - 8) >> 2;
    dq = dq < 0 ? 0 : dq > 400 ? 400 : dq;
    dqx[x] = 256 - MUQ[dq];
    int r16 = -dd16;
    if (r16 < 0) r16 = 0;
    int rr = r16 >> 4;
    if (rr > PR - 2) rr = PR - 2;
    r16x[x] = r16;
    rrx[x] = rr;
    // the chromosphere: a bright layer two LEDs thick
    const int r8 = r16 * 16;
    c0x[x] = r8 < 400 ? gCv : r8 < 640 ? ((640 - r8) * gCv) / 240 : 0;
  }
  const int gFev = gFe;
  for (int r = 0; r < PR; r++) corF[r] = (cor[r] * gFev) >> 8;
  // the highest row of the sky grid each position across the slit holds anything in, over the rows the panel reads:
  // past it and past the chromosphere and the spicules a bright line adds nothing
  int topk[PT];
  {
    const int ra = xs < W ? rrx[xs] : 0;
    int rb = (xs < W ? rrx[W - 1] : 0) + 1;
    if (rb > PR - 1) rb = PR - 1;
    for (int k = 0; k < PT; k++) {
      int top = -1;
      for (int r = rb; r >= ra; r--) {
        if (pbv[r * PT + k] != 0) {
          top = r;
          break;
        }
      }
      topk[k] = top;
    }
  }
  int sR[W], sG[W], sB[W];
  for (int y = 0; y < H; y++) {
    const int bc = B0 + 4 * y + 2;
    const int nl = rowN[y];
    const int yc = y * 256 + 128;
    // the thin cloud and the air's reddening, worked into the row's colours once
    const int dimy = (dimv * (256 - ((extv * rowE[y]) >> 8))) >> 8;
    const int cr = (rowR[y] * dimy) >> 8;
    const int cg = (rowG[y] * dimy) >> 8;
    const int cbl = (rowB[y] * dimy) >> 8;
    const int pR = (pureR[y] * dimy) >> 8;
    const int pG = (pureG[y] * dimy) >> 8;
    const int pB = (pureB[y] * dimy) >> 8;
    const int u = rowU[y];
    int tel = tt[bc];
    tel = 4096 - (((4096 - tel) * amv) >> 8);
    const int tFix = ts[bc];
    // the sky: light scattered off the disc, the rainbow faintly carried past the edge,
    // and right at the edge the flash, where every dark line shines instead
    int x = xs;
    for (; x < W; x++) {
      const int r16 = r16x[x];
      const int gl = glr[rrx[x]];
      // the glow only falls with height, so once it and the flash are gone the rest of the row starts dark
      if (gl <= 0 && r16 >= 40) break;
      int sr = 0;
      int sg = 0;
      int sb = 0;
      if (gl > 0) {
        const int v = (((gl * tFix) >> 12) * tel) >> 12;
        sr += (cr * v) >> 8;
        sg += (cg * v) >> 8;
        sb += (cbl * v) >> 8;
      }
      if (r16 < 40) {
        const int fv = ((40 - r16) * 230) / 40;
        const int v = (fv * (4096 - tFix)) >> 12;
        sr += (pR * v) >> 8;
        sg += (pG * v) >> 8;
        sb += (pB * v) >> 8;
      }
      sR[x] = sr;
      sG[x] = sg;
      sB[x] = sb;
    }
    for (; x < W; x++) {
      sR[x] = 0;
      sG[x] = 0;
      sB[x] = 0;
    }
    // then the bright lines this row sees through the slit, one at a time across the sky,
    // each with its colour as the slit and the air pass it
    for (int k = 0; k < nl; k++) {
      const int i = rowL[y * 6 + k];
      const int tf0 = yc - yi8[i];
      const int at = tf0 < 0 ? -tf0 : tf0;
      if ((at >> 2) >= 1024) continue;
      const int sw = swt[at >> 2];
      if (sw == 0) continue;
      int kk0 = 16 + (tf0 >> 8);
      kk0 = kk0 < 0 ? 0 : kk0 > PT - 1 ? PT - 1 : kk0;
      const int wR = (((EMR[i] * sw) >> 8) * dimy) >> 8;
      const int wG = (((EMG[i] * sw) >> 8) * dimy) >> 8;
      const int wB = (((EMB[i] * sw) >> 8) * dimy) >> 8;
      const int fam = EM0[i * 5 + 4];
      const int32_t* const mli = mlv + i * PR;
      if (fam == 1) {
        for (int x = xs; x < W; x++) {
          const int rr = rrx[x];
          const int e = (corF[rr] * mli[rr]) >> 8;
          sR[x] += (wR * e) >> 8;
          sG[x] += (wG * e) >> 8;
          sB[x] += (wB * e) >> 8;
        }
        continue;
      }
      const int gf = fam == 2 ? gCav : fam == 3 ? gHev : i != NEM - 2 ? gBav : 0;
      const int e1 = EM0[i * 5 + 1];
      const int e2 = EM0[i * 5 + 2];
      const int kdi = kd[i];
      const int tk = topk[kk0];
      const int r8lim = 512 + hs[kk0] > 640 ? 512 + hs[kk0] : 640;
      for (int x = xs; x < W; x++) {
        const int rr = rrx[x];
        const int r16 = r16x[x];
        if (rr > tk && r16 * 16 >= r8lim) break;
        const int fr = r16 & 15;
        int kk = kk0;
        const int vv = pvv[rr * PT + kk];
        if (vv != 0) {
          const int tf = tf0 - ((vv * kdi) >> 8);
          kk = 16 + (tf >> 8);
          kk = kk < 0 ? 0 : kk > PT - 1 ? PT - 1 : kk;
        }
        int p = (pbv[rr * PT + kk] * (16 - fr) + pbv[(rr + 1) * PT + kk] * fr) >> 4;
        p = (p * mli[rr]) >> 8;
        if (gf) p = (p * gf) >> 8;
        // and the spicules above the chromosphere
        int c = c0x[x];
        const int r8 = r16 * 16;
        const int hsv = hs[kk];
        if (r8 < 512 + hsv) {
          const int s = ((512 + hsv - r8) * 190) / (hsv + 256);
          if (s > c) c = s;
        }
        const int e = (e1 * (p > 400 ? 400 : p) + e2 * c) >> 8;
        sR[x] += (wR * e) >> 8;
        sG[x] += (wG * e) >> 8;
        sB[x] += (wB * e) >> 8;
      }
    }
    for (x = 0; x < W; x++) {
      const int cov = covx[x];
      int r = 0;
      int g = 0;
      int bl = 0;
      if (cov > 0) {
        // the disc's light, cov sixteenths of the LED inside the limb
        const int ld = 256 - ((u * dqx[x]) >> 8);
        const int iv = (ld * cs[x]) >> 8;
        int b = bc - shf[x];
        b = b < 0 ? 0 : b > NB - 1 ? NB - 1 : b;
        int tv = ts[b];
        const int spv = spx[x];
        if (spv > 0) tv -= (spv * (tv - ((tv * tv) >> 12))) >> 8;
        int v = (((iv * tv) >> 12) * tel) >> 12;
        if (cov < 16) v = (v * cov) >> 4;
        r += (cr * v) >> 8;
        g += (cg * v) >> 8;
        bl += (cbl * v) >> 8;
        const int fl = flx[x];
        if (fl > 0) {
          for (int k = 0; k < nl; k++) {
            const int i = rowL[y * 6 + k];
            const int w = EM0[i * 5 + 3];
            if (w == 0) continue;
            int tf = yc - yi8[i] - ((fdv * kd[i]) >> 8);
            if (tf < 0) tf = -tf;
            const int ki = tf >> 2;
            if (ki >= 1024) continue;
            const int sw = swt[ki];
            if (sw == 0) continue;
            const int e = (((((fl * w) >> 8) * sw) >> 8) * cov) >> 4;
            r += (EMR[i] * e) >> 8;
            g += (EMG[i] * e) >> 8;
            bl += (EMB[i] * e) >> 8;
          }
        }
      }
      if (cov < 16) {
        int sr = sR[x];
        int sg = sG[x];
        int sb = sB[x];
        if (cov > 0) {
          const int cs16 = 16 - cov;
          sr = (sr * cs16) >> 4;
          sg = (sg * cs16) >> 4;
          sb = (sb * cs16) >> 4;
        }
        r += sr;
        g += sg;
        bl += sb;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
    }
  }
  PFCanvas::present();
}

}  // namespace FlashSpectrum
