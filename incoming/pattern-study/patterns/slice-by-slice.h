// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slice by Slice
// Author:  patternflow-lab
// Lineage: original, pattern round 592
// Twin:    incoming/pattern-study/patterns/slice-by-slice.js (the JavaScript is the source of truth)
//
// The device's copy of Slice by Slice, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the soft
// knee to the panel, a gloss table and the light by depth, and takes 84 KB from
// PFMem: the shaded rows of a print, 100 rows of 64, the two prints on the
// shelf at half size, and the frame in 16-bit channels. The statics, the resin
// by column among them, come to about 18 KB. A print is shaded once, row by row, as it sets: a row is the
// cross-section of every piece at that height, each piece a ring of 32 points
// with an integer square root and two divisions a facing segment, and each lit
// LED three dot products and one more square root. A slice sets a row or three
// a second, so a tick is a few hundred multiplies; when a knob moves the cached
// rows are redrawn twelve a tick until they catch up. The resin flows one step
// a tick across 54 columns, a few multiplies a column. The first update()
// shades two whole prints for the shelf and the part of the third already up,
// at most 88 rows each. A frame lays the room, the
// resin and the rows from the cache, a few multiplies an LED. No libm call runs
// after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SliceBySlice {
const char* NAME = "Slice by Slice";
const char* const KNOB_LABELS[4] = {"Cure", "Pieces", "Form", "Layers"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t FL = 118;
constexpr int32_t VTOP = 84;
constexpr int32_t VX0 = 3, VX1 = 56;
constexpr int32_t IW = VX1 - VX0 + 1;
constexpr int32_t PX0 = 6, PX1 = 53;
constexpr int ZMAX = 100;
constexpr int NPM = 6;
constexpr int32_t NPIECE[5] = {1, 2, 3, 4, 6};
constexpr int32_t RN0[5] = {176, 128, 86, 66, 44};
constexpr int32_t RES[18] = {236, 150, 40, 228, 48, 62, 214, 66, 176, 56, 112, 236, 40, 192, 186, 74, 206, 104};
constexpr int32_t VFULL = 30 * 16 * IW;
constexpr int32_t VLOW = 28 * 16 * IW;
constexpr int32_t PH_DESC = 0, PH_PRINT = 1, PH_RAISE = 2, PH_DRIP = 3, PH_AWAY = 4, PH_SCRAPE = 5;
constexpr int ND = 8;
constexpr int NB = 3;
constexpr int SW = 29, SH = 50;
constexpr int32_t SHY = 46;
constexpr int NSL = 2;
constexpr int32_t FLOW = 10, DIFF = 16;
constexpr int32_t LX = -115, LY = -141, LZ = 179;
constexpr int32_t HX = -62, HY = -76, HZ = 236;
constexpr int32_t FX = 192, FY = 64, FZ = 156;
constexpr int32_t UVC[3] = {150, 58, 255};
constexpr int32_t POURD[4] = {1, 2, 4, 5};

constexpr int32_t K_TAPER[3] = {215, 40, 30};
constexpr int32_t K_BAMP[3] = {20, 96, 50};
constexpr int32_t K_RIB[3] = {84, 26, 0};
constexpr int32_t K_TWK[3] = {256, 90, 0};
constexpr int32_t K_BLOAT[3] = {176, 256, 318};
constexpr int32_t K_BADD[3] = {0, 0, 12};
constexpr int32_t K_ROUGH[3] = {46, 6, 0};
constexpr int32_t K_GROOVE[3] = {90, 56, 14};
constexpr int32_t K_FAILP[3] = {60, 3, 0};
constexpr int32_t K_UVW[3] = {150, 256, 400};
constexpr int32_t K_UVR[3] = {2, 3, 6};
constexpr int32_t K_L[3] = {4, 16, 48};
constexpr int32_t K_EF[3] = {256, 112, 120};
constexpr int32_t K_LA[3] = {0, 72, 176};

// knobs, opening where the Lab opens them
float cureK = 0.0f;
float piecesK = 2.0f;
float formK = 0.0f;
float layersK = 0.06f;

static int16_t SN[4096];
static uint8_t TM[1024];
static int16_t SPEC[257];
static int16_t ATT[64], RSH[64], UVY[16];

// from PFMem
static int32_t* RC = nullptr;
static int16_t* FB = nullptr;
static int32_t* TB = nullptr;

static int init = 0;
static uint32_t rs = 1;
static int32_t accu = 0;
static uint32_t T = 0;
static int32_t cv = 0, ni = 2, fv = 0, lv = 15, kset = 0;
static int32_t n = 3, L = 16, CT = 50, ET = 22, LA = 72;
static int32_t taper = 40, bamp = 120, rib = 26, twk = 90, spr = 0;
static int32_t bloat = 256, badd = 0, rough = 6, groove = 56, failp = 3, uvw = 256, uvr = 3;
static int32_t ph = PH_PRINT, pt = 0, yb = FL * 16, zc = 0, lift = 0, env = 0, vy = 0, row0 = 0;
static int32_t hp = 80;
static int32_t PH[NPM], PB1[NPM], PB2[NPM], PNR[NPM], PTW[NPM], PPH[NPM], PNA[NPM], PSP[NPM];
static int32_t PJ[NPM], PFZ[NPM], PSL[NPM], PSX0[NPM], PSX1[NPM], PSC[NPM];
static int32_t ci = 0, vol = VFULL, surf = 0, pq = 0, pr = 0, pg = 0, pb = 0;
static int32_t VC[W * 3], VN[W * 3];
static int32_t PCR[NPM], PCG[NPM], PCB[NPM];
static int32_t CR[W], CG[W], CB[W];
static int32_t blade = 0;
static int32_t COV[ZMAX], ROWC[ZMAX * NPM];
static int32_t built = 0;
static int32_t ZB[W], NXB[W], NDB[W], SYB[W], PIB[W], CV[W], UVB[W];
static int32_t DX[ND], DY[ND], DV[ND], DS[ND], DG[ND], DC[ND];
static int32_t BX[NB], BY[NB], BS[NB];
static int32_t ra = 0, rph = 0;
static int32_t tbh = 0, sho = 0;
static int32_t ST[NSL];

static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t at3(const int32_t* Q, int32_t v) {
  return v < 0 ? Q[0] + (((Q[1] - Q[0]) * (v + 256)) >> 8) : Q[1] + (((Q[2] - Q[1]) * v) >> 8);
}
static inline int32_t CS(int32_t i) { return SN[(i + 1024) & 4095]; }

static uint32_t hsh(uint32_t a) {
  uint32_t h = a * 0x9e3779b1u;
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return h;
}

static int32_t isqrt(int32_t nn) {
  if (nn <= 0) return 0;
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > nn) b >>= 2;
  while (b != 0) {
    if (nn >= r + b) {
      nn -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 1024; i++) TM[i] = (uint8_t)(i <= 200 ? i : 200 + (55 * (i - 200)) / (i - 200 + 80));
  for (int32_t i = 0; i <= 256; i++) {
    int32_t v = 65536;
    for (int k = 0; k < 40; k++) v = (v * i) >> 8;
    SPEC[i] = (int16_t)(v >> 8);
  }
  for (int32_t d = 0; d < 64; d++) {
    const int32_t a = 230 - d * 6;
    ATT[d] = (int16_t)(a < 96 ? 96 : a);
    const int32_t b = 148 - d * 3;
    RSH[d] = (int16_t)(b < 72 ? 72 : b);
  }
  for (int32_t k = 0; k < 16; k++) {
    const int32_t a = 256 - k * 26;
    UVY[k] = (int16_t)(a < 0 ? 0 : a);
  }
}

// ---- the knobs ----

static void knobs(int32_t c, int32_t i, int32_t f, int32_t l) {
  cv = c;
  ni = i;
  fv = f;
  lv = l;
  n = NPIECE[ni];
  taper = at3(K_TAPER, fv);
  bamp = at3(K_BAMP, fv);
  rib = at3(K_RIB, fv);
  twk = at3(K_TWK, fv);
  spr = fv > 0 ? fv : 0;
  bloat = at3(K_BLOAT, cv);
  badd = at3(K_BADD, cv);
  rough = at3(K_ROUGH, cv);
  groove = at3(K_GROOVE, cv);
  failp = at3(K_FAILP, cv);
  uvw = at3(K_UVW, cv);
  uvr = at3(K_UVR, cv);
  L = at3(K_L, lv);
  CT = 6 + ((L * 28) >> 4);
  ET = (CT * at3(K_EF, lv)) >> 8;
  LA = at3(K_LA, lv);
}

// ---- a print's pieces ----

static void newPrint() {
  hp = 0;
  const int32_t h0 = 64 + rndi(25);
  for (int i = 0; i < NPM; i++) {
    int32_t h = (h0 * (196 + rndi(61))) >> 8;
    if (h < 34) h = 34;
    PH[i] = h;
    PB1[i] = rndi(4096);
    PB2[i] = rndi(4096);
    PNR[i] = 3 + rndi(5);
    const int32_t tw = 10 + rndi(22);
    PTW[i] = tw * ((rnd() & 1) ? 1 : -1);
    PPH[i] = rndi(4096);
    PNA[i] = 2 + rndi(3);
    PSP[i] = 170 + rndi(87);
    PJ[i] = (int32_t)(rnd() & 0xffff);
    PFZ[i] = 9999;
    PSL[i] = 0;
  }
  for (int i = 0; i < NPM; i++)
    if (PH[i] > hp) hp = PH[i];
  zc = 0;
  built = 0;
  row0 = 0;
  memset(RC, 0, sizeof(int32_t) * ZMAX * W);
  memset(COV, 0, sizeof(COV));
}

static inline int32_t pieceX(int32_t i) { return PX0 * 16 + 8 + ((PX1 - PX0) * 16 * (2 * i + 1)) / (2 * n); }

// the resin at column x, packed
static int32_t vatAt(int32_t x) {
  const int32_t q = (x < VX0 ? VX0 : x > VX1 ? VX1 : x) * 3;
  return ((VC[q] >> 8) << 16) | ((VC[q + 1] >> 8) << 8) | (VC[q + 2] >> 8);
}

static int32_t radius(int32_t i, int32_t u) {
  int32_t S = 256 - ((taper * u) >> 8);
  const int32_t b1 = (bamp * SN[(u * 24 + PB1[i]) & 4095]) >> 14;
  const int32_t b2 = ((bamp >> 1) * SN[(u * 56 + PB2[i]) & 4095]) >> 14;
  S += ((b1 + b2) * S) >> 8;
  if (S < 26) S = 26;
  const int32_t R = (RN0[ni] * S) >> 8;
  return ((R * bloat) >> 8) + badd;
}

static int32_t uAt(int32_t i, int32_t z) {
  const int32_t zq = z * 16 + 8;
  const int32_t zt = L > 8 ? (zq / L) * L + (L >> 1) : zq;
  const int32_t u = (zt * 256) / (PH[i] * 16);
  return u > 256 ? 256 : u < 0 ? 0 : u;
}

static void ring(int32_t i, int32_t cx, int32_t dz, int32_t r, int32_t rd, int32_t nr, int32_t phs, int32_t sy) {
  int32_t px0 = 0, pd0 = 0;
  for (int32_t j = 0; j <= 32; j++) {
    const int32_t th = (j * 128) & 4095;
    const int32_t cr = r + ((((r * rd) >> 8) * CS((nr * th + phs) & 4095)) >> 14);
    const int32_t px = cx + ((cr * CS(th)) >> 14);
    const int32_t pd = dz + ((cr * SN[th]) >> 14);
    if (j > 0) {
      const int32_t nx = pd - pd0, nd = px0 - px;
      if (nd > 0) {
        const int32_t len = isqrt(nx * nx + nd * nd);
        if (len > 0) {
          const int32_t nxn = (nx * 256) / len, ndn = (nd * 256) / len;
          int32_t cs = (px - 8 + 15) >> 4, ce = (px0 - 8) >> 4;
          if (cs < 0) cs = 0;
          if (ce > W - 1) ce = W - 1;
          const int32_t span = px0 - px;
          for (int32_t c = cs; c <= ce; c++) {
            const int32_t t = ((c * 16 + 8 - px) * 256) / span;
            const int32_t dep = pd + (((pd0 - pd) * t) >> 8);
            if (dep > ZB[c]) {
              ZB[c] = dep;
              NXB[c] = nxn;
              NDB[c] = ndn;
              SYB[c] = sy;
              PIB[c] = i;
            }
          }
        }
      }
    }
    px0 = px;
    pd0 = pd;
  }
}

static void buildRow(int32_t z) {
  for (int x = 0; x < W; x++) ZB[x] = -99999;
  for (int32_t i = 0; i < n; i++) {
    if (z >= PH[i] || z >= PFZ[i]) continue;
    const int32_t cx = pieceX(i);
    if (z < 2) {
      ring(i, cx, 0, RN0[ni] + 20, 0, 1, 0, 0);
      continue;
    }
    const int32_t u = uAt(i, z);
    int32_t R = radius(i, u);
    const int32_t k = (z * 16) / L;
    const int32_t jit = (int32_t)(hsh((uint32_t)(i * 977 + k * 131 + PJ[i] * 7)) & 255) - 128;
    R += (R * jit * rough) >> 15;
    const int32_t um = uAt(i, z - 1), up = uAt(i, z + 1);
    int32_t sy = (radius(i, up) - radius(i, um)) * 8;
    // a thick slice flares at its foot, where it lay on the film and the light was strongest
    if (L > 16) {
      const int32_t fl = ((((z * 16) % L) * 2 + 16 - L) * 3 * (L - 16)) / L;
      R += (R * fl) >> 8;
    }
    if (sy > 1024) sy = 1024;
    if (sy < -1024) sy = -1024;
    const int32_t phs = PPH[i] + ((PTW[i] * twk) >> 8) * z;
    const int32_t nr = PNR[i];
    if (spr > 0) {
      const int32_t na = PNA[i];
      const int32_t rA = (R * (256 - ((spr * 110) >> 8))) >> 8;
      const int32_t reach = (((RN0[ni] * 5) >> 2) * PSP[i]) >> 8;
      for (int32_t a = 0; a < na; a++) {
        const int32_t dir = ((a * 2 - (na - 1)) * 256) / (na - 1);
        const int32_t off = (((((spr * dir) >> 8) * ((u * u) >> 8)) >> 8) * reach) >> 8;
        const int32_t nod = (rA * ((bamp * SN[(u * 80 + a * 1300 + PB2[i]) & 4095]) >> 14)) >> 9;
        const int32_t dz = ((a & 1) ? off : -off) >> 2;
        ring(i, cx + off, dz, rA + nod, rib, nr, phs + a * 700, sy);
      }
    } else
      ring(i, cx, 0, R, rib, nr, phs, sy);
  }
  // shade, each piece in the resin it set from
  for (int32_t i = 0; i < n; i++) {
    const int32_t col = ROWC[z * NPM + i];
    int32_t cr = (col >> 16) & 255, cg = (col >> 8) & 255, cb = col & 255;
    if (cv < 0) {
      const int32_t p = -cv;
      cr += ((255 - cr) * p * 90) >> 16;
      cg += ((255 - cg) * p * 90) >> 16;
      cb += ((255 - cb) * p * 90) >> 16;
    } else {
      const int32_t d = 256 - ((cv * 70) >> 8);
      cr = (cr * d) >> 8;
      cg = (cg * d) >> 8;
      cb = (cb * d) >> 8;
    }
    PCR[i] = cr;
    PCG[i] = cg;
    PCB[i] = cb;
  }
  const bool seam = L >= 24 && ((z * 16) % L) < 16;
  const int32_t tg = 40 + (cv < 0 ? (-cv) >> 2 : 0);
  const int o = z * W;
  int32_t cov = 0;
  for (int x = 0; x < W; x++) {
    if (ZB[x] == -99999) {
      RC[o + x] = 0;
      continue;
    }
    cov++;
    const int32_t pi = PIB[x];
    const int32_t cr = PCR[pi], cg = PCG[pi], cb = PCB[pi];
    int32_t nx = NXB[x], ny = SYB[x], nd = NDB[x];
    int32_t l = isqrt(nx * nx + ny * ny + nd * nd);
    if (l < 1) l = 1;
    nx = (nx * 256) / l;
    ny = (ny * 256) / l;
    nd = (nd * 256) / l;
    int32_t df = (nx * LX + ny * LY + nd * LZ) >> 8;
    if (df < 0) df = 0;
    int32_t hs = (nx * HX + ny * HY + nd * HZ) >> 8;
    if (hs < 0) hs = 0;
    if (hs > 256) hs = 256;
    const int32_t sp = SPEC[hs];
    int32_t fd = (nx * FX + ny * FY + nd * FZ) >> 8;
    if (fd < 0) fd = 0;
    const int32_t nz = nd < 0 ? 0 : nd > 256 ? 256 : nd;
    const int32_t rim = ((256 - nz) * (256 - nz)) >> 8;
    int32_t lit = 30 + ((df * 210) >> 8);
    if (seam) lit = (lit * (256 - groove)) >> 8;
    int32_t r = ((cr * (lit + tg)) >> 8) + ((fd * 22) >> 8) + ((sp * 235) >> 8) + ((rim * cr) >> 9);
    int32_t g = ((cg * (lit + tg)) >> 8) + ((fd * 34) >> 8) + ((sp * 230) >> 8) + ((rim * cg) >> 9);
    int32_t b = ((cb * (lit + tg)) >> 8) + ((fd * 52) >> 8) + ((sp * 220) >> 8) + ((rim * cb) >> 9);
    if (r > 255) r = 255;
    if (g > 255) g = 255;
    if (b > 255) b = 255;
    RC[o + x] = (1 << 24) | (r << 16) | (g << 8) | b;
  }
  COV[z] = cov;
}

static void footprint() {
  const int32_t rows = (zc + 15) >> 4;
  for (int x = 0; x < W; x++) CV[x] = 0;
  if (rows > 0) {
    const int o = (rows - 1) * W;
    for (int x = 0; x < W; x++)
      if (RC[o + x]) CV[x] = 1;
  }
  for (int32_t i = 0; i < n; i++)
    if (PSL[i] > 0)
      for (int32_t x = PSX0[i]; x <= PSX1[i]; x++)
        if (x >= 0 && x < W) CV[x] = 1;
  const int32_t r = uvr;
  const int32_t wn = 256 / (2 * r + 1);
  for (int32_t x = 0; x < W; x++) {
    int32_t c = 0;
    for (int32_t k = -r; k <= r; k++) {
      const int32_t q = x + k;
      if (q >= 0 && q < W) c += CV[q];
    }
    UVB[x] = c * wn;
  }
}

static void level() {
  const int32_t sr = surf >> 4;
  int32_t disp = 0;
  const int32_t pbb = yb >> 4;
  if (ph != PH_SCRAPE) {
    for (int32_t y = pbb - 3; y < pbb; y++)
      if (y >= sr) disp += (PX1 - PX0 + 1) * 8;
    const int32_t rows = (zc + 15) >> 4;
    for (int32_t z = 0; z < rows; z++)
      if (pbb + z >= sr) disp += COV[z] * 2;
  }
  surf = FL * 16 - (vol + disp) / IW;
}

// a finished print is set down on the shelf the right way up, at half size, in place of the older one
static void shelve() {
  tbh = (tbh + 1) % NSL;
  int32_t* t = TB + tbh * SW * SH;
  const int32_t rows = (zc + 15) >> 4;
  for (int32_t ty = 0; ty < SH; ty++)
    for (int32_t tx = 0; tx < SW; tx++) {
      int32_t r = 0, g = 0, b = 0, c = 0;
      for (int32_t dz = 0; dz < 2; dz++) {
        const int32_t z = ty * 2 + dz;
        if (z >= rows) continue;
        for (int32_t dx = 0; dx < 2; dx++) {
          const int32_t v = RC[z * W + 3 + tx * 2 + dx];
          if (v) {
            r += (v >> 16) & 255;
            g += (v >> 8) & 255;
            b += v & 255;
            c++;
          }
        }
      }
      t[ty * SW + tx] = c >= 2 ? (1 << 24) | ((r / c) << 16) | ((g / c) << 8) | (b / c) : 0;
    }
  sho = 112;
  ST[tbh] = (int32_t)T;
}

// ---- a tick ----

static void startDrip(int32_t x, int32_t y, int32_t c) {
  for (int k = 0; k < ND; k++)
    if (!DS[k]) {
      DS[k] = 1;
      DX[k] = x;
      DY[k] = y * 16;
      DV[k] = 0;
      DG[k] = 24 + rndi(50);
      DC[k] = c;
      return;
    }
}

static void pour() {
  pq = 1;
  ci = (ci + POURD[rndi(4)]) % 6;
  pr = RES[ci * 3];
  pg = RES[ci * 3 + 1];
  pb = RES[ci * 3 + 2];
}

static void nextPrint() {
  if (!pq) pour();
  newPrint();
  ph = PH_DESC;
  yb = -8 * 16;
}

static void tick() {
  T++;
  const int32_t rows = (zc + 15) >> 4;
  for (int k = 0; k < 12 && built < rows; k++) buildRow(built++);
  ra = (ra * 250) >> 8;
  rph = (rph + 70) & 4095;
  if (sho > 0) sho--;
  const int32_t sr = surf >> 4;
  if (ph == PH_DESC) {
    const bool was = (yb >> 4) - 3 < sr;
    yb += (yb >> 4) < sr - 8 ? 40 : 6;
    if (was && (yb >> 4) - 3 >= sr) ra = 256;
    if (yb >= FL * 16) {
      yb = FL * 16;
      ph = PH_PRINT;
      pt = 0;
    }
  } else if (ph == PH_PRINT) {
    if (pt == 0) {
      const int32_t r0 = (zc + 15) >> 4;
      zc += L;
      if (zc > hp * 16) zc = hp * 16;
      const int32_t r1 = (zc + 15) >> 4;
      for (int32_t i = 0; i < n; i++) {
        const int32_t c = vatAt(pieceX(i) >> 4);
        for (int32_t z = r0; z < r1; z++) ROWC[z * NPM + i] = c;
      }
      for (int32_t i = 0; i < n; i++) {
        if (PFZ[i] < 9999 || r0 >= PH[i]) {
          if (PFZ[i] < 9999 && r0 < PH[i]) PSL[i] += L;
          continue;
        }
        if (rndi(4096) < failp) {
          PFZ[i] = r0;
          PSL[i] = L;
          int32_t x0 = W, x1 = -1;
          const int o = (r0 > 0 ? r0 - 1 : 0) * W;
          const int32_t cx = pieceX(i) >> 4;
          const int32_t hw = (RN0[ni] >> 4) + 2;
          for (int32_t x = cx - hw; x <= cx + hw; x++)
            if (x >= 0 && x < W && RC[o + x]) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
            }
          if (x1 < 0) {
            x0 = cx - 2;
            x1 = cx + 2;
          }
          PSX0[i] = x0;
          PSX1[i] = x1;
          PSC[i] = vatAt(cx);
        }
      }
      row0 = r0;
      for (int32_t z = r0; z < r1; z++) {
        if (built >= z) {
          buildRow(z);
          if (built == z) built = z + 1;
        }
        vol -= COV[z] * 2;
      }
      footprint();
    }
    if (pt < ET) {
      int32_t e = pt * 32;
      const int32_t f = (ET - pt) * 32;
      if (f < e) e = f;
      if (ET >= CT) e = 256;
      env = e > 256 ? 256 : e;
      lift = 0;
    } else {
      env = 0;
      const int32_t LT = CT - ET;
      const int32_t u = pt - ET;
      lift = (LA * SN[(u * 2048) / LT]) >> 14;
      if (u == LT - 1) ra += 40;
    }
    yb = FL * 16 - zc - lift;
    pt++;
    if (pt >= CT) {
      pt = 0;
      if (zc >= hp * 16) {
        ph = PH_RAISE;
        env = 0;
      }
    }
  } else if (ph == PH_RAISE) {
    yb -= 2;
    if ((yb + zc) >> 4 < sr - 5) {
      ph = PH_DRIP;
      pt = 0;
    }
  } else if (ph == PH_DRIP) {
    pt++;
    if ((T & 7) == 0 && rndi(3) == 0) {
      const int32_t i = rndi(n);
      const int32_t z = (i < n ? (PFZ[i] < PH[i] ? PFZ[i] : PH[i]) : 0) - 1;
      if (z > 1) {
        const int o = z * W;
        const int32_t cx = pieceX(i) >> 4;
        int32_t best = -1;
        for (int32_t x = cx - 12; x <= cx + 12; x++)
          if (x >= 0 && x < W && RC[o + x]) {
            if (best < 0 || rndi(3) == 0) best = x;
          }
        if (best >= 0) startDrip(best, (yb >> 4) + z + 1, ROWC[z * NPM + i]);
      }
    }
    if (pt > 230) {
      ph = PH_AWAY;
      vy = 0;
      shelve();
      for (int k = 0; k < ND; k++)
        if (DS[k] == 1) DS[k] = 2;
    }
  } else if (ph == PH_AWAY) {
    if (vy < 24) vy += 2;
    yb -= vy;
    if ((yb + zc) >> 4 < -2) {
      int slab = 0;
      for (int i = 0; i < NPM; i++)
        if (PSL[i] > 0) slab = 1;
      if (slab) {
        ph = PH_SCRAPE;
        blade = 60 * 16;
      } else
        nextPrint();
    }
  } else if (ph == PH_SCRAPE) {
    blade -= 16;
    const int32_t bx = blade >> 4;
    for (int i = 0; i < NPM; i++)
      if (PSL[i] > 0 && PSX1[i] > bx - 2) {
        const int32_t d = PSX1[i] - (bx - 2);
        PSX1[i] -= d;
        PSX0[i] -= d;
      }
    if (bx < -4) {
      for (int i = 0; i < NPM; i++) PSL[i] = 0;
      nextPrint();
    }
  }
  if (!pq && vol < VLOW) pour();
  if (pq) {
    pq++;
    for (int32_t x = VX1 - 3; x <= VX1; x++) {
      VC[x * 3] += (((pr << 8) - VC[x * 3]) * 24) >> 8;
      VC[x * 3 + 1] += (((pg << 8) - VC[x * 3 + 1]) * 24) >> 8;
      VC[x * 3 + 2] += (((pb << 8) - VC[x * 3 + 2]) * 24) >> 8;
    }
    vol += IW;
    if (ra < 150) ra = 150;
    if (vol >= VFULL) {
      vol = VFULL;
      if (pq > 48) pq = 0;
    }
  }
  // the resin creeps from the pour toward the far wall and blurs as it goes
  for (int32_t x = VX0; x <= VX1; x++)
    for (int32_t c = 0; c < 3; c++) {
      const int32_t m = VC[x * 3 + c];
      const int32_t r = x < VX1 ? VC[(x + 1) * 3 + c] : m;
      const int32_t l = x > VX0 ? VC[(x - 1) * 3 + c] : m;
      VN[x * 3 + c] = m + (((r - m) * FLOW + (l + r - 2 * m) * DIFF) >> 8);
    }
  for (int32_t k = VX0 * 3; k < (VX1 + 1) * 3; k++) VC[k] = VN[k];
  for (int k = 0; k < ND; k++) {
    if (DS[k] == 1) {
      if (--DG[k] <= 0) DS[k] = 2;
    } else if (DS[k] == 2) {
      DV[k] += 1;
      DY[k] += DV[k];
      if (DY[k] >> 4 >= sr) {
        DS[k] = 0;
        ra += 50;
      }
    }
  }
  if (ph == PH_PRINT && rndi(1200) == 0) {
    for (int k = 0; k < NB; k++)
      if (!BS[k]) {
        BS[k] = 1;
        BX[k] = VX0 + 2 + rndi(IW - 5);
        BY[k] = (FL - 2) * 16;
        break;
      }
  }
  for (int k = 0; k < NB; k++)
    if (BS[k]) {
      BY[k] -= 2;
      if ((T & 15) == 0) BX[k] += (int32_t)(rnd() & 1) * 2 - 1;
      if (BY[k] >> 4 <= sr) {
        BS[k] = 0;
        ra += 30;
      }
    }
  if (ra > 256) ra = 256;
  level();
}

static inline bool ready() { return RC && FB && TB; }

void setup() {
  tables();
  if (!RC) RC = (int32_t*)PFMem::alloc(sizeof(int32_t) * ZMAX * W);
  if (!FB) FB = (int16_t*)PFMem::alloc(sizeof(int16_t) * W * H * 3);
  if (!TB) TB = (int32_t*)PFMem::alloc(sizeof(int32_t) * NSL * SW * SH);
  if (ready()) {
    memset(RC, 0, sizeof(int32_t) * ZMAX * W);
    memset(TB, 0, sizeof(int32_t) * NSL * SW * SH);
    memset(FB, 0, sizeof(int16_t) * W * H * 3);
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cureK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &piecesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &formK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &layersK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  const int32_t c = knob256(cureK, -256, 256);
  int32_t i = (knob256(piecesK, 0, 1024) + 128) >> 8;
  if (i > 4) i = 4;
  const int32_t f = knob256(formK, -256, 256);
  const int32_t l = knob256(layersK, -256, 256);
  if (!kset || c != cv || i != ni || f != fv || l != lv) {
    kset = 1;
    knobs(c, i, f, l);
    built = 0;
  }
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ci = rndi(6);
    for (int32_t x = 0; x < W; x++) {
      VC[x * 3] = RES[ci * 3] << 8;
      VC[x * 3 + 1] = RES[ci * 3 + 1] << 8;
      VC[x * 3 + 2] = RES[ci * 3 + 2] << 8;
    }
    vol = VFULL - rndi(4) * 16 * IW;
    for (int32_t p = 0; p < 2; p++) {
      newPrint();
      const int32_t q = ((ci + 4 + p) % 6) * 3;
      const int32_t pcol = (RES[q] << 16) | (RES[q + 1] << 8) | RES[q + 2];
      zc = hp * 16;
      for (int32_t k = 0; k < hp * NPM; k++) ROWC[k] = pcol;
      for (int32_t z = 0; z < hp; z++) buildRow(z);
      shelve();
    }
    sho = 0;
    ST[tbh] = -400;
    ST[1 - tbh] = -3200;
    newPrint();
    zc = ((hp * (150 + rndi(40))) >> 8) * 16;
    const int32_t rows = (zc + 15) >> 4;
    const int32_t col = vatAt(VX0);
    for (int32_t k = 0; k < rows * NPM; k++) ROWC[k] = col;
    for (int32_t z = 0; z < rows; z++) buildRow(z);
    built = rows;
    ph = PH_PRINT;
    pt = 1;
    row0 = rows - 1;
    yb = FL * 16 - zc;
    surf = FL * 16 - vol / IW;
    level();
    level();
    footprint();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  int16_t* p = FB + (y * W + x) * 3;
  p[0] = (int16_t)r;
  p[1] = (int16_t)g;
  p[2] = (int16_t)b;
}
static inline void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  int16_t* p = FB + (y * W + x) * 3;
  p[0] = (int16_t)(p[0] + r);
  p[1] = (int16_t)(p[1] + g);
  p[2] = (int16_t)(p[2] + b);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !ready()) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t sr = surf >> 4;
  const int32_t ev = (env * uvw) >> 8;
  // the resin by column, the walls and the room beside the vat taking its nearest
  for (int32_t x = 0; x < W; x++) {
    const int32_t q = (x < VX0 ? VX0 : x > VX1 ? VX1 : x) * 3;
    CR[x] = VC[q] >> 8;
    CG[x] = VC[q + 1] >> 8;
    CB[x] = VC[q + 2] >> 8;
  }
  // the room, the wall above the vat lit by it
  for (int32_t y = 0; y < H; y++) {
    const int32_t gr = 6 + (y >> 5), gg = 7 + (y >> 5), gb = 11 + (y >> 4);
    int32_t gl = 0;
    if (y < sr && y > sr - 44) gl = 44 - (sr - y);
    for (int32_t x = 0; x < W; x++) {
      int32_t r = gr, g = gg, b = gb;
      if (gl > 0 && x >= 2 && x <= 57) {
        r += (CR[x] * gl) >> 7;
        g += (CG[x] * gl) >> 7;
        b += (CB[x] * gl) >> 7;
      }
      put(x, y, r, g, b);
    }
  }
  // the shelf: a new print is lowered into its place, and a print dulls as it cures
  for (int32_t k = 0; k < NSL; k++) {
    const int32_t x0 = k * SW;
    const int32_t lift = k == tbh ? sho : 0;
    const int32_t* t = TB + k * SW * SH;
    int32_t age = (int32_t)(T - (uint32_t)ST[k]) / 48;
    if (age > 100) age = 100;
    const int32_t sh = 230 - ((age * 3) >> 1);
    for (int32_t ty = 0; ty < SH; ty++) {
      const int32_t y = SHY - 1 - ty - lift;
      if (y < 0) break;
      for (int32_t tx = 0; tx < SW; tx++) {
        const int32_t x = x0 + tx;
        if (x < 0 || x >= 58) continue;
        const int32_t c = t[ty * SW + tx];
        if (!c) continue;
        put(x, y, 8 + ((((c >> 16) & 255) * sh) >> 8), 8 + ((((c >> 8) & 255) * sh) >> 8), 12 + (((c & 255) * sh) >> 8));
      }
    }
  }
  for (int32_t x = 0; x < 58; x++) {
    put(x, SHY, 92, 80, 66);
    put(x, SHY + 1, 46, 40, 34);
  }
  for (int32_t y = SHY + 2; y < SHY + 5; y++) {
    put(9, y, 40, 36, 32);
    put(48, y, 40, 36, 32);
  }
  // the lamp housing and the film
  for (int32_t y = FL + 1; y < H; y++)
    for (int32_t x = 0; x < 58; x++) {
      if (y <= FL + 2 && x >= VX0 && x <= VX1) {
        const int32_t u = (ev * UVB[x]) >> 8;
        put(x, y, 8 + ((u * UVC[0]) >> 8), 6 + ((u * UVC[1]) >> 8), 14 + ((u * UVC[2]) >> 8));
      } else if (y == FL + 3)
        put(x, y, 64, 64, 72);
      else
        put(x, y, 26, 26, 32);
    }
  for (int32_t x = VX0; x <= VX1; x++) put(x, FL, 46, 46, 54);
  // the resin
  for (int32_t y = sr; y < FL; y++) {
    if (y < 0) continue;
    const int32_t d = y - sr;
    const int32_t k = RSH[d < 63 ? d : 63];
    const int32_t uy = FL - 1 - y < 16 ? UVY[FL - 1 - y] : 0;
    for (int32_t x = VX0; x <= VX1; x++) {
      const int32_t vr = CR[x], vg = CG[x], vb = CB[x];
      int32_t r = (vr * k) >> 8, g = (vg * k) >> 8, b = (vb * k) >> 8;
      if (uy && ev) {
        const int32_t u = (((ev * UVB[x]) >> 8) * uy) >> 9;
        r += (u * UVC[0]) >> 8;
        g += (u * UVC[1]) >> 8;
        b += (u * UVC[2]) >> 8;
      }
      if (d == 0) {
        int32_t hl = 150 + ((ra * SN[(x * 341 + rph) & 4095]) >> 15);
        hl += ((ra >> 1) * SN[(x * 917 - rph * 2) & 4095]) >> 14;
        if (hl < 60) hl = 60;
        r = ((vr * 150) >> 8) + ((hl * 150) >> 8);
        g = ((vg * 150) >> 8) + ((hl * 140) >> 8);
        b = ((vb * 150) >> 8) + ((hl * 130) >> 8);
      }
      put(x, y, r, g, b);
    }
  }
  // the vat's clear walls
  for (int32_t y = VTOP; y < FL; y++) {
    const bool inr = y >= sr;
    if (inr) {
      put(2, y, 40 + (CR[VX0] >> 2), 40 + (CG[VX0] >> 2), 44 + (CB[VX0] >> 2));
      put(57, y, (40 + (CR[VX1] >> 2)) >> 1, (40 + (CG[VX1] >> 2)) >> 1, (44 + (CB[VX1] >> 2)) >> 1);
    } else {
      put(2, y, 34, 36, 44);
      put(57, y, 17, 18, 22);
    }
  }
  // the pour, down the vat's far side behind the plate
  if (pq) {
    const int32_t nn = pq < 20 ? pq * 6 : 999;
    for (int32_t y = 0; y < sr && y < nn; y++) {
      const int32_t x = 54 + (SN[(uint32_t)(y * 90 + T * 40) & 4095] >> 14);
      put(x, y, (pr * 230) >> 8, (pg * 230) >> 8, (pb * 230) >> 8);
      put(x + 1, y, (pr * 130) >> 8, (pg * 130) >> 8, (pb * 130) >> 8);
      add(x, y, 50, 50, 50);
    }
  }
  // the screw rail and its carriage
  const int32_t pbb = yb >> 4;
  for (int32_t y = 0; y < FL + 3; y++) {
    put(59, y, 16, 16, 20);
    const bool th = ((y * 2 + (yb >> 3)) & 7) < 2;
    put(60, y, th ? 96 : 40, th ? 96 : 40, th ? 108 : 48);
    put(61, y, th ? 60 : 28, th ? 60 : 28, th ? 68 : 34);
    put(62, y, 120, 122, 132);
    put(63, y, 52, 54, 60);
  }
  if (ph != PH_SCRAPE) {
    for (int32_t y = pbb - 6; y < pbb; y++) {
      if (y < 0 || y >= H) continue;
      const bool tp = y == pbb - 6;
      for (int32_t x = 58; x < 64; x++) put(x, y, tp ? 150 : 92, tp ? 150 : 92, tp ? 162 : 104);
    }
    for (int32_t y = pbb - 3; y < pbb; y++) {
      if (y < 0 || y >= H) continue;
      const bool sub = y >= sr && y < FL;
      for (int32_t x = PX0; x < 58; x++) {
        if (x > PX1 && y == pbb - 1) continue;
        int32_t v = y == pbb - 3 ? 150 : y == pbb - 2 ? 104 : 72;
        v += ((x - PX0) * 20) >> 6;
        int32_t r = v, g = v, b = v + 8;
        if (sub) {
          r = ((r * 140) >> 8) + ((CR[x] * 60) >> 8);
          g = ((g * 140) >> 8) + ((CG[x] * 60) >> 8);
          b = ((b * 140) >> 8) + ((CB[x] * 60) >> 8);
        }
        put(x, y, r, g, b);
      }
    }
    const int32_t rows = (zc + 15) >> 4;
    const bool curing = ph == PH_PRINT && env > 0;
    for (int32_t z = 0; z < rows; z++) {
      const int32_t y = pbb + z;
      if (y < 0) continue;
      if (y >= FL) break;
      const int o = z * W;
      const bool sub = y >= sr;
      const int32_t att = sub ? ATT[y - sr < 63 ? y - sr : 63] : 256;
      const int32_t uy = FL - 1 - y < 16 ? UVY[FL - 1 - y] : 0;
      const bool fresh = curing && z >= row0;
      for (int32_t x = 0; x < W; x++) {
        const int32_t c = RC[o + x];
        if (!c) continue;
        int32_t r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
        if (sub) {
          r = ((r * att) >> 8) + ((CR[x] * (256 - att)) >> 9);
          g = ((g * att) >> 8) + ((CG[x] * (256 - att)) >> 9);
          b = ((b * att) >> 8) + ((CB[x] * (256 - att)) >> 9);
        }
        if (uy && ev) {
          const int32_t u = (ev * uy) >> (fresh ? 8 : 9);
          r += (u * UVC[0]) >> 8;
          g += (u * UVC[1]) >> 8;
          b += (u * UVC[2]) >> 8;
        }
        put(x, y, r, g, b);
      }
    }
  }
  // slabs stuck to the film
  for (int i = 0; i < NPM; i++) {
    if (PSL[i] <= 0) continue;
    const int32_t h = (PSL[i] + 15) >> 4;
    const int32_t c = PSC[i];
    const int32_t cr = (c >> 16) & 255, cg = (c >> 8) & 255, cb = c & 255;
    for (int32_t y = FL - h; y < FL; y++) {
      if (y < 0) continue;
      const int32_t s = y == FL - h ? 200 : 120;
      for (int32_t x = PSX0[i]; x <= PSX1[i]; x++) {
        if (x < VX0 || x > VX1) continue;
        int32_t r = (cr * s) >> 8, g = (cg * s) >> 8, b = (cb * s) >> 8;
        if (ev) {
          const int32_t u = (ev * UVY[FL - 1 - y < 15 ? FL - 1 - y : 15]) >> 8;
          r += (u * UVC[0]) >> 8;
          g += (u * UVC[1]) >> 8;
          b += (u * UVC[2]) >> 8;
        }
        put(x, y, r, g, b);
      }
    }
  }
  // the scraper
  if (ph == PH_SCRAPE) {
    const int32_t bx = blade >> 4;
    for (int32_t y = FL - 7; y < FL; y++)
      for (int32_t x = bx; x < bx + 2; x++)
        if (x >= 0 && x < W) put(x, y, x == bx ? 120 : 44, x == bx ? 120 : 44, x == bx ? 130 : 52);
    for (int32_t y = 0; y < FL - 7; y++)
      if (bx + 1 >= 0 && bx + 1 < W && y > FL - 40) put(bx + 1, y, 70, 60, 50);
  }
  // drops and bubbles
  for (int k = 0; k < ND; k++) {
    if (!DS[k]) continue;
    const int32_t x = DX[k], y = DY[k] >> 4;
    const int32_t c = DC[k];
    const int32_t r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    if (y >= 0 && y < H) put(x, y, r, g, b);
    if (DS[k] == 2 && y - 1 >= 0 && y - 1 < H) put(x, y - 1, (r * 150) >> 8, (g * 150) >> 8, (b * 150) >> 8);
    if (y >= 0 && y < H) add(x, y, 60, 60, 60);
  }
  for (int k = 0; k < NB; k++) {
    if (!BS[k]) continue;
    const int32_t x = BX[k], y = BY[k] >> 4;
    if (y < 1 || x < 1 || x >= W) continue;
    add(x, y, 90, 90, 90);
    add(x - 1, y, 40, 40, 40);
    add(x, y - 1, 40, 40, 40);
  }
  const int16_t* p = FB;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, p += 3) {
      int32_t r = p[0], g = p[1], b = p[2];
      if (r < 0) r = 0;
      if (g < 0) g = 0;
      if (b < 0) b = 0;
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      PFCanvas::setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  PFCanvas::present();
}

}  // namespace SliceBySlice
