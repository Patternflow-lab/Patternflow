// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Heat Lightning
// Author:  patternflow-lab
// Lineage: Galileo's night-side images of lightning on Jupiter, whose spots of light were wide because the flashes struck deep in the water clouds and came up scattered (Little et al., 1999, from memory), Juno's shallow lightning high in the ammonia clouds (Becker et al., Nature 2020, from memory), and the red sprites first caught on video over a thunderstorm in 1989 (Franz, Nemzek and Winckler, Science 1990, from memory); the planet is invented, a hycean world like K2-18b (Madhusudhan et al., 2021, from memory) under a red dwarf, its storms and belts are invented, and a flash's light leaves the cloud top by the diffusion profile of a point source under a scattering slab, (1 + r^2/d^2)^-3/2; original, pattern round 418
// Twin:    incoming/pattern-study/patterns/heat-lightning.js (the JavaScript is the source of truth)
//
// The device's copy of Heat Lightning, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, each
// LED's normal on the ball (x by column, y by row, z for every LED on the disc
// in one list), the LEDs of the haze ring past the limb, the diffusion profile
// (1 + u)^-3/2, powers of two, a flash's glow over time, a 64 by 64 cloud
// texture, the light-to-colour ramp, and the day, haze, limb and belt
// profiles. The planet's centre and size never move, so nothing per LED is
// ever rebuilt. A storm or a flash turns its latitude and longitude into a
// unit vector once a frame (four sine reads). A storm's box is the exact
// range of its patch, an arc drawn in and widened, from two square roots; its
// soft patch and a deep flash's bloom are weighed once for each block of two
// by two LEDs into a half-size map, a sharp flash LED by LED into the full
// one. Both maps are 16-bit and come from one PFMem block in setup() (20 KB).
// A LED on the disc then takes one dot product with the star for the day and
// the haze, reads its block and the three nearest for the soft light, and a
// table for the flashes' colour. No libm call runs after setup(), nothing is
// allocated after it, and the static tables and state come to about 30 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HeatLightning {
const char* NAME = "Heat Lightning";
const char* const KNOB_LABELS[4] = {"Depth", "Phase", "Shear", "Storms"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

float depthK = 0.0f, phaseK = 2.0f, shearK = 0.0f, stormsK = 0.06f;  // where the Lab opens them

static const int W = 64;
static const int H = 128;
static const int HW = W >> 1;
static const int HH = H >> 1;
static const int CX = 512;
static const int CY = 1024;
static const int R16 = 464;
static const int NS = 40;
static const int NF = 40;
static const int NSP = 6;
static const int LON = 16777216;
static const int DEG = 728;
static const int NZCAP = 2700;
static const int RGCAP = 640;
static const int RING = 3 * 16;

static int16_t SIN[1024];
static int16_t NXT[W];
static int16_t NYT[H];
static int8_t X0[H];
static int8_t X1[H];
static int16_t NB[H + 1];
static int16_t NZ[NZCAP];
static int ndisc = 0;
static int nring = 0;
static uint8_t RGX[RGCAP];
static uint8_t RGY[RGCAP];
static int16_t RGU[RGCAP];
static int16_t RGV[RGCAP];
static uint8_t RGD[RGCAP];
static int16_t KER[258];
static int16_t EXP2[257];
static int16_t ENV[257];
static uint8_t TEX[4096];
static uint8_t TONE[1024 * 3];
static int16_t DAY[257];
static int16_t HAZ[257];
static int16_t LIMB[129];
static int16_t ABOVE[25];
static int16_t GK[257];
static int16_t BAND[257];
static bool tabled = false;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
static int tri(int n) {
  const int a = (int)(rnd() % (uint32_t)(n + 1));
  const int b = (int)(rnd() % (uint32_t)(n + 1));
  return a + b - n;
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

static uint32_t th = 0x9e3779b9u;
static int hv() {
  th ^= th << 13;
  th ^= th >> 17;
  th ^= th << 5;
  return (int)(th & 255u);
}
static int G8[64];
static int G4[256];
static int smp(const int* g, int n, int c, int x, int y) {
  const int gx = x / c;
  const int gy = y / c;
  const int fx = ((x % c) * 256) / c;
  const int fy = ((y % c) * 256) / c;
  const int a = g[(gy % n) * n + (gx % n)];
  const int b = g[(gy % n) * n + ((gx + 1) % n)];
  const int cc = g[((gy + 1) % n) * n + (gx % n)];
  const int d = g[((gy + 1) % n) * n + ((gx + 1) % n)];
  const int top = a * 256 + (b - a) * fx;
  const int bot = cc * 256 + (d - cc) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}

static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int x = 0; x < W; x++) NXT[x] = (int16_t)(((x * 16 + 8 - CX) * 4096) / R16);
  for (int y = 0; y < H; y++) NYT[y] = (int16_t)(((CY - y * 16 - 8) * 4096) / R16);
  ndisc = 0;
  for (int y = 0; y < H; y++) {
    int a = W;
    int b = -1;
    NB[y] = (int16_t)ndisc;
    for (int x = 0; x < W; x++) {
      if (NXT[x] * NXT[x] + NYT[y] * NYT[y] < 16777216) {
        if (x < a) a = x;
        b = x;
        ndisc++;
      }
    }
    X0[y] = (int8_t)(a > 127 ? 127 : a);
    X1[y] = (int8_t)b;
  }
  NB[H] = (int16_t)ndisc;
  for (int y = 0; y < H; y++)
    for (int x = X0[y]; x <= X1[y]; x++) {
      const int n = NB[y] + x - X0[y];
      if (n < NZCAP) NZ[n] = (int16_t)isqrt(16777216 - NXT[x] * NXT[x] - NYT[y] * NYT[y]);
    }
  nring = 0;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int dx = x * 16 + 8 - CX;
      const int dy = CY - y * 16 - 8;
      const int r = isqrt(dx * dx + dy * dy);
      if (r < R16 || r >= R16 + RING) continue;
      if (x >= X0[y] && x <= X1[y]) continue;
      if (nring >= RGCAP) continue;
      RGX[nring] = (uint8_t)x;
      RGY[nring] = (uint8_t)y;
      RGU[nring] = (int16_t)((dx * 4096) / r);
      RGV[nring] = (int16_t)((dy * 4096) / r);
      RGD[nring] = (uint8_t)(r - R16);
      nring++;
    }
  }
  for (int i = 0; i <= 256; i++) {
    const int u = i * 16 + 8;
    const int b = 256 + u;
    const int sq = isqrt(b * 256);
    const int k = 16777216 / ((b * sq) >> 4);
    const int e = i < 144 ? ((144 - i) * 16) / 9 : 0;
    KER[i] = (int16_t)((k * ((e * e) >> 8)) >> 8);
  }
  KER[257] = 0;
  {
    int e = 1024 << 8;
    const int st = 66250;
    for (int i = 0; i <= 256; i++) {
      EXP2[i] = (int16_t)(e >> 8);
      e = (int)(((int64_t)e * st) / 65536);
    }
  }
  {
    int fa = 3300 << 8;
    int ta = 796 << 8;
    for (int i = 0; i <= 256; i++) {
      int v = (fa + ta) >> 8;
      if (i < 6) v = (v * (i + 1)) / 6;
      const int e = 256 - i;
      ENV[i] = (int16_t)((v * (e > 32 ? 32 : e)) >> 5);
      fa = (int)(((int64_t)fa * 61201) / 65536);
      ta = (int)(((int64_t)ta * 65102) / 65536);
    }
  }
  {
    th = 0x9e3779b9u;
    for (int i = 0; i < 64; i++) G8[i] = hv();
    for (int i = 0; i < 256; i++) G4[i] = hv();
    for (int y = 0; y < 64; y++)
      for (int x = 0; x < 64; x++) {
        const int v = (smp(G8, 8, 8, x, y) * 3 + smp(G4, 16, 4, x, y) * 2) / 5;
        int q = 120 + ((v * 136) >> 8);
        if (q > 255) q = 255;
        TEX[y * 64 + x] = (uint8_t)q;
      }
  }
  {
    static const int A[8][4] = {
        {0, 0, 0, 0},
        {12, 8, 4, 30},
        {40, 26, 22, 90},
        {90, 62, 66, 172},
        {160, 128, 142, 240},
        {280, 238, 246, 255},
        {440, 255, 255, 255},
        {1023, 255, 255, 255},
    };
    for (int i = 0; i < 1024; i++) {
      int s = 0;
      while (s < 8 - 2 && i > A[s + 1][0]) s++;
      const int* a = A[s];
      const int* b = A[s + 1];
      const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
      for (int c = 0; c < 3; c++) TONE[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8));
    }
  }
  for (int i = 0; i <= 256; i++) {
    const int c = i * 32 - 4096;
    int u = ((c + 300) * 4096) / 1500;
    if (u < 0) u = 0;
    if (u > 4096) u = 4096;
    const int sm = (((u * u) >> 12) * (12288 - 2 * u)) >> 12;
    const int lam = c > 0 ? isqrt(c * 4096) : 0;
    DAY[i] = (int16_t)((sm * (900 + ((3196 * lam) >> 12))) >> 12);
  }
  for (int i = 0; i <= 256; i++) {
    const int c = i * 32 - 4096;
    int u = ((c + 1400) * 4096) / 2600;
    if (u < 0) u = 0;
    if (u > 4096) u = 4096;
    HAZ[i] = (int16_t)((((u * u) >> 12) * (12288 - 2 * u)) >> 12);
  }
  for (int i = 0; i <= 128; i++) {
    const int t = 128 - i;
    LIMB[i] = (int16_t)((t * t * t) >> 9);
  }
  for (int i = 0; i <= 24; i++) {
    int v = 4096;
    for (int k = 0; k < i; k++) v = (v * 3360) >> 12;
    ABOVE[i] = (int16_t)(i >= 24 ? 0 : v);
  }
  {
    int e = 4096 << 8;
    for (int i = 0; i <= 256; i++) {
      GK[i] = (int16_t)(i >= 256 ? 0 : e >> 8);
      e = (int)(((int64_t)e * 64520) / 65536);
    }
  }
  for (int i = 0; i <= 256; i++) {
    const int sl = i * 32 - 4096;
    const int w = s12(((sl * 3) >> 2) * 64 + 30000);
    BAND[i] = (int16_t)(214 + ((42 * w) >> 12));
  }
  tabled = true;
}

// the state, as the JavaScript's
static bool built = false;
static bool first = true;
static uint32_t tr = 0;
static uint32_t tms = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int32_t sOn[NS], sLat[NS], sLon[NS], sW[NS], sA[NS], sB[NS], sT0[NS], sLife[NS], sPow[NS], sNext[NS], sTex[NS],
    sHead[NS], sKid[NS];
static int32_t fOn[NF], fLat[NF], fLon[NF], fW[NF], fT0[NF], fN[NF], fO1[NF], fO2[NF], fA1[NF], fA2[NF], fE[NF], fD[NF],
    fTs[NF], fTex[NF], fChain[NF], fStorm[NF];
static int32_t pOn[NSP], pT0[NSP], pX[NSP], pY[NSP], pU[NSP], pV[NSP], pH[NSP], pA[NSP];
static int32_t nextStorm = 0, nextHead = 0, beltN = 0, beltS = 0;
static int32_t WP[5];
static int mx = 0, my = 0, mz = 0, msh = 4096;
static int betaA = 0, cb = 4096, sb = 0, sx = 0, sy = 0, sz = 0;
static int dep = 640, elong = 4096, chain = 0, want = 10, rate = 256, glo = 520;
static int wq = 4096, hr = 4096, hg = 4096, hb = 4096, gsh = 4096;
static uint16_t* ACC = nullptr;
static int V3[3];
static int B2[2];
static uint16_t* GB = nullptr;

static inline int32_t since(uint32_t t, int32_t then) { return (int32_t)(t - (uint32_t)then); }

void setup() {
  buildTables();
  first = true;
  tr = 0;
  for (int i = 0; i < NS; i++) sOn[i] = 0;
  for (int i = 0; i < NF; i++) fOn[i] = 0;
  for (int i = 0; i < NSP; i++) pOn[i] = 0;
  cb = 4096;
  sb = 0;
  dep = 640;
  elong = 4096;
  chain = 0;
  want = 10;
  rate = 256;
  glo = 520;
  msh = 4096;
  if (!ACC) ACC = (uint16_t*)PFMem::alloc((W * H + HW * HH) * sizeof(uint16_t));
  GB = ACC ? ACC + W * H : nullptr;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 40000u + (rnd() & 8191u);
  for (int i = 0; i < 5; i++) WP[i] = (int32_t)(rnd() & 262143u);
  beltN = 20 * DEG + (int32_t)(rnd() % (uint32_t)(8 * DEG));
  beltS = -12 * DEG - (int32_t)(rnd() % (uint32_t)(7 * DEG));
  built = ACC != nullptr;
}

static int wander(uint32_t t, uint32_t p) { return (int)(((t % p) * 8192u) / p) << 5; }

static void frame(uint32_t t) {
  const int w0 = (WP[0] + wander(t, 131000u)) & 262143;
  const int w1 = (WP[1] + wander(t, 53000u)) & 262143;
  const int beta = 24 * DEG + ((6 * DEG * s12(w0)) >> 12) + ((3 * DEG * s12(w1)) >> 12);
  betaA = beta;
  cb = c12(beta);
  sb = s12(beta);
  const int w2 = (WP[2] + wander(t, 97000u)) & 262143;
  const int w3 = (WP[3] + wander(t, 89000u)) & 262143;
  const int k2 = k2s;
  const int ph = 178 * DEG - ((k2 * 10 * DEG) >> 10) - ((((k2 * k2) >> 10) * 5 * DEG) >> 11) + ((3 * DEG * s12(w2)) >> 12);
  const int el = 18 * DEG + ((6 * DEG * s12(w3)) >> 12);
  const int sp = s12(ph);
  sx = -((sp * c12(el)) >> 12);
  sy = (sp * s12(el)) >> 12;
  sz = c12(ph);
  const int psi = (WP[4] + wander(t, 370000u)) & 262143;
  const int cp = c12(psi);
  const int spi = s12(psi);
  mx = (736 * ((1229 * cp) >> 12)) >> 12;
  my = (736 * spi) >> 12;
  mz = (736 * ((3907 * cp) >> 12)) >> 12;
  const int al = (mx * sx + my * sy + mz * sz) >> 12;
  msh = 4096;
  if (al < 0) {
    const int pp = isqrt(mx * mx + my * my + mz * mz - al * al);
    int q = ((pp - R16 + 40) * 4096) / 96;
    if (q < 0) q = 0;
    if (q < 4096) msh = q;
  }
  int di = 128 + ((k1s * 77) >> 12);
  if (di < 0) di = 0;
  if (di > 256) di = 256;
  dep = (40 * EXP2[di]) >> 12;
  const int ei = ((k3s + 4096) * 192) >> 13;
  elong = EXP2[64 + ei] << 1;
  chain = ((k3s + 4096) * 205) >> 13;
  want = k4s < 0 ? 14 + ((k4s * 11) >> 12) : 14 + ((k4s * 6) >> 12);
  const int ri = 128 + ((k4s * 64) >> 12);
  rate = (256 * EXP2[ri]) >> 12;
  glo = (930 * EXP2[128 + ((k4s * 48) >> 12)]) >> 12;
  wq = 2867 + (((k3s + 4096) * 1229) >> 13);
  int dk = (k1s + 4096) >> 1;
  if (dk < 0) dk = 0;
  if (dk > 4096) dk = 4096;
  hr = 6963 - ((dk * 4710) >> 12);
  hg = 3690 + ((dk * 200) >> 12);
  hb = 2867 + ((dk * 2048) >> 12);
  gsh = ((2458 + ((dk * 1638) >> 12)) * wq) >> 12;
}

static int freeStorm() {
  for (int i = 0; i < NS; i++)
    if (!sOn[i]) return i;
  return -1;
}

static int spawnStorm(uint32_t t, int age, int head, bool given, int lat0, int lon0) {
  const int i = freeStorm();
  if (i < 0) return -1;
  int lat;
  int lon;
  if (given) {
    lat = lat0;
    lon = lon0;
  } else {
    const uint32_t p = rnd() % 100u;
    if (p < 38u) lat = beltN + tri(5 * DEG);
    else if (p < 68u) lat = beltS + tri(5 * DEG);
    else lat = tri(50 * DEG);
    lon = ((int)(rnd() % 5592405u) - 3262236) & (LON - 1);
  }
  sOn[i] = 1;
  sLat[i] = lat;
  sLon[i] = lon;
  const int al = lat < 0 ? -lat : lat;
  const int jet = al > 30 * DEG ? -(((al - 30 * DEG) * 12) / (30 * DEG)) : ((30 * DEG - al) * 10) / (30 * DEG);
  sW[i] = 84 + jet + tri(6);
  sA[i] = 4 * DEG + (int)(rnd() % (uint32_t)(4 * DEG));
  sB[i] = sA[i];
  sT0[i] = (int32_t)(t - (uint32_t)age);
  sLife[i] = 40000 + (int)(rnd() % 90000u);
  sPow[i] = 160 + (int)(rnd() % 160u);
  sNext[i] = (int32_t)(t + (rnd() % 1500u));
  sTex[i] = (int)(rnd() & 4095u);
  sHead[i] = head;
  sKid[i] = (int32_t)(t + 3000u + (rnd() % 4000u));
  if (head) {
    sA[i] = 6 * DEG;
    sLife[i] = 80000 + (int)(rnd() % 60000u);
    sPow[i] = 520;
    sW[i] += 14;
  }
  return i;
}

static int stormLevel(int i, uint32_t t) {
  const int age = since(t, sT0[i]);
  const int life = sLife[i];
  if (age < 0 || age >= life) return 0;
  int g = 256;
  if (age < 10000) g = (age * 256) / 10000;
  if (life - age < 15000) g = ((life - age) * 256) / 15000;
  const int base = (g * sPow[i]) >> 8;
  // and it comes in surges, on two beats of its own
  const int h = sTex[i];
  const int v = ((s12((int)(((t * (uint32_t)(576 + (h & 511))) & 16777215u) >> 6) + h * 61) * 3) >> 2) +
                (s12((int)(((t * (uint32_t)(320 + ((h >> 3) & 255))) & 16777215u) >> 6) + h * 17) >> 1);
  int a = v + 2800;
  if (a < 0) a = 0;
  if (a > 4096) a = 4096;
  return (base * (1400 + ((a * 693) >> 10))) >> 12;
}

static int freeFlash() {
  for (int i = 0; i < NF; i++)
    if (!fOn[i]) return i;
  return -1;
}

static void view(int lat, int lon) {
  const int ct = c12(lat);
  const int sn = s12(lat);
  const int a8 = lon >> 6;
  const int cl = c12(a8);
  const int sl = s12(a8);
  const int t1 = (ct * cl) >> 12;
  V3[0] = (ct * sl) >> 12;
  V3[1] = (sn * cb - t1 * sb) >> 12;
  V3[2] = (sn * sb + t1 * cb) >> 12;
}

static void trySprite(uint32_t t, int lat, int lon, int e) {
  view(lat, lon);
  const int z = V3[2];
  if (z > 1600 || z < -1100) return;
  int k = -1;
  for (int i = 0; i < NSP; i++)
    if (!pOn[i]) k = i;
  if (k < 0) return;
  const int x = V3[0];
  const int y = V3[1];
  const int r = isqrt(x * x + y * y);
  if (r < 64) return;
  const int u = (x * 4096) / r;
  const int v = (y * 4096) / r;
  pOn[k] = 1;
  pT0[k] = (int32_t)(t + 8u + (rnd() % 30u));
  pU[k] = u;
  pV[k] = v;
  pX[k] = CX + ((u * R16) >> 12);
  pY[k] = CY - ((v * R16) >> 12);
  pH[k] = 80 + (int)(rnd() % 64u) + (e > 12000 ? 32 : 0);
  pA[k] = e > 12000 ? 4096 : 2600 + (int)(rnd() % 1200u);
}

static int spawnFlash(uint32_t t, int i, int lat, int lon, int big) {
  const int f = freeFlash();
  if (f < 0) return -1;
  fOn[f] = 1;
  fLat[f] = lat;
  fLon[f] = lon;
  fW[f] = sW[i];
  fT0[f] = (int32_t)t;
  const uint32_t n = rnd() % 10u;
  fN[f] = n < 4u ? 1 : n < 8u ? 2 : 3;
  fO1[f] = 40 + (int)(rnd() % 120u);
  fO2[f] = fO1[f] + 40 + (int)(rnd() % 120u);
  fA1[f] = 100 + (int)(rnd() % 156u);
  fA2[f] = 80 + (int)(rnd() % 140u);
  int e = (2048 * EXP2[rnd() % 192u]) >> 12;
  if (big || rnd() % 50u == 0u) e = e * 5;
  fE[f] = e;
  fD[f] = (dep * (205 + (int)(rnd() % 103u))) >> 8;
  if (fD[f] < 10) fD[f] = 10;
  int ts = 6476 / isqrt(fD[f] * 16);
  if (ts > 512) ts = 512;
  fTs[f] = ts;
  fTex[f] = sTex[i];
  fStorm[f] = i;
  fChain[f] = 0;
  if ((int)(rnd() & 255u) < chain) fChain[f] = 50 + (int)(rnd() % 110u);
  if (e > 4600) trySprite(t, lat, lon, e);
  return f;
}

static void advance(uint32_t t, int ms) {
  int n = 0;
  for (int i = 0; i < NS; i++) {
    if (!sOn[i]) continue;
    sLon[i] = (sLon[i] + sW[i] * ms) & (LON - 1);
    const int age = since(t, sT0[i]);
    if (age >= sLife[i]) {
      sOn[i] = 0;
      continue;
    }
    // past the right limb it has set
    view(sLat[i], sLon[i]);
    if (V3[2] < -700 && V3[0] > 0) {
      sOn[i] = 0;
      continue;
    }
    if (V3[2] > 1000) n++;
    sB[i] = sHead[i] ? sA[i] : (sA[i] * elong) >> 12;
    const int lv = stormLevel(i, t);
    if (lv <= 0) continue;
    while (since(t, sNext[i]) >= 0) {
      const int dl = tri(sA[i]);
      const int dn = tri(sB[i]) << 6;
      spawnFlash((uint32_t)sNext[i], i, sLat[i] + dl, (sLon[i] + dn) & (LON - 1), 0);
      const int mean = (700 * 65536) / (lv * rate + 256);
      sNext[i] = (int32_t)((uint32_t)sNext[i] + 60u + (uint32_t)((mean * (20 + (int)(rnd() % 236u))) >> 8));
    }
    if (sHead[i] && since(t, sKid[i]) >= 0) {
      const int kl = sLat[i] + tri(2 * DEG);
      const int k = spawnStorm(t, 9000, 0, true, kl, (sLon[i] - ((2 * DEG) << 6)) & (LON - 1));
      if (k >= 0) sW[k] = sW[i] - 22 - (int)(rnd() % 10u);
      sKid[i] = (int32_t)(t + 4000u + (rnd() % 5000u));
    }
  }
  for (int f = 0; f < NF; f++) {
    if (!fOn[f]) continue;
    fLon[f] = (fLon[f] + fW[f] * ms) & (LON - 1);
    const int el = since(t, fT0[f]);
    if (fChain[f] && el >= fChain[f]) {
      const int i = fStorm[f];
      fChain[f] = 0;
      if (sOn[i]) {
        const int step = (sA[i] * (3 + (int)(rnd() % 4u))) >> 2;
        const int sgn = (rnd() & 1u) ? step : -step;
        const int lon = (fLon[f] + (sgn << 6)) & (LON - 1);
        const int gl = fLat[f] + tri(DEG);
        const int g = spawnFlash(t, i, gl, lon, 0);
        if (g >= 0) fE[g] = (fE[f] * 3) >> 2;
      }
    }
    const int last = fN[f] == 1 ? 0 : fN[f] == 2 ? fO1[f] : fO2[f];
    if ((((el - last) * fTs[f]) >> 10) >= 256) fOn[f] = 0;
  }
  for (int k = 0; k < NSP; k++)
    if (pOn[k] && since(t, pT0[k]) > 400) pOn[k] = 0;
  if (since(t, nextStorm) >= 0) {
    if (n < want) {
      const uint32_t rise = rnd() & 1u;
      const int k = spawnStorm(t, 0, 0, false, 0, 0);
      if (k >= 0 && rise) {
        sLon[k] = (LON - 4194304 - (int)(rnd() % 466034u)) & (LON - 1);
        sT0[k] = (int32_t)(t - 10000u - (rnd() % 20000u));
      }
    }
    nextStorm = (int32_t)(t + 300u + (rnd() % 900u));
  }
  if (since(t, nextHead) >= 0) {
    const int pick = (rnd() & 1u) ? beltN : beltS;
    const int lat = pick + tri(3 * DEG);
    const int lon = (LON - (LON >> 2) + (int)(rnd() % (uint32_t)(LON >> 3))) & (LON - 1);
    spawnStorm(t, 0, 1, true, lat, lon);
    const int gap = 120000 - ((k4s + 4096) * 10) + (int)(rnd() % 120000u);
    nextHead = (int32_t)(t + (uint32_t)gap);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &phaseK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shearK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &stormsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(depthK * 4096.0f);
  const int t2 = PFMath::ifloor(phaseK * 1024.0f);
  const int t3 = PFMath::ifloor(shearK * 4096.0f);
  const int t4 = PFMath::ifloor(stormsK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    WP[4] = (50000 + (int)(rnd() % 16000u) - wander(t, 370000u)) & 262143;
    frame(t);
    for (int i = 0; i < want; i++) {
      const int k = spawnStorm(t - 30000u, 0, 0, false, 0, 0);
      if (k >= 0) sT0[k] = (int32_t)(t - 30000u - (rnd() % (uint32_t)(sLife[k] - 20000)));
    }
    nextStorm = (int32_t)(t - 30000u);
    nextHead = (int32_t)(t + 20000u + (rnd() % 60000u));
    for (int i = 0; i < 300; i++) advance(t - 30000u + (uint32_t)(i * 100), 100);
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    frame(t);
    advance(t, ms);
  }
}

static int glow(int f, uint32_t t) {
  const int el = since(t, fT0[f]);
  const int ts = fTs[f];
  int i = (el * ts) >> 10;
  int g = i >= 0 && i <= 256 ? ENV[i] : 0;
  if (fN[f] > 1) {
    i = ((el - fO1[f]) * ts) >> 10;
    if (i >= 0 && i <= 256) g += (ENV[i] * fA1[f]) >> 8;
  }
  if (fN[f] > 2) {
    i = ((el - fO2[f]) * ts) >> 10;
    if (i >= 0 && i <= 256) g += (ENV[i] * fA2[f]) >> 8;
  }
  return g;
}

static inline void addSoft(int p, int v) {
  const int a = GB[p] + v;
  GB[p] = (uint16_t)(a > 65535 ? 65535 : a);
}

static void arcRange(int a, int b, int cm, int sm, int cf, int pad) {
  const int r = isqrt(a * a + b * b);
  const int e1 = (a * cm + b * sm) >> 12;
  const int e2 = (a * cm - b * sm) >> 12;
  int hi = a * 4096 >= r * cm ? r : (e1 > e2 ? e1 : e2);
  int lo = -a * 4096 >= r * cm ? -r : (e1 < e2 ? e1 : e2);
  const int hs = (hi * cf) >> 12;
  const int ls = (lo * cf) >> 12;
  if (hs > hi) hi = hs;
  if (ls < lo) lo = ls;
  B2[0] = lo - pad;
  B2[1] = hi + pad;
}

static inline void addLight(int p, int v) {
  const int a = ACC[p] + v;
  ACC[p] = (uint16_t)(a > 65535 ? 65535 : a);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  const int y0 = (CY - R16) >> 4;
  const int y1 = (CY + R16) >> 4;
  memset(ACC + y0 * W, 0, (size_t)(y1 + 1 - y0) * W * sizeof(uint16_t));
  memset(GB, 0, (size_t)HW * HH * sizeof(uint16_t));
  // each storm's own flicker, as a soft patch the shape of the storm
  for (int i = 0; i < NS; i++) {
    if (!sOn[i]) continue;
    const int lv = stormLevel(i, t);
    if (lv <= 0) continue;
    const int lat = sLat[i];
    const int a8 = sLon[i] >> 6;
    const int ct = c12(lat);
    const int sn = s12(lat);
    const int cl = c12(a8);
    const int sl = s12(a8);
    const int t1 = (ct * cl) >> 12;
    const int vx = (ct * sl) >> 12;
    const int vy = (sn * cb - t1 * sb) >> 12;
    const int vz = (sn * sb + t1 * cb) >> 12;
    if (vz < -700) continue;
    const int ex = cl;
    const int ey = (sl * sb) >> 12;
    const int ez = -((sl * cb) >> 12);
    const int scl = (sn * cl) >> 12;
    const int qx = -((sn * sl) >> 12);
    const int qy = (ct * cb + scl * sb) >> 12;
    const int qz = (ct * sb - scl * cb) >> 12;
    const int wd = 4096 + dep * 44;
    const int aq = (((((sA[i] * 201) >> 11) * wd) >> 12) * wq) >> 12;
    int bq = (((sB[i] * 201) >> 11) * wd) >> 12;
    if (bq > 2900) bq = 2900;
    const int ia = 16777216 / aq;
    const int ib = 16777216 / bq;
    // the box: the arc from -th to th, drawn in by cos(phi), widened along q
    const int a2q = aq * 2 > 4096 ? 4096 : aq * 2;
    const int cf = isqrt(16777216 - a2q * a2q);
    int sm = cf > 0 ? (bq * 8192) / cf : 4096;
    if (sm > 4096) sm = 4096;
    const int cm = isqrt(16777216 - sm * sm);
    arcRange(vx, ex, cm, sm, cf, (a2q * (qx < 0 ? -qx : qx)) >> 12);
    const int bxa = ((CX + ((B2[0] * R16) >> 12)) >> 4) - 1;
    const int bxb = ((CX + ((B2[1] * R16) >> 12)) >> 4) + 1;
    arcRange(vy, ey, cm, sm, cf, (a2q * (qy < 0 ? -qy : qy)) >> 12);
    int ya = ((CY - ((B2[1] * R16) >> 12)) >> 4) - 1;
    int yb = ((CY - ((B2[0] * R16) >> 12)) >> 4) + 1;
    const int px = (CX + ((vx * R16) >> 12)) >> 4;
    const int py = (CY - ((vy * R16) >> 12)) >> 4;
    const int h = sTex[i];
    const int fk = 3072 + ((s12((int)(((t * (uint32_t)(48000 + ((h * 37) & 8191))) & 16777215u) >> 6) + h * 64) +
                            s12((int)(((t * (uint32_t)(28000 + ((h * 53) & 4095))) & 16777215u) >> 6) + h * 16)) >>
                           3);
    const int amp = (((((lv * glo) >> 8) * fk) >> 12) * gsh) >> 12;
    if (amp < 8) continue;
    const int tx = (sTex[i] & 63) - px;
    const int ty = (sTex[i] >> 6) - py;
    if (ya < y0) ya = y0;
    if (yb > y1) yb = y1;
    // into the half-size map: one weight for each block of two by two, on the wider of its two rows
    for (int by = ya >> 1; by <= yb >> 1; by++) {
      const int r0 = by * 2;
      const int yc = X1[r0 + 1] - X0[r0 + 1] > X1[r0] - X0[r0] ? r0 + 1 : r0;
      int xa = bxa;
      int xb = bxb;
      if (xa < X0[yc]) xa = X0[yc];
      if (xb > X1[yc]) xb = X1[yc];
      if (xa > xb) continue;
      const int ny = NYT[yc];
      const int ry = ny * vy;
      const int rey = ny * ey;
      const int rqy = ny * qy;
      const int nb = NB[yc] - X0[yc];
      const int trow = ((r0 + ty) & 63) << 6;
      for (int bx = xa >> 1; bx <= xb >> 1; bx++) {
        const int x = bx * 2 < xa ? xa : bx * 2;
        const int nx = NXT[x];
        const int nz = NZ[nb + x];
        const int dn = (nx * qx + rqy + nz * qz) >> 12;
        if (dn > a2q || dn < -a2q) continue;
        const int de = (nx * ex + rey + nz * ez) >> 12;
        const int fv = (nx * vx + ry + nz * vz) >> 12;
        if (fv < 0) continue;
        const int u = (de * ib) >> 12;
        const int w = (dn * ia) >> 12;
        if (u > 8191 || u < -8191 || w > 8191 || w < -8191) continue;
        const int q = (u * u + w * w) >> 16;
        if (q >= 1024) continue;
        int k = (amp * GK[q >> 2]) >> 12;
        if (fv < 1024) k = (k * fv) >> 10;
        addSoft(by * HW + bx, (k * (TEX[trow + ((bx * 2 + tx) & 63)] - 120)) >> 7);
      }
    }
  }
  // each flash into the light map
  for (int f = 0; f < NF; f++) {
    if (!fOn[f]) continue;
    const int g = glow(f, t);
    if (g < 40) continue;
    view(fLat[f], fLon[f]);
    const int vx = V3[0];
    const int vy = V3[1];
    const int vz = V3[2];
    if (vz < -800) continue;
    const int d = fD[f];
    const int F = 110231552 / (d * d);
    const int cmax = 9437184 / F;
    int pk = (((fE[f] * 1600) / (d * d)) * 9) >> 3;
    if (pk > 6000) pk = 6000;
    const int amp = (pk * g) >> 12;
    if (amp < 4) continue;
    int reach = ((d * 3) >> 4) + 1;
    if (reach > 16) reach = 16;
    const int px = (CX + ((vx * R16) >> 12)) >> 4;
    const int py = (CY - ((vy * R16) >> 12)) >> 4;
    int ya = py - reach;
    int yb = py + reach;
    if (ya < y0) ya = y0;
    if (yb > y1) yb = y1;
    const int tex = fTex[f];
    const int tx = (tex & 63) - px;
    const int ty = (tex >> 6) - py;
    if (reach >= 6) {
      // a deep flash is soft: into the half-size map
      for (int by = ya >> 1; by <= yb >> 1; by++) {
        const int r0 = by * 2;
        const int yc = X1[r0 + 1] - X0[r0 + 1] > X1[r0] - X0[r0] ? r0 + 1 : r0;
        int xa = px - reach;
        int xb = px + reach;
        if (xa < X0[yc]) xa = X0[yc];
        if (xb > X1[yc]) xb = X1[yc];
        if (xa > xb) continue;
        const int ry = NYT[yc] * vy;
        const int nb = NB[yc] - X0[yc];
        const int trow = ((r0 + ty) & 63) << 6;
        for (int bx = xa >> 1; bx <= xb >> 1; bx++) {
          const int x = bx * 2 < xa ? xa : bx * 2;
          const int dot = (NXT[x] * vx + ry + NZ[nb + x] * vz) >> 12;
          int c2 = 4096 - dot;
          if (c2 < 0) c2 = 0;
          if (c2 > cmax) continue;
          const int u = (c2 * F) >> 12;
          const int k = (amp * KER[u >> 4]) >> 12;
          addSoft(by * HW + bx, (k * TEX[trow + ((bx * 2 + tx) & 63)]) >> 8);
        }
      }
      continue;
    }
    for (int y = ya; y <= yb; y++) {
      int xa = px - reach;
      int xb = px + reach;
      if (xa < X0[y]) xa = X0[y];
      if (xb > X1[y]) xb = X1[y];
      if (xa > xb) continue;
      const int ry = NYT[y] * vy;
      const int nb = NB[y] - X0[y];
      const int trow = ((y + ty) & 63) << 6;
      for (int x = xa; x <= xb; x++) {
        const int dot = (NXT[x] * vx + ry + NZ[nb + x] * vz) >> 12;
        int c2 = 4096 - dot;
        if (c2 < 0) c2 = 0;
        if (c2 > cmax) continue;
        const int u = (c2 * F) >> 12;
        const int k = (amp * KER[u >> 4]) >> 12;
        addLight(y * W + x, (k * TEX[trow + ((x + tx) & 63)]) >> 8);
      }
    }
  }
  // the ball: the day, the haze lit through from behind, and the flashes
  int fw = -sz;
  if (fw < 0) fw = 0;
  fw = 600 + ((fw * fw) >> 12) * 3;
  for (int y = y0; y <= y1; y++) {
    const int xa = X0[y];
    const int xb = X1[y];
    if (xa > xb) continue;
    const int ny = NYT[y];
    const int ly = ny * sy;
    const int py = ny * cb;
    const int nb = NB[y] - xa;
    for (int x = xa; x <= xb; x++) {
      const int nz = NZ[nb + x];
      const int nx = NXT[x];
      const int l = (nx * sx + ly + nz * sz) >> 12;
      int li = (l + 4096) >> 5;
      if (li < 0) li = 0;
      if (li > 256) li = 256;
      int r = 0;
      int gg = 0;
      int b = 0;
      const int dy = DAY[li];
      if (dy > 0) {
        const int sl = (py + nz * sb) >> 12;
        const int lv = (dy * BAND[(sl + 4096) >> 5]) >> 8;
        r = (lv * 250) >> 12;
        gg = (lv * 212) >> 12;
        b = (lv * 166) >> 12;
      }
      const int hz = HAZ[li];
      if (hz > 0) {
        const int h = (((hz * LIMB[nz >> 5]) >> 12) * fw) >> 12;
        r += (h * 250) >> 12;
        gg += (h * 140) >> 12;
        b += (h * 140) >> 12;
      }
      const int bx = x >> 1;
      const int by = y >> 1;
      const int bx2 = (x & 1) ? (bx < HW - 1 ? bx + 1 : bx) : (bx > 0 ? bx - 1 : bx);
      const int g0 = by * HW;
      const int g2 = ((y & 1) ? by + 1 : by - 1) * HW;
      int a = (ACC[y * W + x] + ((9 * GB[g0 + bx] + 3 * (GB[g0 + bx2] + GB[g2 + bx]) + GB[g2 + bx2]) >> 4)) >> 2;
      if (dy > 0) a = (a * (dy >= 2048 ? 0 : 2048 - dy)) >> 11;
      if (a > 0) {
        const int q = (a > 1023 ? 1023 : a) * 3;
        r += (TONE[q] * hr) >> 12;
        gg += (TONE[q + 1] * hg) >> 12;
        b += (TONE[q + 2] * hb) >> 12;
      }
      if (r > 0 || gg > 0 || b > 0) PFCanvas::setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
    }
  }
  // the haze over the limb
  for (int i = 0; i < nring; i++) {
    const int u = RGU[i];
    const int v = RGV[i];
    const int l = (u * sx + v * sy) >> 12;
    int li = (l + 4096) >> 5;
    if (li < 0) li = 0;
    if (li > 256) li = 256;
    const int hz = HAZ[li];
    if (hz <= 0) continue;
    const int h = (((hz * ABOVE[RGD[i] >> 1]) >> 12) * fw) >> 13;
    if (h < 40) continue;
    const int r = (h * 250) >> 12;
    const int gg = (h * 140) >> 12;
    const int b = (h * 140) >> 12;
    PFCanvas::setPixel(RGX[i], RGY[i], r > 255 ? 255 : r, gg, b);
  }
  // the moon
  {
    const int RM = 76;
    const int mcx = CX + mx;
    const int mcy = CY - my;
    const int sh = msh;
    const int ps = glo * 3 > 4096 ? 4096 : glo * 3;
    for (int y = (mcy - RM) >> 4; y <= (mcy + RM) >> 4; y++) {
      if (y < 0 || y >= H) continue;
      for (int x = (mcx - RM) >> 4; x <= (mcx + RM) >> 4; x++) {
        if (x < 0 || x >= W) continue;
        const int dx = x * 16 + 8 - mcx;
        const int dy = mcy - y * 16 - 8;
        const int r2 = dx * dx + dy * dy;
        if (r2 >= RM * RM) continue;
        if (mz < 0 && x >= X0[y] && x <= X1[y]) continue;
        const int mnx = (dx * 4096) / RM;
        const int mny = (dy * 4096) / RM;
        const int mnz = isqrt(16777216 - mnx * mnx - mny * mny);
        const int l = (mnx * sx + mny * sy + mnz * sz) >> 12;
        int li = (l + 4096) >> 5;
        if (li < 0) li = 0;
        if (li > 256) li = 256;
        const int lv = (DAY[li] * sh) >> 12;
        const int ec = ((4096 - sh) * (1400 + (l >> 2))) >> 12;
        int r = ((lv * 250) >> 12) + ((ec * 150) >> 12);
        int g = ((lv * 226) >> 12) + ((ec * 44) >> 12);
        int b = ((lv * 196) >> 12) + ((ec * 24) >> 12);
        int lp = -((mnx * mx + mny * my + mnz * mz) / 736);
        if (lp > 0) {
          lp = (lp * ps) >> 12;
          r += (lp * 44) >> 12;
          g += (lp * 30) >> 12;
          b += (lp * 100) >> 12;
        }
        const int ed = RM * RM - r2;
        if (ed < 2400) {
          r = (r * ed) / 2400;
          g = (g * ed) / 2400;
          b = (b * ed) / 2400;
        }
        PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
    }
  }
  // sprites
  for (int k = 0; k < NSP; k++) {
    if (!pOn[k]) continue;
    const int el = since(t, pT0[k]);
    if (el < 0) continue;
    const int ei = (el * 3) >> 2;
    const int g = ei <= 256 ? ENV[ei] : 0;
    const int amp = (pA[k] * g) >> 12;
    if (amp < 60) continue;
    const int u = pU[k];
    const int v = pV[k];
    const int hh = pH[k];
    const int bx = pX[k];
    const int by = pY[k];
    const int reach = (hh >> 4) + 3;
    const int cx = (bx >> 4) + ((u * reach) >> 13);
    const int cy = (by >> 4) - ((v * reach) >> 13);
    for (int y = cy - reach; y <= cy + reach; y++) {
      if (y < 0 || y >= H) continue;
      for (int x = cx - reach; x <= cx + reach; x++) {
        if (x < 0 || x >= W) continue;
        const int dx = x * 16 + 8 - bx;
        const int dy = by - (y * 16 + 8);
        const int al = (dx * u + dy * v) >> 12;
        int ac = (dx * v - dy * u) >> 12;
        if (ac < 0) ac = -ac;
        if (al < 12 || al > hh + 24) continue;
        const int top = hh - (hh * 2) / 5;
        int wv = 0;
        int rr = 0;
        int gv = 0;
        int bv = 0;
        if (al >= top) {
          const int w = 30 - ((al - top) * 10) / hh;
          const int q = ac >= w ? 0 : 4096 - (ac * 4096) / w;
          const int e = al > hh ? 4096 - ((al - hh) * 4096) / 24 : 4096;
          wv = (q * e) >> 12;
          rr = 255;
          gv = 36;
          bv = 60;
        } else {
          const int q = ac >= 16 ? 0 : 4096 - ac * 256;
          const int e = ((al - 12) * 4096) / (top - 12 + 1);
          wv = (q * e) >> 12;
          rr = 170;
          gv = 40;
          bv = 150;
        }
        const int a = (amp * wv) >> 12;
        if (a < 200) continue;
        PFCanvas::setPixel(x, y, (rr * a) >> 12, (gv * a) >> 12, (bv * a) >> 12);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace HeatLightning
