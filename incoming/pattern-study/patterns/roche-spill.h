// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Roche Spill
// Author:  patternflow-lab
// Lineage: the hot Jupiters WASP-12b, which fills most of its Roche lobe and seems to lose gas to its star (Li et al., Nature 2010; Fossati et al. 2010, from memory), and WASP-103b, whose tidal stretch CHEOPS measured (Barros et al., 2022, from memory); the planet is invented: it fills its lobe to the brim, its surface is the Hill-approximation equipotential turned round the line to the star, its streams follow Hill's equations from both Lagrange points (integrated once, offline, into the table below), its heat is a map relaxed toward the star's warmth and carried by a jet, and its clouds are invented; original, pattern round 417
// Twin:    incoming/pattern-study/patterns/roche-spill.js (the JavaScript is the source of truth)
//
// The device's copy of Roche Spill, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// circle's height, the slope's cosine, the arctangent and arcsine found by
// walking the sine table, exp by repeated multiplication, the potential's 3/r,
// the heat and gas colours and a table of reciprocals. A frame steps half the
// heat and cloud map, 16 of its 32 rows by 128 columns, by the time that half
// has waited, and the next frame the other half. Each row sits in its own frame
// turned by the jet, so carrying the heat costs one add a row, and relaxing it
// costs a table read and two multiplies a cell. Where each LED on the planet
// looks (its longitude, its latitude and how squarely it faces the probe) is
// worked out only when the tilt or the margin moves, the tilt held to steps of
// 0.18 degrees, into three lists taken from PFMem in setup() (21 KB). A LED on
// the planet then takes three list reads, four map reads with their blends and
// a handful of multiplies. The envelope is walked outward from the limb on
// each side and left at the first LED it no longer reaches, a table read and
// two multiplies a LED, and a LED in a stream takes two multiplies and a table
// read. No libm call runs after setup(), nothing is allocated after it, and the
// static tables and maps come to about 31 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace RocheSpill {
const char* NAME = "Roche Spill";
const char* const KNOB_LABELS[4] = {"Margin", "Jet", "Tilt", "Envelope"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

float marginK = 0.0f, jetK = 2.0f, tiltK = 0.0f, envK = 0.06f;  // where the Lab opens them

static const int W = 64;
static const int H = 128;
static const int RH = 560;
static const int CX0 = 512;
static const int CY0 = 896;
static const int TU = 2400;
static const int NJ = 32;
static const int NK = 128;
static const int TURN = 8388608;
static const int NP = 40;
static const int GCAP = 3584;

static const int16_t PB[41] = {0, 101, 278, 463, 651, 842, 1039, 1240, 1447, 1659, 1878, 2102, 2333, 2571, 2814, 3064, 3320, 3583, 3851, 4127, 4408, 4696, 4991, 5292, 5599, 5913, 6234, 6561, 6895, 7235, 7582, 7935, 8296, 8663, 9037, 9418, 9806, 10201, 10602, 11011, 11428};
static const int16_t PT[41] = {0, 1825, 2918, 3634, 4164, 4587, 4941, 5248, 5519, 5764, 5988, 6194, 6387, 6568, 6739, 6901, 7056, 7204, 7346, 7484, 7616, 7745, 7870, 7991, 8110, 8225, 8338, 8448, 8557, 8663, 8767, 8870, 8971, 9071, 9169, 9266, 9361, 9456, 9549, 9642, 9733};
static const int16_t PG[41] = {4096, 3394, 2864, 2556, 2351, 2202, 2086, 1994, 1917, 1852, 1797, 1748, 1704, 1665, 1630, 1599, 1569, 1543, 1518, 1495, 1473, 1453, 1434, 1416, 1399, 1383, 1368, 1354, 1340, 1327, 1314, 1302, 1291, 1280, 1269, 1259, 1249, 1239, 1230, 1221, 1212};

static int16_t SIN[1024];
static int16_t ZT[1025];
static int16_t KT[513];
static int16_t ATN[257];
static int16_t ASN[257];
static int16_t HX[257];
static int32_t P3[512];
static int16_t CK[NK];
static int16_t CJ[NJ];
static int16_t JW[NJ];
static int16_t TEQ[257];
static int16_t RT[97];
static uint8_t RAMP[256 * 3];
static uint8_t GAS[256 * 3];
static int16_t XS[161];
static uint16_t RCP[512];
static int32_t UQ2[W];
static int16_t SMOOTH[257];
static int16_t GULP[65];
static int16_t PUFF[65];
static bool tabled = false;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrt(int n) {
  if (n <= 0) return 0;
  int x = 1;
  while ((int64_t)x * x <= n) x <<= 1;
  int lo = x >> 1;
  int hi = x;
  while (hi - lo > 1) {
    const int m = (lo + hi) >> 1;
    if ((int64_t)m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

static int s12(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return (s0 + (((s1 - s0) * f) >> 8)) >> 2;
}
static int c12(int a8) { return s12(a8 + 65536); }

static void ramp(uint8_t* out, const int (*A)[4], int n) {
  for (int i = 0; i < 256; i++) {
    int s = 0;
    while (s < n - 2 && i > A[s + 1][0]) s++;
    const int* a = A[s];
    const int* b = A[s + 1];
    const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
    for (int c = 0; c < 3; c++) out[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8));
  }
}

static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i <= 1024; i++) ZT[i] = (int16_t)isqrt(16777216 - 16 * i * i);
  for (int i = 0; i <= 512; i++) KT[i] = (int16_t)(16777216 / isqrt(16777216 + 4096 * i * i));
  {
    int i = 0;
    for (int j = 0; j <= 4096 && i <= 256; j++) {
      const int s = s12(j * 8);
      const int c = c12(j * 8);
      while (i <= 256 && i * c <= s * 256) {
        ATN[i] = (int16_t)j;
        i++;
      }
    }
    while (i <= 256) ATN[i++] = 4096;
  }
  {
    int i = 0;
    for (int j = -8192; j <= 8192 && i <= 256; j++) {
      const int s = s12(j * 8);
      while (i <= 256 && i * 32 - 4096 <= s) {
        ASN[i] = (int16_t)(((j + 8192) * NJ * 256) / 16384);
        i++;
      }
    }
    while (i <= 256) ASN[i++] = (int16_t)(NJ * 256 - 1);
  }
  {
    int e = 4096 << 4;
    for (int i = 0; i <= 256; i++) {
      HX[i] = (int16_t)(e >> 4);
      e = (int)(((int64_t)e * 63519) / 65536);
    }
  }
  for (int i = 0; i < 512; i++) {
    const int r = isqrt((i * 32 + 16) * 4096);
    P3[i] = 50331648 / r;
  }
  for (int k = 0; k < NK; k++) CK[k] = (int16_t)c12(k * 2048 + 1024);
  for (int j = 0; j < NJ; j++) {
    const int a8 = (j * 2 + 1 - NJ) * 2048;
    CJ[j] = (int16_t)c12(a8);
    const int c2 = (CJ[j] * CJ[j]) >> 12;
    JW[j] = (int16_t)(700 + ((3396 * c2) >> 12));
  }
  for (int i = 0; i <= 256; i++) {
    const int c = i * 32 - 4096;
    int u = ((c + 1365) * 4096) / 5461;
    if (u < 0) u = 0;
    if (u > 4096) u = 4096;
    const int q = isqrt(u * 4096);
    TEQ[i] = (int16_t)(400 + ((3560 * q) >> 12));
  }
  for (int i = 0; i <= 96; i++) RT[i] = (int16_t)(90 + ((i * i * 13) >> 6));
  {
    static const int A[8][4] = {{0, 0, 0, 0}, {30, 20, 0, 0}, {60, 62, 3, 0}, {104, 140, 18, 1}, {150, 218, 60, 4}, {196, 255, 128, 22}, {232, 255, 196, 92}, {255, 255, 236, 178}};
    ramp(RAMP, A, 8);
  }
  {
    static const int A[6][4] = {{0, 0, 0, 0}, {24, 44, 4, 26}, {72, 150, 24, 84}, {140, 236, 74, 140}, {200, 255, 150, 190}, {255, 255, 222, 236}};
    ramp(GAS, A, 6);
  }
  for (int i = 0; i <= 160; i++) {
    const int q2 = (i * i) >> 4;
    XS[i] = (int16_t)(q2 >= 2048 ? 0 : HX[q2 >> 3]);
  }
  for (int x = 0; x < W; x++) {
    const int u = x * 16 + 8 - CX0;
    const int uq = ((u < 0 ? -u : u) * (268435456 / RH)) >> 16;
    UQ2[x] = uq * uq;
  }
  RCP[0] = 65535;
  for (int i = 1; i < 512; i++) RCP[i] = (uint16_t)(65536 / i);
  for (int i = 0; i <= 256; i++) SMOOTH[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i <= 64; i++) GULP[i] = (int16_t)s12(i * 2048);
  for (int i = 0; i <= 64; i++) PUFF[i] = (int16_t)(i >= 64 ? 0 : HX[(i * 16) >> 4]);
  tabled = true;
}

// the state
static bool built = false;
static bool first = true;
static uint32_t tr = 0, tms = 0;
static int acc = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int16_t TM[NJ * NK];  // the heat, Q12, each row in its own frame turning with the jet
static uint8_t CL[NJ * NK];  // the clouds, 0 to 255
static int cacc = 0;
static int ma[2] = {0, 0};
static int par = 0;
static int32_t OFF[NJ];
static uint16_t H1[512], H2[512];
static int hd = 0;
static int f1 = 0, f2 = 0;
static uint32_t g1t = 0, g2t = 0;
static int g1d = 1, g1a = 0, g2d = 1, g2a = 0;
static uint32_t n1 = 0, n2 = 0;
static uint32_t flt = 0;
static int fld = 1, fla = 0;
static uint32_t nfl = 0;
static int pacc = 0, qacc = 0;
static int32_t WP[2];
static int cx = CX0, cy = CY0, rh = RH, inv = 0, cc = 0, ci = 0, si = 0;
static int ol = 5120, oa = 2621, ob = 5669;
static int hq = 737, sw = 4096, eb = 1200, sb = 4096, fl = 4096;
static int32_t RHO[H + 2];
// where each LED on the planet looks, kept until the tilt or the margin moves (from PFMem: 21 KB)
static int16_t* GLAM = nullptr;
static int16_t* GLF = nullptr;
static int16_t* GNZ = nullptr;
static uint8_t GX0[H];
static int16_t GN[H + 1];
static int16_t GNA[H];
static int gti = -1, gcc = -1;
static int32_t RR[W], GG[W], BB[W];

void setup() {
  buildTables();
  first = true;
  tr = 0;
  acc = 0;
  cacc = 0;
  ma[0] = 0;
  ma[1] = 0;
  par = 0;
  pacc = 0;
  qacc = 0;
  hd = 0;
  f1 = 0;
  f2 = 0;
  g1d = 1;
  g1a = 0;
  g2d = 1;
  g2a = 0;
  fld = 1;
  fla = 0;
  fl = 4096;
  memset(TM, 0, sizeof(TM));
  memset(CL, 0, sizeof(CL));
  memset(H1, 0, sizeof(H1));
  memset(H2, 0, sizeof(H2));
  if (!GLAM) GLAM = (int16_t*)PFMem::alloc(GCAP * sizeof(int16_t));
  if (!GLF) GLF = (int16_t*)PFMem::alloc(GCAP * sizeof(int16_t));
  if (!GNZ) GNZ = (int16_t*)PFMem::alloc(GCAP * sizeof(int16_t));
  memset(GN, 0, sizeof(GN));
  gti = -1;
  gcc = -1;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 40000u + (rnd() & 8191u);
  for (int i = 0; i < 2; i++) WP[i] = (int32_t)(rnd() & 262143u);
  for (int j = 0; j < NJ; j++) OFF[j] = (int32_t)(rnd() & (uint32_t)(TURN - 1));
  built = GLAM && GLF && GNZ;
}

static void stepMap(int ms, int k2, int jfrom, int dj) {
  const int j2 = (k2 * k2) >> 13;
  const int jet = j2 + ((j2 * j2) >> 12);
  cacc += ms * 5;
  const int thin = cacc >> 8;
  cacc &= 255;
  for (int j = jfrom; j < NJ; j += dj) {
    const int om = (jet * JW[j] * 140) >> 20;
    OFF[j] = (OFF[j] - om * ms) & (TURN - 1);
    const int o = OFF[j] >> 16;
    const int of = (OFF[j] >> 8) & 255;
    const int cj = CJ[j];
    const int row = j * NK;
    for (int k = 0; k < NK; k++) {
      const int kk = (k + o) & (NK - 1);
      const int ck = CK[kk] + (((CK[(kk + 1) & (NK - 1)] - CK[kk]) * of) >> 8);
      const int c = (ck * cj) >> 12;
      int teq = TEQ[(c + 4096) >> 5];
      if (fl != 4096 && teq > 1400) teq += ((teq - 1400) * (fl - 4096)) >> 13;
      const int t = TM[row + k];
      const int ti = t >> 6;
      const int r = RT[ti < 0 ? 0 : ti > 96 ? 96 : ti] * ms;
      TM[row + k] = (int16_t)(t + (int)(((int64_t)(teq - t) * (r > 1048576 ? 1048576 : r)) >> 20));
      const int q = CL[row + k];
      if (q > 0) {
        const int hot = t - 1900;
        const int d = thin + (hot > 0 ? (q * hot * ms) >> 20 : 0);
        CL[row + k] = (uint8_t)(q > d ? q - d : 0);
      }
    }
  }
}

static void puff() {
  const int j0 = 5 + (int)(rnd() % 22u);
  const int lam = 9102 + (int)(rnd() % 14563u);
  const int amp = 125 + (int)(rnd() & 127u);
  const int sl = 3 + (int)(rnd() & 3u);
  const int sj = 1 + (int)(rnd() & 1u);
  for (int dj = -sj * 2; dj <= sj * 2; dj++) {
    const int j = j0 + dj;
    if (j < 0 || j >= NJ) continue;
    const int c0 = (((lam << 8) - OFF[j]) & (TURN - 1)) >> 16;
    const int ej = ((dj * dj) << 8) / (sj * sj);
    for (int dk = -sl * 2; dk <= sl * 2; dk++) {
      const int e = ej + (((dk * dk) << 8) / (sl * sl));
      if (e >= 1024) continue;
      const int k = (c0 + dk) & (NK - 1);
      const int i = j * NK + k;
      if (TM[i] > 2300) continue;
      const int v = CL[i] + ((amp * PUFF[e >> 4]) >> 12);
      CL[i] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

static void plume() {
  const int j0 = 3 + (int)(rnd() % 26u);
  const int lam = (int)(rnd() & 32767u);
  const int amp = 700 + (int)(rnd() % 1500u);
  const int sl = 2 + (int)(rnd() & 3u);
  const int sj = 1 + (int)(rnd() & 1u);
  for (int dj = -sj * 2; dj <= sj * 2; dj++) {
    const int j = j0 + dj;
    if (j < 0 || j >= NJ) continue;
    const int c0 = (((lam << 8) - OFF[j]) & (TURN - 1)) >> 16;
    const int ej = ((dj * dj) << 8) / (sj * sj);
    for (int dk = -sl * 2; dk <= sl * 2; dk++) {
      const int e = ej + (((dk * dk) << 8) / (sl * sl));
      if (e >= 1024) continue;
      const int i = j * NK + ((c0 + dk) & (NK - 1));
      const int v = TM[i] + ((amp * PUFF[e >> 4]) >> 12);
      TM[i] = (int16_t)(v > 6000 ? 6000 : v);
    }
  }
}

static void tick(uint32_t t) {
  f1 += ((((int)(rnd() & 4095u)) - 2048) >> 3) - (f1 >> 5);
  f2 += ((((int)(rnd() & 4095u)) - 2048) >> 3) - (f2 >> 5);
  int g1 = 0;
  const int e1 = (int32_t)(t - g1t);
  if (e1 >= 0 && e1 < g1d) g1 = (g1a * GULP[(e1 * 64) / g1d]) >> 12;
  int g2 = 0;
  const int e2 = (int32_t)(t - g2t);
  if (e2 >= 0 && e2 < g2d) g2 = (g2a * GULP[(e2 * 64) / g2d]) >> 12;
  int v1 = 4096 + f1 * 2 + g1;
  int v2 = 2048 + f2 + g2;
  if (v1 < 600) v1 = 600;
  if (v2 < 300) v2 = 300;
  hd = (hd + 1) & 511;
  const int o1 = (((v1 * sb) >> 12) * fl) >> 12;
  const int o2 = (((v2 * sb) >> 12) * fl) >> 12;
  H1[hd] = (uint16_t)(o1 > 65535 ? 65535 : o1);
  H2[hd] = (uint16_t)(o2 > 65535 ? 65535 : o2);
}

static void geometry() {
  int n = 0;
  for (int y = 0; y < H; y++) {
    GN[y] = (int16_t)n;
    GX0[y] = 0;
    const int r16 = RHO[y + 1];
    if (r16 <= 0) continue;
    const int dy = y * 16 + 8 - cy;
    const int ax = dy < 0 ? -dy : dy;
    const int rax = 16777216 / (ax == 0 ? 1 : ax);
    const int sl = (RHO[y + 2] - RHO[y]) * 128;
    int si6 = (sl < 0 ? -sl : sl) >> 6;
    if (si6 > 512) si6 = 512;
    const int kk = KT[si6];
    const int na = (-sl * kk) >> 12;
    GNA[y] = (int16_t)(na < -4096 ? -4096 : na > 4096 ? 4096 : na);
    const int ir = 16777216 / r16;
    const int pp = isqrt(dy * dy + r16 * r16);
    const int ip = 16777216 / pp;
    int x0 = (cx - r16) >> 4;
    int x1 = (cx + r16) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (n + x1 - x0 + 1 > GCAP) continue;
    GX0[y] = (uint8_t)x0;
    for (int x = x0; x <= x1; x++, n++) {
      const int u = x * 16 + 8 - cx;
      const int au = u < 0 ? -u : u;
      if (au >= r16) {
        GLAM[n] = -1;
        continue;
      }
      const int tt = (au * ir) >> 12;
      const int zt = ZT[tt >> 2];
      const int z16 = (zt * r16) >> 12;
      const int pu = (u * ci + z16 * si) >> 12;
      const int pz = (z16 * ci - u * si) >> 12;
      const int ay = pu < 0 ? -pu : pu;
      int lam;
      if (ax >= ay) lam = ATN[(ay * rax) >> 16];
      else lam = 8192 - ATN[(ax * (int)RCP[ay > 511 ? 511 : ay]) >> 8];
      if (dy < 0) lam = 16384 - lam;
      if (pu < 0) lam = 32768 - lam;
      GLAM[n] = (int16_t)(lam & 32767);
      int sp = (pz * ip) >> 12;
      if (sp < -4096) sp = -4096;
      if (sp > 4096) sp = 4096;
      int lf = ASN[(sp + 4096) >> 5] - 128;
      if (lf < 0) lf = 0;
      if (lf > (NJ - 1) * 256 - 1) lf = (NJ - 1) * 256 - 1;
      GLF[n] = (int16_t)lf;
      GNZ[n] = (int16_t)((zt * kk) >> 12);
    }
  }
  GN[H] = (int16_t)n;
}

static void frame(uint32_t t) {
  const int w0 = (WP[0] + (int)((uint32_t)(t * 64103u) >> 14)) & 262143;
  const int w1 = (WP[1] + (int)((uint32_t)(t * 42523u) >> 14)) & 262143;
  const int k3 = k3s;
  int ti = 29127 + (k3 < 0 ? (k3 * 29127) >> 12 : (k3 * 65536) >> 12);
  ti += (s12(w0) * 2427 + s12(w1) * 1214) >> 12;
  if (ti < 0) ti = -ti;
  ti &= ~127;
  ci = c12(ti);
  si = s12(ti);
  cx = CX0;
  cy = CY0;
  cc = 18432 + ((k1s * 8192) >> 12);
  rh = RH;
  inv = 268435456 / RH;
  const int k4 = k4s;
  hq = 737 + (k4 < 0 ? (k4 * 491) >> 12 : (k4 * 1474) >> 12);
  sw = 4096 + (k4 < 0 ? (k4 * 1720) >> 12 : (k4 * 2990) >> 12);
  eb = 1200 + (k4 < 0 ? (k4 * 700) >> 12 : (k4 * 2400) >> 12);
  const int k4p = k4 < 0 ? 0 : k4;
  ol = 5120 + ((k4p * 614) >> 12);
  oa = 2621 - ((k4p * 531) >> 12);
  ob = 5669 - ((k4p * 2284) >> 12);
  int ix = (k1s * 32) / hq;
  if (ix > 256) ix = 256;
  sb = HX[ix];
  if (cc != gcc) {
    for (int y = -1; y <= H; y++) {
      const int dy = y * 16 + 8 - cy;
      const int a = (dy * inv) >> 16;
      RHO[y + 1] = 0;
      if (a <= -4096 || a >= 4096) continue;
      const int q = -cc + ((3 * a * a) >> 13);
      if (q >= 0) continue;
      const int three = 50331648 / -q;
      const int r2 = three * three - a * a;
      if (r2 <= 0) continue;
      RHO[y + 1] = (isqrt(r2) * rh) >> 12;
    }
  }
  if (cc != gcc || ti != gti) {
    gcc = cc;
    gti = ti;
    geometry();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &marginK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &jetK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &envK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(marginK * 4096.0f);
  const int t2 = PFMath::ifloor(jetK * 1024.0f);
  const int t3 = PFMath::ifloor(tiltK * 4096.0f);
  const int t4 = PFMath::ifloor(envK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    n1 = t + 1500u + (rnd() % 3000u);
    n2 = t + 6000u + (rnd() % 9000u);
    nfl = t + 25000u + (rnd() % 30000u);
    g1t = t - 100000u;
    g2t = t - 100000u;
    flt = t - 100000u;
    frame(t);
    for (int i = 0; i < 400; i++) {
      stepMap(100, k2s, 0, 1);
      if ((i & 3) == 0) puff();
      if (i % 6 != 5) plume();
    }
    for (int i = 0; i < 512; i++) tick(t);
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }

  if ((int32_t)(t - nfl) >= 0) {
    flt = t;
    fld = 4000 + (int)(rnd() % 3000u);
    fla = 2000 + (int)(rnd() % 2600u);
    nfl = t + 40000u + (rnd() % 60000u);
  }
  const int fe = (int32_t)(t - flt);
  fl = 4096;
  if (fe >= 0 && fe < fld) {
    const int rise = 400;
    const int g = fe < rise ? (fe * 4096) / rise : ((fld - fe) * 4096) / (fld - rise);
    fl = 4096 + ((fla * ((g * g) >> 12)) >> 12);
  }
  if ((int32_t)(t - n1) >= 0) {
    g1t = t;
    g1d = 300 + (int)(rnd() % 700u);
    g1a = 6000 + (int)(rnd() % 10000u);
    n1 = t + 3000u + (rnd() % 10000u) - (fl > 5000 ? 2000u : 0u);
  }
  if ((int32_t)(t - n2) >= 0) {
    g2t = t;
    g2d = 400 + (int)(rnd() % 800u);
    g2a = 3000 + (int)(rnd() % 6000u);
    n2 = t + 8000u + (rnd() % 16000u);
  }

  frame(t);
  acc += ms;
  while (acc >= 16) {
    acc -= 16;
    tick(t);
  }
  ma[0] += ms;
  ma[1] += ms;
  stepMap(ma[par], k2s, par, 2);
  ma[par] = 0;
  par ^= 1;
  pacc += ms;
  while (pacc >= 400) {
    pacc -= 400;
    puff();
  }
  qacc += ms;
  while (qacc >= 120) {
    qacc -= 120;
    plume();
  }
}

static inline int hist(const uint16_t* h, int d) {
  const int i = d >> 4;
  const int f = d & 15;
  const int a = h[(hd - i) & 511];
  const int b = h[(hd - i - 1) & 511];
  return a + (((b - a) * f) >> 4);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int ih = 2097152 / hq;
  const int ea = (eb * fl) >> 12;
  const int wid0 = (((150 * sw) >> 12) * rh) >> 12;
  const int wid1 = (((420 * sw) >> 12) * rh) >> 12;
  for (int x = 0; x < W; x++) {
    RR[x] = 0;
    GG[x] = 0;
    BB[x] = 0;
  }
  for (int y = 0; y < H; y++) {
    const int dy = y * 16 + 8 - cy;
    const int a = (dy * inv) >> 16;
    const int r16 = RHO[y + 1];
    int xl = W;
    int xr = -1;
    const int n0 = GN[y];
    const int n1 = GN[y + 1];
    if (n1 > n0) {
      int li = ((GNA[y] + 1365) * 4096) / 5461;
      if (li < 0) li = 0;
      if (li > 4096) li = 4096;
      li = (((li * li) >> 12) * fl) >> 12;
      xl = GX0[y];
      xr = xl + n1 - n0 - 1;
      for (int n = n0, x = xl; n < n1; n++, x++) {
        const int lam = GLAM[n];
        if (lam < 0) continue;
        const int lf = GLF[n];
        const int nz = GNZ[n];
        const int j0 = lf >> 8;
        const int fj = lf & 255;
        const int p0 = ((lam << 8) - OFF[j0]) & (TURN - 1);
        const int p1 = ((lam << 8) - OFF[j0 + 1]) & (TURN - 1);
        const int i0 = j0 * NK + (((p0 + 32768) >> 16) & (NK - 1));
        const int i1 = (j0 + 1) * NK + (((p1 + 32768) >> 16) & (NK - 1));
        const int T = TM[i0] + (((TM[i1] - TM[i0]) * fj) >> 8);
        const int Q = CL[i0] + (((CL[i1] - CL[i0]) * fj) >> 8);
        int ti = T >> 4;
        if (ti < 0) ti = 0;
        if (ti > 255) ti = 255;
        const int ld = 2300 + ((1796 * nz) >> 12);
        const int vis = (ld * (4096 - ((Q * 3300) >> 8))) >> 12;
        const int rf = (li * (240 + ((Q * 1900) >> 8))) >> 12;
        RR[x] = ((RAMP[ti * 3] * vis) >> 12) + ((rf * 250) >> 12);
        GG[x] = ((RAMP[ti * 3 + 1] * vis) >> 12) + ((rf * 228) >> 12);
        BB[x] = ((RAMP[ti * 3 + 2] * vis) >> 12) + ((rf * 206) >> 12);
        if (nz < 1400) {
          const int g = (ea * (1400 - nz)) / 1400;
          const int gw = (g * (4096 + (a >> 1))) >> 12;
          RR[x] += (gw * 200) >> 12;
          GG[x] += (gw * 40) >> 12;
          BB[x] += (gw * 120) >> 12;
        }
      }
    }
    if (a > -ol && a < ol) {
      const int ac = a < -4096 ? -4096 : a > 4096 ? 4096 : a;
      const int past = (a < 0 ? -a : a) - 4096;
      const int a2 = ac * ac;
      const int pa = (3 * a2) >> 13;
      const int ov = (((a * a) >> 12) * oa) >> 12;
      const int eal = (ea * (4096 + (ac >> 1))) >> 12;
      for (int dir = 1; dir >= -1; dir -= 2) {
        for (int x = dir > 0 ? (cx + r16 + 7) >> 4 : (cx - r16 - 8) >> 4; x >= 0 && x < W; x += dir) {
          const int e = ov + (((UQ2[x] >> 12) * ob) >> 12);
          int wv = 4096;
          if (e > 2253) {
            if (e >= 4096) break;
            const int fx = 256 - (((e - 2253) * 36413) >> 18);
            wv = (SMOOTH[fx] * 4096) >> 8;
          }
          int ri = (a2 + UQ2[x]) >> 17;
          if (ri > 511) ri = 511;
          int dp = cc - P3[ri] - pa;
          if (past > 0) dp += past * 6;
          if (dp < 0) dp = 0;
          const int hi = (dp * ih) >> 16;
          if (hi > 256) break;
          const int g = (((eal * HX[hi]) >> 12) * wv) >> 12;
          if (g < 21) break;
          RR[x] += (g * 200) >> 12;
          GG[x] += (g * 40) >> 12;
          BB[x] += (g * 120) >> 12;
          if (x < xl) xl = x;
          if (x > xr) xr = x;
        }
      }
    }
    for (int side = 0; side < 2; side++) {
      const int aa = side == 0 ? a - 4096 : -a - 4096;
      if (aa <= 0) continue;
      const int kf = aa * 16;
      const int k = kf >> 12;
      if (k >= NP) continue;
      const int f = kf & 4095;
      const int b = PB[k] + (((PB[k + 1] - PB[k]) * f) >> 12);
      const int tq = PT[k] + (((PT[k + 1] - PT[k]) * f) >> 12);
      const int gq = PG[k] + (((PG[k + 1] - PG[k]) * f) >> 12);
      const int d = (tq * TU) >> 12;
      if (d >= 8000) continue;
      const int v = hist(side == 0 ? H1 : H2, d);
      const int bright = (v * gq) >> 12;
      const int bs = (((b * ci) >> 12) * rh) >> 12;
      const int xc = side == 0 ? cx + bs : cx - bs;
      int sl = ((PB[k + 1] - PB[k]) * 16 * ci) >> 12;
      if (sl < 0) sl = -sl;
      int sx = sl >> 6;
      if (sx > 512) sx = 512;
      const int kc = KT[sx];
      const int wd = wid0 + ((wid1 * aa) >> 12);
      const int iw = 16777216 / wd;
      const int span = (wd * 10240) / kc;
      int s0 = (xc - span) >> 4;
      int s1 = (xc + span) >> 4;
      if (s0 < 0) s0 = 0;
      if (s1 > W - 1) s1 = W - 1;
      if (s0 < xl) xl = s0;
      if (s1 > xr) xr = s1;
      for (int x = s0; x <= s1; x++) {
        const int u = x * 16 + 8 - xc;
        const int au = u < 0 ? -u : u;
        const int q = (((au * kc) >> 12) * iw) >> 12;
        const int qi = q >> 6;
        if (qi > 160) continue;
        int gi = ((bright * XS[qi]) >> 12) >> 5;
        if (gi > 255) gi = 255;
        RR[x] += GAS[gi * 3];
        GG[x] += GAS[gi * 3 + 1];
        BB[x] += GAS[gi * 3 + 2];
      }
    }
    for (int x = xl; x <= xr; x++) {
      const int r = RR[x];
      const int g = GG[x];
      const int b = BB[x];
      if (r > 0 || g > 0 || b > 0) PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
      RR[x] = 0;
      GG[x] = 0;
      BB[x] = 0;
    }
  }
  PFCanvas::present();
}
}  // namespace RocheSpill
