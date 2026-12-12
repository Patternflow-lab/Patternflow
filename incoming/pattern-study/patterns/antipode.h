// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Antipode
// Author:  patternflow-lab
// Lineage: the Lamb wave (Horace Lamb, 1911) the Hunga Tonga-Hunga Ha'apai eruption of 15 January 2022 sent round the Earth, which weather satellites watched spread from the umbrella cloud as a ring and barographs recorded passing four times or more; Io's plumes and the red Pele ring that Voyager 1 saw in 1979; the two-hemisphere world maps of the sixteenth and seventeenth centuries (all from memory, not checked). The world, its vents, its colours and its airglow are invented. Each ring is a pulse whose shape after any distance is summed from sixty-four sine terms with a cubic dispersion lag, a damping that grows with distance and a quarter-turn phase shift at every pass through a focus, laid on the sphere by each LED's great-circle distance to the vent, read from a table of the cosine, and weighted by one over the square root of its sine, all in integers; original, pattern round 425
// Twin:    incoming/pattern-study/patterns/antipode.js (the JavaScript is the source of truth)
//
// The device's copy of Antipode, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() sums the pulse table once, 33 280
// samples of up to 64 sine terms each, builds the ground and bakes where
// every LED falls on the two faces. update() moves at most three eruptions
// and seven vents, and lays each live pulse out by angle from its vent.
// draw() works out a third of the LEDs each frame, in turn, and sets the
// other two thirds from the colour they had one or two frames ago.
// For each live eruption an LED takes one dot product with the vent, a
// table read for the angle and one read of the pulse; on the disc one dot
// product for the Sun and the ground from the baked latitude and longitude.
// Each row marks which umbrellas, shadows and vent glows reach which of its
// LEDs before it is drawn, and an umbrella is lit once, at its middle. No
// libm call runs after setup() and nothing is allocated. PFMem gives the
// 273 KB the pulse table, the per-LED geometry, the ground and where its
// lava glows, the per-frame pulses and the last frame's colours take, in
// one block.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Antipode {
const char* NAME = "Antipode";
const char* const KNOB_LABELS[4] = {"Dusk", "Air", "Frost", "Unrest"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int CX16 = 512;  // the two faces' centres, in sixteenths of an LED: (32, 32) above and (32, 96) below
constexpr int CYT = 512;
constexpr int CYB = 1536;
constexpr int R16 = 440;  // the ground's radius, 27.5 LEDs
constexpr int SH16 = 32;  // the airglow shell, 2 LEDs above the ground
constexpr int RS16 = R16 + SH16;
constexpr int UH16 = 64;  // umbrella clouds stand 4 LEDs above the ground
constexpr int RU16 = R16 + UH16;
constexpr int OUT16 = RU16 + 16;
constexpr int NJ = 256;  // pulse samples
constexpr int NB = 5;    // dispersion levels
constexpr int ND = 13;   // distance rows, a half lap apart
constexpr int NK = 64;   // sine terms in a pulse
constexpr int NV = 7;    // vents
constexpr int NE = 3;    // eruptions at once
constexpr int NC = NE + NV;
constexpr int UC = 205;
constexpr int NQ = 514;  // a pulse by angle from its vent: 513 steps of 64 and one spare
constexpr int SPN = 2 * NB * ND * NJ;
constexpr int EQN = NE * (NJ + 1);

// knobs, opening where the Lab opens them
float duskK = 0.0f;
float airK = 2.0f;
float frostK = 0.0f;
float unrestK = 0.06f;

static int16_t SIN[1024];
static uint16_t EXF[256];
static const int EXN[11] = {32768, 12055, 4435, 1631, 600, 221, 81, 30, 11, 4, 1};
static int16_t ATN[257];
static int32_t RCP[520];
static int16_t THF[1026], THC[1026];
static int16_t GG[1025], CS[1025], RSN[1025];
static uint8_t TONE[1024];
static uint8_t PALR[256], PALG[256], PALB[256];
static int16_t TW[513], TWL[513], TWU[513];
static int16_t GL[129];
static int16_t RT[257];
static uint8_t FR[256], FG[256], FB[256];
// from PFMem
static int16_t* SP = nullptr;   // the pulse after any distance, Q12
static uint16_t* AC = nullptr;  // the angle (1/65536 turn) from a cosine, 4096 steps
static uint16_t* VT = nullptr;  // the veil by one over the view cosine, made again when the air changes
static uint16_t* BB = nullptr;  // each LED's distance from its face's centre, sixteenths
static int16_t* NX = nullptr;   // the ground's normal on the disc, the limb's direction outside, in world space (Q14)
static int16_t* NY = nullptr;
static int16_t* NZ = nullptr;
static uint16_t* RM = nullptr;  // one over the view cosine on the disc (Q8)
static uint16_t* LO = nullptr;  // longitude, 1/32768 of a turn
static int16_t* AG = nullptr;   // the airglow column (Q12)
static int16_t* ZU = nullptr;   // depth of the umbrella shell (Q14 of its radius)
static uint8_t* LA = nullptr;   // the ground's row
static uint8_t* TEX = nullptr;
static uint8_t* TXE = nullptr;  // where the lava is hot enough to glow at night
static uint8_t* CC = nullptr;   // each LED's last colour, for the half not drawn this frame  // the ground, 128 by 64
static int32_t* EQ = nullptr;   // each live pulse as it stands, and its slope
static int32_t* EQD = nullptr;
static int32_t* QW = nullptr;   // and laid out by angle from the vent, spread over the sphere, and its slope
static int32_t* QD = nullptr;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// whether the clock t has reached x, across the wrap
static inline bool due(uint32_t t, uint32_t x) { return (int32_t)(t - x) >= 0; }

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

// the great-circle angle (1/65536 turn) for a squared chord of two Q14 unit vectors
static int theta8(int d2) {
  if (d2 < 2097152) {
    const int i = d2 >> 11;
    return THF[i] + (((THF[i + 1] - THF[i]) * (d2 & 2047)) >> 11);
  }
  const int i = d2 >> 19;
  return THC[i] + (((THC[i + 1] - THC[i]) * ((d2 >> 8) & 2047)) >> 11);
}
static int angleOf(int d2) {
  if (d2 < 536870912) return theta8(d2);
  int e2 = 1073741824 - d2;
  if (e2 < 0) e2 = 0;
  return 32768 - theta8(e2);
}

static int smooth(int a, int b, int x) {
  if (x <= a) return 0;
  if (x >= b) return 256;
  const int t = ((x - a) * 256) / (b - a);
  return (t * t * (768 - 2 * t)) >> 16;
}

static int d2of(int j) {
  const int s = sinA(j * 2);
  return s * s * 4;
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
  {
    int j = 0;
    for (int i = 0; i <= 1024; i++) {
      const int tg = i << 11;
      while (j < 16384 && d2of(j + 1) <= tg) j++;
      THF[i] = (int16_t)j;
    }
    THF[1025] = THF[1024];
    j = 0;
    for (int i = 0; i <= 1024; i++) {
      const int tg = i << 19;
      while (j < 16384 && d2of(j + 1) <= tg) j++;
      THC[i] = (int16_t)j;
    }
    THC[1025] = THC[1024];
  }
  for (int i = 0; i <= 1024; i++) {
    const int s = sinA(i * 128);
    CS[i] = (int16_t)cosA(i * 128);
    GG[i] = (int16_t)(524288 / isqrt(s > 1820 ? s : 1820));
    RSN[i] = (int16_t)(4194304 / (s > 1024 ? s : 1024));
  }

  // the pulse after any distance, both parities of the passes through a focus, five dispersion
  // levels, thirteen distances half a lap apart
  {
    static int AK[NK + 1];
    static int WN[NJ];
    static int raw[NJ];
    static int amp[NK + 1];
    static int lag[NK + 1];
    static const int BL[NB] = {0, 681, 1872, 3687, 6240};
    AK[0] = 0;
    for (int k = 1; k <= NK; k++) AK[k] = (k * ex((k * k * 89) >> 8)) >> 7;
    for (int j = 0; j < NJ; j++) {
      int w = 256;
      if (j < 24) w = (j * 256) / 24;
      if (j >= 208) w = ((NJ - j) * 256) / 48;
      WN[j] = w;
    }
    int sc = 0;
    for (int par = 0; par < 2; par++) {
      for (int b = 0; b < NB; b++) {
        for (int d = 0; d < ND; d++) {
          for (int k = 1; k <= NK; k++) {
            amp[k] = (AK[k] * ex((k * k * d * 45) >> 8)) >> 15;
            lag[k] = (k * k * BL[b] * d) >> 12;
          }
          for (int j = 0; j < NJ; j++) {
            const int u = j * 8 - 128;
            int s = 0;
            for (int k = 1; k <= NK; k++) {
              if (amp[k] == 0) continue;
              s += (amp[k] * sinA(k * (u - UC - lag[k]) * 32 - par * 65536)) >> 14;
            }
            raw[j] = -s;
          }
          if (sc == 0) {
            int mx = 1;
            for (int j = 0; j < NJ; j++) {
              const int a = raw[j] < 0 ? -raw[j] : raw[j];
              if (a > mx) mx = a;
            }
            sc = 268435456 / mx;
          }
          const int base = ((par * NB + b) * ND + d) * NJ;
          for (int j = 0; j < NJ; j++) {
            int v = (((raw[j] * sc) >> 16) * WN[j]) >> 8;
            if (v > 32767) v = 32767;
            if (v < -32767) v = -32767;
            SP[base + j] = (int16_t)v;
          }
        }
      }
    }
  }

  for (int i = 0; i < 1024; i++) TONE[i] = (uint8_t)((220 * (32768 - ex((i * 256) / 300))) / 32768);

  {
    static const int st[7][4] = {
      {0, 36, 26, 22},
      {50, 105, 38, 22},
      {95, 185, 82, 38},
      {150, 222, 170, 68},
      {200, 240, 214, 110},
      {240, 244, 238, 214},
      {256, 244, 238, 214},
    };
    for (int i = 0; i < 256; i++) {
      int s = 0;
      while (st[s + 1][0] <= i) s++;
      const int* a = st[s];
      const int* b = st[s + 1];
      const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
      PALR[i] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
      PALG[i] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
      PALB[i] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
    }
  }

  for (int i = 0; i <= 512; i++) {
    const int m = i - 256;
    int lam = 0;
    if (m > 0) {
      const int sq = isqrt(m << 8);
      lam = isqrt(m * sq);
    }
    TW[i] = (int16_t)(((lam * 230) >> 8) + ((26 * smooth(-26, 0, m)) >> 8));
    TWL[i] = (int16_t)smooth(-87, -13, m);
    TWU[i] = (int16_t)smooth(-115, 40, m);
  }
  for (int i = 0; i <= 128; i++) GL[i] = (int16_t)(ex(i * 8) >> 7);
  for (int i = 0; i <= 256; i++) RT[i] = (int16_t)isqrt(i << 8);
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
static int ph = 0;
static bool fresh = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int w1 = 0, w2 = 0, w3 = 0;
static int rot = 0;
static int lx = 0, ly = 0, lz = 0;
static int kd = 0, tau = 0, agk = 0;
static uint32_t nextE = 0u;
static int k4t = 0;
static int px = 0, py = 0, pz = 0, e0x = 0, e0y = 0, e9x = 0, e9y = 0, e9z = 0;
static int vsl[NV], vcl[NV], vlo[NV], vac[NV], vfl[NV], vh[NV], vx[NV], vy[NV], vz[NV], vqx[NV], vqy[NV];
static uint8_t vd[NV];
static uint8_t eon[NE], egr[NE];
static int efd[NE];
static int pv = -1;
static int ev[NE], eamp[NE], eb[NE], eage[NE], ephi[NE], esx[NE], esy[NE], esz[NE], els[NE];
static int qlo[NE], qhi[NE], cmn[NE], cmx[NE];
static uint32_t et0[NE];
static int act[NE];
static int nact = 0;
static int ccx[NC], ccy[NC], ccz[NC], cop[NC], chot[NC], ccr[NC], civ[NC], clu[NC];
static int cph[NC], cwa[NC];
static int cx0[2 * NC], cx1[2 * NC], cy0[2 * NC], cy1[2 * NC];
static uint8_t shon[NC];
static int shx[NC], shy[NC], shz[NC];
static int sx0[2 * NC], sx1[2 * NC], sy0[2 * NC], sy1[2 * NC];
static int clist[NC];
static int ncap = 0;
static int fq = -99999;
static int8_t rxa[H], rxb[H];  // each row's first and last LED that is drawn
static int vtau = -1;

// world space is the upper face's view: x right, y down, z toward the camera above; the camera below
// looks from the other side, so its picture has x and z turned round. The axis: the pole leans 20
// degrees right in the upper picture and eps toward its camera
static void setAxis(int eps) {
  const int sps = sinA(14564);
  const int cps = cosA(14564);
  const int spe = sinA(eps);
  const int cpe = cosA(eps);
  px = (sps * cpe) >> 14;
  py = -((cps * cpe) >> 14);
  pz = spe;
  e0x = cps;
  e0y = sps;
  e9x = -((spe * sps) >> 14);
  e9y = (spe * cps) >> 14;
  e9z = cpe;
}

// a vent in world space from its latitude (sine and cosine, Q14) and longitude (1/262144 turn)
static void toView(int v, int lon8) {
  const int c = cosA(lon8);
  const int s = sinA(lon8);
  const int cl = vcl[v];
  const int sl = vsl[v];
  const int ex0 = (c * e0x - s * e9x) >> 14;
  const int ey0 = (c * e0y - s * e9y) >> 14;
  const int ez0 = (-s * e9z) >> 14;
  vx[v] = ((cl * ex0) >> 14) + ((sl * px) >> 14);
  vy[v] = ((cl * ey0) >> 14) + ((sl * py) >> 14);
  vz[v] = ((cl * ez0) >> 14) + ((sl * pz) >> 14);
}

static void buildGround() {
  const int s = seedv;
  int gx[NV], gy[NV], gz[NV], gr[NV];
  for (int v = 0; v < NV; v++) {
    const int a = vlo[v] << 8;
    gx[v] = (vcl[v] * cosA(a)) >> 14;
    gy[v] = (vcl[v] * sinA(a)) >> 14;
    gz[v] = vsl[v];
    gr[v] = 1820 + (hash2(v, 7, s) * 1092) / 256;
  }
  for (int j = 0; j < 64; j++) {
    const int sl2 = (((j * 2 + 1) * 16384) >> 6) - 16384;
    const int cl = isqrt(268435456 - sl2 * sl2);
    for (int i = 0; i < 128; i++) {
      int v = 160 + (((vnoise(i, j, 32, s) - 128) * 80) >> 8) + (((vnoise(i, j, 16, s + 1) - 128) * 90) >> 8) + (((vnoise(i, j, 8, s + 2) - 128) * 70) >> 8) + (((vnoise(i, j, 4, s + 3) - 128) * 44) >> 8);
      const int dp = vnoise(i, j, 16, s + 5);
      if (dp > 150) v -= ((dp - 150) * 5) >> 1;
      const int fl = vnoise(i, j, 4, s + 6);
      if (fl > 190) v -= (fl - 190) * 2;
      // the flows are fresh and glow at night; the provinces have crusted over
      int em = fl > 196 ? (fl - 196) * 6 : 0;
      const int a = i << 11;
      const int tx = (cl * cosA(a)) >> 14;
      const int ty = (cl * sinA(a)) >> 14;
      for (int k = 0; k < NV; k++) {
        const int dx = tx - gx[k];
        const int dy = ty - gy[k];
        const int dz = sl2 - gz[k];
        const int th = angleOf(dx * dx + dy * dy + dz * dz);
        const int rr = gr[k];
        if (th < rr + 800) {
          if (th < 600) {
            v = 14;
            em = 255;
          }
          else if (th < rr - 500) v += ((214 - v) * (rr - 500 - th) * 4) / ((rr - 1100) * 5);
          else {
            const int e = th - rr;
            const int ae = e < 0 ? -e : e;
            if (ae < 700) v += ((66 - v) * (700 - ae)) / 700;
          }
        }
      }
      const int ap = sl2 < 0 ? -sl2 : sl2;
      if (ap > 13500) v += ((236 - v) * (ap - 13500)) / 2884;
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      TEX[j * 128 + i] = (uint8_t)v;
      TXE[j * 128 + i] = (uint8_t)(em > 255 ? 255 : em);
    }
  }
}

static void bake() {
  for (int y = 0; y < H; y++) {
    const bool lower = y >= 64;
    const int dy = y * 16 + 8 - (lower ? CYB : CYT);
    const int sg = lower ? -1 : 1;
    for (int x = 0; x < W; x++) {
      const int dx = x * 16 + 8 - CX16;
      const int p = y * W + x;
      const int b2 = dx * dx + dy * dy;
      const int b = isqrt(b2);
      BB[p] = (uint16_t)(b > 65535 ? 65535 : b);
      NX[p] = 0;
      NY[p] = 0;
      NZ[p] = 0;
      RM[p] = 0;
      LA[p] = 0;
      LO[p] = 0;
      AG[p] = 0;
      ZU[p] = 0;
      if (b < RU16) ZU[p] = (int16_t)((isqrt(RU16 * RU16 - b2) * 16384) / RU16);
      if (b < R16) {
        const int nx = (dx * 16384) / R16;
        const int ny = (dy * 16384) / R16;
        const int q = 268435456 - nx * nx - ny * ny;
        const int nz = isqrt(q < 0 ? 0 : q);
        const int wx = sg * nx;
        const int wz = sg * nz;
        NX[p] = (int16_t)wx;
        NY[p] = (int16_t)ny;
        NZ[p] = (int16_t)wz;
        RM[p] = (uint16_t)(nz < 1366 ? 3072 : 4194304 / nz);
        const int sl = (wx * px + ny * py + wz * pz) >> 14;
        const int row = (sl + 16384) >> 9;
        LA[p] = (uint8_t)(row > 63 ? 63 : row);
        LO[p] = (uint16_t)(atan2q(-(((wx * e9x + ny * e9y + wz * e9z) >> 14) >> 5), ((wx * e0x + ny * e0y) >> 14) >> 5) << 5);
        const int col = isqrt(RS16 * RS16 - b2) - isqrt(R16 * R16 - b2);
        AG[p] = (int16_t)((col * 4096) / 340);
      } else if (b < RS16) {
        NX[p] = (int16_t)(sg * ((dx * 16384) / b));
        NY[p] = (int16_t)((dy * 16384) / b);
        AG[p] = (int16_t)((isqrt(RS16 * RS16 - b2) * 8192) / 340);
      }
    }
    int xa = W, xb = -1;
    for (int x = 0; x < W; x++) {
      if (BB[y * W + x] >= OUT16) continue;
      if (x < xa) xa = x;
      xb = x;
    }
    rxa[y] = (int8_t)(xa > xb ? 1 : xa);
    rxb[y] = (int8_t)(xa > xb ? 0 : xb);
  }
}

static void spawn(uint32_t t, int vi, int great) {
  int e = -1;
  int old = -1;
  for (int i = 0; i < NE; i++) {
    if (!eon[i]) {
      e = i;
      break;
    }
    if (eage[i] > old) {
      old = eage[i];
      e = i;
    }
  }
  eon[e] = 1;
  ev[e] = vi;
  et0[e] = t;
  egr[e] = (uint8_t)great;
  eamp[e] = great ? 256 : 90 + (int)(rnd() & 63u);
  eb[e] = great ? 2048 + (int)(rnd() & 4095u) : 4096 + (int)(rnd() & 8191u);
  eage[e] = 0;
  efd[e] = 256;
  vh[vi] = great ? 1023 : 700;
}

// how long on average between eruptions, ms: a minute at Unrest -1, 28 s at 0, 6 s at 1
static int meanGap(int k4) { return k4 < 0 ? 28000 + ((-k4 * 34000) >> 12) : 28000 - ((k4 * 22000) >> 12); }

static void stepWorld(int ms, uint32_t t) {
  rot = (rot + ms * 182) & 0x3ffffff;
  const int un = (k4s + 4096) >> 5;
  for (int v = 0; v < NV; v++) {
    const int fl = 40 + ((un * vac[v]) >> 7);
    vfl[v] = fl;
    const int h = vh[v];
    vh[v] = h - ((h - fl) * ms) / 3500;
  }
  int free = 0;
  for (int e = 0; e < NE; e++)
    if (!eon[e]) free = 1;
  if (free && pv >= 0) {
    spawn(t, pv, 0);
    pv = -1;
  } else if (free && due(t, nextE)) {
    const int vi = (int)(rnd() % (uint32_t)NV);
    const int great = rnd() % 3u == 0u ? 1 : 0;
    spawn(t, vi, great);
    nextE = t + (uint32_t)((meanGap(k4s) * (410 + (int)(rnd() & 1023u))) >> 10);
  }
  for (int e = 0; e < NE; e++) {
    if (!eon[e]) continue;
    const int age = (int)(t - et0[e]);
    eage[e] = age;
    const int ph = (age * 1864) >> 10;
    ephi[e] = ph;
    const int xe = (((ph >> 3) - 1920) * kd) >> 16;
    if (age > 600000 || (age > 50000 && xe > 1500)) eon[e] = 0;
  }
  // three rings at most: when the next eruption is due and none is free, the oldest fades over two
  // seconds and the eruption waits for it
  int n = 0;
  int old = -1;
  for (int e = 0; e < NE; e++) {
    if (!eon[e]) continue;
    n++;
    if (old < 0 || eage[e] > eage[old]) old = e;
  }
  for (int e = 0; e < NE; e++) {
    if (!eon[e]) continue;
    if (efd[e] < 256 || (n == NE && e == old && (pv >= 0 || due(t, nextE)))) {
      efd[e] -= (ms * 256) / 2000;
      if (efd[e] <= 0) {
        efd[e] = 0;
        eon[e] = 0;
      }
    }
  }
}

static void prime() {
  {
    const int ax = (-40 * 16384) / R16;
    const int ay = (56 * 16384) / R16;
    const int az = isqrt(268435456 - ax * ax - ay * ay);
    const int sx = ax;
    const int sy = -ay;
    const int sz = az;
    const int sl = (sx * px + sy * py + sz * pz) >> 14;
    const int u = (sx * e0x + sy * e0y) >> 14;
    const int v = (sx * e9x + sy * e9y + sz * e9z) >> 14;
    const int lon = atan2q(-(v >> 5), u >> 5);
    vsl[0] = sl;
    vcl[0] = isqrt(268435456 - sl * sl);
    vlo[0] = (lon - ((14000 * 182) >> 16)) & 1023;
  }
  buildGround();
  uint32_t t = 0u;
  nextE = 14000u + (uint32_t)(meanGap(k4s) >> 1);
  spawn(0u, 0, 1);
  const int nx = ((k4s + 4096) * 3) >> 13 > NE - 1 ? NE - 1 : ((k4s + 4096) * 3) >> 13;
  for (int s = 0; s < 140; s++) {
    t += 100u;
    if (nx > 0 && t == 10000u) {
      int vi = 1;
      for (int v = 1; v < NV; v++) {
        toView(v, (vlo[v] << 8) + (rot >> 8));
        if (vz[v] > vz[vi]) vi = v;
      }
      spawn(t, vi, 0);
    }
    if (nx > 1 && t == 12500u) spawn(t, (int)(rnd() % (uint32_t)NV), 0);
    if (nx > 2 && t == 7000u) spawn(t, (int)(rnd() % (uint32_t)NV), 0);
    stepWorld(100, t);
  }
  tms = t;
}

static void airOf(int k2) {
  if (k2 < 2048) {
    kd = 6827 - ((k2 * 5120) >> 11);
    tau = 1311 + ((k2 * 3932) >> 11);
    agk = 115 + ((k2 * 141) >> 11);
  } else {
    kd = 1707 - (((k2 - 2048) * 1122) >> 11);
    tau = 5243 + (((k2 - 2048) * 11141) >> 11);
    agk = 256 + (((k2 - 2048) * 230) >> 11);
  }
}

static void frostOf(int f) {
  fq = f;
  for (int i = 0; i < 256; i++) {
    int w = ((i - 25) * 256) / 60;
    w = w < 0 ? 0 : w > 256 ? 256 : w;
    int j = i;
    if (f > 0) j = i + (((((248 - i) * w) >> 8) * f) >> 12);
    else if (f < 0) j = i - (((((i - 20) * w) >> 8) * -f) >> 12);
    j = j < 0 ? 0 : j > 255 ? 255 : j;
    FR[i] = PALR[j];
    FG[i] = PALG[j];
    FB[i] = PALB[j];
  }
}

void setup() {
  if (!SP) {
    const size_t bytes = (size_t)SPN * 2 + 4098 * 2 + 3074 * 2 + (size_t)NPIX * 2 * 8 + (size_t)NPIX + 128 * 64 * 2 + (size_t)NPIX * 3 + (size_t)EQN * 4 * 2 + (size_t)NE * NQ * 4 * 2;
    uint8_t* blk = (uint8_t*)PFMem::alloc(bytes);
    if (!blk) return;
    EQ = (int32_t*)blk;
    EQD = EQ + EQN;
    QW = EQD + EQN;
    QD = QW + NE * NQ;
    SP = (int16_t*)(QD + NE * NQ);
    AC = (uint16_t*)(SP + SPN);
    VT = AC + 4098;
    NX = (int16_t*)(VT + 3074);
    NY = NX + NPIX;
    NZ = NY + NPIX;
    AG = NZ + NPIX;
    ZU = AG + NPIX;
    BB = (uint16_t*)(ZU + NPIX);
    RM = BB + NPIX;
    LO = RM + NPIX;
    LA = (uint8_t*)(LO + NPIX);
    TEX = LA + NPIX;
    TXE = TEX + 128 * 64;
    CC = TXE + 128 * 64;
  }
  buildTables();
  for (int j = 0; j <= 4096; j++) AC[j] = (uint16_t)angleOf(536870912 - (j * 8 - 16384) * 32768);
  AC[4097] = AC[4096];
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  for (int v = 1; v < NV; v++) {
    const int sl = (int)(rnd() % 27853u) - 13926;
    vsl[v] = sl;
    vcl[v] = isqrt(268435456 - sl * sl);
    vlo[v] = (int)(rnd() & 1023u);
  }
  for (int v = 0; v < NV; v++) vac[v] = 77 + ((int)(rnd() & 255u) * 179) / 255;
  setAxis(16020);
  bake();
  first = true;
  ph = 0;
  fresh = true;
  vtau = -1;
  pv = -1;
  tr = 0u;
  tms = 0u;
  k1s = k2s = k3s = k4s = 0;
  w1 = w2 = w3 = 0;
  rot = 0;
  nextE = 0u;
  k4t = 0;
  nact = 0;
  ncap = 0;
  fq = -99999;
  for (int v = 0; v < NV; v++) {
    vfl[v] = vh[v] = vx[v] = vy[v] = vz[v] = vqx[v] = vqy[v] = 0;
    vd[v] = 0;
  }
  vsl[0] = vcl[0] = vlo[0] = 0;
  for (int e = 0; e < NE; e++) {
    eon[e] = egr[e] = 0;
    efd[e] = 0;
    qlo[e] = qhi[e] = cmn[e] = cmx[e] = 0;
    ev[e] = eamp[e] = eb[e] = eage[e] = ephi[e] = esx[e] = esy[e] = esz[e] = els[e] = 0;
    et0[e] = 0u;
  }
  built = true;
}

// one eruption's pulse by angle from its vent: the front going out and, once it has passed the
// antipode, coming back, weighted by the spreading on the sphere
static void layOut(int e) {
  const int ph = ephi[e];
  const int base = e * (NJ + 1);
  const int qb = e * NQ;
  int lo = -1;
  int hi = -1;
  for (int i = 0; i <= 512; i++) {
    const int th = i << 6;
    int q = 0;
    int qd = 0;
    int u = ((ph - th + 1024) & 65535) - 1024;
    if (u < 15360 && u <= ph) {
      const int uu = u + 1024;
      const int j = uu >> 6;
      const int a0 = EQ[base + j];
      q += a0 + (((EQ[base + j + 1] - a0) * (uu & 63)) >> 6);
      qd += EQD[base + j];
    }
    u = ((ph + th - 65536 + 1024) & 65535) - 1024;
    if (u < 15360 && u <= ph) {
      const int uu = u + 1024;
      const int j = uu >> 6;
      const int a0 = EQ[base + j];
      q += a0 + (((EQ[base + j + 1] - a0) * (uu & 63)) >> 6);
      qd -= EQD[base + j];
    }
    // values too small to see are left out, which keeps each ring's band narrow
    const int gg = GG[i << 1];
    int w = (gg * q) >> 12;
    int d = (gg * qd) >> 12;
    if (w > -24 && w < 24) w = 0;
    if (d > -24 && d < 24) d = 0;
    QW[qb + i] = w;
    QD[qb + i] = d;
    if (w != 0 || d != 0) {
      if (lo < 0) lo = i;
      hi = i;
    }
  }
  QW[qb + 513] = 0;
  QD[qb + 513] = 0;
  if (lo < 0) {
    qlo[e] = 1;
    qhi[e] = 0;
    cmn[e] = 16484;
    cmx[e] = 16484;
    return;
  }
  // the band of the dot product with the vent that holds the steps read, a degree and a half wider,
  // and open within 11 degrees of the vent or the antipode where the cosine is too flat to tell
  qlo[e] = lo - 1;
  qhi[e] = hi;
  const int a = ((lo - 1) << 6) - 256;
  const int b = ((hi + 1) << 6) + 256;
  cmx[e] = a < 2048 ? 16484 : cosA(a << 2);
  cmn[e] = b > 30720 ? -16484 : cosA(b << 2);
}

// an umbrella cloud: a cap on the shell 4 LEDs up, centred over its vent
static void setCap(int c, int cx, int cy, int cz, int rho, int op, int hot, int ph, int wa) {
  cph[c] = ph;
  cwa[c] = wa;
  ccx[c] = cx;
  ccy[c] = cy;
  ccz[c] = cz;
  cop[c] = op;
  chot[c] = hot;
  // a cloud top this high is lit as a whole, by the Sun's height over its middle
  const int lc = (((cx * lx + cy * ly + cz * lz) >> 14) >> 6) + 256;
  clu[c] = TWU[lc < 0 ? 0 : lc > 512 ? 512 : lc];
  shon[c] = 0;
  if (rho < 400) rho = 400;
  const int cr = cosA(rho);
  ccr[c] = cr;
  int den = 16384 - cr;
  if (den < 1) den = 1;
  civ[c] = 262144 / den;
  const int ch = sinA(rho >> 1);
  const int rad = ((RU16 * ch) >> 13) + 24;
  const int ox = (cx * RU16) >> 14;
  const int oy = (cy * RU16) >> 14;
  cx0[c * 2] = (CX16 + ox - rad) >> 4;
  cx1[c * 2] = (CX16 + ox + rad) >> 4;
  cy0[c * 2] = (CYT + oy - rad) >> 4;
  cy1[c * 2] = (CYT + oy + rad) >> 4;
  cx0[c * 2 + 1] = (CX16 - ox - rad) >> 4;
  cx1[c * 2 + 1] = (CX16 - ox + rad) >> 4;
  cy0[c * 2 + 1] = (CYB + oy - rad) >> 4;
  cy1[c * 2 + 1] = (CYB + oy + rad) >> 4;
  // a face sees the shell down to half a radius behind its limb; a cap wholly beyond that is not drawn there
  const int sq = isqrt(268435456 - cz * cz);
  const int sr = sinA(rho);
  const int zmax = cz > cr ? 16384 : (cz * cr + sq * sr) >> 14;
  const int zmin = -cz > cr ? -16384 : (cz * cr - sq * sr) >> 14;
  if (zmax < -8400) cy1[c * 2] = -1;
  if (zmin > 8400) cy1[c * 2 + 1] = -1;
  clist[ncap++] = c;
  const int cl = (cx * lx + cy * ly + cz * lz) >> 14;
  if (cl > 1638) {
    const int k = (2383 * 16384) / cl;
    const int hx = ((cx * 18767) >> 16) - ((lx * k) >> 16);
    const int hy = ((cy * 18767) >> 16) - ((ly * k) >> 16);
    const int hz = ((cz * 18767) >> 16) - ((lz * k) >> 16);
    const int len = isqrt(hx * hx + hy * hy + hz * hz);
    if (len > 0) {
      const int sx = (hx * 16384) / len;
      const int sy = (hy * 16384) / len;
      const int sz = (hz * 16384) / len;
      shx[c] = sx;
      shy[c] = sy;
      shz[c] = sz;
      shon[c] = 1;
      const int qx = (sx * R16) >> 14;
      const int qy = (sy * R16) >> 14;
      const int rr = ((R16 * ch) >> 13) + 24;
      sx0[c * 2] = (CX16 + qx - rr) >> 4;
      sx1[c * 2] = (CX16 + qx + rr) >> 4;
      sy0[c * 2] = (CYT + qy - rr) >> 4;
      sy1[c * 2] = (CYT + qy + rr) >> 4;
      sx0[c * 2 + 1] = (CX16 - qx - rr) >> 4;
      sx1[c * 2 + 1] = (CX16 - qx + rr) >> 4;
      sy0[c * 2 + 1] = (CYB + qy - rr) >> 4;
      sy1[c * 2 + 1] = (CYB + qy + rr) >> 4;
      // and the ground only in front of its limb
      const int tq = isqrt(268435456 - sz * sz);
      const int tmax = sz > cr ? 16384 : (sz * cr + tq * sr) >> 14;
      const int tmin = -sz > cr ? -16384 : (sz * cr - tq * sr) >> 14;
      if (tmax < -200) sy1[c * 2] = -1;
      if (tmin > 200) sy1[c * 2 + 1] = -1;
    }
  }
}

static void advance(float dt) {
  const float k1 = duskK < -1.0f ? -1.0f : duskK > 1.0f ? 1.0f : duskK;
  const float k2 = airK < 0.0f ? 0.0f : airK > 4.0f ? 4.0f : airK;
  const float k3 = frostK < -1.0f ? -1.0f : frostK > 1.0f ? 1.0f : frostK;
  const float k4 = unrestK < -1.0f ? -1.0f : unrestK > 1.0f ? 1.0f : unrestK;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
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
    k4t = t4;
    airOf(t2);
    prime();
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  tms += msu;
  const uint32_t t = tms;
  airOf(k2s);
  w1 = (w1 + ms * 1913) & 0x0fffffff;
  w2 = (w2 + ms * 4699) & 0x0fffffff;
  w3 = (w3 + ms * 1381) & 0x0fffffff;
  // turning Unrest up sets off the vent that faces the upper camera most
  if (k4s > k4t + 614) {
    int vi = 0;
    for (int v = 1; v < NV; v++)
      if (vz[v] > vz[vi]) vi = v;
    pv = vi;
    k4t = k4s;
  } else if (k4s < k4t) {
    k4t = k4s;
  }
  stepWorld(ms, t);
  if (k3s != fq) frostOf(k3s);

  // the Sun: a hundred degrees off the upper camera's line of sight, down to 35 or up to 155 by the
  // knob, from the upper right of its picture, wandering a little
  const int al = 72818 + ((k1s * (k1s < 0 ? 47332 : 40055)) >> 12) + ((sinA(w1 >> 10) * 3641) >> 14);
  const int be = -29127 + ((sinA(w2 >> 10) * 8738) >> 14) + ((sinA(w3 >> 10) * 2913) >> 14);
  const int sa = sinA(al);
  lx = (sa * cosA(be)) >> 14;
  ly = (sa * sinA(be)) >> 14;
  lz = cosA(al);

  // vents in world space, and where each shows on the panel
  const int r8 = rot >> 8;
  for (int v = 0; v < NV; v++) {
    toView(v, (vlo[v] << 8) + r8);
    const int below = vz[v] < 0 ? 1 : 0;
    const int ox = (vx[v] * R16) >> 14;
    vd[v] = (uint8_t)below;
    vqx[v] = below ? CX16 - ox : CX16 + ox;
    vqy[v] = (below ? CYB : CYT) + ((vy[v] * R16) >> 14);
  }

  // each eruption: its pulse as it stands now, and its umbrella
  const int un = (k4s + 4096) >> 5;
  nact = 0;
  ncap = 0;
  for (int e = 0; e < NE; e++) {
    if (!eon[e]) continue;
    act[nact++] = e;
    const int vi = ev[e];
    const int cx = vx[vi];
    const int cy = vy[vi];
    const int cz = vz[vi];
    esx[e] = cx;
    esy[e] = cy;
    esz[e] = cz;
    els[e] = (cx * lx + cy * ly + cz * lz) >> 14;
    const int ph = ephi[e];
    const int amp = (eamp[e] * efd[e]) >> 8;
    const int base = e * (NJ + 1);
    int b0 = eb[e] >> 12;
    int fb = eb[e] & 4095;
    if (b0 >= NB - 1) {
      b0 = NB - 2;
      fb = 4096;
    }
    for (int j = 0; j < NJ; j++) {
      const int f8 = ph - ((j * 8 - 128) << 3);
      if (f8 < 0) {
        EQ[base + j] = 0;
        continue;
      }
      const int F = f8 >> 3;
      const int mm = F >> 12;
      const int par = mm & 1;
      const int neg = (mm >> 1) & 1;
      int d = mm;
      int fd = F & 4095;
      if (d >= ND - 1) {
        d = ND - 1;
        fd = 0;
      }
      const int d1 = d < ND - 1 ? d + 1 : d;
      const int i00 = ((par * NB + b0) * ND + d) * NJ + j;
      const int i01 = ((par * NB + b0) * ND + d1) * NJ + j;
      const int i10 = ((par * NB + b0 + 1) * ND + d) * NJ + j;
      const int i11 = ((par * NB + b0 + 1) * ND + d1) * NJ + j;
      const int s0 = SP[i00] + (((SP[i01] - SP[i00]) * fd) >> 12);
      const int s1 = SP[i10] + (((SP[i11] - SP[i10]) * fd) >> 12);
      const int sv = s0 + (((s1 - s0) * fb) >> 12);
      const int A = ex((F * kd) >> 16);
      int q = (((sv * A) >> 15) * amp) >> 8;
      if (neg) q = -q;
      EQ[base + j] = q;
    }
    EQ[base + NJ] = 0;
    EQD[base] = 0;
    for (int j = 1; j < NJ; j++) EQD[base + j] = EQ[base + j + 1] - EQ[base + j - 1];
    EQD[base + NJ] = 0;
    layOut(e);

    const int age = eage[e];
    int op = 0;
    if (age < 1500) op = (age * 256) / 1500;
    else if (age < 15000) op = 256;
    else if (age < 45000) op = 256 - ((age - 15000) * 256) / 30000;
    op = (op * efd[e]) >> 8;
    if (op > 0) {
      const int rmax = egr[e] ? 7000 + ((un * 7000) >> 8) : 4500 + ((un * 4000) >> 8);
      const int rho = rmax - ((rmax * ex((age * 4194) >> 16)) >> 15);
      const int hot = age < 9000 ? ((9000 - age) * 256) / 9000 : 0;
      // gravity waves run out across the canopy, one every three seconds
      setCap(e, cx, cy, cz, rho, op, hot, ((age % 3000) * 5592) >> 6, 84);
    }
  }
  // the plume that stands over a restless vent, breathing in and out by an eighth over 16 seconds
  for (int v = 0; v < NV; v++) {
    const int lv = (un * vac[v]) >> 8;
    if (lv > 24) {
      int rho = (lv * 16000) >> 8;
      rho += (rho * SIN[((t >> 4) + (uint32_t)(v * 146)) & 1023u]) >> 17;
      setCap(NE + v, vx[v], vy[v], vz[v], rho, 240, lv >> 1, 0, 0);
    }
  }
  // sulphur haze from the vents thickens the veil as unrest grows
  tau += (un * un * 120) >> 8;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &duskK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &airK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &frostK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &unrestK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !SP) return;
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !SP) {
    PFCanvas::present();
    return;
  }
  if (first) advance(0.0f);
  // a third of the LEDs each frame, on a lattice where an LED's four neighbours belong to the other two
  // thirds; the rest keep their colour. A ring moves a sixth of a LED in a frame, so the LEDs one or
  // two frames behind do not show
  ph = ph == 2 ? 0 : ph + 1;
  const bool all = fresh;
  fresh = false;
  const int rq = rot >> 11;
  const int un = (k4s + 4096) >> 5;
  const int hzr = 440;
  const int hzg = 390 - ((un * 40) >> 8);
  const int hzb = 260 - ((un * 150) >> 8);
  // the lava's glow: half as much again on bare ground, half under full frost
  const int fe = 256 - (k3s >> 5);
  int rcl[NC], rsl[NC], rvl[NV];
  // for each LED of a row, which of the row's umbrellas, shadows and vents reach it, one bit each in
  // the row's order
  uint16_t cmk[W], smk[W], vmk[W];
  // the live eruptions' vents, bands and table rows, side by side for the LED loop
  int kex[NE], key[NE], kez[NE], kmx[NE], kmn[NE], kls[NE], kqb[NE];
  for (int k = 0; k < nact; k++) {
    const int e = act[k];
    kex[k] = esx[e];
    key[k] = esy[e];
    kez[k] = esz[e];
    kmx[k] = cmx[e];
    kmn[k] = cmn[e];
    kls[k] = els[e];
    kqb[k] = e * NQ;
  }
  if (tau != vtau) {
    for (int m = 0; m <= 3072; m++) VT[m] = (uint16_t)(256 - (ex((tau * m) >> 16) >> 7));
    vtau = tau;
  }
  for (int y = 0; y < H; y++) {
    const int lower = y >= 64 ? 1 : 0;
    const int dy = y * 16 + 8 - (lower ? CYB : CYT);
    const int sg = lower ? -1 : 1;
    // the umbrellas, shadows and vents that cross this row, in the order they are drawn
    int nrc = 0, nrs = 0, nrv = 0;
    for (int k = 0; k < ncap; k++) {
      const int c = clist[k];
      const int cb = c * 2 + lower;
      if (y >= cy0[cb] && y <= cy1[cb]) rcl[nrc++] = c;
      if (shon[c] && y >= sy0[cb] && y <= sy1[cb]) rsl[nrs++] = c;
    }
    for (int v = 0; v < NV; v++) {
      if (vd[v] != lower) continue;
      const int ddy = y * 16 + 8 - vqy[v];
      if (ddy >= -40 && ddy <= 40) rvl[nrv++] = v;
    }
    const int xa = rxa[y];
    const int xb = rxb[y];
    for (int x = xa; x <= xb; x++) cmk[x] = smk[x] = vmk[x] = 0;
    for (int k = 0; k < nrc; k++) {
      const int cb = rcl[k] * 2 + lower;
      const int a = cx0[cb] > xa ? cx0[cb] : xa;
      const int z = cx1[cb] < xb ? cx1[cb] : xb;
      for (int x = a; x <= z; x++) cmk[x] |= (uint16_t)(1 << k);
    }
    for (int k = 0; k < nrs; k++) {
      const int cb = rsl[k] * 2 + lower;
      const int a = sx0[cb] > xa ? sx0[cb] : xa;
      const int z = sx1[cb] < xb ? sx1[cb] : xb;
      for (int x = a; x <= z; x++) smk[x] |= (uint16_t)(1 << k);
    }
    for (int k = 0; k < nrv; k++) {
      const int v = rvl[k];
      for (int x = xa; x <= xb; x++) {
        const int ddx = x * 16 + 8 - vqx[v];
        if (ddx >= -40 && ddx <= 40) vmk[x] |= (uint16_t)(1 << k);
      }
    }
    // the two thirds kept from earlier frames, then the third drawn, each from its first LED in the row
    const int m0 = (xa + 2 * y) % 3;
    if (!all) {
      for (int t = 1; t <= 2; t++) {
        const int pt = ph + t >= 3 ? ph + t - 3 : ph + t;
        for (int x = xa + (pt - m0 + 3) % 3; x <= xb; x += 3) {
          const uint8_t* q = CC + (y * W + x) * 3;
          PFCanvas::setPixel(x, y, q[0], q[1], q[2]);
        }
      }
    }
    const int x0 = all ? xa : xa + (ph - m0 + 3) % 3;
    const int xs = all ? 1 : 3;
    for (int x = x0; x <= xb; x += xs) {
      const int p = y * W + x;
      const int b = BB[p];
      int r = 0, g = 0, bl = 0;
      const int nx = NX[p];
      const int ny = NY[p];
      const int nz = NZ[p];
      const bool disc = b < R16;
      // past the limb nz is nought, so one sum serves both
      const int mu0 = (nx * lx + ny * ly + nz * lz) >> 14;
      // the waves: every eruption's pulse, by this LED's angle from its vent, both the way round
      // it came out and the way round it is coming back
      int wv = 0;
      int ai = 0;
      int dm = 0;
      if (b < RS16) {
        const bool lit = disc && mu0 > -2400;
        for (int k = 0; k < nact; k++) {
          const int dot = (nx * kex[k] + ny * key[k] + nz * kez[k]) >> 14;
          if (dot > kmx[k] || dot < kmn[k]) continue;
          int u = dot + 16384;
          u = u < 0 ? 0 : u > 32768 ? 32768 : u;
          const int j = u >> 3;
          const int a0 = AC[j];
          const int th = a0 + (((AC[j + 1] - a0) * (u & 7)) >> 3);
          // the nearest step of the ring's table; it is nought outside the band
          const int qi = kqb[k] + ((th + 32) >> 6);
          wv += QW[qi];
          if (lit) {
            const int qd = QD[qi];
            const int gi = th >> 5;
            int tl = ((((CS[gi] * mu0) >> 14) - kls[k]) * RSN[gi]) >> 8;
            tl = tl < -16384 ? -16384 : tl > 16384 ? 16384 : tl;
            dm += (qd * tl) >> 14;
          }
        }
        wv = wv < -16384 ? -16384 : wv > 16384 ? 16384 : wv;
      }
      if (disc) {
        // shadows of the umbrellas on the ground
        int sh = 0;
        for (int m = smk[x]; m != 0; m &= m - 1) {
          const int c = rsl[__builtin_ctz((unsigned)m)];
          const int dd = (nx * shx[c] + ny * shy[c] + nz * shz[c]) >> 14;
          const int q = dd - ccr[c];
          if (q <= 0) continue;
          int a = (q * civ[c]) >> 8;
          a = a > 256 ? 256 : a;
          a = (a * cop[c]) >> 8;
          if (a > sh) sh = a;
        }
        // the Sun's height, raised and lowered by the slope of the waves
        const int mw = mu0 + ((dm * 2600) >> 8);
        int ti = (mw >> 6) + 256;
        ti = ti < 0 ? 0 : ti > 512 ? 512 : ti;
        int dayf = TW[ti];
        if (sh > 0) dayf = (dayf * (256 - ((sh * 190) >> 8))) >> 8;
        // the ground, under a veil of haze that thickens toward the limb
        const int row = LA[p];
        const int lo = LO[p] - rq;
        const int c0 = (lo >> 8) & 127;
        const int veil = VT[RM[p]];
        // in full night both are nought, and the device does not read the ground
        if (dayf > 0) {
          const int t0 = TEX[row * 128 + c0];
          const int t1 = TEX[row * 128 + ((c0 + 1) & 127)];
          const int tix = t0 + (((t1 - t0) * (lo & 255)) >> 8);
          const int dl = (dayf * (256 - veil)) >> 8;
          r = (FR[tix] * dl * 135) >> 14;
          g = (FG[tix] * dl * 135) >> 14;
          bl = (FB[tix] * dl * 135) >> 14;
          const int hv = (dayf * veil) >> 8;
          r += (hv * hzr) >> 8;
          g += (hv * hzg) >> 8;
          bl += (hv * hzb) >> 8;
        }
        // cloud that condenses in the low pressure behind a front
        int cn = -wv - 200;
        cn = cn < 0 ? 0 : cn > 3000 ? 3000 : cn;
        const int cw = ((cn * (dayf + 20)) >> 10) * 4;
        r += cw >> 2;
        g += cw >> 2;
        bl += (cw * 15) >> 6;
        // the night: the airglow, brightened where a pulse squeezes it
        const int tw0 = TW[(mu0 >> 6) + 256];
        const int dk = 256 - (tw0 > 256 ? 256 : tw0);
        if (dk > 0) {
          int ig = ((AG[p] + 380) * (4096 + wv * 2)) >> 12;
          if (ig < 0) ig = 0;
          ig = (((ig * agk) >> 8) * 140) >> 12;
          ig += ((wv > 350 ? wv - 350 : 0) * 440) >> 12;
          ai = (ig * dk) >> 8;
          // the fresh lava where the Sun is low, through the haze, less of it under frost
          if (dk > 128) {
            const int e0 = TXE[row * 128 + c0];
            const int e1 = TXE[row * 128 + ((c0 + 1) & 127)];
            const int em = e0 + (((e1 - e0) * (lo & 255)) >> 8);
            const int eg = (((((em * fe) >> 8) * (((dk - 128) * dk) >> 7)) >> 8) * (256 - veil)) >> 8;
            r += eg;
            g += (eg * 90) >> 8;
            bl += (eg * 20) >> 8;
          }
        }
        // the vents' glow
        for (int m = vmk[x]; m != 0; m &= m - 1) {
          const int v = rvl[__builtin_ctz((unsigned)m)];
          const int ddx = x * 16 + 8 - vqx[v];
          const int ddy = y * 16 + 8 - vqy[v];
          const int d2 = (ddx * ddx + ddy * ddy) >> 4;
          if (d2 > 128) continue;
          const int gv = (GL[d2] * vh[v]) >> 8;
          r += gv;
          g += (gv * 120) >> 8;
          bl += (gv * 30) >> 8;
        }
      } else if (b < RS16) {
        // the thin air over the limb: blue where the Sun reaches it, green airglow where it does not
        const int ag = (AG[p] * agk) >> 8;
        int li = (mu0 >> 6) + 256;
        li = li < 0 ? 0 : li > 512 ? 512 : li;
        const int lt = TWL[li];
        const int rim = (ag * lt) >> 12;
        r += (rim * 90) >> 8;
        g += (rim * 140) >> 8;
        bl += (rim * 260) >> 8;
        int ig = (ag * (4096 + wv * 2)) >> 12;
        if (ig < 0) ig = 0;
        ig = (ig * 140) >> 12;
        ig += ((wv > 350 ? wv - 350 : 0) * 240) >> 12;
        ai = (ig * (256 - lt)) >> 8;
      }
      // umbrella clouds
      if (cmk[x] != 0 && b < RU16) {
        // the shell point in world space, on the near side and, past the limb, the far side
        const int ux = sg * (((x * 16 + 8 - CX16) * 8322) >> 8);
        const int uy = (dy * 8322) >> 8;
        const int uz = sg * (int)ZU[p];
        for (int m = cmk[x]; m != 0; m &= m - 1) {
          const int e = rcl[__builtin_ctz((unsigned)m)];
          const int op = cop[e];
          const int cx = ccx[e];
          const int cy = ccy[e];
          const int cz = ccz[e];
          const int pxy = ux * cx + uy * cy;
          int q = ((pxy + uz * cz) >> 14) - ccr[e];
          if (!disc) {
            const int q2 = ((pxy - uz * cz) >> 14) - ccr[e];
            if (q2 > q) q = q2;
          }
          if (q <= 0) continue;
          int a = (q * civ[e]) >> 7;
          a = a > 256 ? 256 : a;
          a = (a * op) >> 8;
          const int lu = clu[e];
          int sp = (q * civ[e]) >> 10;
          sp = sp > 256 ? 256 : sp;
          const int rr = RT[256 - sp];
          const int ht = chot[e];
          int cr2, cg2, cb2;
          if (e < NE) {
            // the canopy: gravity waves running out from the middle and a thicker front
            int f = 256;
            f += (SIN[((rr * 1536 - cph[e]) >> 8) & 1023] * cwa[e]) >> 14;
            if (rr > 176) {
              const int fr = 48 - (rr > 224 ? rr - 224 : 224 - rr);
              if (fr > 0) f += fr * 2;
            }
            const int lf = (lu * f) >> 8;
            // ash in the middle, white where it has spread and frozen
            const int wt = rr < 64 ? 0 : rr > 192 ? 128 : rr - 64;
            cr2 = (lf * (560 + ((wt * 80) >> 7))) >> 8;
            cg2 = (lf * (490 + ((wt * 120) >> 7))) >> 8;
            cb2 = (lf * (400 + ((wt * 170) >> 7))) >> 8;
            if (ht > 0) {
              // the vent lights it from below, most in the middle
              const int hot = (((ht * (256 - lu)) >> 8) * (320 - rr)) >> 8;
              cr2 += (hot * 520) >> 8;
              cg2 += (hot * 190) >> 8;
              cb2 += (hot * 50) >> 8;
            }
          } else {
            // a standing plume: thin over its vent, thickest in the shell where the gas falls
            // back, pale blue there where fine frost scatters the light, and at its foot the red
            // ring of sulphur it lays down
            a = (a * (rr < 150 ? 96 : rr < 222 ? 96 + (((rr - 150) * 569) >> 8) : 256)) >> 8;
            int f = 256;
            if (rr > 168) {
              const int fr = 48 - (rr > 216 ? rr - 216 : 216 - rr);
              if (fr > 0) f += fr * 3;
            }
            const int lf = (lu * f) >> 8;
            const int rt = rr < 208 ? 0 : ((rr - 208) * 341) >> 6;
            cr2 = (lf * (440 + ((rt * 200) >> 8))) >> 8;
            cg2 = (lf * (500 - ((rt * 270) >> 8))) >> 8;
            cb2 = (lf * (640 - ((rt * 520) >> 8))) >> 8;
            if (rr < 96) {
              // the glow of the vent in its throat
              const int hot = (((ht * (256 - lu)) >> 8) * (96 - rr)) >> 5;
              cr2 += (hot * 560) >> 8;
              cg2 += (hot * 200) >> 8;
              cb2 += (hot * 40) >> 8;
            }
          }
          if (lu < 256) {
            // at night the top is lit faintly by the airglow above it
            const int amb = ((256 - lu) * agk) >> 10;
            cr2 += (amb * 150) >> 8;
            cg2 += (amb * 190) >> 8;
            cb2 += (amb * 180) >> 8;
          }
          r += ((cr2 - r) * a) >> 8;
          g += ((cg2 - g) * a) >> 8;
          bl += ((cb2 - bl) * a) >> 8;
        }
      }
      // the airglow shines above the clouds
      r += (ai * 70) >> 8;
      g += ai;
      bl += (ai * 135) >> 8;
      r = r < 0 ? 0 : r > 1023 ? 1023 : r;
      g = g < 0 ? 0 : g > 1023 ? 1023 : g;
      bl = bl < 0 ? 0 : bl > 1023 ? 1023 : bl;
      // setFrame() cleared the canvas (a 64 by 128 frame is a rotated one), so a dark LED is left as it is
      const int tr8 = TONE[r], tg8 = TONE[g], tb8 = TONE[bl];
      CC[p * 3] = (uint8_t)tr8;
      CC[p * 3 + 1] = (uint8_t)tg8;
      CC[p * 3 + 2] = (uint8_t)tb8;
      PFCanvas::setPixel(x, y, (uint8_t)tr8, (uint8_t)tg8, (uint8_t)tb8);
    }
  }
  PFCanvas::present();
}

}  // namespace Antipode
