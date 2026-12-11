// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Specular Point
// Author:  patternflow-lab
// Lineage: astronaut photographs of sunglint and of the Bahama banks from the International Space Station, in which slicks and internal waves show bright in the middle of the glint and dark toward its rim, from memory, not checked; the glint as the share of wave facets tilted to mirror the Sun into the eye, a Gaussian spread of slopes whose variance grows with the wind (Cox and Munk, 1954), with Schlick's approximation for the Fresnel reflectance; the ground runs past three times faster than the orbit; original, pattern round 407
// Twin:    incoming/pattern-study/patterns/specular-point.js (the JavaScript is the source of truth)
//
// The device's copy of Specular Point, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The picture is integers; only the four knob values come in as
// floats. setup() builds the tables (the sine, 2^x and log2 on eight bits of
// mantissa, e^-x, Schlick's reflectance, the tone on two straight tables, the
// slicks' stops of calm on 64 x 64), weaves four 128 x 128 noise fields and
// ranks them, packs them two to a texel, and casts a ray from the window
// through every LED and every fourth one, intersecting the Earth in 64-bit
// integers: where on the sea each LED looks, in 1/8 km, and how high a ray
// that misses passes over the limb. It takes 308 KB from PFMem for those, the
// frame buffer and the grid, and keeps 30 KB of statics. A frame works out an
// eighth of the 17 x 33 grid rows (the glint's spread and scale, the Sun's
// colour through the air, the sea and the haze, the gusts and where the cloud
// gathers) by adding and subtracting log2 values, with no division. Then a
// quarter of the LED rows read two packed texture samples each, the slick
// table and, only where cloud can stand, the cloud blend and its shadow, into
// the frame buffer, and all 8192 LEDs go to the canvas, because a rotated
// frame is cleared every frame. No libm call runs after setup() and nothing
// is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SpecularPoint {
const char* NAME = "Specular Point";
const char* const KNOB_LABELS[4] = {"Wind", "Sun", "Shoals", "Cumulus"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int W = 64;
constexpr int H = 128;
constexpr int GX = 17;
constexpr int GY = 33;
constexpr int NG = GX * GY;
constexpr int64_t F2 = 192;
constexpr int64_t CP = 11786;
constexpr int64_t SP = 11381;
constexpr int64_t R2 = 3186;
constexpr int64_t RC2 = 3396;
constexpr int SENT = -32768;
constexpr int TN = 128;
constexpr uint32_t SPEED = 11325u;
constexpr uint32_t DRIFT = 724u;
constexpr int NP = 2;
constexpr int TL0 = 1024;
constexpr int NTONE = 1024;
constexpr int TMID = 2816;
constexpr int CH = 11;
constexpr int TOPV = 255 * 28 + 1;
constexpr int SLICK = 330;
constexpr int RIP = 240;
constexpr int FTHR = 196;
constexpr int CWR = 40;
constexpr int RWR = 30;

float windK = 0.0f, sunK = 2.0f, shoalsK = 0.0f, cumulusK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];
static int32_t EXPF[257];
static uint8_t LG[256];
static uint16_t EXPN[1024];
static uint16_t FRT[1025];
static uint8_t TONE[NTONE];
static uint8_t TA[1024];
static uint8_t TB[1024];
static int32_t BUMP[65];
static int32_t LT[600];
static int32_t VTL[H], VTH[H];
static int ron[NP], prad[NP];
static int gh = 0;
static int32_t DW[H], DS[H], DB[H];
static uint8_t GHIT[NG];
static uint8_t LAT[32 * 32];
static int32_t PROF[NP * 256];
static int32_t LIMB[W * 3];
static int32_t rowA[GX * CH];
static int32_t rowD[GX * CH];

// from PFMem
static int16_t* UT = nullptr;
static int16_t* VT = nullptr;
static uint32_t* TC = nullptr;
static uint32_t* TF = nullptr;
static uint8_t* TX = nullptr;
static uint8_t* TM = nullptr;  // the cumulus field's highest of each texel and the three past it, so open sea skips the blend
static uint8_t* FB = nullptr;  // the picture as last worked out: a quarter of it is new each frame
static uint16_t* ACC = nullptr;
static uint16_t* CNT = nullptr;
static int32_t* GB = nullptr;  // the grid: 10 of geometry, NG each, then the 11 channels side by side
static int32_t *GNX, *GNY, *GNZ, *GUX, *GUY, *GUZ, *GVN, *GU, *GV, *GFILL;
static int32_t* GC = nullptr;

static bool built = false;
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static uint32_t sc = 0u, ud = 0u;
static int ph1 = 0, ph2 = 0, ph3 = 0, ph4 = 0;
static int sunx = 0, suny = 0, sunz = 16384;
static int sig2 = 1874;
static int pon[NP], pu[NP], pv[NP], pcx[NP], pcy[NP], pk[NP], plc[NP], pa0[NP], pis[NP], pamp[NP];
static int pnext = 0;
static int vmax = 0, vmin = 0;
static int fc = 0;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
static inline int rr(int n) { return (int)(rnd() % (uint32_t)n); }
static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
// floor division, as Math.floor(a / b) for b > 0
static inline int fdiv(int a, int b) {
  const int q = a / b;
  return (a % b != 0 && a < 0) ? q - 1 : q;
}

static inline int sinq4(int i) {
  const int a = (i >> 4) & 1023;
  return SIN[a] + (((SIN[(a + 1) & 1023] - SIN[a]) * (i & 15)) >> 4);
}
static inline int cosq4(int i) { return sinq4(i + 4096); }
// log2 of a positive whole number in Q8
static inline int log2q(uint32_t n) {
  const int e = 31 - __builtin_clz(n);
  const int m = e >= 8 ? (int)((n >> (e - 8)) & 255u) : (int)((n << (8 - e)) & 255u);
  return e * 256 + LG[m];
}
// 2^(l/256) in Q(q)
static inline int lin(int l, int q) {
  const int e = l >> 8;
  const int v = EXPF[l & 255];
  const int sh = e + q - 15;
  if (sh >= 16) return v << 16;
  return sh >= 0 ? v << sh : sh > -31 ? v >> -sh : 0;
}
// the floor of the square root, a bit at a time, only in setup()
static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  uint64_t x = (uint64_t)n;
  uint64_t r = 0;
  uint64_t b = (uint64_t)1 << 62;
  while (b > x) b >>= 2;
  while (b) {
    if (x >= r + b) {
      x -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return (int64_t)r;
}
static int toneLog(int L) {
  if (L <= 0) return 0;
  const int l = log2q((uint32_t)L + 1u) - TL0;
  if (l < 0) return 0;
  const int i = l >> 3;
  return i >= NTONE ? TONE[NTONE - 1] : TONE[i];
}
static inline int tone(int L) {
  if (L < 4096) return L <= 0 ? 0 : TA[L >> 2];
  return L < 131072 ? TB[L >> 7] : TB[1023];
}
static inline uint32_t texP(const uint32_t* T, int tu, int tv) {
  const int iu = (tu >> 8) & 127;
  const int iv = (tv >> 8) & 127;
  const uint32_t fu = (uint32_t)(tu & 255);
  const uint32_t fv = (uint32_t)(tv & 255);
  const int i0 = iv << 7;
  const int i1 = ((iv + 1) & 127) << 7;
  const int iu1 = (iu + 1) & 127;
  const uint32_t r0 = ((T[i0 + iu] * (256u - fu) + T[i0 + iu1] * fu) >> 8) & 0xff00ffu;
  const uint32_t r1 = ((T[i1 + iu] * (256u - fu) + T[i1 + iu1] * fu) >> 8) & 0xff00ffu;
  return ((r0 * (256u - fv) + r1 * fv) >> 8) & 0xff00ffu;
}
static inline int wrapd(int x) { return ((x + 32768) & 65535) - 32768; }

static int16_t SLT[4096];  // the slicks' stops of calm on the slick field and the small calm and rough

static void buildSlicks() {
  for (int a = 0; a < 64; a++)
    for (int b = 0; b < 64; b++) {
      const int nb = a * 4 + 1;
      const int dt = b * 4 + 1;
      const int f = nb + ((dt - 128) >> 2);
      const int sl = (f * 3) & 255;
      const int d = sl < 128 ? 128 - sl : sl - 128;
      int calm = (CWR - d) * 8;
      calm = calm < 0 ? 0 : calm > 256 ? 256 : calm;
      int rough = (d - 128 + RWR) * 8;
      rough = rough < 0 ? 0 : rough > 256 ? 256 : rough;
      int film = (nb - FTHR) * 6;
      film = film < 0 ? 0 : film > 256 ? 256 : film;
      int gate = (nb - 72) * 4;
      gate = gate < 0 ? 0 : gate > 256 ? 256 : gate;
      calm = (calm * gate) >> 8;
      if (film > calm) calm = film;
      SLT[a * 64 + b] = (int16_t)((calm * SLICK - ((rough * gate) >> 8) * RIP) >> 8);
    }
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  EXPF[0] = 32768;
  for (int k = 0; k < 256; k++) EXPF[k + 1] = (int32_t)(((int64_t)EXPF[k] * 32857 + 16384) >> 15);
  {
    int j = 0;
    for (int m = 0; m < 256; m++) {
      const int t = 32768 + 128 * m;
      while (j < 255 && EXPF[j + 1] <= t) j++;
      LG[m] = (uint8_t)(j < 255 && EXPF[j + 1] - t < t - EXPF[j] ? j + 1 : j);
    }
  }
  {
    int e = 32768;
    EXPN[0] = (uint16_t)e;
    for (int k = 0; k < 1023; k++) {
      e = (int)(((int64_t)e * 32260 + 16384) >> 15);
      EXPN[k + 1] = (uint16_t)e;
    }
  }
  for (int i = 0; i <= 1024; i++) {
    const int c = (int)isqrt((int64_t)i * 262144);
    const int om = 16384 - c;
    int p = (om * om) >> 14;
    p = (p * om) >> 14;
    p = (p * om) >> 14;
    p = (p * om) >> 14;
    FRT[i] = (uint16_t)(655 + ((32113 * p) >> 14));
  }
  for (int i = 0; i < NTONE; i++) {
    const int l = TL0 + i * 8;
    const int z = l - TMID;
    const int e = lin(-((z * 200) >> 8), 12);
    const int v = (262 * 4096) / (4096 + e) - 4;
    TONE[i] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
  }
  for (int i = 0; i < 1024; i++) {
    TA[i] = (uint8_t)toneLog(i * 4 + 2);
    TB[i] = (uint8_t)toneLog(i * 128 + 64);
  }
  for (int i = 0; i < 600; i++) LT[i] = lin(i - 256, 8);
  for (int i = 0; i <= 64; i++) {
    const int x2 = (i * i * 256) >> 12;
    BUMP[i] = ((256 - x2) * (256 - x2)) >> 8;
  }
}

struct Ray {
  int ux, uy, uz, u, v, nx, ny, nz, ht;
  bool hit;
};

static void ray(int px2, int py2, Ray& out) {
  const int64_t dx = (int64_t)px2 * 16384;
  const int64_t dy = F2 * CP + py2 * SP;
  const int64_t dz = -F2 * SP + py2 * CP;
  const int64_t len = isqrt(dx * dx + dy * dy + dz * dz);
  const int64_t ux = (dx * 16384) / len;
  const int64_t uy = (dy * 16384) / len;
  const int64_t uz = (dz * 16384) / len;
  const int64_t L2 = ux * ux + uy * uy + uz * uz;
  const int64_t b = RC2 * uz;
  const int64_t D = b * b - L2 * (RC2 * RC2 - R2 * R2);
  out.ux = (int)ux;
  out.uy = (int)uy;
  out.uz = (int)uz;
  if (D >= 0 && -b - isqrt(D) > 0) {
    const int64_t tn = -b - isqrt(D);
    const int64_t den = RC2 * L2 + tn * uz;
    const int64_t nx = R2 * tn * ux;
    const int64_t ny = R2 * tn * uy;
    int64_t q = nx / den;
    out.u = (int)(16 * q + (16 * (nx - q * den)) / den);
    q = ny / den;
    out.v = (int)(16 * q + (16 * (ny - q * den)) / den);
    const int64_t dn = L2 * R2;
    const int64_t ax = tn * ux;
    q = (ax * 128) / dn;
    out.nx = (int)(q * 128 + ((ax * 128 - q * dn) * 128) / dn);
    const int64_t ay = tn * uy;
    q = (ay * 128) / dn;
    out.ny = (int)(q * 128 + ((ay * 128 - q * dn) * 128) / dn);
    const int64_t r2 = 268435456LL - (int64_t)out.nx * out.nx - (int64_t)out.ny * out.ny;
    out.nz = (int)isqrt(r2 < 0 ? 0 : r2);
    out.hit = true;
  } else {
    const int64_t bb = b * b;
    const int64_t qb = bb / L2;
    const int64_t rb = bb - qb * L2;
    const int64_t d8 = 256 * RC2 * RC2 - (256 * qb + (256 * rb) / L2);
    out.ht = (int)(isqrt(d8) - 16 * R2);
    out.hit = false;
  }
}

static void buildTexture(uint8_t* out, int o0, int no) {
  for (int i = 0; i < TN * TN; i++) ACC[i] = 0;
  for (int o = o0; o < o0 + no; o++) {
    const int n = 4 << o;
    const int sp = TN / n;
    const int w = 16 >> o;
    for (int i = 0; i < n * n; i++) LAT[i] = (uint8_t)rr(256);
    for (int y = 0; y < TN; y++) {
      const int ly = y / sp;
      int fy = ((y - ly * sp) * 256) / sp;
      fy = (fy * fy * (768 - 2 * fy)) >> 16;
      for (int x = 0; x < TN; x++) {
        const int lx = x / sp;
        int fx = ((x - lx * sp) * 256) / sp;
        fx = (fx * fx * (768 - 2 * fx)) >> 16;
        const int a = LAT[ly * n + lx];
        const int b = LAT[ly * n + ((lx + 1) % n)];
        const int c = LAT[((ly + 1) % n) * n + lx];
        const int d = LAT[((ly + 1) % n) * n + ((lx + 1) % n)];
        const int t = a * 256 + (b - a) * fx;
        const int u = c * 256 + (d - c) * fx;
        ACC[y * TN + x] = (uint16_t)(ACC[y * TN + x] + ((t * 256 + (u - t) * fy) >> 16) * w);
      }
    }
  }
  for (int v = 0; v < TOPV; v++) CNT[v] = 0;
  for (int i = 0; i < TN * TN; i++) CNT[ACC[i]]++;
  int run = 0;
  for (int v = 0; v < TOPV; v++) {
    const int c = CNT[v];
    CNT[v] = (uint16_t)(((run * 2 + c) * 128) / (TN * TN));
    run += c;
  }
  for (int i = 0; i < TN * TN; i++) out[i] = (uint8_t)CNT[ACC[i]];
}

static void spawnTrain(int p, int scv, int udv) {
  pon[p] = 1;
  const int ang = rr(16384);
  pcx[p] = cosq4(ang);
  pcy[p] = sinq4(ang);
  {
    const int a = rr(3000);
    pu[p] = (udv + a - 1500) & 65535;
  }
  {
    const int a = rr(1200);
    pv[p] = (scv + vmax + 400 + a) & 65535;
  }
  plc[p] = 800 + rr(1200);
  pk[p] = 1 + rr(3);
  const int lam = 100 + rr(120);
  const int n = 4 + rr(4);
  const int amp = 150 + rr(106);
  pamp[p] = amp;
  const int len = (lam * (n + 1) * (100 + 9 * n)) / 100 + lam;
  pa0[p] = lam;
  pis[p] = (256 * 4096) / len;
  prad[p] = len + lam + plc[p] + ((plc[p] * plc[p] * pk[p]) >> 16) + 64;
  int32_t* P = PROF + p * 256;
  for (int i = 0; i < 256; i++) P[i] = 0;
  int pos = 0;
  for (int k = 0; k < n; k++) {
    const int sp = (lam * (100 + 18 * k)) / 100;
    const int a = (256 * (n - k)) / n;
    const int w = (sp * 3) / 10 + 6;
    const int c = lam + pos;
    for (int i = 0; i < 256; i++) {
      const int x = (i * 4096) / pis[p];
      const int d = x - c;
      if (d <= -w || d >= w) continue;
      const int j = ((d < 0 ? -d : d) * 64) / w;
      const int bv = BUMP[j];
      const int sgn = d < 0 ? 1 : -1;
      P[i] += (sgn * bv * a) >> 8;
    }
    pos += sp;
  }
}

void setup() {
  buildTables();
  if (!UT) UT = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (!VT) VT = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (!TC) TC = (uint32_t*)PFMem::alloc(TN * TN * sizeof(uint32_t));
  if (!TF) TF = (uint32_t*)PFMem::alloc(TN * TN * sizeof(uint32_t));
  if (!TX) TX = (uint8_t*)PFMem::alloc(TN * TN);
  if (!TM) TM = (uint8_t*)PFMem::alloc(TN * TN);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!ACC) ACC = (uint16_t*)PFMem::alloc(TN * TN * sizeof(uint16_t));
  if (!CNT) CNT = (uint16_t*)PFMem::alloc(TOPV * sizeof(uint16_t));
  if (!GB) GB = (int32_t*)PFMem::alloc((size_t)NG * (10 + CH) * sizeof(int32_t));
  if (!UT || !VT || !TC || !TF || !TX || !TM || !FB || !ACC || !CNT || !GB) {
    built = false;
    return;
  }
  GNX = GB;
  GNY = GB + NG;
  GNZ = GB + 2 * NG;
  GUX = GB + 3 * NG;
  GUY = GB + 4 * NG;
  GUZ = GB + 5 * NG;
  GVN = GB + 6 * NG;
  GU = GB + 7 * NG;
  GV = GB + 8 * NG;
  GFILL = GB + 9 * NG;
  buildSlicks();
  GC = GB + 10 * NG;
  for (int k = 0; k < NG * CH; k++) GC[k] = 0;
  gh = 0;
  first = true;
  fc = 0;
  for (int i = 0; i < W * H * 3; i++) FB[i] = 0;
  tr = 0u;
  tms = 0u;
  k1s = k2s = k3s = k4s = 0;
  sunx = 0;
  suny = 0;
  sunz = 16384;
  sig2 = 1874;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildTexture(TX, 1, 3);
  for (int i = 0; i < TN * TN; i++) TC[i] = (uint32_t)TX[i] << 16;
  buildTexture(TX, 1, 3);
  for (int i = 0; i < TN * TN; i++) TC[i] |= TX[i];
  buildTexture(TX, 2, 2);
  for (int i = 0; i < TN * TN; i++) TF[i] = (uint32_t)TX[i] << 16;
  for (int v = 0; v < TN; v++)
    for (int u = 0; u < TN; u++) {
      const int u1 = (u + 1) & 127;
      const int v1 = ((v + 1) & 127) << 7;
      uint8_t m = TX[(v << 7) | u];
      if (TX[(v << 7) | u1] > m) m = TX[(v << 7) | u1];
      if (TX[v1 | u] > m) m = TX[v1 | u];
      if (TX[v1 | u1] > m) m = TX[v1 | u1];
      TM[(v << 7) | u] = m;
    }
  buildTexture(TX, 1, 2);
  for (int i = 0; i < TN * TN; i++) TF[i] |= TX[i];
  Ray o;
  vmax = 0;
  vmin = 1 << 30;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      ray(2 * x - 63, 127 - 2 * y, o);
      const int i = y * W + x;
      if (o.hit) {
        UT[i] = (int16_t)o.u;
        VT[i] = (int16_t)o.v;
        if (x == 32 && o.v > vmax) vmax = o.v;
        if (o.v < vmin) vmin = o.v;
      } else {
        UT[i] = (int16_t)SENT;
        VT[i] = (int16_t)(o.ht > 32767 ? 32767 : o.ht);
      }
    }
  }
  for (int y = 0; y < H; y++) {
    int lo = 32767;
    int hi = -32768;
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      if (UT[i] == SENT) continue;
      if (VT[i] < lo) lo = VT[i];
      if (VT[i] > hi) hi = VT[i];
    }
    VTL[y] = lo;
    VTH[y] = hi;
  }
  for (int y = 0; y < H; y++) {
    const int i = y * W + 32;
    int k = 0;
    if (UT[i] != SENT && y + 1 < H && UT[i + W] != SENT) k = VT[i] - VT[i + W];
    else if (UT[i] != SENT && y > 0 && UT[i - W] != SENT) k = VT[i - W] - VT[i];
    else k = 1000;
    DW[y] = k <= 25 ? 256 : k >= 160 ? 0 : ((160 - k) * 256) / 135;
    DS[y] = k <= 80 ? 256 : k >= 480 ? 0 : ((480 - k) * 256) / 400;
    DB[y] = k <= 240 ? 256 : k >= 1000 ? 0 : ((1000 - k) * 256) / 760;
  }
  for (int gy = 0; gy < GY; gy++) {
    for (int gx = 0; gx < GX; gx++) {
      const int g = gy * GX + gx;
      ray(8 * gx - 63, 127 - 8 * gy, o);
      GUX[g] = o.ux;
      GUY[g] = o.uy;
      GUZ[g] = o.uz;
      if (o.hit) {
        GHIT[g] = 1;
        GNX[g] = o.nx;
        GNY[g] = o.ny;
        GNZ[g] = o.nz;
        GU[g] = o.u;
        GV[g] = o.v;
        GVN[g] = (-(o.ux * o.nx + o.uy * o.ny + o.uz * o.nz)) >> 14;
      } else GHIT[g] = 0;
    }
  }
  for (int gx = 0; gx < GX; gx++) {
    int below = -1;
    for (int gy = GY - 1; gy >= 0; gy--) {
      const int g = gy * GX + gx;
      if (GHIT[g]) below = g;
      GFILL[g] = GHIT[g] ? g : below;
    }
  }
  ph1 = (int)(rnd() & 0xffffffu);
  ph2 = (int)(rnd() & 0xffffffu);
  ph3 = (int)(rnd() & 0xffffffu);
  ph4 = (int)(rnd() & 0xffffffu);
  sc = (rnd() & 0xffffu) << 16;
  ud = (rnd() & 0xffffu) << 16;
  for (int p = 0; p < NP; p++) pon[p] = 0;
  spawnTrain(0, (int)(sc >> 16), (int)(ud >> 16));
  pv[0] = ((int)(sc >> 16) + (vmax * 3) / 8) & 65535;
  pnext = 9000 + rr(12000);
  built = true;
}

static void grid(bool all) {
  const int sx = sunx;
  const int sy = suny;
  const int sz = sunz;
  const int lsig = log2q((uint32_t)sig2);
  const int lsig6 = log2q((uint32_t)(sig2 >> 6));
  const int L14 = log2q(14u);
  const int scv = (int)(sc >> 16);
  const int udv = (int)(ud >> 16);
  const int part = gh;
  gh = (gh + 1) & 7;
  for (int gy = all ? 0 : part; gy < GY; gy += all ? 1 : 8)
  for (int gx = 0; gx < GX; gx++) {
    const int g = gy * GX + gx;
    if (!GHIT[g]) continue;
    int32_t* o = GC + g * CH;
    const int nx = GNX[g];
    const int ny = GNY[g];
    const int nz = GNZ[g];
    const int vn = GVN[g];
    const int sn = (sx * nx + sy * ny + sz * nz) >> 14;
    const int sv = (-(sx * GUX[g] + sy * GUY[g] + sz * GUZ[g])) >> 14;
    const int hn = sn + vn;
    const int h2 = 2 * (16384 + sv);
    int t2 = 4194304;
    int lt = 22 * 256;
    if (hn > 64) {
      const int num = h2 * 16384 - hn * hn;
      if (num <= 0) {
        t2 = 0;
        lt = -1;
      } else {
        lt = log2q((uint32_t)num) - 2 * log2q((uint32_t)hn) + 16 * 256;
        if (lt < 22 * 256) t2 = lin(lt, 0);
        else lt = 22 * 256;
      }
    }
    const int lcq = lt + 8 * 256 - lsig;
    o[0] = lt < 0 ? 0 : lcq >= 16 * 256 ? 65535 : lin(lcq, 0);
    int ci = (16384 + sv) >> 1;
    if (ci < 0) ci = 0;
    const int fr = FRT[ci >> 4];
    const int a = (65536 + (t2 > 262144 ? 262144 : t2)) >> 4;
    const int a2 = (a * a) >> 8;
    const int vq = vn < 600 ? 600 : vn;
    const int lvq = log2q((uint32_t)vq);
    const int lG = log2q((uint32_t)fr) + log2q((uint32_t)a2) + L14 - lvq - lsig6;
    const int G = lG >= 15 * 256 ? 32767 : lin(lG, 0);
    int sf = (sn + 300) >> 2;
    sf = sf < 0 ? 0 : sf > 256 ? 256 : sf;
    const int snq = sn < 300 ? 300 : sn;
    int ms = lin(22 * 256 - log2q((uint32_t)snq), 0);
    int mv = lin(22 * 256 - lvq, 0);
    if (ms > 10240) ms = 10240;
    if (mv > 10240) mv = 10240;
    const int m = ms + mv;
    const int tr8 = EXPN[clampi((8 * m) >> 10, 0, 1023)];
    const int tg = EXPN[clampi((13 * m) >> 10, 0, 1023)];
    const int tb = EXPN[clampi((24 * m) >> 10, 0, 1023)];
    o[3] = (((4096 * tr8) >> 15) * sf) >> 8;
    o[4] = (((4000 * tg) >> 15) * sf) >> 8;
    o[5] = (((3850 * tb) >> 15) * sf) >> 8;
    o[1] = G;
    o[2] = sn > 0 ? sn >> 2 : 0;
    const int vr = EXPN[clampi((15 * mv) >> 10, 0, 1023)];
    const int vg = EXPN[clampi((26 * mv) >> 10, 0, 1023)];
    const int vb = EXPN[clampi((50 * mv) >> 10, 0, 1023)];
    const int fv = FRT[clampi((vq * vq) >> 18, 0, 1024)];
    int sk = (sn + 1200) >> 3;
    sk = sk < 0 ? 0 : sk > 256 ? 256 : sk;
    const int refl = (fv * sk) >> 8;
    const int cs = -sv;
    const int ph = 256 + (cs > 0 ? (((cs * cs) >> 14) * 600) >> 14 : 0);
    const int hk = (sk * ph) >> 8;
    o[6] = (((((refl * 900) >> 15) + ((40 * sk) >> 8)) * vr) >> 15) + (((((32768 - vr) * 700) >> 15) * hk) >> 8);
    o[7] = (((((refl * 1500) >> 15) + ((120 * sk) >> 8)) * vg) >> 15) + (((((32768 - vg) * 1000) >> 15) * hk) >> 8);
    o[8] = (((((refl * 2700) >> 15) + ((260 * sk) >> 8)) * vb) >> 15) + (((((32768 - vb) * 1600) >> 15) * hk) >> 8);
    const int gu = GU[g] + udv;
    const int gv = GV[g] + scv;
    o[9] = 150 + ((int)((texP(TC, gu - (gv >> 1), gv + (gu >> 1)) & 255u) * 220) >> 8);
    o[10] = (int)(texP(TC, (gu * 3 - gv * 2) >> 1, (gv * 3 + gu * 2) >> 1) >> 16);
  }
  for (int g = 0; g < NG; g++) {
    if (GHIT[g]) continue;
    const int f = GFILL[g];
    if (f < 0) continue;
    for (int c = 0; c < CH; c++) GC[g * CH + c] = GC[f * CH + c];
  }
  for (int x = 0; x < W; x++) {
    const int g = (GY >> 1) * GX + (x >> 2);
    const int cs = (sx * GUX[g] + sy * GUY[g]) >> 14;
    const int lit = clampi((sz + 3000) >> 4, 0, 256);
    const int toward = 256 + (cs > 0 ? (cs * 300) >> 14 : 0);
    const int k = (lit * toward) >> 8;
    LIMB[x * 3] = (900 * k) >> 8;
    LIMB[x * 3 + 1] = (1700 * k) >> 8;
    LIMB[x * 3 + 2] = (3800 * k) >> 8;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sunK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shoalsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cumulusK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built) return;
  const float k1 = windK < -1.0f ? -1.0f : windK > 1.0f ? 1.0f : windK;
  const float k2 = sunK < 0.0f ? 0.0f : sunK > 4.0f ? 4.0f : sunK;
  const float k3 = shoalsK < -1.0f ? -1.0f : shoalsK > 1.0f ? 1.0f : shoalsK;
  const float k4 = cumulusK < -1.0f ? -1.0f : cumulusK > 1.0f ? 1.0f : cumulusK;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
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
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  sc += msu * SPEED;
  ud += msu * DRIFT;
  const int scv = (int)(sc >> 16);
  sig2 = lin(log2q(1300) + ((k1s * 460) >> 12), 0);
  ph1 = (ph1 + ms * 169) & 0xffffff;
  ph2 = (ph2 + ms * 401) & 0xffffff;
  ph3 = (ph3 + ms * 47) & 0xffffff;
  ph4 = (ph4 + ms * 113) & 0xffffff;
  int el = 2913 - ((k2s * 773) >> 10);
  el += (sinq4(ph1 >> 10) * 136) >> 14;
  el += (sinq4(ph2 >> 10) * 68) >> 14;
  int az = (sinq4(ph3 >> 10) * 640) >> 14;
  az += (sinq4(ph4 >> 10) * 230) >> 14;
  const int ce = cosq4(el);
  sunx = (sinq4(az) * ce) >> 14;
  suny = (cosq4(az) * ce) >> 14;
  sunz = sinq4(el);
  for (int p = 0; p < NP; p++) {
    if (!pon[p]) continue;
    const int rel = wrapd(pv[p] - scv);
    if (rel < vmin - 2400) pon[p] = 0;
  }
  pnext -= ms;
  if (pnext <= 0) {
    pnext = 22000 + rr(26000);
    for (int p = 0; p < NP; p++) {
      if (!pon[p]) {
        spawnTrain(p, scv, (int)(ud >> 16));
        break;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int y0 = (fc & 1) * 2 + ((fc >> 1) & 1);
  const bool all = fc == 0;
  fc = (fc + 1) & 0xffff;
  grid(all);
  const int scv = (int)(sc >> 16);
  const int udv = (int)(ud >> 16);
  const int bthr = 192 - ((k3s * 150) >> 12);
  const int iwAmp = 140;
  const int cthr = 232 - ((k4s * 130) >> 12);
  const int foam = sig2 > 2600 ? ((sig2 - 2600) * 256) / 2000 : 0;
  const int stir = k1s > 0 ? k1s >> 4 : 0; // a gale stirs the banks' sand into the water: milky, the bars gone
  // a strong wind rolls the air over the sea and lines the cumulus up into streets along it: the cloud field drawn out
  const int sk = k1s > 0 ? 256 - ((k1s * 128) >> 12) : 256;
  const int szq = sunz < 1500 ? 1500 : sunz;
  int shu = -fdiv(sunx * 48, szq);
  int shv = -fdiv(suny * 48, szq);
  shu = clampi(shu, -400, 400);
  shv = clampi(shv, -400, 400);
  const int sfu = shu * 12 - shv * 7;
  const int sfv = shv * 12 + shu * 7;
  constexpr int RS = GX * CH;
  for (int y = all ? 0 : y0; y < H; y += all ? 1 : 4) {
    const int fy = y & 3;
    const int32_t* ga = GC + (y >> 2) * RS;
    const int32_t* gb = ga + RS;
    for (int k = 0; k < RS; k++) rowA[k] = ga[k] + (((gb[k] - ga[k]) * fy) >> 2);
    for (int b = 0; b + CH < RS; b += CH) {
      rowD[b] = rowA[b + CH] - rowA[b];
      rowD[b + 1] = rowA[b + CH + 1] - rowA[b + 1];
      rowD[b + 9] = rowA[b + CH + 9] - rowA[b + 9];
      rowD[b + 10] = rowA[b + CH + 10] - rowA[b + 10];
    }
    bool anyOn = false;
    for (int p = 0; p < NP; p++) {
      ron[p] = 0;
      if (!pon[p] || VTL[y] > VTH[y]) continue;
      const int d0 = wrapd(VTL[y] + scv - pv[p]);
      if (d0 > prad[p] || d0 + VTH[y] - VTL[y] < -prad[p]) continue;
      ron[p] = 1;
      anyOn = true;
    }
    const int dw = DW[y];
    const int ds = DS[y];
    const int db8 = DB[y];
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int U = UT[i];
      uint8_t* o = FB + i * 3;
      if (U == SENT) {
        const int ht = VT[i];
        if (ht < 640) {
          const int k = EXPN[clampi((ht * 5) >> 3, 0, 1023)];
          o[0] = (uint8_t)tone((LIMB[x * 3] * k) >> 15);
          o[1] = (uint8_t)tone((LIMB[x * 3 + 1] * k) >> 15);
          o[2] = (uint8_t)tone((LIMB[x * 3 + 2] * k) >> 15);
        } else {
          o[0] = 0;
          o[1] = 0;
          o[2] = 0;
        }
        continue;
      }
      const int fx = x & 3;
      const int32_t* a0 = rowA + (x >> 2) * CH;
      const int32_t* d0 = rowD + (x >> 2) * CH;
      const int q = a0[0] + ((d0[0] * fx) >> 2);
      const int G = a0[1] + ((d0[1] * fx) >> 2);
      const int gust = a0[9] + ((d0[9] * fx) >> 2);
      const int ca = a0[10] + ((d0[10] * fx) >> 2);
      const int Lm = a0[2];
      const int dr = a0[3];
      const int dg = a0[4];
      const int db = a0[5];
      const int uw = U + udv;
      const int vw = VT[i] + scv;
      const uint32_t pc = texP(TC, uw * 3 + vw, vw * 3 - uw);
      const int fu = uw * 12 - vw * 7;
      const int fv = vw * 12 + uw * 7;
      const uint32_t pf = TF[(((fv >> 8) & 127) << 7) | ((fu >> 8) & 127)];
      const int nb = (int)(pc & 255u);
      const int dt = (int)(pf & 255u);
      int s = (gust * (160 + ((dt * 3) >> 2))) >> 8;
      if (ds > 0) s = (s * LT[((SLT[((nb >> 2) << 6) | (dt >> 2)] * ds) >> 8) + 256]) >> 8;
      if (anyOn) {
        for (int p = 0; p < NP; p++) {
          if (!ron[p]) continue;
          const int du = wrapd(uw - pu[p]);
          const int dv = wrapd(vw - pv[p]);
          const int along = (du * pcx[p] + dv * pcy[p]) >> 14;
          const int across = (dv * pcx[p] - du * pcy[p]) >> 14;
          const int lc = plc[p];
          if (across >= lc || across <= -lc) continue;
          const int a2 = -along + pa0[p] + ((across * across * pk[p]) >> 16);
          if (a2 < 0) continue;
          const int idx = (a2 * pis[p]) >> 12;
          if (idx >= 256) continue;
          const int ea = across < 0 ? -across : across;
          const int env = BUMP[(ea * 64) / lc];
          const int m = (PROF[p * 256 + idx] * env) >> 8;
          s = (s * (256 + ((m * iwAmp * pamp[p]) >> 16))) >> 8;
        }
      }
      s = s < 32 ? 32 : s > 4095 ? 4095 : s;
      int gl = 0;
      const int ei = (q * s) >> 10;
      if (ei < 1024) {
        int sE = (s * (int)EXPN[ei]) >> 9;
        if (sE > 65535) sE = 65535;
        gl = (G * sE) >> 14;
      }
      if (foam > 0) {
        const int fw = ((gust - 200) * foam) >> 8;
        if (fw > 0) gl += (fw * Lm) >> 8;
      }
      int br = 0;
      int bg = 0;
      int bbl = 0;
      if (db8 > 0) {
        const int e = (int)(pc >> 16) - bthr;
        if (e > -8) {
          int edge = (e + 8) * 10;
          edge = edge > 256 ? 256 : edge;
          edge = (edge * db8) >> 8;
          int sand = (e - 20) * 4;
          sand = sand < 0 ? 0 : sand > 256 ? 256 : sand;
          if (ds > 0 && e > 0) {
            const int sl = ((dt + e) * 3) & 255;
            const int d = sl < 128 ? 128 - sl : sl - 128;
            int bar = (36 - d) * 8;
            bar = bar < 0 ? 0 : bar > 256 ? 256 : bar;
            bar = (((bar * ds) >> 8) * (e > 48 ? 256 : e * 5)) >> 8;
            bar = (bar * (256 - stir)) >> 8;
            sand = sand + ((bar * (256 - sand)) >> 8);
          }
          sand += (stir * (256 - sand)) >> 9;
          const int lb = (Lm * edge) >> 8;
          br = (lb * (20 + ((sand * 200) >> 8))) >> 8;
          bg = (lb * (230 + ((sand * 150) >> 8))) >> 8;
          bbl = (lb * (240 + ((sand * 70) >> 8))) >> 8;
        }
      }
      int r = ((gl + br) * dr) >> 12;
      int gg = ((gl + bg) * dg) >> 12;
      int bb = ((gl + bbl) * db) >> 12;
      // cumulus and their shadows: the cloud field at half the small grain, bilinear where cloud can gather. A point
      // lies in shadow when the cloud toward the Sun stands thick, and a cloud whose sunward part stands thicker
      // than it is on its own shaded side
      int cl = 0;
      int cs = 0;
      const int thr = cthr - (ca - 128);
      if (thr < 250) {
        const int cu = fu >> 1;
        const int cv = sk == 256 ? fv >> 1 : ((fv >> 1) * sk) >> 8;
        const int sv = sk == 256 ? (fv - sfv) >> 9 : (((fv - sfv) >> 1) * sk) >> 16;
        int c2 = (int)(TF[((sv & 127) << 7) | (((fu - sfu) >> 9) & 127)] >> 16);
        c2 = 128 + (((c2 - 128) * dw) >> 8);
        int sh = (c2 - thr) * 5;
        sh = sh < 0 ? 0 : sh > 200 ? 200 : sh;
        if (sh > 0) {
          r = (r * (256 - sh)) >> 8;
          gg = (gg * (256 - sh)) >> 8;
          bb = (bb * (256 - sh)) >> 8;
        }
        const int cm = 128 + ((((int)TM[(((cv >> 8) & 127) << 7) | ((cu >> 8) & 127)] - 128) * dw) >> 8);
        if (cm > thr) {
          int c1 = (int)(texP(TF, cu, cv) >> 16);
          c1 = 128 + (((c1 - 128) * dw) >> 8);
          cl = (c1 - thr) * 5;
          cl = cl < 0 ? 0 : cl > 256 ? 256 : cl;
          cs = (c2 - c1) * 4;
          cs = cs < 0 ? 0 : cs > 160 ? 160 : cs;
        }
      }
      r += a0[6];
      gg += a0[7];
      bb += a0[8];
      if (cl > 0) {
        int lit = Lm * 2 + ((Lm * cl) >> 7);
        lit = (lit * (256 - cs)) >> 8;
        const int cr = ((lit * dr) >> 12) + 60;
        const int cg = ((lit * dg) >> 12) + 80;
        const int cb = ((lit * db) >> 12) + 110;
        r += ((cr - r) * cl) >> 8;
        gg += ((cg - gg) * cl) >> 8;
        bb += ((cb - bb) * cl) >> 8;
      }
      o[0] = (uint8_t)tone(r);
      o[1] = (uint8_t)tone(gg);
      o[2] = (uint8_t)tone(bb);
    }
  }
  const uint8_t* f = FB;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, f += 3) PFCanvas::setPixel(x, y, f[0], f[1], f[2]);
  PFCanvas::present();
}
}  // namespace SpecularPoint
