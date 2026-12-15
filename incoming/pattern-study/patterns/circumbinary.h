// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Circumbinary
// Author:  patternflow-lab
// Lineage: the circumbinary planet Kepler-16b, a cold giant that circles an orange and a red dwarf every 229 days while the pair eclipse each other every 41 (Doyle et al., 2011, from memory), and the coloured shadows a second lamp of another colour gives (Goethe's Farbenlehre, 1810); the planet, its two moons and the pair are invented: a blue-white star near 8500 K and an orange one near 4200 K that lands 0.6 of its light, the planet's orbit run nearly over the pair's poles, orbits pressed into 50 seconds for the pair, 229 for the planet and 24 and 61 for the moons; original, pattern round 416
// Twin:    incoming/pattern-study/patterns/circumbinary.js (the JavaScript is the source of truth)
//
// The device's copy of Circumbinary, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// globe's height by radius, the limb darkening, the glare round a star, and
// how much of one star the other hides, counted on a 128 by 128 grid for 65
// distances. A frame rebuilds the bands (257 latitudes, four sines each), the
// haze tables when Haze moves, and the geometry: the pair, the probe's camera,
// the axis, two moons and fourteen storms, by a few dozen multiplies. A LED on
// the globe then takes one table read for its height, two dot products for the
// two stars, one for its latitude, and three multiplies a channel for the
// light; a LED inside a moon's shadow box adds a ray test against that moon,
// one inside a storm's box a dot product and a division. A LED past the limb
// and the haze is one compare, and setFrame() has already cleared it. No libm
// call runs after setup(), nothing is allocated, and the static tables come to
// about 16 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Circumbinary {
const char* NAME = "Circumbinary";
const char* const KNOB_LABELS[4] = {"Orbit", "Phase", "Haze", "Moons"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int RQ = 448;   // the globe's radius, 28 LEDs in 16ths, as the probe drifts nearer and further: 25 to 31
constexpr int CX0 = 512;  // where the globe sits at rest, in 16ths of an LED
constexpr int CY0 = 1152;
constexpr int F4 = 2195;  // the probe's lens, 16ths of an LED per unit tangent
constexpr int NS = 14;    // storms on the clouds
constexpr int NM = 2;     // moons
// the pair go round each other in 50 s, and the planet round the pair in 229 s
constexpr uint32_t KB = 85899u;  // 2^32 / 50000 ms
constexpr uint32_t KY = 18755u;  // 2^32 / 229000 ms
constexpr int QA = 1229;  // the share of the pair's separation the blue star swings, 0.3 (Q12)
constexpr int QB = 2867;  // and the orange one, 0.7
constexpr int OBL = 29127;  // the planet's axis, 40 degrees off its orbit
// the probe's six slow swings (44, 91, 76, 62, 96 and 137 s) and how far each goes: phase, out of the plane and
// roll in 1/262144 of a turn, across, up and down, and nearer and further in 16ths of an LED
static const uint32_t WK[6] = {98059u, 47094u, 56737u, 69837u, 44974u, 31304u};
static const int WA[6] = {7000, 11520, 12000, 48, 40, 40};
// the belts' weather, on clocks of 131 and 79 s
constexpr uint32_t KW1 = 32786u;
constexpr uint32_t KW2 = 54367u;
// the moons: orbit radius and radius (Q12 of the planet's radius), the period as 2^32 / ms, and their colour
static const int MR[2] = {7600, 10650};
static const int MRAD[2] = {820, 1030};
static const uint32_t MK[2] = {115767u, 70066u};
static const int MCR[2] = {236, 160};
static const int MCG[2] = {232, 142};
static const int MCB[2] = {226, 122};
// the stars' light on the clouds: the blue star and the orange one
static const int CA[3] = {94, 176, 310};
static const int CB[3] = {248, 158, 40};
static const int SP[8] = {4400, 6100, 5200, 7282, 7282, 5600, 6400, 4700};  // the bands' speeds

// knobs, opening where the Lab opens them
float orbitK = 0.0f;
float phaseK = 2.0f;
float hazeK = 0.0f;
float moonsK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ZT[2048];   // the globe's height z (Q12) by radius squared (Q24 >> 13)
static int16_t SMOOTH[257];
static int16_t LDV[257];
static int16_t STP[65];
static int16_t GLW[1024];
static int16_t OVA[65], OVB[65];
static int16_t IL[544], IL2[544], HZI[257], HZO[160];
static int16_t BR[257], BG[257], BBd[257];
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

// the sine of an angle in 1/262144 of a turn, interpolated, Q14
static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }
static int s12(int a8) { return sinA(a8) >> 2; }
static int c12(int a8) { return sinA(a8 + 65536) >> 2; }
static int ph(uint32_t t, uint32_t k) { return (int)((uint32_t)(t * k) >> 14); }

static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 0; i < 2048; i++) ZT[i] = (int16_t)isqrt((2048 - i) * 8192 - 4096);
  for (int i = 0; i <= 256; i++) SMOOTH[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i <= 256; i++) LDV[i] = (int16_t)(196 + ((60 * isqrt(i * 256)) >> 8));
  for (int k = 0; k <= 64; k++) STP[k] = (int16_t)(k >= 64 ? 0 : ((64 - k) * (64 - k) * 256) >> 12);
  for (int i = 0; i < 1024; i++) {
    const int d2 = i * 64;
    int v = (256 * 4096) / (4096 + (d2 * 4096) / 2600);
    v = (v * 3) >> 2;
    if (d2 < 1300) v = 256 + ((1300 - d2) * 200) / 1300;
    GLW[i] = (int16_t)v;
  }
  const int ra = 64;
  const int rb = 40;
  int inA = 0, inB = 0;
  for (int j = -64; j < 64; j++) {
    for (int i = -64; i < 64; i++) {
      const int x = i * 2 + 1;
      const int y = j * 2 + 1;
      if (x * x + y * y <= 4 * ra * ra) inA++;
      if (x * x + y * y <= 4 * rb * rb) inB++;
    }
  }
  for (int k = 0; k <= 64; k++) {
    const int d = ((ra + rb) * k) >> 6;
    int both = 0;
    for (int j = -64; j < 64; j++) {
      for (int i = -64; i < 64; i++) {
        const int x = i * 2 + 1;
        const int y = j * 2 + 1;
        const int xb = x - 2 * d;
        if (x * x + y * y <= 4 * ra * ra && xb * xb + y * y <= 4 * rb * rb) both++;
      }
    }
    OVB[k] = (int16_t)((both * 256) / inB);
    OVA[k] = (int16_t)((both * 256) / inA);
  }
  tabled = true;
}

// state
static bool built = false;
static bool first = true;
static bool place = false;
static uint32_t tr = 0u, tms = 0u;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int wp[6];
static int da = 0, db = 0, dr = 0, dcx = 0, dcy = 0, dz = 0;
static int th0 = 0, io0 = 0, lam0 = 0;
static int mph[2];
static int bw0 = 0, bw1 = 0;
static int slat[NS], sclat[NS], slon[NS], sw[NS], srad[NS], samp[NS], sage[NS], slife[NS];
static int hzk = -99999;
static int cx = CX0, cy = CY0, rq = RQ, invr = 599186;
static int sA[3], sB[3], axv[3];
static int LA = 256, LB = 256, fwA = 0, fwB = 0;
static int msx[2], msy[2], msz[2], mq[2], mr[2], mdx[2], mdy[2], mdz[2], pshA[2], pshB[2], mpx[2], mpy[2];
static int ssx[NS], ssy[NS], ssz[NS], sv[NS];
static int sunx[2], suny[2];
static bool sunOn[2];
static int lk = 4096;
static int CAM[9];

static void spawnStorm(int i, bool born) {
  const uint32_t h = rnd();
  const int sl = ((int)(h & 1023u) * 7) - 3584;
  slat[i] = sl;
  sclat[i] = isqrt(16777216 - sl * sl);
  slon[i] = (int)((h >> 10) & 262143u);
  const int band = ((sl + 4096) >> 9) & 7;
  sw[i] = SP[band];
  const uint32_t h2 = rnd();
  const bool big = i < 3;
  const int r = big ? 180 + (int)(h2 & 127u) : 60 + (int)(h2 & 63u);
  srad[i] = r * r * 8;
  if (big) samp[i] = ((h2 >> 8) % 3u) == 0u ? -100 : 120 + (int)((h2 >> 12) & 63u);
  else samp[i] = ((h2 >> 8) % 4u) == 0u ? -110 : 150 + (int)((h2 >> 12) & 63u);
  slife[i] = 40000 + (int)((h2 >> 14) % 70000u);
  sage[i] = born ? 0 : (int)((h2 >> 3) % (uint32_t)slife[i]);
}

static void buildHaze(int k3) {
  const int w = 60 + (((k3 + 4096) * 300) >> 12) + (k3 > 0 ? (k3 * 1500) >> 12 : 0);
  for (int i = 0; i < 544; i++) {
    const int m = (i < 512 ? i : 512) * 16 - 4096;
    int v;
    if (m >= w) v = m;
    else if (m <= -w) v = 0;
    else v = ((m + w) * (m + w)) / (4 * w);
    v = (isqrt(v * 4096) * 3 + v) >> 2;
    IL[i] = (int16_t)(v >> 4);
    const int w2 = w * 3 + 300;
    int u;
    if (m <= -w2) u = 0;
    else u = ((m + w2) * 256) / (4096 + w2);
    IL2[i] = (int16_t)(u > 256 ? 256 : u);
  }
  const int amt = 20 + (((k3 + 4096) * 260) >> 12);
  const int dep = 6 + (((k3 + 4096) * 14) >> 12);
  for (int i = 0; i <= 256; i++) HZI[i] = (int16_t)(i >= dep * 4 ? 0 : ((dep * 4 - i) * (dep * 4 - i) * amt) / (dep * dep * 16));
  const int out = 16 + (((k3 + 4096) * 68) >> 12);
  for (int i = 0; i < 160; i++) HZO[i] = (int16_t)(i >= out ? 0 : ((out - i) * (out - i) * amt) / (out * out));
  hzk = k3;
}

static void buildBands(uint32_t t) {
  const int p1 = ph(t, KW1) + bw0;
  const int p2 = ph(t, KW2) + bw1;
  for (int i = 0; i <= 256; i++) {
    const int sl = i * 32 - 4096;
    const int v = sinA(sl * 150 + 9000) + (sinA(sl * 410 + 40000) >> 1) + (sinA(sl * 970 + 100000) >> 2);
    const int amp = 40 + ((sinA(p1 + sl * 40) * 18) >> 14) + ((sinA(p2 - sl * 70) * 14) >> 14);
    const int p = sl < 0 ? -sl : sl;
    const int fd = p < 2400 ? 256 : p > 3600 ? 60 : 256 - (((p - 2400) * 196) / 1200);
    const int am = (amp * fd) >> 8;
    int a = 205 + ((v * am) >> 14);
    if (a > 248) a = 248;
    if (p > 3300) a -= ((p - 3300) * 60) >> 10;
    const int belt = v < -3000 ? ((-v - 3000) * am) >> 14 : 0;
    const int g = a - (belt >> 1) - 6;
    const int b = a - belt - 18;
    BR[i] = (int16_t)a;
    BG[i] = (int16_t)(g < 0 ? 0 : g);
    BBd[i] = (int16_t)(b < 0 ? 0 : b);
  }
}

void setup() {
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 40000u + (rnd() & 8191u);
  const int jit = (int)(rnd() & 16383u) - 8192;
  const int lead = (int)(rnd() & 1u) << 17;
  th0 = (jit + lead - ph(tms + 2500u, KB)) & 262143;
  io0 = (43690 + (int)(rnd() & 8191u) - ph(tms + 2500u, KY)) & 262143;
  const int ej = (int)(rnd() & 16383u) - 8192;
  const int eq = ej + 65536 + ((int)(rnd() & 1u) << 17);
  lam0 = (eq - ph(tms + 2500u, KY)) & 262143;
  mph[0] = (int)(rnd() & 262143u);
  mph[1] = (int)(rnd() & 262143u);
  for (int i = 0; i < 6; i++) wp[i] = (int)(rnd() & 262143u);
  bw0 = (int)(rnd() & 262143u);
  bw1 = (int)(rnd() & 262143u);
  for (int i = 0; i < NS; i++) spawnStorm(i, false);
  first = true;
  tr = 0u;
  hzk = -99999;
  built = true;
}

static void toScreen(int wx, int wy, int wz, int* out) {
  out[0] = (wx * CAM[0] + wy * CAM[1] + wz * CAM[2]) >> 12;
  out[1] = (wx * CAM[3] + wy * CAM[4] + wz * CAM[5]) >> 12;
  out[2] = (wx * CAM[6] + wy * CAM[7] + wz * CAM[8]) >> 12;
}

static int E1[3], E2[3];

static void geom(uint32_t t) {
  {
    int w[6];
    for (int i = 0; i < 6; i++) w[i] = (WA[i] * sinA(ph(t, WK[i]) + wp[i])) >> 14;
    da = w[0];
    db = w[1];
    dr = w[2];
    dcx = w[3];
    dcy = w[4];
    dz = w[5];
  }
  // the pair
  const int yr = ph(t, KY) + io0;
  const int ecc = sinA(yr + 30000);
  const int sep0 = k1s < 0 ? 26214 - ((k1s * 26214) >> 12) : 26214 - ((k1s * 22118) >> 12);
  const int sep = sep0 + ((sep0 * ((ecc * 245) >> 14)) >> 12);
  const int th = ph(t, KB) + th0;
  lk = k1s < 0 ? 4096 - ((k1s * 1024) >> 12) : 4096 - ((k1s * 1638) >> 12);
  lk += (lk * ((ecc * 500) >> 14)) >> 12;
  const int kap = sinA(yr);
  const int zeta = 32768 - ((32768 * cosA(yr)) >> 14);
  const int u0 = (sep * cosA(th)) >> 14;
  const int v0 = (((sep * sinA(th)) >> 14) * kap) >> 14;
  const int cz = cosA(zeta);
  const int sz = sinA(zeta);
  const int sx = (u0 * cz - v0 * sz) >> 14;
  const int sy = (u0 * sz + v0 * cz) >> 14;
  const bool behind = sinA(th) > 0;
  const int d = isqrt((sx >> 1) * (sx >> 1) + (sy >> 1) * (sy >> 1)) * 2;
  const int rsum = (sep * 1065) >> 12;
  const int u = (d * 64) / rsum;
  LA = 256;
  LB = 256;
  if (u < 64) {
    if (behind) LB = 256 - OVB[u];
    else LA = 256 - OVA[u];
  }
  const int aA = -((sx * QA) >> 12);
  const int gA = -((sy * QA) >> 12);
  const int aB = (sx * QB) >> 12;
  const int gB = (sy * QB) >> 12;

  // the probe
  const int phi = 14564 + ((k2s * 5340) >> 12) + ((((((k2s * k2s) >> 12) * k2s) >> 12) * 95144) >> 12) + da;
  const int bet = 2900 + db;
  const int sp = s12(phi);
  const int cp = c12(phi);
  const int sb = s12(bet);
  const int cb = c12(bet);
  const int Cx = cp;
  const int Cy = (sp * cb) >> 12;
  const int Cz = (sp * sb) >> 12;
  const int Ux = sp;
  const int Uy = -((cp * cb) >> 12);
  const int Uz = -((cp * sb) >> 12);
  const int Rx = 0;
  const int Ry = -sb;
  const int Rz = cb;
  const int sr = s12(dr);
  const int cr = c12(dr);
  CAM[0] = (cr * Rx + sr * Ux) >> 12;
  CAM[1] = (cr * Ry + sr * Uy) >> 12;
  CAM[2] = (cr * Rz + sr * Uz) >> 12;
  CAM[3] = (cr * Ux - sr * Rx) >> 12;
  CAM[4] = (cr * Uy - sr * Ry) >> 12;
  CAM[5] = (cr * Uz - sr * Rz) >> 12;
  CAM[6] = Cx;
  CAM[7] = Cy;
  CAM[8] = Cz;
  cx = CX0 + dcx;
  cy = CY0 + dcy;
  rq = RQ + dz;
  invr = 268435456 / rq;

  {
    const int ca = c12(gA);
    toScreen((ca * c12(aA)) >> 12, (ca * s12(aA)) >> 12, s12(gA), sA);
    const int cbb = c12(gB);
    toScreen((cbb * c12(aB)) >> 12, (cbb * s12(aB)) >> 12, s12(gB), sB);
  }
  {
    const int fa = -sA[2] > 0 ? -sA[2] : 0;
    const int fb = -sB[2] > 0 ? -sB[2] : 0;
    const int qa = (fa * fa) >> 12;
    const int qb = (fb * fb) >> 12;
    fwA = 110 + ((((qa * qa) >> 12) * 230) >> 12);
    fwB = 110 + ((((qb * qb) >> 12) * 230) >> 12);
  }
  for (int k = 0; k < 2; k++) {
    const int* v = k == 0 ? sA : sB;
    sunOn[k] = false;
    if (v[2] < -1400) {
      const int nz = -v[2];
      sunx[k] = cx + (F4 * v[0]) / nz;
      suny[k] = cy - (F4 * v[1]) / nz;
      if (sunx[k] > -256 && sunx[k] < 64 * 16 + 256 && suny[k] > -256 && suny[k] < 128 * 16 + 256) sunOn[k] = true;
    }
  }

  // the axis and the equator
  const int lam = ph(t, KY) + lam0;
  const int sl = s12(lam);
  const int cl = c12(lam);
  const int se = s12(OBL);
  const int ce = c12(OBL);
  toScreen((se * cl) >> 12, (se * sl) >> 12, ce, axv);
  toScreen(-sl, cl, 0, E1);
  toScreen(-((ce * cl) >> 12), -((ce * sl) >> 12), se, E2);
}

static void placeMoon(uint32_t t) {
  int best = 0;
  int bp = -1;
  for (int k = 0; k < 64; k++) {
    const int a = k << 12;
    const int c = c12(a);
    const int sn = s12(a);
    const int mx = (MR[0] * ((c * E1[0] + sn * E2[0]) >> 12)) >> 12;
    const int my = (MR[0] * ((c * E1[1] + sn * E2[1]) >> 12)) >> 12;
    const int mz = (MR[0] * ((c * E1[2] + sn * E2[2]) >> 12)) >> 12;
    int lo = 4096;
    int hi = -1;
    for (int j = 0; j < 2; j++) {
      const int* v = j == 0 ? sA : sB;
      const int b = (mx * v[0] + my * v[1] + mz * v[2]) >> 12;
      const int disc = ((b * b) >> 12) - (((mx * mx + my * my + mz * mz) >> 12) - 4096);
      int hz = -1;
      if (disc > 0) {
        const int q = b - isqrt(disc * 4096);
        if (q > 0) {
          const int ex = (q * v[0]) >> 12;
          const int ey = (q * v[1]) >> 12;
          hz = mz - ((q * v[2]) >> 12);
          const int* o = j == 0 ? sB : sA;
          if ((((mx - ex) * o[0] + (my - ey) * o[1] + hz * o[2]) >> 12) < 1200) hz = -1;
          const int rr = (MRAD[0] * 3) >> 1;
          if (mz > 0 && ex * ex + ey * ey < rr * rr) hz = -1;
        }
      }
      if (hz < lo) lo = hz;
      if (hz > hi) hi = hz;
    }
    const int sc = lo > 0 ? 8192 + lo : hi;
    if (sc > best) {
      best = sc;
      bp = a;
    }
  }
  if (bp >= 0) mph[0] = (bp - ph(t, MK[0])) & 262143;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &orbitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &phaseK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &moonsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(orbitK * 4096.0f);
  const int t2 = PFMath::ifloor(phaseK * 1024.0f);
  const int t3 = PFMath::ifloor(hazeK * 4096.0f);
  const int t4 = PFMath::ifloor(moonsK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    place = true;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (hzk != k3s) buildHaze(k3s);
  buildBands(t);

  for (int i = 0; i < NS; i++) {
    slon[i] = (slon[i] + (sw[i] * ms) / 1000) & 262143;
    sage[i] += ms;
    if (sage[i] >= slife[i]) spawnStorm(i, true);
  }

  if (place) {
    place = false;
    geom(t + 2000u);
    placeMoon(t + 2000u);
  }
  geom(t);

  // the moons
  const int msc = k4s < 0 ? 4096 + ((k4s * 2253) >> 12) : 4096 + ((k4s * 8192) >> 12);
  for (int i = 0; i < NM; i++) {
    mr[i] = (MRAD[i] * msc) >> 12;
    const int ps = ph(t, MK[i]) + mph[i];
    const int c = c12(ps);
    const int sn = s12(ps);
    const int ex = (c * E1[0] + sn * E2[0]) >> 12;
    const int ey = (c * E1[1] + sn * E2[1]) >> 12;
    const int ez = (c * E1[2] + sn * E2[2]) >> 12;
    msx[i] = (MR[i] * ex) >> 12;
    msy[i] = (MR[i] * ey) >> 12;
    msz[i] = (MR[i] * ez) >> 12;
    const int pz = 4096 + ((msz[i] * 205) >> 12);
    mpx[i] = cx + ((((msx[i] * rq) >> 12) * pz) >> 12);
    mpy[i] = cy - ((((msy[i] * rq) >> 12) * pz) >> 12);
    mq[i] = (((mr[i] * rq) >> 12) * pz) >> 12;
    mdx[i] = (msx[i] * 4096) / MR[i];
    mdy[i] = (msy[i] * 4096) / MR[i];
    mdz[i] = (msz[i] * 4096) / MR[i];
    const int fA = 4096 + ((mdx[i] * sA[0] + mdy[i] * sA[1] + mdz[i] * sA[2]) >> 12);
    const int fB = 4096 + ((mdx[i] * sB[0] + mdy[i] * sB[1] + mdz[i] * sB[2]) >> 12);
    pshA[i] = (fA * 24) >> 13;
    pshB[i] = (fB * 24) >> 13;
  }

  // the storms
  for (int i = 0; i < NS; i++) {
    const int c = c12(slon[i]);
    const int sn = s12(slon[i]);
    const int cl2 = sclat[i];
    const int sl2 = slat[i];
    ssx[i] = (((c * E1[0] + sn * E2[0]) >> 12) * cl2 + sl2 * axv[0]) >> 12;
    ssy[i] = (((c * E1[1] + sn * E2[1]) >> 12) * cl2 + sl2 * axv[1]) >> 12;
    ssz[i] = (((c * E1[2] + sn * E2[2]) >> 12) * cl2 + sl2 * axv[2]) >> 12;
    const int a = sage[i];
    const int L = slife[i];
    int f = 256;
    if (a < (L >> 3)) f = (a * 2048) / L;
    else if (a > L - (L >> 2)) f = ((L - a) * 1024) / L;
    sv[i] = (samp[i] * f) >> 8;
  }
}

static inline int li(int m) {
  const int j = (m + 4096) >> 4;
  return j < 0 ? 0 : j > 543 ? 543 : j;
}

static int moonShadow(int mx, int my, int mz, int rm, const int* s, int nx, int ny, int nz) {
  const int vx = mx - nx;
  const int vy = my - ny;
  const int vz = mz - nz;
  const int t = (vx * s[0] + vy * s[1] + vz * s[2]) >> 12;
  if (t <= 0) return 256;
  const int vv = (vx * vx + vy * vy + vz * vz) >> 12;
  const int p2 = vv - ((t * t) >> 12);
  const int pw = (t * 170) >> 12;
  const int hi = rm + pw;
  const int hi2 = (hi * hi) >> 12;
  if (p2 >= hi2) return 256;
  const int lo = rm - pw;
  const int lo2 = lo > 0 ? (lo * lo) >> 12 : 0;
  if (p2 <= lo2) return lo > 0 ? 0 : 256 - ((rm * rm) * 256) / (hi * hi);
  return SMOOTH[((p2 - lo2) * 256) / (hi2 - lo2)];
}

static int planetShadow(int px, int py, int pz, const int* s) {
  const int t = (px * s[0] + py * s[1] + pz * s[2]) >> 12;
  if (t >= 0) return 256;
  const int pp = (px * px + py * py + pz * pz) >> 12;
  const int p2 = pp - ((t * t) >> 12);
  const int pw = (-t * 170) >> 12;
  const int hi = 4096 + pw;
  const int lo = 4096 - pw;
  const int hi2 = (hi * hi) >> 12;
  const int lo2 = (lo * lo) >> 12;
  if (p2 >= hi2) return 256;
  if (p2 <= lo2) return 0;
  return SMOOTH[((p2 - lo2) * 256) / (hi2 - lo2)];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int car = (((CA[0] * LA) >> 8) * lk) >> 12;
  const int cag = (((CA[1] * LA) >> 8) * lk) >> 12;
  const int cab = (((CA[2] * LA) >> 8) * lk) >> 12;
  const int cbr = (((CB[0] * LB) >> 8) * lk) >> 12;
  const int cbg = (((CB[1] * LB) >> 8) * lk) >> 12;
  const int cbb = (((CB[2] * LB) >> 8) * lk) >> 12;
  const int fA = (fwA * LA) >> 8;
  const int fB = (fwB * LB) >> 8;
  // where the moons' shadows can fall
  int nsb = 0;
  int sbI[4], sbK[4], sbX0[4], sbX1[4], sbY0[4], sbY1[4];
  for (int i = 0; i < NM; i++) {
    for (int k = 0; k < 2; k++) {
      const int* v = k == 0 ? sA : sB;
      const int mx = msx[i];
      const int my = msy[i];
      const int mz = msz[i];
      const int b = (mx * v[0] + my * v[1] + mz * v[2]) >> 12;
      const int mm = (mx * mx + my * my + mz * mz) >> 12;
      const int c = mm - 4096;
      const int disc = ((b * b) >> 12) - c;
      if (disc <= 0) continue;
      const int q = b - isqrt(disc * 4096);
      if (q <= 0) continue;
      const int hx = mx - ((q * v[0]) >> 12);
      const int hy = my - ((q * v[1]) >> 12);
      const int hz = mz - ((q * v[2]) >> 12);
      if (hz <= 0) continue;
      const int nd = (hx * v[0] + hy * v[1] + hz * v[2]) >> 12;
      const int ndc = nd < 600 ? 600 : nd;
      const int ext = mr[i] + (mr[i] * 4096) / ndc + 120;
      const int ep = (ext * rq) >> 12;
      const int px = cx + ((hx * rq) >> 12);
      const int py = cy - ((hy * rq) >> 12);
      sbI[nsb] = i;
      sbK[nsb] = k;
      sbX0[nsb] = (px - ep) >> 4;
      sbX1[nsb] = (px + ep) >> 4;
      sbY0[nsb] = (py - ep) >> 4;
      sbY1[nsb] = (py + ep) >> 4;
      nsb++;
    }
  }
  // the storms on the near side
  int nst = 0;
  int stI[NS], stX0[NS], stX1[NS], stY0[NS], stY1[NS];
  for (int i = 0; i < NS; i++) {
    if (ssz[i] <= 0 || sv[i] == 0) continue;
    const int px = cx + ((ssx[i] * rq) >> 12);
    const int py = cy - ((ssy[i] * rq) >> 12);
    const int ep = ((isqrt(srad[i] * 2) * rq) >> 12) + 16;
    stI[nst] = i;
    stX0[nst] = (px - ep) >> 4;
    stX1[nst] = (px + ep) >> 4;
    stY0[nst] = (py - ep) >> 4;
    stY1[nst] = (py + ep) >> 4;
    nst++;
  }

  for (int y = 0; y < H; y++) {
    const int ny = ((cy - (y * 16 + 8)) * invr) >> 16;
    const int ny2 = ny * ny;
    const bool nearRow = ny < 4700 && ny > -4700;
    const int rA = ny * sA[1];
    const int rB = ny * sB[1];
    const int rL = ny * axv[1];
    for (int x = 0; x < W; x++) {
      int r = 0, g = 0, b = 0;
      bool lit = false;
      bool disc = false;
      if (nearRow) {
        const int nx = (((x * 16 + 8) - cx) * invr) >> 16;
        const int d2 = nx * nx + ny2;
        if (d2 < 16777216) {
          disc = true;
          const int nz = ZT[d2 >> 13];
          const int mA = (rA + nx * sA[0] + nz * sA[2]) >> 12;
          const int mB = (rB + nx * sB[0] + nz * sB[2]) >> 12;
          const int jA = li(mA);
          const int jB = li(mB);
          int iA = IL[jA];
          int iB = IL[jB];
          const int hA = IL2[jA];
          const int hB = IL2[jB];
          if (iA + iB + hA + hB > 0) {
            for (int j = 0; j < nsb; j++) {
              if (x < sbX0[j] || x > sbX1[j] || y < sbY0[j] || y > sbY1[j]) continue;
              const int i = sbI[j];
              if (sbK[j] == 0) {
                if (iA > 0) iA = (iA * moonShadow(msx[i], msy[i], msz[i], mr[i], sA, nx, ny, nz)) >> 8;
              } else if (iB > 0) iB = (iB * moonShadow(msx[i], msy[i], msz[i], mr[i], sB, nx, ny, nz)) >> 8;
            }
            const int sl = (rL + nx * axv[0] + nz * axv[2]) >> 12;
            int bi = (sl + 4096) >> 5;
            bi = bi < 0 ? 0 : bi > 256 ? 256 : bi;
            int ar = BR[bi];
            int ag = BG[bi];
            int ab = BBd[bi];
            for (int j = 0; j < nst; j++) {
              if (x < stX0[j] || x > stX1[j] || y < stY0[j] || y > stY1[j]) continue;
              const int i = stI[j];
              const int ee = 16777216 - (nx * ssx[i] + ny * ssy[i] + nz * ssz[i]);
              if (ee < srad[i]) {
                const int v = (STP[ee <= 0 ? 0 : (ee * 64) / srad[i]] * sv[i]) >> 8;
                if (v > 0) {
                  ar += ((255 - ar) * v) >> 8;
                  ag += ((252 - ag) * v) >> 8;
                  ab += ((246 - ab) * v) >> 8;
                } else {
                  ar += (ar * v) >> 8;
                  ag += (ag * v) >> 8;
                  ab += ((ab * v) * 5) >> 10;
                }
              }
            }
            const int ld = LDV[nz >> 4];
            r = (((ar * (iA * car + iB * cbr)) >> 16) * ld) >> 8;
            g = (((ag * (iA * cag + iB * cbg)) >> 16) * ld) >> 8;
            b = (((ab * (iA * cab + iB * cbb)) >> 16) * ld) >> 8;
            const int hz = HZI[nz >> 4];
            if (hz > 0) {
              const int ga = (hA * fA) >> 8;
              const int gb = (hB * fB) >> 8;
              r += (hz * (ga * car + gb * cbr)) >> 16;
              g += (hz * (ga * cag + gb * cbg)) >> 16;
              b += (hz * (ga * cab + gb * cbb)) >> 16;
            }
            lit = true;
          }
        } else if (d2 < 16777216 + (160 << 16)) {
          const int hz = HZO[(d2 - 16777216) >> 16];
          if (hz > 0) {
            const int mA = (rA + nx * sA[0]) >> 12;
            const int mB = (rB + nx * sB[0]) >> 12;
            const int ga = (IL2[li(mA)] * fA) >> 8;
            const int gb = (IL2[li(mB)] * fB) >> 8;
            r = (hz * (ga * car + gb * cbr)) >> 16;
            g = (hz * (ga * cag + gb * cbg)) >> 16;
            b = (hz * (ga * cab + gb * cbb)) >> 16;
            lit = true;
          }
        }
      }
      if (!disc) {
        for (int k = 0; k < 2; k++) {
          if (!sunOn[k]) continue;
          const int dx = x * 16 + 8 - sunx[k];
          const int dy = y * 16 + 8 - suny[k];
          if (dx < -256 || dx > 256 || dy < -256 || dy > 256) continue;
          const int dd = (dx * dx + dy * dy) >> 6;
          if (dd >= 1024) continue;
          const int gl = k == 0 ? (GLW[dd] * LA) >> 8 : (GLW[((dd * 41) >> 4) < 1024 ? (dd * 41) >> 4 : 1023] * LB) >> 8;
          if (k == 0) {
            r += (gl * 190) >> 8;
            g += (gl * 214) >> 8;
            b += (gl * 255) >> 8;
          } else {
            r += (gl * 255) >> 8;
            g += (gl * 150) >> 8;
            b += (gl * 60) >> 8;
          }
          lit = true;
        }
      }
      if (lit) PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }

  // the moons, the far one first
  const int o0 = msz[0] < msz[1] ? 0 : 1;
  for (int o = 0; o < NM; o++) {
    const int i = o == 0 ? o0 : 1 - o0;
    const int q = mq[i];
    if (q < 8) continue;
    const bool front = msz[i] > 0;
    const int inv = 268435456 / q;
    const int x0 = (mpx[i] - q) >> 4;
    const int x1 = (mpx[i] + q) >> 4;
    const int y0 = (mpy[i] - q) >> 4;
    const int y1 = (mpy[i] + q) >> 4;
    for (int y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++) {
      const int oy = ((mpy[i] - (y * 16 + 8)) * inv) >> 16;
      for (int x = x0 < 0 ? 0 : x0; x <= (x1 > W - 1 ? W - 1 : x1); x++) {
        const int ox = (((x * 16 + 8) - mpx[i]) * inv) >> 16;
        const int e2 = ox * ox + oy * oy;
        if (e2 >= 16777216) continue;
        if (!front) {
          const int gx = (((x * 16 + 8) - cx) * invr) >> 16;
          const int gy = ((cy - (y * 16 + 8)) * invr) >> 16;
          if (gx * gx + gy * gy < 16777216) continue;
        }
        const int oz = ZT[e2 >> 13];
        const int px = msx[i] + ((ox * mr[i]) >> 12);
        const int py = msy[i] + ((oy * mr[i]) >> 12);
        const int pz = msz[i] + ((oz * mr[i]) >> 12);
        int lA = (ox * sA[0] + oy * sA[1] + oz * sA[2]) >> 12;
        int lB = (ox * sB[0] + oy * sB[1] + oz * sB[2]) >> 12;
        lA = lA > 0 ? (lA * planetShadow(px, py, pz, sA)) >> 12 : 0;
        lB = lB > 0 ? (lB * planetShadow(px, py, pz, sB)) >> 12 : 0;
        const int ps = -(ox * mdx[i] + oy * mdy[i] + oz * mdz[i]) >> 12;
        if (ps > 0) {
          lA += (ps * pshA[i]) >> 12;
          lB += (ps * pshB[i]) >> 12;
        }
        const int r = (MCR[i] * (lA * car + lB * cbr)) >> 16;
        const int g = (MCG[i] * (lA * cag + lB * cbg)) >> 16;
        const int b = (MCB[i] * (lA * cab + lB * cbb)) >> 16;
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Circumbinary
