// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sodium Tail
// Author:  patternflow-lab
// Lineage: Mercury's sodium tail as imaged from the ground and by MESSENGER, pushed by radiation pressure that depends on Mercury's radial velocity because the solar sodium D lines are deep absorption lines (Potter, Killen and Morgan, 2002, and Smyth and Marconi, 1995, both from memory and not checked), and the high-latitude sodium enhancements first seen by Potter and Morgan in 1990 and laid to ions sputtering through the magnetospheric cusps, stronger in one hemisphere or the other as the field in the solar wind leans; the meteoroids gather round the apex of the orbit on the dawn side, as the impact models after MESSENGER have it (all from memory and not checked); the solar line is drawn as one Gaussian dip to 8 percent, 6.5 km/s wide, which is this pattern's own; the radius of the planet is 20 LEDs and the escape speed of 4.25 km/s is 15.5 LEDs a second, so the atoms fly about 450 times faster than they do, and Mercury's 176 day solar day is sped up to 250 seconds; sunlight here pushes 2.4 times as hard as the ground pulls, about four times the real push at its strongest, so the tail forms inside the panel; an atom lasts about 7 seconds before sunlight ionizes it, which at that speed-up is near the real hour or two; the surface is invented craters, rays and dark patches on a grey-brown ground, not a map; original, pattern round 413
// Twin:    incoming/pattern-study/patterns/sodium-tail.js (the JavaScript is the source of truth)
//
// The device's copy of Sodium Tail, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once and the
// ground's map of 128 by 64 cells, which borrows the atoms' arrays as its
// scratch before the atoms are cleared. The atoms, up to 5100, are kept in
// three parts of 1700 side by side, and a frame steps one part by the time
// since that part last moved, so it walks one stretch of a third of the
// atoms' memory and not all of it: about 1000 living atoms at the opening.
// For each, gravity is one table read by its distance squared and the push
// of sunlight one table read by its speed away from the Sun; whether it is
// hidden behind the planet or in its shadow is worked out from signs without
// a branch, and an atom that is seen adds itself to four cells of its part's
// 32 by 64 glow grid. The glow then eases toward the sum of the three grids.
// Each glow row is spread across the 64 columns once, and a LED takes two of
// those and one table read from glow to colour; a row clear of the planet
// stops there. A LED on the globe adds a table read for its height, an arc
// tangent by table for its longitude, one map read and a reciprocal by table
// for the light. The first update() runs 160 steps of 56 ms so the tail
// stands at once; that frame is the slow one. No libm call runs after
// setup() and nothing is allocated. PFMem gives 234 KB, from PSRAM on the
// board: the atoms' 139 KB, the map's 32 KB, the four glow grids' 36 KB,
// gravity's 12.5 KB and the smaller tables. The frame estimate is the PC's
// and does not see PSRAM; each frame reads about 46 KB of atoms there and
// writes most of it back.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SodiumTail {
const char* NAME = "Sodium Tail";
const char* const KNOB_LABELS[4] = {"Phase", "Doppler", "Wind", "Meteors"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NP = 5100;       // atoms, in three parts of 1700 that step on turn
constexpr int PART = 1700;
constexpr int RR8 = 102400;    // the planet's radius squared, 20 LEDs, in Q8
constexpr int VESC = 259890;   // the escape speed, 15.5 LEDs a second, in Q24 of an LED a millisecond
constexpr int R12 = 83149;     // where atoms start: 20.3 LEDs from the centre, in Q12
constexpr int GW = 34;         // the glow grid: 32 by 64 cells of 2 by 2 LEDs, with a border of one
constexpr int GH = 66;
constexpr int MW = 128;        // the ground: longitude by sin(latitude)
constexpr int MH = 64;

// knobs, opening where the Lab opens them (its 2 for the second knob is clamped to 1)
float phaseK = 0.0f;
float dopplerK = 1.0f;
float windK = 0.0f;
float meteorK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ATN[513];
static int16_t FR[256];
static const uint8_t FRMID[127] = {
    255, 255, 255, 255, 255, 254, 254, 254, 253, 253, 252, 252, 251, 250, 249, 248, 247, 246, 244, 243, 241, 239, 236,
    234, 231, 228, 225, 221, 218, 213, 209, 204, 199, 194, 188, 182, 176, 170, 163, 156, 149, 141, 134, 126, 118, 110,
    103, 95, 88, 80, 73, 66, 60, 53, 48, 42, 37, 33, 30, 26, 24, 22, 21, 21, 21, 22, 24, 26, 30, 33, 37, 42, 48, 53,
    60, 66, 73, 80, 88, 95, 103, 110, 118, 126, 134, 141, 149, 156, 163, 170, 176, 182, 188, 194, 199, 204, 209, 213,
    218, 221, 225, 228, 231, 234, 236, 239, 241, 243, 244, 246, 247, 248, 249, 250, 251, 252, 252, 253, 253, 254, 254,
    254, 255, 255, 255, 255, 255,
};
static const int16_t EXPL[64] = {
    1242, 961, 830, 744, 680, 628, 585, 549, 517, 488, 463, 439, 418, 398, 380, 363, 347, 332, 318, 304, 291, 279,
    268,  256, 246, 236, 226, 216, 207, 198, 190, 181, 173, 166, 158, 151, 144, 137, 130, 124, 117, 111, 105, 99,
    93,   87,  82,  76,  71,  66,  61,  56,  51,  46,  41,  36,  32,  27,  23,  19,  14,  10,  6,   2,
};

// from PFMem
static int32_t* RCP = nullptr;   // 1024, the reciprocal of a whole number in Q20
static int32_t* GF = nullptr;    // 3200, gravity by distance squared
static uint32_t* MAP = nullptr;  // 128 x 64, the ground: albedo, tint, two slopes
static int32_t* gsq[3] = {nullptr, nullptr, nullptr};  // each third of the atoms on the glow grid, as it last stepped
static int32_t* ge = nullptr;    // the glow they leave
static int16_t* SQ1 = nullptr;   // 1024
static int16_t* ZT = nullptr;    // 1601
static int16_t* COV = nullptr;   // 641
static int16_t* IRH = nullptr;   // 257
static uint32_t* COL = nullptr;  // 1024, the glow straight to its colour
static int32_t *px = nullptr, *py = nullptr, *pz = nullptr, *vx = nullptr, *vy = nullptr, *vz = nullptr;
static uint16_t* life = nullptr;
static uint16_t* freel = nullptr;
static bool mapBuilt = false;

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

// division rounding down, as Math.floor does on a negative numerator
static inline int fdiv(int a, int b) {
  int q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

// the sine of an angle in 1/262144 of a turn, interpolated
static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }

// the angle of (u, v) in steps of a 4096 turn; u and v are Q12, below 8192
static int atan2q(int v, int u) {
  int ax = u < 0 ? -u : u;
  int ay = v < 0 ? -v : v;
  const int m = ax > ay ? ax : ay;
  if (m == 0) return 0;
  if (m > 1023) {
    ax >>= 3;
    ay >>= 3;
  } else if (m < 128) {
    ax <<= 3;
    ay <<= 3;
  }
  int a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 11];
  else a = 1024 - ATN[(ax * RCP[ay]) >> 11];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 1; i < 1024; i++) RCP[i] = 1048576 / i;
  RCP[0] = 0;
  {
    int j = 0;
    for (int q = 0; q <= 512; q++) {
      while (j < 512 && sinA((j + 1) * 64) * 512 <= q * cosA((j + 1) * 64)) j++;
      int k = j;
      if (j < 512) {
        const int e0 = q * cosA(j * 64) - sinA(j * 64) * 512;
        const int e1 = sinA((j + 1) * 64) * 512 - q * cosA((j + 1) * 64);
        if (e1 < e0) k = j + 1;
      }
      ATN[q] = (int16_t)k;
    }
  }
  for (int i = 0; i < 3200; i++) {
    int r2 = i < 1024 ? i * 256 + 128 : 262144 + (i - 1024) * 8192 + 4096;
    if (r2 < 82944) r2 = 82944;
    const int r4 = isqrt(r2);
    GF[i] = (int32_t)((2517LL * 65536 * 4096) / ((int64_t)r2 * r4));
  }
  for (int i = 0; i < 256; i++) FR[i] = (int16_t)(i >= 65 && i < 192 ? FRMID[i - 65] : 256);
  for (int k = 0; k < 1024; k++) SQ1[k] = (int16_t)isqrt((1024 - k) * 16384);
  for (int i = 0; i <= 1600; i++) {
    const int r2 = i * 64 + 32;
    ZT[i] = (int16_t)(r2 >= RR8 ? 0 : isqrt((int)(((int64_t)(RR8 - r2) * 16777216) / RR8)));
  }
  for (int i = 0; i <= 640; i++) {
    const int r4 = isqrt(92416 + i * 32 + 16);
    int c = 328 - r4;
    c = c < 0 ? 0 : c > 16 ? 16 : c;
    COV[i] = (int16_t)(c * 16);
  }
  for (int i = 0; i <= 256; i++) {
    int s = i * 16 + 8;
    if (s > 4096) s = 4096;
    int rho = isqrt(16777216 - s * s);
    if (rho < 820) rho = 820;
    IRH[i] = (int16_t)(16777216 / rho);
  }
  {
    uint8_t TONE[1024];
    uint32_t RAMP[256];
    for (int i = 0; i < 1024; i++) TONE[i] = (uint8_t)((255 * i) / (i + 22));
    TONE[1] = 0;  // a red of 24, which the panel hardly lights
    static const int st[6] = {0, 24, 70, 130, 200, 255};
    static const int cr[6] = {0, 52, 150, 236, 255, 255};
    static const int cg[6] = {0, 6, 40, 118, 196, 232};
    static const int cb[6] = {0, 2, 4, 12, 56, 140};
    for (int s = 0; s + 1 < 6; s++) {
      const int w = st[s + 1] - st[s];
      for (int i = 0; i < w; i++) {
        const int r = cr[s] + ((cr[s + 1] - cr[s]) * i) / w;
        const int g = cg[s] + ((cg[s + 1] - cg[s]) * i) / w;
        const int b = cb[s] + ((cb[s + 1] - cb[s]) * i) / w;
        RAMP[st[s] + i] = (uint32_t)(r | (g << 8) | (b << 16));
      }
    }
    RAMP[255] = 255u | (232u << 8) | (140u << 16);
    for (int i = 0; i < 1024; i++) COL[i] = TONE[i] > 0 ? RAMP[TONE[i]] : 0u;
  }
}

// the ground, built once; HT, AL and TI borrow the atoms' arrays, which setup() clears after
static void buildMap() {
  int32_t* HT = px;  // px, py: 8192 words
  int32_t* AL = pz;  // pz, vx
  int32_t* TI = vy;  // vy, vz
  int PRF[145];
  for (int t = 0; t <= 144; t++) {
    if (t < 64) PRF[t] = -256 + (t * 320) / 64;
    else {
      const int u = 144 - t;
      PRF[t] = (u * u * 64) / 6400;
    }
  }
  int RHO[MH], QXr[MH], CA[MW], SA[MW];
  for (int j = 0; j < MH; j++) {
    const int s = (2 * j + 1) * 64 - 4096;
    QXr[j] = s;
    RHO[j] = isqrt(16777216 - s * s);
  }
  for (int i = 0; i < MW; i++) {
    const int a8 = i * 2048 + 1024;
    CA[i] = cosA(a8);
    SA[i] = sinA(a8);
  }
  for (int k = 0; k < MW * MH; k++) {
    HT[k] = 0;
    AL[k] = 150;
    TI[k] = 128;
  }
  for (int c = 0; c < 190; c++) {
    const uint32_t h1 = hashv(c, 11, 4133);
    const uint32_t h2 = hashv(c, 12, 4133);
    const uint32_t h3 = hashv(c, 13, 4133);
    const int cs = (int)(h1 & 8191u) - 4096;
    const int crho = isqrt(16777216 - cs * cs);
    const int ca = (int)(h2 & 262143u);
    const int cx = cs;
    const int cu = (crho * cosA(ca)) >> 14;
    const int cd = (crho * sinA(ca)) >> 14;
    int rc;
    if (c == 0) rc = 1350;
    else if (c < 12) rc = 480 + (int)(h3 % 340u);
    else if (c < 60) rc = 250 + (int)(h3 % 230u);
    else rc = 140 + (int)(h3 % 120u);
    const bool young = c >= 1 && c < 6;
    const int depth = c == 0 ? 900 : (rc * 3) >> 2;
    const int kk = (cu * cu + cd * cd) >> 12;
    const int rc2 = rc * rc;
    const int lim = (rc2 * 9) >> 2;
    const int rayn = 9 + (int)(h3 & 7u);
    const int rlim = young ? rc2 * 30 : lim;
    for (int k = 0; k < MW * MH; k++) {
      const int j = k >> 7;
      const int i = k & 127;
      const int qx = QXr[j];
      const int qu = (RHO[j] * CA[i]) >> 14;
      const int qd = (RHO[j] * SA[i]) >> 14;
      const int dot = qx * cx + qu * cu + qd * cd;
      int ch2 = 2 * (16777216 - dot);
      if (ch2 >= rlim) continue;
      if (ch2 < 0) ch2 = 0;
      if (ch2 < lim) {
        const int t = (ch2 * 64) / rc2;
        HT[k] += (PRF[t] * depth) >> 8;
        if (c == 0 && t < 52) {
          AL[k] += 14;
          TI[k] -= 10;
        } else if (t < 64) AL[k] -= young ? -46 : 10;
        else if (t < 90) AL[k] += young ? 40 : 8;
      }
      if (young && ch2 >= lim) {
        const int dq = dot >> 12;
        const int ex = qx - ((cx * dq) >> 12);
        const int eu = qu - ((cu * dq) >> 12);
        const int ed = qd - ((cd * dq) >> 12);
        const int p1 = (ed * cu - eu * cd) >> 12;
        const int p2 = (ex * kk - ((eu * cu + ed * cd) >> 12) * cx) >> 12;
        const int ang = atan2q(p2, p1);
        const int bin = (ang * rayn) >> 12;
        const int fr = ((ang * rayn) & 4095) >> 4;
        const uint32_t hb = hashv(c, bin, 4134);
        if ((hb & 3u) != 0) {
          const int w = 64 - (((fr - 128) * (fr - 128)) >> 8);
          const int reach = 12 + (int)((hb >> 4) & 15u);
          const int tt = ch2 / rc2;
          if (w > 0 && tt < reach) AL[k] += (w * (reach - tt) * 70) / (64 * reach);
        }
      }
    }
  }
  for (int c = 0; c < 9; c++) {
    const uint32_t h1 = hashv(c, 21, 4133);
    const uint32_t h2 = hashv(c, 22, 4133);
    const int cs = (int)(h1 & 8191u) - 4096;
    const int crho = isqrt(16777216 - cs * cs);
    const int ca = (int)(h2 & 262143u);
    const int cu = (crho * cosA(ca)) >> 14;
    const int cd = (crho * sinA(ca)) >> 14;
    const int rc = 1200 + (int)((h1 >> 16) % 900u);
    const int rc2 = rc * rc;
    const bool dark = c < 5;
    for (int k = 0; k < MW * MH; k++) {
      const int j = k >> 7;
      const int i = k & 127;
      const int qu = (RHO[j] * CA[i]) >> 14;
      const int qd = (RHO[j] * SA[i]) >> 14;
      const int dot = QXr[j] * cs + qu * cu + qd * cd;
      int ch2 = 2 * (16777216 - dot);
      if (ch2 >= rc2) continue;
      if (ch2 < 0) ch2 = 0;
      const int t = 256 - (ch2 * 256) / rc2;
      const int e = (t * t) >> 8;
      if (dark) {
        AL[k] -= (e * 34) >> 8;
        TI[k] += (e * 14) >> 8;
      } else {
        AL[k] += (e * 16) >> 8;
        TI[k] -= (e * 8) >> 8;
      }
    }
  }
  for (int j = 0; j < MH; j++) {
    int rho = RHO[j];
    if (rho < 400) rho = 400;
    const int jn = j < MH - 1 ? j + 1 : j;
    const int js = j > 0 ? j - 1 : j;
    for (int i = 0; i < MW; i++) {
      const int k = j * MW + i;
      const int he = HT[j * MW + ((i + 1) & 127)];
      const int hw = HT[j * MW + ((i + 127) & 127)];
      int sl = ((he - hw) * 1043) / rho;
      int sb = ((HT[jn * MW + i] - HT[js * MW + i]) * rho * 2) / (10240 * (jn - js));
      sl = sl < -127 ? -127 : sl > 127 ? 127 : sl;
      sb = sb < -127 ? -127 : sb > 127 ? 127 : sb;
      int a = AL[k] + ((int)(hashv(i, j, 4135) & 15u) - 8);
      a = a < 40 ? 40 : a > 255 ? 255 : a;
      int ti = TI[k];
      ti = ti < 100 ? 100 : ti > 160 ? 160 : ti;
      MAP[k] = (uint32_t)a | ((uint32_t)ti << 8) | ((uint32_t)(sl & 255) << 16) | ((uint32_t)(sb & 255) << 24);
    }
  }
}

static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int nfree = 0;
static int accT = 0, accF = 0, accN = 0, accS = 0;
static int imx[4], imy[4], imz[4], imn[4];
static uint32_t nextI = 0u, inn = 0u;
static uint32_t cmeT = 0u, nextC = 0u, cn = 0u;
static int cmeOn = 0, cme = 0, cmeK = 0;
static int sa = 0, ca = 0, al = 0, cx4 = 512, cy4 = 1504, vp4 = 40, wind = 256, imf = 0, pdyn = 256;
static uint32_t spin = 0u;
static int par = 0;
static int hms[3] = {0, 0, 0};
static int32_t GROW[2][W];
static int GROWJ[2] = {-1, -1};

// a smooth wander between hashed values every p ms, 0..255
static int wander(uint32_t t, uint32_t p, int id) {
  const uint32_t g = t / p;
  const int f = (int)(((t - g * p) * 256u) / p);
  const int s = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  const int a = (int)(hashv((int)g, id, seedv) & 255u);
  const int b = (int)(hashv((int)(g + 1u), id, seedv) & 255u);
  return a + (((b - a) * s) >> 8);
}

static void spawn(int x, int y, int z, int ux, int uy, int uz) {
  if (nfree <= 0) return;
  const int i = freel[--nfree];
  px[i] = x;
  py[i] = y;
  pz[i] = z;
  vx[i] = ux;
  vy[i] = uy;
  vz[i] = uz;
  life[i] = (uint16_t)(1 + (7000 * EXPL[rnd() & 63u]) / 256);
}

// an atom off the surface along the unit normal (Q12), at a speed (Q24), its direction spread
static void launch(int nx, int ny, int nz, int sp, int spread) {
  const int ex = (int)(rnd() & 511u) - 256;
  const int ey = (int)(rnd() & 511u) - 256;
  const int ez = (int)(rnd() & 511u) - 256;
  const int dx = nx + ex * spread;
  const int dy = ny + ey * spread;
  const int dz = nz + ez * spread;
  const int s = sp >> 12;
  spawn((nx * R12) >> 12, (ny * R12) >> 12, (nz * R12) >> 12, dx * s, dy * s, dz * s);
}

// a point of the day side, more of them where the Sun is high
static void dayPoint(int& ox, int& oy, int& oz) {
  int a, b, q;
  do {
    a = (int)(rnd() & 8191u) - 4096;
    b = (int)(rnd() & 8191u) - 4096;
    q = a * a + b * b;
  } while (q >= 16777216);
  ox = a;
  oy = -SQ1[q >> 14];
  oz = b;
}

static void emit(int ms) {
  accT += 380 * ms;
  while (accT >= 1000) {
    accT -= 1000;
    int ax, ay, az;
    dayPoint(ax, ay, az);
    const int sp = (VESC * (30 + (int)(rnd() % 86u))) >> 8;
    launch(ax, ay, az, sp, 5);
  }
  accF += (((((300 + ((wind * 300) >> 8)) * (256 + cme * 2)) >> 8) * pdyn) >> 8) * ms;
  while (accF >= 1000) {
    accF -= 1000;
    const int ps = (int)(rnd() & 262143u);
    const int ty = -(1300 + (int)(rnd() & 1023u));
    const int trr = SQ1[(ty * ty) >> 14];
    const int sp = (VESC * (70 + (int)(rnd() % 130u))) >> 8;
    launch((trr * cosA(ps)) >> 14, ty, (trr * sinA(ps)) >> 14, sp, 12);
  }
  const int lat = 45147 - (((k3s > 0 ? k3s : 0) * 11651) >> 12) - ((cme * 10194) >> 8);
  for (int h = 0; h < 2; h++) {
    const int fl = wander(tms, 5300u + (uint32_t)h * 1700u, 40 + h);
    int rate = (((200 * wind) >> 8) * (90 + fl)) >> 8;
    rate = (((rate * (256 + cme * 2)) >> 8) * pdyn) >> 8;
    rate = (rate * (h == 0 ? 16384 + imf : 16384 - imf)) >> 14;
    int acc = (h == 0 ? accN : accS) + rate * ms;
    while (acc >= 1000) {
      acc -= 1000;
      const int la = lat + ((int)(rnd() & 1023u) - 512) * 13;
      const int lo = ((int)(rnd() & 1023u) - 512) * 78;
      const int sl = sinA(la);
      const int cl = cosA(la);
      const int nx = h == 0 ? sl >> 2 : -(sl >> 2);
      const int ny = -((cl * cosA(lo)) >> 16);
      const int nz = (cl * sinA(lo)) >> 16;
      const int sp = (VESC * (77 + (int)(rnd() % 115u))) >> 8;
      launch(nx, ny, nz, sp, 5);
    }
    if (h == 0) accN = acc;
    else accS = acc;
  }
  for (int m = 0; m < 4; m++) {
    int n = imn[m];
    if (n <= 0) continue;
    int k = (ms * 100 + 249) / 250;
    if (k > n) k = n;
    n -= k;
    imn[m] = n;
    for (int q = 0; q < k; q++) {
      const int sp = (VESC * (90 + (int)(rnd() % 150u))) >> 8;
      launch(imx[m], imy[m], imz[m], sp, 9);
    }
  }
}

static void strike() {
  for (int m = 0; m < 4; m++) {
    if (imn[m] > 0) continue;
    int a, b, c, q;
    do {
      a = (int)(rnd() & 8191u) - 4096;
      b = (int)(rnd() & 8191u) - 4096;
      c = (int)(rnd() & 8191u) - 4096;
      q = a * a + b * b + c * c;
    } while (q >= 16777216 || q < 1048576);
    c = (c < 0 ? -c : c) + 3072;
    const int r = isqrt(a * a + b * b + c * c);
    imx[m] = fdiv(a * 4096, r);
    imy[m] = fdiv(b * 4096, r);
    imz[m] = fdiv(c * 4096, r);
    imn[m] = 40 + ((k4s * 60) >> 12);
    return;
  }
}

static void step(int part, int ms) {
  const int brad = 242;
  int32_t* gs = gsq[part];
  for (int k = 0; k < GW * GH; k++) gs[k] = 0;
  const int end = (part + 1) * PART;
  for (int i = part * PART; i < end; i++) {
    int lf = life[i];
    if (lf <= 0) continue;
    lf -= ms;
    int x = px[i];
    int y = py[i];
    int z = pz[i];
    int x4 = x >> 8;
    int y4 = y >> 8;
    int z4 = z >> 8;
    if (lf <= 0) {
      life[i] = 0;
      freel[nfree++] = (uint16_t)i;
      continue;
    }
    const int r2 = x4 * x4 + y4 * y4 + z4 * z4;
    int gi = r2 < 262144 ? r2 >> 8 : 1024 + ((r2 - 262144) >> 13);
    if (gi > 3199) gi = 3199;
    const int g = GF[gi];
    int ux = vx[i];
    int uy = vy[i];
    int uz = vz[i];
    int fi = vp4 + ((uy * 137) >> 21) + 128;
    fi = fi < 0 ? 0 : fi > 255 ? 255 : fi;
    const int f = FR[fi];
    ux -= ((x4 * g) >> 16) * ms;
    uy += (((brad * f) >> 8) - ((y4 * g) >> 16)) * ms;
    uz -= ((z4 * g) >> 16) * ms;
    x += (ux * ms) >> 12;
    y += (uy * ms) >> 12;
    z += (uz * ms) >> 12;
    vx[i] = ux;
    vy[i] = uy;
    vz[i] = uz;
    px[i] = x;
    py[i] = y;
    pz[i] = z;
    life[i] = (uint16_t)lf;
    x4 = x >> 8;
    y4 = y >> 8;
    z4 = z >> 8;
    const int xx = x4 * x4;
    if (xx + y4 * y4 + z4 * z4 < RR8) {
      life[i] = 0;
      freel[nfree++] = (uint16_t)i;
      continue;
    }
    const int u4 = (y4 * sa + z4 * ca) >> 14;
    const int d4 = (z4 * sa - y4 * ca) >> 14;
    const int sx = cx4 + x4;
    const int sy = cy4 - u4;
    if (sy < -160 || sx < -128 || sx > 1152 || y4 > 4160 || y4 < -640 || z4 > 4096 || z4 < -4096) {
      life[i] = 0;
      freel[nfree++] = (uint16_t)i;
      continue;
    }
    if (((d4 >> 31) & ((xx + u4 * u4 - RR8) >> 31)) | ((-y4 >> 31) & ((xx + z4 * z4 - RR8) >> 31))) continue;
    const int hx = (sx - 16) >> 1;
    const int hy = (sy - 16) >> 1;
    const int ci = (hx >> 4) + 1;
    const int cj = (hy >> 4) + 1;
    if (ci < 0 || ci > GW - 2 || cj < 0 || cj > GH - 2) continue;
    const int fx = hx & 15;
    const int fy = hy & 15;
    const int k = cj * GW + ci;
    const int a = (16 - fx) * f;
    const int b = fx * f;
    gs[k] += a * (16 - fy);
    gs[k + 1] += b * (16 - fy);
    gs[k + GW] += a * fy;
    gs[k + GW + 1] += b * fy;
  }
}

static void advance(int ms, bool both) {
  const uint32_t t = tms;
  if ((int32_t)(t - nextC) >= 0) {
    cn++;
    const uint32_t h = hashv((int)cn, 61, seedv);
    cmeOn = 1;
    cmeT = t;
    cmeK = 96 + (int)((h >> 16) % 192u);
    const int span = 25000 + (int)(h % 35000u);
    const int kp = k3s > 0 ? k3s : 0;
    const int kn = k3s < 0 ? -k3s : 0;
    nextC = t + (uint32_t)(span - (((span >> 4) * kp * 5) >> 11) + ((span * kn) >> 12));
  }
  int env = 0;
  if (cmeOn) {
    const int ga = (int)(int32_t)(t - cmeT);
    if (ga >= 14000) cmeOn = 0;
    else if (ga < 2000) env = (ga * 256) / 2000;
    else if (ga < 5000) env = 256;
    else {
      const int s = ((14000 - ga) * 256) / 9000;
      env = (s * s) >> 8;
    }
  }
  cme = (env * cmeK) >> 8;
  if ((int32_t)(t - nextI) >= 0) {
    inn++;
    strike();
    const uint32_t h = hashv((int)inn, 71, seedv);
    const int k4 = k4s;
    const int rate = 400 + ((k4 * 5600) >> 12);
    const int mean = 1000000 / rate;
    nextI = t + 1u + (uint32_t)((mean * EXPL[h & 63u]) / 256);
  }
  emit(ms);
  for (int q = 0; q < 3; q++) {
    hms[q] += ms;
    if (both || par == q) {
      step(q, hms[q] > 150 ? 150 : hms[q]);
      hms[q] = 0;
    }
  }
  par = par == 2 ? 0 : par + 1;
}

static void frameSetup(uint32_t t) {
  const int k1q = k1s;
  int a = 80100 + (k1q < 0 ? (k1q * 43691) >> 12 : (k1q * 40050) >> 12);
  a += ((wander(t, 37000u, 81) - 128) * 2185) >> 7;
  sa = sinA(a);
  ca = cosA(a);
  al = a;
  cx4 = 512 + (((wander(t, 29000u, 82) - 128) * 16) >> 7);
  const int lift = k1q > 0 ? (k1q * 416) >> 12 : 0;
  cy4 = 1504 - lift + (((wander(t, 43000u, 83) - 128) * 16) >> 7);
  vp4 = ((k2s * 40) >> 12) + (((wander(t, 31000u, 84) - 128) * 8) >> 7);
  imf = (wander(t, 23000u, 85) - 128) * 64;
  pdyn = 192 + (wander(t, 11000u, 86) >> 1);
  const int k3q = k3s;
  wind = k3q < 0 ? 256 + ((k3q * 244) >> 12) : 256 + ((k3q * 194) >> 12);
  spin = ((17180u * t) >> 20) & 4095u;
}

void setup() {
  if (!MAP) {
    const size_t atoms = (size_t)NP * 6 * sizeof(int32_t) + (size_t)NP * 2 * sizeof(uint16_t);
    const size_t grids = (size_t)GW * GH * 4 * sizeof(int32_t);
    const size_t tabs32 = (size_t)(1024 + 3200 + MW * MH) * sizeof(int32_t);
    const size_t tabs16 = (size_t)(1024 + 1601 + 641 + 257 + 1) * sizeof(int16_t);
    const size_t cols = (size_t)1024 * sizeof(uint32_t);
    uint8_t* mem = (uint8_t*)PFMem::alloc(atoms + grids + tabs32 + cols + tabs16);
    if (!mem) return;
    px = (int32_t*)mem;
    py = px + NP;
    pz = py + NP;
    vx = pz + NP;
    vy = vx + NP;
    vz = vy + NP;
    RCP = vz + NP;
    GF = RCP + 1024;
    MAP = (uint32_t*)(GF + 3200);
    gsq[0] = (int32_t*)(MAP + MW * MH);
    gsq[1] = gsq[0] + GW * GH;
    gsq[2] = gsq[1] + GW * GH;
    ge = gsq[2] + GW * GH;
    COL = (uint32_t*)(ge + GW * GH);
    life = (uint16_t*)(COL + 1024);
    freel = life + NP;
    SQ1 = (int16_t*)(freel + NP);
    ZT = SQ1 + 1024;
    COV = ZT + 1601;
    IRH = COV + 641;
    mapBuilt = false;
  }
  buildTables();
  if (!mapBuilt) {
    buildMap();
    mapBuilt = true;
  }
  for (int i = 0; i < NP; i++) {
    px[i] = py[i] = pz[i] = vx[i] = vy[i] = vz[i] = 0;
    life[i] = 0;
  }
  for (int k = 0; k < GW * GH; k++) gsq[0][k] = gsq[1][k] = gsq[2][k] = ge[k] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 20000u + (rnd() & 16383u);
  for (int k = 0; k < NP; k++) freel[NP - 1 - k] = (uint16_t)((k % 3) * PART + k / 3);
  nfree = NP;
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  accT = accF = accN = accS = 0;
  for (int m = 0; m < 4; m++) imx[m] = imy[m] = imz[m] = imn[m] = 0;
  nextI = inn = 0u;
  cmeT = nextC = cn = 0u;
  cmeOn = cme = cmeK = 0;
  sa = ca = al = 0;
  cx4 = 512;
  cy4 = 1504;
  vp4 = 40;
  wind = 256;
  imf = 0;
  pdyn = 256;
  spin = 0u;
  par = 0;
  hms[0] = hms[1] = hms[2] = 0;
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &phaseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dopplerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &meteorK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !MAP) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(phaseK * 4096.0f);
  const int t2 = PFMath::ifloor(dopplerK * 4096.0f);
  const int t3 = PFMath::ifloor(windK * 4096.0f);
  const int t4 = PFMath::ifloor(meteorK * 4096.0f);
  int pre = 0;
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    nextI = tms + 2500u + hashv(0, 72, seedv) % 5000u;
    nextC = tms + 30000u + hashv(0, 62, seedv) % 40000u;
    pre = 160;  // nine seconds of atoms before the first frame, so the tail stands at once
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  for (int p = 0; p <= pre; p++) {
    frameSetup(tms);
    advance(p < pre ? 56 : ms, p < pre);
    tms += (uint32_t)(p < pre ? 56 : ms);
  }
  // the glow follows the atoms over 150 ms, so a fast one leaves a short streak along the tail
  int aq = (ms * 256) / 150;
  if (aq > 256 || pre > 0) aq = 256;
  for (int k = 0; k < GW * GH; k++) {
    int v = gsq[0][k] + gsq[1][k] + gsq[2][k];
    if (v > 6000000) v = 6000000;
    ge[k] += ((v - ge[k]) * aq) >> 8;
  }
}

// a glow row spread across the 64 columns, one part in four and three in four; two rows are kept, the
// one either side of the LED row, and as the LED rows go down each is filled once
static const int32_t* glowRow(int j) {
  int32_t* b = GROW[j & 1];
  if (GROWJ[j & 1] == j) return b;
  GROWJ[j & 1] = j;
  const int32_t* g = ge + j * GW;
  for (int x = 0; x < W; x++) {
    const int m = x >> 1;
    b[x] = (x & 1) == 0 ? (g[m] + g[m + 1] * 3) >> 2 : (g[m + 1] * 3 + g[m + 2]) >> 2;
  }
  return b;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !MAP) {
    PFCanvas::present();
    return;
  }
  const int lon0 = (int)((spin - 1024u - (uint32_t)(al >> 6)) & 4095u);
  GROWJ[0] = -1;
  GROWJ[1] = -1;
  for (int y = 0; y < H; y++) {
    const int ry = y >> 1;
    const int ja = (y & 1) == 0 ? ry : ry + 1;
    const int jb = ja + 1;
    const int wa = (y & 1) == 0 ? 1 : 3;
    const int wb = 4 - wa;
    const int32_t* rowA = glowRow(ja);
    const int32_t* rowB = glowRow(jb);
    const int dy = cy4 - (y * 16 + 8);
    const int dy2 = dy * dy;
    if (dy2 >= 112896) {
      for (int x = 0; x < W; x++) {
        const int ti = (rowA[x] * wa + rowB[x] * wb) >> 16;
        const uint32_t c = COL[ti > 1023 ? 1023 : ti];
        if (c != 0u) PFCanvas::setPixel(x, y, (uint8_t)(c & 255u), (uint8_t)((c >> 8) & 255u), (uint8_t)(c >> 16));
      }
      continue;
    }
    for (int x = 0; x < W; x++) {
      const int gv = rowA[x] * wa + rowB[x] * wb;
      int ti = gv >> 16;
      ti = ti > 1023 ? 1023 : ti;
      const uint32_t c = COL[ti];
      int r = (int)(c & 255u);
      int g = (int)((c >> 8) & 255u);
      int b = (int)(c >> 16);
      const int dx = x * 16 + 8 - cx4;
      const int r2 = dx * dx + dy2;
      if (r2 < 112896) {
        int cov = 256;
        if (r2 >= 92416) cov = COV[(r2 - 92416) >> 5];
        if (cov > 0) {
          const int nz = ZT[r2 >= RR8 ? 1599 : r2 >> 6];
          const int nx = (dx * 3277) >> 8;
          const int ny = (dy * 3277) >> 8;
          const int mu0 = (nz * ca - ny * sa) >> 14;
          int pr = 0, pg = 0, pb = 0;
          if (mu0 > -900) {
            const int anx = nx < 0 ? -nx : nx;
            const int ir = IRH[(anx > 4095 ? 4095 : anx) >> 4];
            const int lon = (atan2q(nz, ny) + lon0) & 4095;
            int row = ((nx + 4096) * 64) >> 13;
            row = row < 0 ? 0 : row > 63 ? 63 : row;
            const uint32_t cell = MAP[row * MW + (lon >> 5)];
            const int alb = (int)(cell & 255u);
            const int tint = (int)((cell >> 8) & 255u);
            const int sl = (int)(int8_t)((cell >> 16) & 255u);
            const int sb = (int)(int8_t)(cell >> 24);
            const int sel = (((nz * sa + ny * ca) >> 14) * ir) >> 12;
            const int seb = -((((nx * mu0) >> 12) * ir) >> 12);
            const int m0 = mu0 - ((sl * sel + sb * seb) >> 7);
            if (m0 > 0) {
              const int den = (m0 + nz) >> 4;
              int ls = den > 0 ? ((m0 >> 4) * RCP[den > 1023 ? 1023 : den]) >> 12 : 0;
              ls = ls > 256 ? 256 : ls;
              const int v = (alb * ls) >> 7;
              pr = (v * (250 - ((tint - 128) >> 1))) >> 8;
              pg = (v * 238) >> 8;
              pb = (v * (210 + tint - 128)) >> 8;
              if (pr > 230) pr = 230;
              if (pg > 230) pg = 230;
              if (pb > 230) pb = 230;
            }
          }
          const int keep = 256 - cov;
          r = ((r * keep) >> 8) + ((pr * cov) >> 8) + ((r * cov * 3) >> 10);
          g = ((g * keep) >> 8) + ((pg * cov) >> 8) + ((g * cov * 3) >> 10);
          b = ((b * keep) >> 8) + ((pb * cov) >> 8) + ((b * cov * 3) >> 10);
        }
      }
      if (r > 0 || g > 0 || b > 0) PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  PFCanvas::present();
}
}  // namespace SodiumTail
