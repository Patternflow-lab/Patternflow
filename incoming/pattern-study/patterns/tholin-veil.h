// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tholin Veil
// Author:  patternflow-lab
// Lineage: the detached haze layer Voyager 1 and Cassini saw over Titan, and the twenty-odd blue haze layers New Horizons photographed over Pluto's limb as it left on 14 July 2015, gravity waves raised by wind over mountains the explanation offered for them (from memory, not checked); the world, its size, its colours and its haze are invented; the haze is lit by a table that walks each line of sight through the planet's shadow and the reddened grazing light for seventeen phase angles, each layer is the column through a thin shell drawn from a baked profile, and the disc is a Lambert surface under a single-scattering haze, all in integers; original, pattern round 423
// Twin:    incoming/pattern-study/patterns/tholin-veil.js (the JavaScript is the source of truth)
//
// The device's copy of Tholin Veil, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the light table once: for
// seventeen phase angles, thirty-three angles round the limb and twenty
// heights it walks 25 points along the line of sight, so about 280 000 small
// steps with a square root each, and it bakes where every LED falls on the
// disc and the ground under it. update() moves at most ten layers and four
// wave packets, interpolates a 20 by 129 slice of the light table for this
// phase angle, and lays each live layer round the limb in 256 steps, adding
// the packets' waves by a table read each. draw() visits each LED once: on
// the disc one dot product and a few table reads, on the limb the light
// slice and one profile read for each live layer, and the moon only inside
// its box. No libm call runs after setup() and nothing is allocated. PFMem
// gives the 170 KB the light table, the per-LED geometry, the ground and the
// per-frame slices take, in one block.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace TholinVeil {
const char* NAME = "Tholin Veil";
const char* const KNOB_LABELS[4] = {"Phase", "Haze", "Layers", "Wind"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int CX16 = 512;  // the planet's centre, in sixteenths of an LED (32, 66)
constexpr int CY16 = 1056;
constexpr int RM16 = 96;   // the moon's radius, 6 LEDs
constexpr int DM16 = 896;  // its orbit's radius, 56 LEDs
constexpr int R16 = 304;   // the body's radius, 19 LEDs
constexpr int HM = 23;     // haze rows of the light table above the limb, in LEDs
constexpr int HMAX16 = HM * 16;
constexpr int NL = 10;  // layer slots
constexpr int NP = 4;   // wave packet slots
constexpr int GN = 224; // the layer profile: 64 sixteenths outside the shell to 160 inside
constexpr int GOFF = 64;
constexpr int NA = 17;  // phase angles in the light table
constexpr int NC = 33;  // angles round the limb from the Sun's side, 0 to 180 degrees
constexpr int NH = HM + 1;
constexpr int NPIX = W * H;
constexpr int LTN = NA * NC * NH * 3;
constexpr int LFN = NH * 129 * 3;

// knobs, opening where the Lab opens them
float phaseK = 0.0f;
float hazeK = 2.0f;
float layersK = 0.0f;
float windK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static uint16_t EXF[256];
static const int EXN[11] = {32768, 12055, 4435, 1631, 600, 221, 81, 30, 11, 4, 1};
static int16_t ATN[257];
static int32_t RCP[520];
static int16_t GTHIN[GN], GTHK[GN];
static uint8_t TONE[1024];
static uint8_t PALR[256], PALG[256], PALB[256];
// from PFMem
static uint8_t* LT = nullptr;    // the light along each line of sight, 17 x 33 x 20 x 3
static uint16_t* BB = nullptr;   // each LED's distance from the centre, sixteenths
static uint16_t* AN = nullptr;   // and its angle round it, a 1024 turn
static int16_t* NX = nullptr;    // on the disc: the normal in Q14
static int16_t* NY = nullptr;
static int16_t* NZ = nullptr;
static uint16_t* LO = nullptr;   // and the ground's longitude under it
static int16_t* RL = nullptr;    // per frame: each live layer's radius round the limb
static int16_t* AMA = nullptr;   // and its brightness there
static int16_t* ENV = nullptr;   // the wave packets' envelopes round the limb
static uint8_t* LA = nullptr;    // the ground's latitude under each LED
static uint8_t* TEX = nullptr;   // the ground, 128 by 64
static uint8_t* LF = nullptr;    // the light table's slice at this phase angle, 20 x 129 x 3

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// whether the clock t has reached x, across the wrap
static inline bool due(uint32_t t, uint32_t x) { return (int32_t)(t - x) >= 0; }

static int floorDiv(int a, int b) {
  int q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }

// exp(-x / 256) in Q15
static int ex(int x) {
  if (x <= 0) return 32768;
  if (x >= 2816) return 0;
  return ((int)EXF[x & 255] * EXN[x >> 8]) >> 15;
}

static int isqrt(int n) {
  if (n <= 0) return 0;
  int r = 0;
  int bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

// the angle of (u, v) in steps of a 1024 turn; |u| and |v| under 520
static int atan2q(int v, int u) {
  const int ax = u < 0 ? -u : u;
  const int ay = v < 0 ? -v : v;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 16];
  else a = 256 - ATN[(ax * RCP[ay]) >> 16];
  if (u < 0) a = 512 - a;
  if (v < 0) a = 1024 - a;
  return a & 1023;
}

static bool tabled = false;
static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  {
    int x = 1073741824;
    for (int f = 0; f < 256; f++) {
      EXF[f] = (uint16_t)((x + 16384) >> 15);
      x = x - (x >> 8) + (x >> 17);
    }
  }
  {
    int j = 0;
    for (int q = 0; q <= 256; q++) {
      while (j < 128 && SIN[j + 1] * 256 <= q * SIN[(j + 1 + 256) & 1023]) j++;
      int k = j;
      if (j < 128) {
        const int e0 = q * SIN[(j + 256) & 1023] - SIN[j] * 256;
        const int e1 = SIN[j + 1] * 256 - q * SIN[(j + 1 + 256) & 1023];
        if (e1 < e0) k = j + 1;
      }
      ATN[q] = (int16_t)k;
    }
  }
  RCP[0] = 0;
  for (int i = 1; i < 520; i++) RCP[i] = 16777216 / i;

  // the light that reaches the haze along one line of sight
  {
    const int RB = R16;
    const int KR = 520;
    const int KG = 1000;
    const int KB = 1700;
    for (int ai = 0; ai < NA; ai++) {
      const int al = 29127 + (ai * 101953) / (NA - 1);
      const int sa = sinA(al);
      const int ca = cosA(al);
      for (int ci = 0; ci < NC; ci++) {
        const int ps = (ci * 131072) / (NC - 1);
        const int cp = cosA(ps);
        for (int hi = 0; hi < NH; hi++) {
          const int b = RB + hi * 16;
          const int bc = (b * cp) >> 14;
          int wr = 0, wg = 0, wb = 0, ws = 0;
          for (int j = -12; j <= 12; j++) {
            const int z = j * 32;
            const int w = ex((z * z * 256) / (b * 64));
            const int P = ((bc * sa) >> 14) + ((z * ca) >> 14);
            int tr = 32768, tg = 32768, tb = 32768;
            if (P < 0) {
              const int q2 = b * b + z * z - P * P;
              const int g = isqrt(q2) - RB;
              if (g <= 0) {
                tr = 0;
                tg = 0;
                tb = 0;
              } else {
                const int col = ex(g * 8) >> 7;
                tr = ex((col * KR) >> 8);
                tg = ex((col * KG) >> 8);
                tb = ex((col * KB) >> 8);
              }
            } else {
              const int hp = isqrt(b * b + z * z) - RB;
              const int col = ex(hp * 8) >> 9;
              tr = ex((col * KR) >> 8);
              tg = ex((col * KG) >> 8);
              tb = ex((col * KB) >> 8);
            }
            wr += (w * (tr >> 7)) >> 8;
            wg += (w * (tg >> 7)) >> 8;
            wb += (w * (tb >> 7)) >> 8;
            ws += w;
          }
          const int o = ((ai * NC + ci) * NH + hi) * 3;
          const int vr = (wr * 255) / ws;
          const int vg = (wg * 255) / ws;
          const int vb = (wb * 255) / ws;
          LT[o] = (uint8_t)(vr > 255 ? 255 : vr);
          LT[o + 1] = (uint8_t)(vg > 255 ? 255 : vg);
          LT[o + 2] = (uint8_t)(vb > 255 ? 255 : vb);
        }
      }
    }
  }

  // the column through a thin shell, for a thin and a thick shell
  {
    const int Rs = 416;
    static int32_t rawA[GN], rawB[GN];
    for (int pass = 0; pass < 2; pass++) {
      const int sig2 = pass == 0 ? 100 : 400;
      int32_t* raw = pass == 0 ? rawA : rawB;
      for (int i = 0; i < GN; i++) {
        const int b = Rs - (i - GOFF);
        int s = 0;
        for (int j = -40; j <= 40; j++) {
          const int z = j * 8;
          const int r = isqrt(b * b + z * z);
          const int d = r - Rs;
          s += ex((d * d * 128) / sig2);
        }
        if (i > GOFF) s = ((s >> 7) * ex((i - GOFF) * 48)) >> 8;
        raw[i] = s;
      }
    }
    int pa = 0, pb = 0;
    for (int i = 0; i < GN; i++) {
      if (rawA[i] > pa) pa = rawA[i];
      if (rawB[i] > pb) pb = rawB[i];
    }
    for (int i = 0; i < GN; i++) {
      GTHIN[i] = (int16_t)((rawA[i] * 256) / pa);
      GTHK[i] = (int16_t)((rawB[i] * 150) / pb);
    }
  }

  for (int i = 0; i < 1024; i++) TONE[i] = (uint8_t)((220 * (32768 - ex((i * 256) / 300))) / 32768);

  {
    static const int st[5][4] = {
      {0, 70, 26, 12},
      {90, 150, 70, 32},
      {170, 205, 140, 80},
      {230, 235, 210, 170},
      {255, 245, 235, 215},
    };
    for (int i = 0; i < 256; i++) {
      int k = 0;
      while (k < 5 - 2 && i > st[k + 1][0]) k++;
      const int* a = st[k];
      const int* b = st[k + 1];
      const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
      PALR[i] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
      PALG[i] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
      PALB[i] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
    }
  }
  tabled = true;
}

static int hash2(int i, int j, int s) {
  uint32_t h = (uint32_t)i * 374761393u + (uint32_t)j * 668265263u + (uint32_t)s * 1274126177u;
  h = (h ^ (h >> 13)) * 1103515245u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

// value noise on a grid of cells c wide, wrapping round in longitude
static int vnoise(int u, int v, int c, int s) {
  const int cu = u / c;
  const int cv = v / c;
  const int fu = ((u - cu * c) * 256) / c;
  const int fv = ((v - cv * c) * 256) / c;
  const int nu = 128 / c;
  const int su = (fu * fu * (768 - 2 * fu)) >> 16;
  const int sv = (fv * fv * (768 - 2 * fv)) >> 16;
  const int a = hash2(cu % nu, cv, s);
  const int b = hash2((cu + 1) % nu, cv, s);
  const int c0 = hash2(cu % nu, cv + 1, s);
  const int d = hash2((cu + 1) % nu, cv + 1, s);
  const int x0 = a + (((b - a) * su) >> 8);
  const int x1 = c0 + (((d - c0) * su) >> 8);
  return x0 + (((x1 - x0) * sv) >> 8);
}

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int w1 = 0, w2 = 0, w3 = 0, w4 = 0, w5 = 0, w6 = 0;
static int rot = 0, mth = 0;
static int mcx = 0, mcy = 0, mfr = 0, msh = 256;
static uint32_t nextL = 0u;
// layers: height above the limb (Q16 of an LED), brightness, fade, centre offset, wave phase, harmonics and their phases
static int lh[NL], la[NL], lf[NL], lx[NL], ly[NL], lp[NL], lm[NL], lq1[NL], lq2[NL], lv1[NL], lv2[NL];
static uint8_t lon[NL];
// wave packets: centre, drift, half width, waves a turn, phase, phase speed, amplitude, age, life
static int pc[NP], pv[NP], pw[NP], pk[NP], pph[NP], pom[NP], pa[NP], pt[NP], pl[NP];
static uint32_t pn[NP];
static uint8_t pon[NP];
// per frame
static int AMP[NL];
static int nact = 0;
static int G[GN];
static int BASE[HMAX16 + 1];
static int TSR[66], TSG[66], TSB[66], TV[66], TW[66];
static int sx = 0, sy = 0, sz = 0, bi = 0, pa8 = 0, pm8 = 0, tau = 0;
static int lfa = -1;  // the phase step the light slice was made at

static void buildGround() {
  const int s = seedv;
  for (int j = 0; j < 64; j++) {
    for (int i = 0; i < 128; i++) {
      int v = (vnoise(i, j, 32, s) * 9 + vnoise(i, j, 16, s + 1) * 5 + vnoise(i, j, 8, s + 2) * 3 + vnoise(i, j, 4, s + 3) * 2) >> 4;
      // a dark band of old tholin across the low latitudes
      const int lat = j - 32;
      const int al = lat < 0 ? -lat : lat;
      if (al < 9) v -= ((9 - al) * 7) >> 1;
      // one wide bright basin of nitrogen ice
      const int du = ((i - 44 + 192) % 128) - 64;
      const int dv = (j - 38) * 2;
      const int d2 = du * du + dv * dv;
      if (d2 < 900) v += ((900 - d2) * 120) / 900;
      // the north is frosted
      if (j > 50) v += (j - 50) * 5;
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      TEX[j * 128 + i] = (uint8_t)v;
    }
  }
}

static void bake() {
  const int eps = 17476;  // the pole leans 24 degrees toward the probe
  const int ce = cosA(eps);
  const int se = sinA(eps);
  for (int y = 0; y < H; y++) {
    const int dy = y * 16 + 8 - CY16;
    for (int x = 0; x < W; x++) {
      const int dx = x * 16 + 8 - CX16;
      const int p = y * W + x;
      const int b = isqrt(dx * dx + dy * dy);
      BB[p] = (uint16_t)(b > 65535 ? 65535 : b);
      AN[p] = (uint16_t)atan2q(dy >> 2, dx >> 2);
      NX[p] = 0;
      NY[p] = 0;
      NZ[p] = 0;
      LA[p] = 0;
      LO[p] = 0;
      if (b < R16) {
        const int nx = (dx * 16384) / R16;
        const int ny = (dy * 16384) / R16;
        const int q = 268435456 - nx * nx - ny * ny;
        const int nz = isqrt(q < 0 ? 0 : q);
        NX[p] = (int16_t)nx;
        NY[p] = (int16_t)ny;
        NZ[p] = (int16_t)nz;
        const int sl = (-ny * ce + nz * se) >> 14;
        const int li = ((sl + 16384) * 63) >> 15;
        LA[p] = (uint8_t)(li < 0 ? 0 : li > 63 ? 63 : li);
        const int v = (ny * se + nz * ce) >> 14;
        LO[p] = (uint16_t)atan2q(v >> 6, nx >> 6);
      }
    }
  }
}

void setup() {
  if (!LT) {
    const size_t bytes = (size_t)NPIX * 2 * 6 + (size_t)NL * 256 * 2 * 2 + (size_t)NP * 256 * 2 + (size_t)NPIX + 128 * 64 + LFN + LTN;
    uint8_t* blk = (uint8_t*)PFMem::alloc(bytes);
    if (!blk) return;
    BB = (uint16_t*)blk;
    AN = BB + NPIX;
    LO = AN + NPIX;
    NX = (int16_t*)(LO + NPIX);
    NY = NX + NPIX;
    NZ = NY + NPIX;
    RL = NZ + NPIX;
    AMA = RL + NL * 256;
    ENV = AMA + NL * 256;
    LA = (uint8_t*)(ENV + NP * 256);
    TEX = LA + NPIX;
    LF = TEX + 128 * 64;
    LT = LF + LFN;
  }
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 40000u + (rnd() & 16383u);
  w1 = (int)(rnd() & 262143u) * 1024;
  w2 = (int)(rnd() & 262143u) * 1024;
  w3 = (int)(rnd() & 262143u) * 1024;
  w4 = (int)(rnd() & 262143u) * 1024;
  w5 = (int)(rnd() & 262143u) * 1024;
  w6 = (int)(rnd() & 262143u) * 1024;
  rot = (int)(rnd() & 1023u) << 16;
  mth = (int)(rnd() & 262143u) * 1024;
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  mcx = mcy = mfr = 0;
  msh = 256;
  nextL = 0u;
  nact = 0;
  lfa = -1;
  for (int i = 0; i < NL; i++) {
    lh[i] = la[i] = lf[i] = lx[i] = ly[i] = lp[i] = lm[i] = lq1[i] = lq2[i] = lv1[i] = lv2[i] = 0;
    lon[i] = 0;
  }
  for (int k = 0; k < NP; k++) {
    pc[k] = pv[k] = pw[k] = pk[k] = pph[k] = pom[k] = pa[k] = pt[k] = pl[k] = 0;
    pn[k] = 0u;
    pon[k] = 0;
  }
  buildGround();
  bake();
  built = true;
}

// how long until the next layer is born, by the Layers knob
static int birthGap(int k3) {
  const int base = 21000 - ((k3 * 15000) >> 12);
  return base + (int)(rnd() % (uint32_t)((base >> 1) + 1));
}

static void bornLayer(int i, int hQ16) {
  lh[i] = hQ16;
  la[i] = 150 + (int)(rnd() % 107u);
  lf[i] = 0;
  lx[i] = (int)(rnd() % 27u) - 13;
  ly[i] = (int)(rnd() % 27u) - 13;
  lp[i] = (int)(rnd() & 1023u);
  const int m1 = 1 + (int)(rnd() & 1u);
  const int m2 = 3 + (int)(rnd() % 3u);
  lm[i] = m1 | (m2 << 4);
  lq1[i] = (int)(rnd() & 262143u);
  lq2[i] = (int)(rnd() & 262143u);
  lv1[i] = (int)(rnd() % 9u) - 4;
  lv2[i] = (int)(rnd() % 13u) - 6;
  lon[i] = 1;
}

static void newLayer() {
  for (int i = 0; i < NL; i++) {
    if (lon[i] == 0) {
      const int h = (12 << 16) + 32768 + (int)(rnd() & 65535u);
      bornLayer(i, h);
      return;
    }
  }
}

static void newPacket(int k) {
  pc[k] = (int)(rnd() & 262143u);
  pv[k] = (int)(rnd() % 7u) - 3;
  pw[k] = 70 + (int)(rnd() % 90u);
  pk[k] = 9 + (int)(rnd() % 14u);
  pph[k] = (int)(rnd() & 262143u);
  const int sg = (rnd() & 1u) == 0 ? 1 : -1;
  pom[k] = sg * (14 + (int)(rnd() % 26u));
  pa[k] = 16 + (int)(rnd() % 20u);
  pt[k] = 0;
  pl[k] = 26000 + (int)(rnd() % 40000u);
  pon[k] = 1;
}

// the layers sink faster the higher they float; fade in when born
static void stepLayers(int ms, int k3, uint32_t t) {
  for (int i = 0; i < NL; i++) {
    if (lon[i] == 0) continue;
    const int h = lh[i];
    const int x = floorDiv((13 << 16) - h, 5120);
    const int v = (8650 * ex(x)) >> 15;
    lh[i] = h - (v * ms) / 1000;
    if (lh[i] < 65536) {
      lon[i] = 0;
      continue;
    }
    lq1[i] = (lq1[i] + lv1[i] * ms) & 262143;
    lq2[i] = (lq2[i] + lv2[i] * ms) & 262143;
    const int f = lf[i] + (ms * 256) / 6000;
    lf[i] = f > 256 ? 256 : f;
  }
  if (due(t, nextL)) {
    newLayer();
    nextL = t + (uint32_t)birthGap(k3);
  }
}

static void stepPackets(int ms, uint32_t t) {
  for (int k = 0; k < NP; k++) {
    if (pon[k] == 0) {
      if (due(t, pn[k])) newPacket(k);
      continue;
    }
    pt[k] += ms;
    if (pt[k] >= pl[k]) {
      pon[k] = 0;
      pn[k] = t + 3000u + rnd() % 12000u;
      continue;
    }
    pc[k] = (pc[k] + pv[k] * ms) & 262143;
    pph[k] = (pph[k] + pom[k] * ms) & 262143;
  }
}

static void prime(int k3) {
  // let the haze settle for two and a half minutes, so the panel opens on a full stack
  uint32_t t = tms - 150000u;
  nextL = t;
  for (int k = 0; k < NP; k++) pn[k] = t + rnd() % 20000u;
  for (int s = 0; s < 1500; s++) {
    t += 100u;
    stepLayers(100, k3, t);
    stepPackets(100, t);
  }
}

static void advance(float dt) {
  const float k1 = phaseK < -1.0f ? -1.0f : phaseK > 1.0f ? 1.0f : phaseK;
  const float k2 = hazeK < 0.0f ? 0.0f : hazeK > 4.0f ? 4.0f : hazeK;
  const float k3 = layersK < -1.0f ? -1.0f : layersK > 1.0f ? 1.0f : layersK;
  const float k4 = windK < -1.0f ? -1.0f : windK > 1.0f ? 1.0f : windK;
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
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    prime(t3);
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  w1 = (w1 + ms * 1913) & 0x0fffffff;
  w2 = (w2 + ms * 4699) & 0x0fffffff;
  w3 = (w3 + ms * 1381) & 0x0fffffff;
  w4 = (w4 + ms * 3191) & 0x0fffffff;
  w5 = (w5 + ms * 2237) & 0x0fffffff;
  w6 = (w6 + ms * 5869) & 0x0fffffff;
  rot = (rot + ms * 224) & 0x3ffffff;
  mth = (mth + ms * 497) & 0x0fffffff;

  stepLayers(ms, k3s, t);
  stepPackets(ms, t);

  // the phase angle: 120 degrees, down to 60 or up to 172 by the knob, and 7 of drift
  int al = 87381 + ((k1s * (k1s < 0 ? 43691 : 37865)) >> 12) + ((sinA(w1 >> 10) * 3641) >> 14) + ((sinA(w2 >> 10) * 1456) >> 14);
  if (al > 130343) al = 130343;
  if (al < 29127) al = 29127;
  // the Sun's direction on the panel: up, wandering 26 degrees either way
  const int be = -65536 + ((sinA(w3 >> 10) * 13653) >> 14) + ((sinA(w4 >> 10) * 5461) >> 14);
  const int sa = sinA(al);
  sx = (sa * cosA(be)) >> 14;
  sy = (sa * sinA(be)) >> 14;
  sz = cosA(al);
  bi = (be >> 8) & 1023;

  // the moon on an orbit seen nearly edge on
  {
    const int m = mth >> 10;
    const int cm = cosA(m);
    const int sm = sinA(m);
    const int my = -((DM16 * cm) >> 14);
    const int mx = (((DM16 * sm) >> 14) * 2621) >> 14;
    const int mz = (((DM16 * sm) >> 14) * 16171) >> 14;
    mcx = CX16 + mx;
    mcy = CY16 + my;
    mfr = mz > 0 ? 1 : 0;
    const int mps = (mx * sx + my * sy + mz * sz) >> 14;
    msh = 256;
    if (mps < 0) {
      const int q = isqrt(mx * mx + my * my + mz * mz - mps * mps);
      const int e = q - (R16 - 24);
      msh = e <= 0 ? 0 : e >= 64 ? 256 : e * 4;
    }
  }

  // the haze: 0.06 to 1.6 of vertical optical depth, Q12, and 18 percent of drift
  int tu = (6554 * ex(((4096 - k2s) * 210) >> 10)) >> 15;
  tu = (tu * (256 + ((sinA(w5 >> 10) * 46) >> 14))) >> 8;
  // and the wind keeps more of it aloft
  tu = (tu * (256 + ((k4s * (k4s < 0 ? 64 : 128)) >> 12))) >> 8;
  tau = tu;

  // Henyey-Greenstein for the gold aggregates (g 0.6) and the blue specks in the layers (g 0.25), Q8
  const int ca = sz;
  const int xa = 22282 + ((ca * 19661) >> 14);
  const int da = (xa * isqrt(xa << 14)) >> 14;
  pa8 = (10486 * 256) / (da < 1 ? 1 : da);
  const int xm = 17408 + ((ca * 8192) >> 14);
  const int dm = (xm * isqrt(xm << 14)) >> 14;
  pm8 = (15360 * 256) / (dm < 1 ? 1 : dm);

  // the light table at this phase angle
  const int af = ((al - 29127) * 16 * 256) / 101953;
  int a0 = af >> 8;
  if (a0 > NA - 2) a0 = NA - 2;
  const int fa = af - a0 * 256;
  // only when the phase angle has moved a step of the slice
  for (int hi = af == lfa ? NH : 0; hi < NH; hi++) {
    for (int c = 0; c <= 128; c++) {
      const int cf = c * 32;
      int c0 = cf >> 7;
      if (c0 > NC - 2) c0 = NC - 2;
      const int fc = cf - c0 * 128;
      const int o00 = ((a0 * NC + c0) * NH + hi) * 3;
      const int o01 = o00 + NH * 3;
      const int o10 = o00 + NC * NH * 3;
      const int o11 = o10 + NH * 3;
      const int o = (hi * 129 + c) * 3;
      for (int ch = 0; ch < 3; ch++) {
        const int v0 = LT[o00 + ch] * 128 + (LT[o01 + ch] - LT[o00 + ch]) * fc;
        const int v1 = LT[o10 + ch] * 128 + (LT[o11 + ch] - LT[o10 + ch]) * fc;
        LF[o + ch] = (uint8_t)((v0 * 256 + (v1 - v0) * fa) >> 15);
      }
    }
  }
  lfa = af;

  // the base haze glow by height above the limb, Q15
  const int tm = (tau * 6) >> 4;
  // the wind stirs the haze up: a scale height of 0.9 LEDs in a calm, 1.3 at 0, 3 at 1
  const int hsc = 788 - ((k4s * (k4s < 0 ? 312 : 448)) >> 12);
  for (int h = 0; h <= HMAX16; h++) {
    const int e1 = ex((h * hsc) >> 6);
    BASE[h] = 32768 - ex((tm * e1) >> 15);
  }

  // the light through the haze to and from the ground by the cosine of the angle
  for (int i = 0; i <= 65; i++) {
    const int m = i < 1 ? 1 : i;
    const int sl = (tau * 4) / m;
    TSR[i] = ex((sl * 150) >> 8);
    TSG[i] = ex((sl * 256) >> 8);
    TSB[i] = ex((sl * 420) >> 8);
    TV[i] = ex(sl);
    const int d = i * i * 3;
    TW[i] = ex((d * 4096) / (tau + 1200));
  }

  // the layer profile between thin and thick
  const int sh = 128 + (k3s >> 5);
  for (int i = 0; i < GN; i++) G[i] = GTHK[i] + (((GTHIN[i] - GTHK[i]) * sh) >> 8);

  // the wave packets' envelopes round the limb
  // the wind: calm at -1, the packets' height scaled by 0, 0.73 and 2.4 (Q12), and their width by 0.7, 1 and 2 (Q8)
  const int wind = 3000 + ((k4s * (k4s < 0 ? 3000 : 7000)) >> 12);
  const int wsc = 256 + ((k4s * (k4s < 0 ? 80 : 256)) >> 12);
  for (int k = 0; k < NP; k++) {
    int16_t* E = ENV + k * 256;
    if (pon[k] == 0) {
      for (int a = 0; a < 256; a++) E[a] = 0;
      continue;
    }
    const int age = pt[k];
    const int left = pl[k] - age;
    int fe = age < 8000 ? (age * 256) / 8000 : 256;
    if (left < 8000) fe = (fe * left) >> 13;
    int amp = (((pa[k] * fe) >> 8) * wind) >> 12;
    // a wave breaks before it would overturn
    const int brk = 720 / pk[k];
    if (amp > brk) amp = brk;
    const int c = pc[k] >> 10;
    int wd = (pw[k] * wsc) >> 10;
    if (wd > 128) wd = 128;
    for (int a = 0; a < 256; a++) {
      int d = a - c;
      if (d > 128) d -= 256;
      if (d < -128) d += 256;
      if (d < 0) d = -d;
      E[a] = (int16_t)(d >= wd ? 0 : (amp * ((16384 + SIN[((d * 512) / wd + 256) & 1023]) >> 7)) >> 8);
    }
  }

  // the layers' radius round the limb, sixteenths
  const int lc = 4096 + ((k3s * (k3s < 0 ? 3500 : 2048)) >> 12);
  // the layers hold as much haze as the air does
  const int hzf = 64 + ((k2s * 96) >> 10);
  // the wind piles the upper layers on the side it blows toward
  const int tilt = ((k4s + 4096) * 48) >> 13;
  // and gathers the haze into patches
  const int pm = 128 + ((k4s * (k4s < 0 ? 90 : 100)) >> 12);
  // and lofts the stack
  const int lift = 256 + ((k4s * (k4s < 0 ? 64 : 112)) >> 12);
  const int wdir = (cosA(w3 >> 10) * 200) >> 14;
  int n = 0;
  for (int i = 0; i < NL; i++) {
    if (lon[i] == 0) continue;
    const int hL16 = lh[i] >> 12;
    int amp = (((((la[i] * lf[i]) >> 8) * lc) >> 12) * hzf) >> 8;
    int fo = 256;
    if (hL16 < 40) fo = hL16 <= 16 ? 0 : ((hL16 - 16) * 256) / 24;
    amp = (amp * fo) / 256;
    AMP[n] = amp;
    const int gr = ex(floorDiv((208 - hL16) * 256, 160));
    const int ph = lp[i] + hL16 * 4;
    const int lean = (tilt * hL16) / 208;
    const int m1 = lm[i] & 15;
    const int m2 = lm[i] >> 4;
    const int q1 = lq1[i] >> 8;
    const int q2 = lq2[i] >> 8;
    int16_t* R = RL + n * 256;
    int16_t* A = AMA + n * 256;
    for (int a = 0; a < 256; a++) {
      int wv = 0;
      for (int k = 0; k < NP; k++) {
        const int e = ENV[k * 256 + a];
        if (e == 0) continue;
        wv += e * SIN[(pk[k] * a * 4 + (pph[k] >> 8) + ph) & 1023];
      }
      const int off = (lx[i] * SIN[(a * 4 + 256) & 1023] + ly[i] * SIN[(a * 4) & 1023] + lean * SIN[(a * 4 - wdir + 256) & 1023]) >> 14;
      const int rip = ((wv >> 14) * gr) >> 15;
      R[a] = (int16_t)(R16 + ((hL16 * lift) >> 8) + off + rip);
      int m = 150 + (((((SIN[(a * 4 * m1 + q1) & 1023] * 70) >> 14) + ((SIN[(a * 4 * m2 + q2) & 1023] * 40) >> 14)) * pm) >> 7) + rip * 3;
      m = m < 24 ? 24 : m > 300 ? 300 : m;
      A[a] = (int16_t)((amp * m) >> 8);
    }
    n++;
  }
  nact = n;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &phaseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &hazeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &layersK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !LT) return;
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !LT) {
    PFCanvas::present();
    return;
  }
  if (first) advance(0.0f);
  const int rt = (rot >> 16) & 1023;
  const int lb = 4096 - ((k3s * (k3s < 0 ? 0 : 1600)) >> 12);  // the base glow gives way to the layers
  const int my0 = (mcy - RM16 - 8) >> 4;
  const int my1 = (mcy + RM16 + 8) >> 4;
  const int mx0 = (mcx - RM16 - 8) >> 4;
  const int mx1 = (mcx + RM16 + 8) >> 4;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      const int b = BB[p];
      if (b >= R16 + HMAX16 && (y < my0 || y > my1 || x < mx0 || x > mx1)) continue;
      int r = 0;
      int g = 0;
      int bl = 0;
      if (b < R16) {
        // the ground under the haze
        const int nx = NX[p];
        const int ny = NY[p];
        const int nz = NZ[p];
        const int mu0 = (nx * sx + ny * sy + nz * sz) >> 14;
        const int mi = nz >> 8;
        const int tv = TV[mi];
        if (mu0 > 0) {
          const int si = mu0 >> 8;
          const int tx = TEX[LA[p] * 128 + (((LO[p] + rt) >> 3) & 127)];
          const int lam = (mu0 * tv) >> 15;
          r += (PALR[tx] * ((lam * TSR[si]) >> 15)) >> 10;
          g += (PALG[tx] * ((lam * TSG[si]) >> 15)) >> 10;
          bl += (PALB[tx] * ((lam * TSB[si]) >> 15)) >> 10;
          // the haze over it, lit and seen
          const int sum = (mu0 + nz) >> 6;
          const int fr = (mu0 << 8) / (sum < 1 ? 1 : sum);
          const int hz = (fr * (32768 - ((TSG[si] * tv) >> 15))) >> 15;
          const int hv = (hz * pa8) >> 13;
          r += (hv * 250) >> 9;
          g += (hv * 170) >> 9;
          bl += (hv * 90) >> 9;
        } else {
          const int ti = (-mu0) >> 8;
          if (ti < 26) {
            const int tw = (TW[ti] * (32768 - tv)) >> 15;
            const int hv = (((tw * pa8) >> 15) * 44) >> 8;
            r += (hv * 250) >> 8;
            g += (hv * 110) >> 8;
            bl += (hv * 60) >> 8;
          }
        }
      }
      if (b >= R16 && b < R16 + HMAX16) {
        // the haze round the limb: the gold glow low down and the blue layers above it
        const int h16 = b - R16;
        const int hi = h16 >> 4;
        const int hf = h16 & 15;
        int f = (AN[p] - bi) & 1023;
        if (f > 512) f = 1024 - f;
        const int ci = f >> 2;
        const int o = (hi * 129 + ci) * 3;
        const int o2 = hi < NH - 1 ? o + 387 : o;
        const int lr = LF[o] * 16 + (LF[o2] - LF[o]) * hf;
        const int lg = LF[o + 1] * 16 + (LF[o2 + 1] - LF[o + 1]) * hf;
        const int lbb = LF[o + 2] * 16 + (LF[o2 + 2] - LF[o + 2]) * hf;
        int S = 0;
        const int a = AN[p] >> 2;
        for (int j = 0; j < nact; j++) {
          const int d = RL[j * 256 + a] - b + GOFF;
          if (d >= 0 && d < GN) S += G[d] * AMA[j * 256 + a];
        }
        const int ba = (((BASE[h16] * pa8) >> 14) * lb) >> 12;
        const int lav = ((S >> 8) * pm8) >> 6;
        r += (((ba * 230 + lav * 60) >> 8) * lr) >> 12;
        g += (((ba * 150 + lav * 140) >> 8) * lg) >> 12;
        bl += (((ba * 70 + lav * 255) >> 8) * lbb) >> 12;
      }
      if (y >= my0 && y <= my1 && x >= mx0 && x <= mx1) {
        // the moon, grey with a dark red cap where the planet's escaping haze settles
        const int ux = x * 16 + 8 - mcx;
        const int uy = y * 16 + 8 - mcy;
        const int u2 = ux * ux + uy * uy;
        if (u2 < RM16 * RM16 && (mfr == 1 || b >= R16)) {
          const int nx = (ux * 16384) / RM16;
          const int ny = (uy * 16384) / RM16;
          const int q = 268435456 - nx * nx - ny * ny;
          const int nz = isqrt(q < 0 ? 0 : q);
          const int mu = (nx * sx + ny * sy + nz * sz) >> 14;
          int cr = 0;
          int cg = 0;
          int cb = 0;
          if (mu > 0) {
            const int l = (mu * msh) >> 8;
            const int cap = (-ny * 14968 + nz * 6664) >> 14;
            if (cap > 13800) {
              cr = (l * 150) >> 12;
              cg = (l * 92) >> 12;
              cb = (l * 70) >> 12;
            } else {
              cr = (l * 170) >> 12;
              cg = (l * 166) >> 12;
              cb = (l * 160) >> 12;
            }
          }
          if (mfr == 1) {
            r = cr;
            g = cg;
            bl = cb;
          } else {
            // behind the planet the haze lies in front of it
            const int hz = b < R16 + HMAX16 ? BASE[b - R16] : 0;
            const int tt = 32768 - ((hz * 3) >> 2);
            r += (cr * tt) >> 15;
            g += (cg * tt) >> 15;
            bl += (cb * tt) >> 15;
          }
        }
      }
      r = r > 1023 ? 1023 : r;
      g = g > 1023 ? 1023 : g;
      bl = bl > 1023 ? 1023 : bl;
      // setFrame() cleared the canvas (a 64 by 128 frame is a rotated one), so a dark LED is left as it is
      const int tr8 = TONE[r], tg8 = TONE[g], tb8 = TONE[bl];
      if ((tr8 | tg8 | tb8) != 0) PFCanvas::setPixel(x, y, (uint8_t)tr8, (uint8_t)tg8, (uint8_t)tb8);
    }
  }
  PFCanvas::present();
}

}  // namespace TholinVeil
