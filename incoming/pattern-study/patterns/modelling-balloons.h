// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Modelling Balloons
// Author:  patternflow-lab
// Lineage: original, pattern round 549; the propagating bulge of an inflated rubber tube, whose pressure rises, falls and rises again with its radius so that a fat and a thin state stand side by side and the step between them runs at constant pressure (Chater and Hutchinson 1984, Kyriakides and Chang 1990)
// Twin:    incoming/pattern-study/patterns/modelling-balloons.js (the JavaScript is the source of truth)
//
// The device's copy of Modelling Balloons, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The rail runs 60 ticks a second: up to
// five balloons, each a state of a dozen numbers. A frame copies the stage,
// whose lamp is worked out again every sixteen ticks. For each balloon whose
// state has changed it works out the rubber every half LED (about 270
// samples, a few multiplies and table reads each), then the spine every two
// LEDs, and goes over the box around each four-LED piece of spine. A piece
// owns the LEDs between the bisectors at its two joints, so each LED of a
// tube is lit once, and along a row every quantity moves by a step that is
// added, not worked out again. The LEDs a balloon covers, about 800 of them,
// are lit with three table reads of how much light the rubber lets through,
// and the rim is blended over what is behind. No libm call runs after
// setup(), nothing is allocated after it, and the frame, the lamp and the
// rubber come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ModellingBalloons {
const char* NAME = "Modelling Balloons";
const char* const KNOB_LABELS[4] = {"Pinch", "Balloons", "Pump", "Latex"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int WARM = 1500;
constexpr int NB = 5;
constexpr int LMAX = 152;
constexpr int NFM = 2 * LMAX + 4;
constexpr int NSM = (LMAX >> 1) + 2;
constexpr int NWS = 16;
constexpr int NSH = 48;
constexpr int NFL = 8;
constexpr int32_t R0 = 294;
constexpr int32_t LMIN = 269;
constexpr int32_t LWAIST = 180;
constexpr int32_t LIMP = 210;
constexpr int32_t DOWN = 16384;
constexpr int NCOL = 7;
static const int32_t DYE[NCOL][3] = {
    {65413, 63619, 63818},  // red
    {65434, 64772, 63124},  // orange
    {65475, 65352, 63520},  // yellow
    {64118, 65383, 64520},  // green
    {63718, 64772, 65434},  // blue
    {64772, 63619, 65280},  // purple
    {65475, 64671, 65077},  // pink
};

// knobs, opening where the Lab opens them
float pinchK = 0.0f;
float balloonsK = 2.0f;
float pumpK = 0.0f;
float latexK = 0.06f;

static int16_t SIN[1024];
static int16_t SM[257], PIN[257], NZ[257], SQ[1025];
static uint16_t INZ[1025];
static int32_t SPEC[257];
static int16_t SP2[257], QN[1025];
static uint16_t LAMP[2048];
static uint16_t TFL[1536];
static int16_t IRL[1536];
static bool tabled = false;

// from PFMem
static uint16_t* TT = nullptr;    // NCOL * 3 * 512
static int16_t* RUB = nullptr;    // LR, RF, TF, GF, IRF: 5 * NB * NFM
static uint8_t* FB = nullptr;     // NPX * 3
static uint16_t* LG = nullptr;    // NPX
static uint8_t* BG = nullptr;     // NPX * 3
static int32_t lkey = -1, lglow = -1;
static int16_t *LR = nullptr, *RF = nullptr, *TF = nullptr, *GF = nullptr, *IRF = nullptr;

static int init = 0;
static int32_t acc = 0, tk = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t nb = 3, twistOn = 1, Bq = 3072, lockP = 0, sper = 39, nst = 15, lb = 960, fill = 225, bulge = 243, tau0 = 256, glow = 236;
static int32_t LS = LMIN;
static int32_t ph[NB], tm[NB], ax[NB], ay[NB], a0[NB], col[NB], L0[NB], dep[NB];
static int32_t P[NB], st[NB], F[NB], pushA[NB], tw[NB], wd[NB], lk[NB];
static int32_t rdir[NB], fy[NB], fv[NB], spin[NB], sw[NB], sw2[NB], wv[NB], curl[NB];
static int32_t kb[NB], pq[NB], age[NB];
static uint8_t dirty[NB];
static int32_t pk = -1;
static uint8_t popT[NB * (NWS + 1)];
static int32_t SX[NB * NSM], SY[NB * NSM], NSJ[NB];
static int32_t shx[NSH], shy[NSH], shvx[NSH], shvy[NSH], shl[NSH], shc[NSH];
static int32_t shn = 0;
static int32_t flx[NFL], fly[NFL], flt[NFL], flr[NFL];
static int32_t fln = 0;
static int32_t lpa = 0, lpb = 0, lpc = 0;
static int32_t ORD[NB];
static int32_t SGX[NSM], STX[NSM], STY[NSM], SLEN[NSM], SIL[NSM];

static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mulsh(int32_t a, int32_t b, int k) { return (int32_t)(((int64_t)a * b) >> k); }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  uint32_t v = (uint32_t)n;
  uint32_t bit = 1u << ((31 - __builtin_clz(v)) & ~1);
  uint32_t res = 0;
  while (bit) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int32_t)res;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i <= 256; i++) SM[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i <= 256; i++) PIN[i] = (int16_t)isqrt(256 * 256 - (256 - i) * (256 - i));
  for (int i = 0; i <= 1024; i++) SQ[i] = (int16_t)isqrt(i << 8);
  for (int i = 0; i <= 256; i++) NZ[i] = (int16_t)isqrt((256 - i) << 8);
  for (int i = 0; i <= 1024; i++) INZ[i] = (uint16_t)(65536 / imax(i <= 256 ? NZ[i] : 0, 22));
  {
    int64_t v = 65536;
    for (int i = 0; i <= 256; i++) {
      SPEC[i] = (int32_t)v;
      v = (v * 56322) / 65536;
    }
  }
  for (int i = 0; i <= 256; i++) SP2[i] = (int16_t)(((SPEC[i] >> 8) * 236) >> 8);
  for (int i = 0; i <= 1024; i++) QN[i] = (int16_t)(i < 256 ? (NZ[i] * 205) >> 8 : 0);
  for (int i = 0; i < 2048; i++) LAMP[i] = (uint16_t)((256 * 324) / (324 + 4 * i));
  for (int lam = 0; lam < 1536; lam++) TFL[lam] = (uint16_t)((272 << 12) / imax(64, (lam * (256 + (((lam - 256) * 18) >> 8))) >> 8));
  for (int lam = 0; lam < 1536; lam++) IRL[lam] = (int16_t)imin(32767, (1 << 20) / imax(1, (R0 * lam) >> 8));
  tabled = true;
}

static void dyes() {
  for (int c = 0; c < NCOL; c++)
    for (int ch = 0; ch < 3; ch++) {
      int64_t v = 16777216;
      const int64_t m = DYE[c][ch];
      for (int p = 0; p < 512; p++) {
        TT[(c * 3 + ch) * 512 + p] = (uint16_t)(v >> 16);
        v = (v * m) / 65536;
      }
    }
}

static void reset() {
  init = 0;
  acc = 0;
  tk = 0;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15;
  for (int b = 0; b < NB; b++) {
    ph[b] = tm[b] = ax[b] = ay[b] = a0[b] = col[b] = L0[b] = dep[b] = 0;
    P[b] = st[b] = F[b] = pushA[b] = tw[b] = wd[b] = lk[b] = 0;
    rdir[b] = fy[b] = fv[b] = spin[b] = sw[b] = sw2[b] = wv[b] = curl[b] = 0;
    kb[b] = pq[b] = age[b] = 0;
    dirty[b] = 0;
    NSJ[b] = 0;
  }
  for (int i = 0; i < NB * (NWS + 1); i++) popT[i] = 0;
  for (int h = 0; h < NSH; h++) shx[h] = shy[h] = shvx[h] = shvy[h] = shl[h] = shc[h] = 0;
  for (int f = 0; f < NFL; f++) flx[f] = fly[f] = flt[f] = flr[f] = 0;
  shn = fln = 0;
  lpa = lpb = lpc = 0;
  lkey = -1;
  lglow = -1;
  pk = -1;
}

void setup() {
  if (!tabled) tables();
  if (!TT) {
    TT = (uint16_t*)PFMem::alloc(NCOL * 3 * 512 * sizeof(uint16_t));
    if (TT) dyes();
  }
  if (!RUB) RUB = (int16_t*)PFMem::alloc(5 * NB * NFM * sizeof(int16_t));
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!LG) LG = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  if (!BG) BG = (uint8_t*)PFMem::alloc(NPX * 3);
  if (RUB) {
    LR = RUB;
    RF = RUB + NB * NFM;
    TF = RUB + 2 * NB * NFM;
    GF = RUB + 3 * NB * NFM;
    IRF = RUB + 4 * NB * NFM;
  }
  if (TT && RUB && FB && LG && BG) reset();
}

static bool ready() { return TT && RUB && FB && LG && BG; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

// the knobs, read into what a tick and a frame use
static void knobs() {
  const int32_t u3 = k3 + 256;
  nb = 1 + ((k2 + 128) >> 8);
  twistOn = k1 > -154 ? 1 : 0;
  Bq = k1 <= 0 ? 3072 + (-k1 * 2560) / 154 : 3072 - ((k1 * 1024) >> 8);
  lockP = k1 > -77 ? 40 + ((k1 + 77) * 216) / 333 : 0;
  sper = 54 - ((u3 * 30) >> 9);
  nst = 20 - ((u3 * 10) >> 9);
  lb = ((700 + ((u3 * 220) >> 9)) * (256 + ((k4 * 44) >> 8))) >> 8;
  fill = 200 + ((u3 * 51) >> 9);
  bulge = k4 >= 0 ? 243 + ((k4 * 13) >> 8) : 243 + ((k4 * 243) >> 8);
  tau0 = k4 >= 0 ? 256 - ((k4 * 150) >> 8) : 256 + ((-k4 * 240) >> 8);
  glow = k4 >= 0 ? 236 + ((k4 * 60) >> 8) : 236 + ((k4 * 96) >> 8);
}

static void spawn(int b) {
  const int32_t slot = (64 * 256) / nb;
  // the balloons hung before the stage opens keep to the middle of their stretches of rail; later ones can hang over a neighbour
  ax[b] = tk <= WARM ? b * slot + 1536 + rndi(slot - 3072) : clampi(b * slot + rndi(slot + 2048) - 1024, 1024, 63 * 256 - 1024);
  ay[b] = -256;
  a0[b] = DOWN + rndi(5001) - 2500;
  // near an edge a balloon starts and curls away from it (a larger angle turns it to the left)
  const int32_t edge = ax[b] < 12 * 256 ? -1 : ax[b] > 52 * 256 ? 1 : 0;
  if (edge * (a0[b] - DOWN) < 0) a0[b] = 2 * DOWN - a0[b];
  int32_t c = rndi(NCOL);
  for (int i = 0; i < NB; i++)
    if (i != b && ph[i] && col[i] == c) {
      c = (c + 1 + rndi(NCOL - 1)) % NCOL;
      break;
    }
  col[b] = c;
  L0[b] = 116 + rndi(37);
  dep[b] = rndi(65536);
  P[b] = 0; st[b] = 0; F[b] = 0; pushA[b] = 0;
  tw[b] = 0; wd[b] = 0; lk[b] = 0;
  rdir[b] = rndi(2) ? 1 : -1;
  fy[b] = -L0[b] * 128; fv[b] = 0; spin[b] = 0;
  sw[b] = rndi(65536);
  sw2[b] = rndi(65536);
  wv[b] = rndi(65536);
  curl[b] = rndi(201) - 100;
  if (edge * curl[b] < 0) curl[b] = -curl[b];
  kb[b] = (int32_t)(rnd32() & 65535);
  pq[b] = 0; age[b] = 0;
  for (int m = 0; m <= NWS; m++) popT[b * (NWS + 1) + m] = 0;
  ph[b] = 1; tm[b] = 40;
}

// the inflation: where the shoulder stands, Q8 LEDs of rubber; sets the slack part's stretch
static int32_t inflation(int b) {
  const int32_t Pb = P[b], Lt = L0[b] * fill;
  const int32_t nbu = 256 - bulge;
  LS = LMIN + (int32_t)(((int64_t)(lb - LMIN) * nbu * Pb) >> 24);
  const int32_t e8 = nbu * 7, ei = 1 + (e8 >> 8), ef = e8 & 255;
  int32_t pw = 65536;
  for (int i = 0; i < ei; i++) pw = mulsh(pw, Pb, 16);
  const int32_t pw2 = mulsh(pw, Pb, 16);
  pw = pw + (((pw2 - pw) * ef) >> 8);
  return mulsh(Lt, pw, 16) + pushA[b];
}

// what the rubber is doing every half LED along balloon b
static void rubber(int b) {
  const int o = b * NFM, nf = 2 * L0[b] + 2;
  const int32_t Fb = F[b], ls = LS;
  int32_t lbb = lb;
  if (ph[b] == 2) {
    const int32_t sp = st[b], hi = (sper * 140) >> 8;
    if (sp < hi) lbb += (SIN[(sp * 512) / hi] * 28) >> 14;
  }
  const int32_t rbm = (R0 * lbb) >> 8;
  const int32_t hw = imax(96, (rbm * 179) >> 8);
  const int32_t rho = imax(128, (rbm * 230) >> 8);
  const int32_t B = Bq, twb = tw[b], wdb = wd[b];
  const int32_t nw = ph[b] == 4 ? twb + 1 : twb;
  const int32_t invG = (196 << 16) / imax(1, lbb - LMIN), invB = (1 << 24) / B, invRho = (256 << 16) / rho;
  for (int i = 0; i < nf; i++) {
    const int32_t S8 = i * 128;
    int32_t lam;
    if (S8 < 384) {
      lam = 232;
    } else {
      const int32_t e = S8 - Fb;
      lam = e <= -hw ? lbb : e >= hw ? ls : ls + (((lbb - ls) * SM[((hw - e) * 128) / hw]) >> 8);
    }
    const int32_t tipD = imax(0, L0[b] * 256 - S8);
    if (tipD < rho && lam > ls) lam = ls + (((lam - ls) * PIN[(tipD * invRho) >> 16]) >> 8);
    LR[o + i] = (int16_t)lam;
    int32_t g = clampi(60 + (((lam - LMIN) * invG) >> 16), 40, 256);
    int32_t bub = 0;
    if (nw > 0 && S8 >= 512) {
      const int32_t q = ((S8 - 512 + (B >> 1)) * invB) >> 24;
      bub = imin(((S8 - 512) * invB) >> 24, nw);
      for (int32_t j = q - 2; j <= q; j++) {
        if (j < 0 || j >= nw) continue;
        const int32_t pos = 512 + (j + 1) * B;
        const int32_t d = S8 > pos ? S8 - pos : pos - S8;
        if (d >= rho || lam <= LWAIST) continue;
        const int32_t dp = j < twb ? 256 : wdb;
        const int32_t f = 256 - ((dp * (256 - PIN[(d * invRho) >> 16])) >> 8);
        lam = LWAIST + (((lam - LWAIST) * f) >> 8);
        g = (g * (128 + (f >> 1))) >> 8;
      }
    }
    int32_t tf = (tau0 * TFL[lam]) >> 12;
    const int32_t pt = popT[b * (NWS + 1) + bub];
    if (pt > 0) {
      const int32_t k = pt >= 4 ? 256 : pt * 64;
      lam = lam + (((LIMP - lam) * k) >> 8);
      LR[o + i] = (int16_t)lam;  // and the spine lets it hang like slack rubber
      g = 24;
      tf = (tf * 330) >> 8;
      if (tf < 300) tf = 300;
    }
    const int32_t rf = (R0 * lam) >> 8;
    RF[o + i] = (int16_t)rf;
    IRF[o + i] = IRL[lam];
    TF[o + i] = (int16_t)tf;
    GF[o + i] = (int16_t)g;
  }
}

// where balloon b hangs: a spine sample every two LEDs of rubber, Q8 positions
static void spine(int b) {
  const int o = b * NFM, so = b * NSM;
  const int32_t nsj = L0[b] >> 1;
  NSJ[b] = nsj;
  int32_t x = ax[b], y = ay[b] + fy[b];
  const int32_t swing = (sinA(sw[b]) * 900 + sinA(sw2[b]) * 500) >> 14;
  int32_t a = a0[b] + swing + spin[b];
  const int32_t bend = curl[b] + ((sinA(sw2[b] + 21000) * 40) >> 14);
  const int32_t B = Bq, twb = tw[b], wdb = wd[b];
  const int32_t nw = ph[b] == 4 ? twb + 1 : twb;
  int32_t len = 0;
  for (int32_t j = 0; j <= nsj; j++) {
    SX[so + j] = x; SY[so + j] = y; SGX[j] = len;
    const int32_t lam = LR[o + 4 * j];
    const int32_t inf = clampi(((lam - LMIN) * 256) / imax(1, lb - LMIN), 0, 256);
    const int32_t da = ((DOWN - a + 32768) & 65535) - 32768;
    int32_t k = ((bend * inf) >> 8) + ((((SIN[(j * 150 + (wv[b] >> 6)) & 1023] * 1400) >> 14) + ((da * 36) >> 8)) * (256 - inf) >> 8);
    if (nw > 0) {
      const int32_t S8 = j * 512;
      for (int32_t w = 0; w < nw; w++) {
        const int32_t pos = 512 + (w + 1) * B;
        if (pos >= S8 && pos < S8 + 512) {
          const int32_t dp = w < twb ? 256 : wdb;
          const int32_t sg = (kb[b] >> (w & 15)) & 1 ? 1 : -1;
          k += sg * ((dp * (1300 + ((sinA(sw[b] * 2 + w * 9000) * 500) >> 14))) >> 8);
        }
      }
    }
    a += k;
    const int32_t lz = 256 + (((lam - 256) * 18) >> 8);
    const int32_t stp = (512 * lz) >> 8;
    x += (stp * cosA(a)) >> 14;
    y += (stp * sinA(a)) >> 14;
    len += stp;
  }
  const int32_t m = lk[b];
  if (m > 0) {
    const int32_t Ls = imax(512, SGX[nsj]);
    const int32_t rc = (Ls * 10430) >> 16;
    const int32_t aa = a0[b] + swing + spin[b];
    const int32_t cx = SX[so] + ((rc * cosA(aa)) >> 14), cy = SY[so] + ((rc * sinA(aa)) >> 14);
    const int32_t ms = SM[m];
    for (int32_t j = 1; j <= nsj; j++) {
      const int32_t phs = aa + 32768 + rdir[b] * ((SGX[j] * 4096) / Ls) * 16;
      const int32_t rx = cx + ((rc * cosA(phs)) >> 14), ry = cy + ((rc * sinA(phs)) >> 14);
      SX[so + j] += ((rx - SX[so + j]) * ms) >> 8;
      SY[so + j] += ((ry - SY[so + j]) * ms) >> 8;
    }
  }
}

static void burst(int b, int32_t m) {
  const int k = b * (NWS + 1) + m;
  if (popT[k]) return;
  popT[k] = 1;
  inflation(b);
  rubber(b);
  spine(b);
  const int32_t twb = tw[b], B = Bq;
  const int32_t a8 = m == 0 ? 512 : 512 + m * B;
  const int32_t e8 = m >= twb ? F[b] : 512 + (m + 1) * B;
  const int32_t mid = (a8 + e8) >> 1;
  const int32_t j = clampi(mid >> 9, 0, NSJ[b]);
  const int so = b * NSM;
  const int32_t x = SX[so + j], y = SY[so + j];
  const int32_t f = fln;
  flx[f] = x; fly[f] = y; flt[f] = 6;
  flr[f] = 1536 + (((e8 - a8) >> 2) > 1024 ? 1024 : (e8 - a8) >> 2);
  fln = (f + 1) % NFL;
  for (int i = 0; i < 6; i++) {
    const int32_t h = shn;
    const int32_t an = rndi(65536);
    const int32_t sp = 80 + rndi(160);
    shx[h] = x + rndi(1025) - 512;
    shy[h] = y + rndi(1025) - 512;
    shvx[h] = (sp * cosA(an)) >> 14;
    shvy[h] = ((sp * sinA(an)) >> 14) - 40;
    shl[h] = 30 + rndi(30);
    shc[h] = col[b];
    shn = (h + 1) % NSH;
  }
}

static void tick() {
  tk++;
  lpa = (lpa + 7557) & 16777215;
  lpb = (lpb + 4740) & 16777215;
  lpc = (lpc + 1200) & 16777215;
  for (int b = 0; b < NB; b++) {
    sw[b] = (sw[b] + 99) & 65535;
    sw2[b] = (sw2[b] + 64) & 65535;
    wv[b] = (wv[b] + 405) & 65535;
    const int32_t phb = ph[b];
    if (b >= nb) {
      if (phb != 0) { ph[b] = 0; tm[b] = 30; }
      continue;
    }
    if (phb == 0) {
      if (--tm[b] <= 0) spawn(b);
      continue;
    }
    tm[b]--;
    if (phb == 1) {
      fy[b] = -((L0[b] * 128 * tm[b] * tm[b]) / 1600);
      if (tm[b] <= 0) { fy[b] = 0; ph[b] = 2; st[b] = 0; }
    } else if (phb == 2) {
      const int32_t hi = (sper * 140) >> 8;
      if (st[b] < hi) P[b] = imin(65536, P[b] + 65536 / (nst * hi));
      if (++st[b] >= sper) {
        st[b] = 0;
        if (fill > 240 && P[b] > 58000 && rndi(256) < 6) { ph[b] = 7; tm[b] = 0; pq[b] = 0; }
      }
      if (P[b] >= 65536 && ph[b] == 2) { ph[b] = 3; tm[b] = 30; }
    } else if (phb == 3) {
      if (tm[b] <= 0) {
        if (twistOn) { ph[b] = 4; tm[b] = 36; wd[b] = 0; }
        else { ph[b] = 6; tm[b] = 240 + rndi(360); }
      }
    } else if (phb == 4) {
      const int32_t B = Bq;
      if (tm[b] > 12) wd[b] = imin(256, wd[b] + 11);
      if (tm[b] <= 0) {
        const int32_t twb = tw[b];
        tw[b] = twb + 1; wd[b] = 0;
        pushA[b] += (R0 * lb) >> 9;
        const int32_t room = L0[b] * 256 - 768;
        if (F[b] + ((R0 * lb) >> 9) > room) {
          const int32_t which = twb + (rndi(2) ? 0 : 1);
          burst(b, which);
          ph[b] = 6; tm[b] = 240 + rndi(360);
        } else if (512 + (twb + 2) * B >= F[b] - ((R0 * lb) >> 8) || twb + 1 >= NWS) {
          if (rndi(256) < lockP) { ph[b] = 5; tm[b] = 80; }
          else { ph[b] = 6; tm[b] = 240 + rndi(360); }
        } else {
          tm[b] = 36;
        }
      }
    } else if (phb == 5) {
      lk[b] = imin(256, lk[b] + 4);
      if (tm[b] <= 0) { lk[b] = 256; ph[b] = 6; tm[b] = 240 + rndi(360); }
    } else if (phb == 6) {
      age[b]++;
      int32_t young = 0, older = 0;
      for (int i = 0; i < nb; i++) {
        if (i == b) continue;
        if (ph[i] <= 1 || ph[i] >= 7 || (ph[i] == 2 && P[i] < 32768)) young++;
        else if (ph[i] == 6 && tm[i] <= 0 && age[i] > age[b]) older++;
      }
      if (tm[b] <= 0 && (young >= imax(1, nb >> 1) || older)) {
        tm[b] = 0;
      } else if (tm[b] <= 0) {
        const int32_t popP = 80 + ((k3 + 256) >> 2);
        if (rndi(256) < popP) { ph[b] = 7; tm[b] = 0; pq[b] = rndi(NWS + 1); }
        else { ph[b] = 8; fv[b] = 0; }
      }
    } else if (phb == 7) {
      if (tm[b] <= 0) {
        const int32_t nbub = tw[b] + 1;
        int32_t left = -1;
        for (int32_t i = 0; i < nbub; i++) {
          const int32_t m = (pq[b] + i) % nbub;
          if (!popT[b * (NWS + 1) + m]) { left = m; break; }
        }
        if (left < 0) { ph[b] = 0; tm[b] = 40 + rndi(90); }
        else { burst(b, left); tm[b] = left == pq[b] % nbub && nbub > 1 ? 7 : 18; }
      }
    } else if (phb == 8) {
      fv[b] += 6;
      fy[b] += fv[b];
      spin[b] += rdir[b] * (fv[b] >> 3);
      if (ay[b] + fy[b] > 140 * 256) { ph[b] = 0; tm[b] = 40 + rndi(90); }
    }
    if (phb != 6 || ph[b] != 6) dirty[b] = 1;
    for (int m = 0; m <= NWS; m++) {
      const int k = b * (NWS + 1) + m;
      if (popT[k] && popT[k] < 255 && ++popT[k] <= 4) dirty[b] = 1;
    }
    F[b] = inflation(b);
  }
  for (int h = 0; h < NSH; h++) {
    if (shl[h] <= 0) continue;
    shl[h]--;
    shx[h] += shvx[h]; shy[h] += shvy[h];
    shvy[h] += 9;
    shvx[h] -= shvx[h] >> 4;
  }
  for (int f = 0; f < NFL; f++)
    if (flt[f] > 0) flt[f]--;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pinchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &balloonsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &pumpK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &latexK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(pinchK, -256, 256);
  k2 = knob256(balloonsK, 0, 1024);
  k3 = knob256(pumpK, -256, 256);
  k4 = knob256(latexK, -256, 256);
  knobs();
  const int32_t pkn = ((k1 + 256) << 21) | (k3 + 256) << 11 | ((k4 + 256) << 1);
  if (pkn != pk) {
    pk = pkn;
    for (int b = 0; b < NB; b++) dirty[b] = 1;
  }
  if (!init) {
    init = 1;
    for (int b = 0; b < NB; b++) {
      ph[b] = 0;
      tm[b] = imax(1, WARM - 400 - b * 380) + rndi(120);
    }
    lpa = rndi(65536) << 8;
    lpb = rndi(65536) << 8;
    lpc = rndi(65536) << 8;
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// one balloon into the frame. Each four-LED piece of spine owns the LEDs between the bisectors of its two
// joints, so every LED of the tube is lit once and straight away; where a balloon crosses itself, as a
// ring does at its knot, the two layers of rubber both filter the light
static void drawBalloon(int b) {
  const int o = b * NFM, so = b * NSM;
  const int32_t nsj = NSJ[b];
  const bool ring = lk[b] > 0;
  // a piece spans two spine steps (the last one may span one); its length is the spine's, unless the ring has pulled the pieces about
  const int32_t np = (nsj + 1) >> 1;
  for (int32_t j = 0; j < np; j++) {
    const int32_t ja = 2 * j, je = imin(ja + 2, nsj);
    const int32_t ABx = SX[so + je] - SX[so + ja], ABy = SY[so + je] - SY[so + ja];
    int32_t len;
    if (ring) {
      int32_t l2 = ABx * ABx + ABy * ABy;
      if (l2 < 4096) l2 = 4096;
      len = isqrt(l2);
    } else {
      len = SGX[je] - SGX[ja];
    }
    const int32_t iL = 16777216 / len;
    SLEN[j] = len;
    SIL[j] = iL;
    STX[j] = (ABx * iL) >> 10;
    STY[j] = (ABy * iL) >> 10;
  }
  // local copies: a store into the frame could otherwise be any of the buffers, and they would be read again every LED
  uint8_t* const fb = FB;
  const uint16_t* const lg = LG;
  const int16_t *const rf = RF + o, *const irf = IRF + o, *const tf = TF + o, *const gf = GF + o;
  const uint16_t *const t0 = TT + col[b] * 1536, *const t1 = t0 + 512, *const t2 = t0 + 1024;
  const int32_t al0 = t0[96], al1 = t1[96], al2 = t2[96];
  for (int32_t j = 0; j < np; j++) {
    const int32_t ja = 2 * j, je = imin(ja + 2, nsj);
    const int32_t Ax = SX[so + ja], Ay = SY[so + ja], Bx = SX[so + je], By = SY[so + je];
    const int32_t ABx = Bx - Ax, ABy = By - Ay;
    const int32_t len = SLEN[j], iL = SIL[j], iL2 = (int32_t)(((int64_t)iL * iL) >> 16);
    const int32_t tx = STX[j], ty = STY[j];
    const int32_t uh = (ty * 77 - tx * 102) >> 14;
    // the rubber is read every half LED along the piece
    const int32_t f0 = 8 * j, sh = je - ja == 2 ? 5 : 6, rnd = 1 << (sh - 1);
    int32_t rmax = 0;
    for (int32_t i = f0; i <= f0 + 4 * (je - ja); i++)
      if (rf[i] > rmax) rmax = rf[i];
    const int32_t rm = rmax + 128;
    const bool first = j == 0, last = j == np - 1;
    const int32_t nAx = first ? 0 : STX[j - 1] + tx, nAy = first ? 0 : STY[j - 1] + ty;
    const int32_t nBx = last ? 0 : tx + STX[j + 1], nBy = last ? 0 : ty + STY[j + 1];
    const int32_t tlo = first ? -((rm * 256) / len) : -65536, thi = last ? 256 + (rm * 256) / len : 65536;
    int32_t xl, xh, yl, yh;
    if (first || last) {
      xl = imin(Ax, Bx) - rm;
      xh = imax(Ax, Bx) + rm;
      yl = imin(Ay, By) - rm;
      yh = imax(Ay, By) + rm;
    } else {
      const int32_t rp = rm + (rm >> 2) + 128;
      const int32_t ax = (nAy * rp) >> 15, ay = (nAx * rp) >> 15, bx = (nBy * rp) >> 15, by = (nBx * rp) >> 15;
      const int32_t aX = ax < 0 ? -ax : ax, aY = ay < 0 ? -ay : ay, bX = bx < 0 ? -bx : bx, bY = by < 0 ? -by : by;
      xl = imin(Ax - aX, Bx - bX);
      xh = imax(Ax + aX, Bx + bX);
      yl = imin(Ay - aY, By - bY);
      yh = imax(Ay + aY, By + bY);
    }
    const int32_t x0 = imax(0, (xl + 127) >> 8), x1 = imin(W - 1, (xh - 128) >> 8);
    const int32_t y0 = imax(0, (yl + 127) >> 8), y1 = imin(H - 1, (yh - 128) >> 8);
    if (x0 > x1) continue;
    const int64_t dT = (int64_t)(256 * ABx) * iL2, dU = (int64_t)(-256 * ABy) * iL;
    const int32_t dA = 256 * nAx, dB = last ? 0 : 256 * nBx;
    const int32_t nx = x1 - x0;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t APy = y * 256 + 128 - Ay, APx0 = x0 * 256 + 128 - Ax;
      int32_t sA = APx0 * nAx + APy * nAy;
      int32_t sB = last ? -1 : (x0 * 256 + 128 - Bx) * nBx + (y * 256 + 128 - By) * nBy;
      if (sA < 0 && sA + nx * dA < 0) continue;
      if (sB >= 0 && sB + nx * dB >= 0) continue;
      int64_t tQ = (int64_t)(APx0 * ABx + APy * ABy) * iL2, uQ = (int64_t)(APy * ABx - APx0 * ABy) * iL;
      int p = y * W + x0;
      for (int32_t x = x0; x <= x1; x++, tQ += dT, uQ += dU, sA += dA, sB += dB, p++) {
        if (sA < 0) {
          if (dA <= 0) break;
          continue;
        }
        if (sB >= 0) {
          if (dB >= 0) break;
          continue;
        }
        const int32_t up = (int32_t)(uQ >> 24);
        if (up >= rm) {
          if (dU > 0) break;
          continue;
        }
        if (up <= -rm) {
          if (dU < 0) break;
          continue;
        }
        const int32_t t = (int32_t)(tQ >> 24);
        if (t < tlo || t > thi) continue;
        const int32_t tc = t < 0 ? 0 : t > 256 ? 256 : t;
        const int32_t ua = t < 0 ? (-t * len) >> 8 : t > 256 ? ((t - 256) * len) >> 8 : 0;
        const int32_t fi = f0 + ((tc + rnd) >> sh);
        const int32_t R = rf[fi];
        const int32_t d2 = up * up + ua * ua;
        const int32_t re = R + 128;
        if (d2 >= re * re) continue;
        const int32_t IR = irf[fi];
        const int32_t q = (int32_t)imin(1024, (int32_t)(((int64_t)d2 * (IR * IR)) >> 32));
        const int32_t dn = SQ[q];
        const int32_t a = clampi((((256 - dn) * R) >> 8) + 128, 0, 256);
        if (a <= 0) continue;
        const int32_t pth = imin(511, (tf[fi] * INZ[q]) >> 8);
        const int32_t un = up < 0 ? -dn : dn;
        const int32_t du = clampi(un - uh, -256, 256);
        const int32_t sp = (SP2[(du * du) >> 8] * gf[fi]) >> 8;
        const int32_t fl = imax(0, QN[q] + ((un * uh * 308) >> 16));
        const int32_t Lg = lg[p];
        const int32_t f40 = fl * 40;
        const int q3 = p * 3;
        const int32_t p0 = fb[q3], p1 = fb[q3 + 1], p2 = fb[q3 + 2];
        int32_t v0 = ((t0[pth] * (Lg + p0)) >> 8) + ((al0 * f40) >> 16) + sp;
        int32_t v1 = ((t1[pth] * (Lg + p1)) >> 8) + ((al1 * f40) >> 16) + ((sp * 246) >> 8);
        int32_t v2 = ((t2[pth] * (Lg + p2)) >> 8) + ((al2 * f40) >> 16) + ((sp * 230) >> 8);
        v0 = imin(v0, 255);
        v1 = imin(v1, 255);
        v2 = imin(v2, 255);
        if (a < 256) {  // the rim lets some of what is behind it show
          v0 = p0 + (((v0 - p0) * a) >> 8);
          v1 = p1 + (((v1 - p1) * a) >> 8);
          v2 = p2 + (((v2 - p2) * a) >> 8);
        }
        fb[q3] = (uint8_t)v0;
        fb[q3 + 1] = (uint8_t)v1;
        fb[q3 + 2] = (uint8_t)v2;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  // the lamp behind the stage, worked out again every sixteen ticks (it moves two thirds of an LED at most)
  const int32_t key = tk >> 4;
  if (key != lkey || glow != lglow) {
    lkey = key;
    lglow = glow;
    const int32_t lcx = 32 * 256 + ((SIN[(lpa >> 14) & 1023] * 14 * 256) >> 14);
    const int32_t lcy = 74 * 256 + ((SIN[(lpb >> 14) & 1023] * 26 * 256) >> 14);
    const int32_t lg = 196 + ((SIN[(lpc >> 14) & 1023] * 76) >> 14);  // the lamp swells and fades
    for (int32_t y = 0; y < H; y++) {
      const int32_t dy = (y * 256 + 128 - lcy) >> 4;
      for (int32_t x = 0; x < W; x++) {
        const int32_t dx = (x * 256 + 128 - lcx) >> 4;
        const int32_t L = (LAMP[imin(2047, (dx * dx + dy * dy) >> 10)] * lg) >> 8;
        const int p = y * W + x, q = p * 3;
        LG[p] = (uint16_t)(((70 + ((L * 250) >> 8)) * glow) >> 8);
        BG[q] = (uint8_t)(3 + ((L * 60) >> 8));
        BG[q + 1] = (uint8_t)(2 + ((L * 40) >> 8));
        BG[q + 2] = (uint8_t)(4 + ((L * 21) >> 8));
      }
    }
  }
  memcpy(FB, BG, NPX * 3);
  // back to front
  for (int i = 0; i < NB; i++) ORD[i] = i;
  for (int i = 1; i < NB; i++) {
    const int32_t v = ORD[i];
    int j = i - 1;
    while (j >= 0 && dep[ORD[j]] > dep[v]) {
      ORD[j + 1] = ORD[j];
      j--;
    }
    ORD[j + 1] = v;
  }
  for (int k = 0; k < NB; k++) {
    const int b = ORD[k];
    if (ph[b] == 0) continue;
    if (dirty[b]) {
      inflation(b);
      rubber(b);
      dirty[b] = 0;
    }
    spine(b);
    drawBalloon(b);
  }
  // shreds and flashes
  for (int h = 0; h < NSH; h++) {
    if (shl[h] <= 0) continue;
    const int32_t x = shx[h] >> 8, y = shy[h] >> 8;
    const int c = shc[h] * 1536;
    for (int k = 0; k < 2; k++) {
      const int32_t xx = x + k, yy = y;
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      const int q = (yy * W + xx) * 3;
      for (int ch = 0; ch < 3; ch++) FB[q + ch] = (uint8_t)imin(255, (FB[q + ch] >> 1) + (TT[c + ch * 512 + 200] >> 1) + 10);
    }
  }
  for (int f = 0; f < NFL; f++) {
    if (flt[f] <= 0) continue;
    const int32_t fx = flx[f], fyy = fly[f], rr = flr[f];
    const int32_t I = flt[f] * 40;
    const int32_t x0 = imax(0, (fx - rr) >> 8), x1 = imin(W - 1, (fx + rr) >> 8);
    const int32_t y0 = imax(0, (fyy - rr) >> 8), y1 = imin(H - 1, (fyy + rr) >> 8);
    const int32_t rr2 = (rr >> 4) * (rr >> 4);
    for (int32_t y = y0; y <= y1; y++)
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = (x * 256 + 128 - fx) >> 4, dy = (y * 256 + 128 - fyy) >> 4;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= rr2) continue;
        const int32_t v = (I * (rr2 - d2)) / rr2;
        const int q = (y * W + x) * 3;
        FB[q] = (uint8_t)imin(255, FB[q] + v);
        FB[q + 1] = (uint8_t)imin(255, FB[q + 1] + ((v * 240) >> 8));
        FB[q + 2] = (uint8_t)imin(255, FB[q + 2] + ((v * 200) >> 8));
      }
  }
  const uint8_t* px = FB;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, px += 3) PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
  PFCanvas::present();
}
}  // namespace ModellingBalloons
