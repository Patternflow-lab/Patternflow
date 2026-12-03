// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Snap Cascade
// Author:  patternflow-lab
// Lineage: fragmentation of bent dry spaghetti by cascading cracks (Basile Audoly and Sebastien Neukirch, 2005, year from memory); twisting it first so it breaks in two (Ronald Heisser and others, 2018, year from memory); the beam model and the drawing original, pattern round 338
// Twin:    incoming/pattern-study/patterns/snap-cascade.js (the JavaScript is the source of truth)
//
// The device's copy of Snap Cascade, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call runs anywhere: setup() builds the sine, the rod's cross
// section, the stripe, the wheat ramp, the flash and the buckled shapes with
// integer sums, and takes the 24 KB frame from PFMem once. A frame fills the
// ground a row at a time, then draws each rod a row at a time: one node
// lookup for the row's centre and width, then per LED a shading read from a
// table, a stripe read and a few multiplies to blend, with no division. A
// flying piece tests the LEDs of its box with four multiplies each. The
// burst is the heaviest part of the update: at most 12 beam substeps of 62
// nodes for a rod in its 8.3 ms step, adds and shifts only. The clocks are
// 32-bit integers that wrap by themselves, and the statics come to about
// 18 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SnapCascade {
const char* NAME = "Snap Cascade";
const char* const KNOB_LABELS[4] = {"Twist", "Rods", "Clamp", "Brittle"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int N = 32, M = 31;  // nodes of a rod, and its last node
constexpr int MAXR = 12, MAXF = 64, MAXC = 80, MAXL = 24;
constexpr int32_t STEP = 8333, WARP0 = 24, WMAX = 3072;
constexpr int32_t SLIDE_US = 1100000, CASC_US = 2400000, QUIET_US = 700000, FLASH_US = 260000, PRIME_US = 1600000;
constexpr int GRAV = 28, LAM = 51, VSC = 9, LZ = 200;
constexpr int EMPTY = 0, SLIDE = 1, LOAD = 2, CASC = 3;

// knobs, opening where the Lab opens them
float twist = 0.0f;
float rods = 2.0f;
float hold = 0.0f;
float brittle = 0.06f;

int16_t SIN[1024];                 // Q14, 1024 steps a turn
int16_t SQ[257], PHI[257];         // across a rod: surface depth and angle
int16_t SECT[256], STR[256], FL[800];
int16_t SHP[5 * N];                // V, C, S, W and an imperfection, Q12
uint8_t RR[257], RG[257], RB[257];  // wheat by the light on it
const uint8_t CRUMB[12] = {238, 210, 150, 222, 186, 110, 196, 158, 90, 246, 228, 180};
const int MODEF[4] = {0, 0, 160, 120};
// clocks: lengths, load times, light, light, band, band, row bow
const uint32_t CLK[7] = {29, 41, 37, 23, 19, 53, 61};

int n = 0, tw = 0, e = 0, bt = 135, sw = 0, rad = 512;
bool primed = false;
int32_t acc = 0;
uint32_t c[7] = {0x2545f491u, 0x1b873593u, 0x6a09e667u, 0x3c6ef372u, 0x510e527fu, 0x9b05688cu, 0x1f83d9abu};
// rods
int32_t rs[MAXR], rt[MAXR], rd[MAXR], rT[MAXR], rx[MAXR], ry[MAXR], rl[MAXR], rsg[MAXR], rmo[MAXR];
int32_t rep[MAXR], rsd[MAXR], ra[MAXR], rb[MAXR], rwp[MAXR], rwa[MAXR], rq[MAXR], rnk[MAXR], ras[MAXR];
int32_t rpx[MAXR], rpa[MAXR], rys[MAXR], rg[MAXR], rdt[MAXR], rdb[MAXR], rtw[MAXR], rsp[MAXR];
int32_t w[MAXR * N], v[MAXR * N], thr[MAXR * N];
// pieces, crumbs, flashes
int32_t fa[MAXF], fx[MAXF], fy[MAXF], fvx[MAXF], fvy[MAXF], fth[MAXF], fom[MAXF], fhl[MAXF], fq[MAXF], fdn[MAXF], fsp[MAXF];
int32_t ca[MAXC], cx[MAXC], cy[MAXC], cvx[MAXC], cvy[MAXC], cq[MAXC], csh[MAXC];
int32_t la[MAXL], lx[MAXL], ly[MAXL], lage[MAXL];
int32_t X[N + 6], D4[N], WS[N], GLW[N + 2];
int LX = 0, LY = 0;
uint8_t* FB = nullptr;

inline int cl(int x, int a, int b) { return x < a ? a : x > b ? b : x; }
inline int ab(int x) { return x < 0 ? -x : x; }

// sin(pi x), x in 1/4096 of a half turn, Q14, by Bhaskara's formula in integers
inline int sinpi(int x) {
  const int h = x & 4095;
  const int64_t p = (int64_t)h * (4096 - h);
  const int s = (int)((p * 262144) / (83886080 - 4 * p));
  return (x & 4096) ? -s : s;
}
inline int isqrt(int q) {
  int r = 0, b = 1 << 30;
  while (b > q) b >>= 2;
  for (; b != 0; b >>= 2)
    if (q >= r + b) {
      q -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
  return r;
}
// atan of 0..1 (Q12) in 1/65536 turn; the angle of (x, y) from +y
inline int atq(int r) { return 2 * r + ((2848 * ((r * (4096 - r)) >> 12)) >> 12); }
inline int iatan2(int x, int y) {
  const int ax = ab(x), ay = ab(y);
  if (ax == 0 && ay == 0) return 0;
  const int a = ax <= ay ? atq((ax << 12) / ay) : 16384 - atq((ay << 12) / ax);
  if (y >= 0) return x >= 0 ? a : (65536 - a) & 65535;
  return x >= 0 ? 32768 - a : 32768 + a;
}
inline uint32_t hash(uint32_t x) {
  x = (x ^ (x >> 16)) * 0x7feb352du;
  x = (x ^ (x >> 15)) * 0x846ca68bu;
  return x ^ (x >> 16);
}

// a new rod for slot j, sliding in from the top
void spawn(int j) {
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  const uint32_t r3 = esp_random();
  const uint32_t r4 = esp_random();
  const int L = cl(82 * 256 + ((7680 * SIN[c[0] >> 22]) >> 14) + (int)(((r1 >> 16) * 14336u) >> 16) - 7168, 12288, 31744);
  rl[j] = L;
  ry[j] = 512 + (int)(((r2 >> 16) * (uint32_t)(31744 - L)) >> 16);
  rx[j] = (((2 * j + 1) * sw) >> 1) + ((((int)(r3 & 255) - 128) * (sw / 3)) >> 7);
  // crowded rows bow one way; a bow that would leave the panel turns in
  const int reach = (L >> 8) * (69 - ((bt * 58) >> 8)) + 512;
  const int sg = (int)((r3 >> 10) & 255) < (12 - n) * 28 ? (((r3 >> 8) & 1) ? 1 : -1) : SIN[c[6] >> 22] >= 0 ? 1 : -1;
  rsg[j] = rx[j] - reach < 0 ? 1 : rx[j] + reach > 16384 ? -1 : sg;
  rmo[j] = ((r3 >> 9) & 1) ? 2 : 3;
  rep[j] = (int)((r3 >> 18) & 1023) - 512;
  rsd[j] = (int32_t)r4;
  const int tb = 5600000 + ((37500 * SIN[c[1] >> 22]) >> 8);
  rT[j] = (tb >> 8) * (154 + (((int)(r2 & 255) * 205) >> 8));
  rs[j] = SLIDE;
  rt[j] = 0;
  rd[j] = SLIDE_US;
}

void layout(int nn) {
  n = nn;
  sw = 16384 / nn;
  rad = cl((sw * 54) >> 8, 384, 1024);
  for (int j = 0; j < MAXR; j++) rs[j] = EMPTY;
  // every rod already loading, each at its own stage
  for (int j = 0; j < nn; j++) {
    spawn(j);
    const uint32_t r = esp_random();
    rs[j] = LOAD;
    rt[j] = (rT[j] >> 8) * (46 + ((((j * 158 + (int)(r >> 26)) & 255) * 190) >> 8));
  }
}

// the bow (Q12 LED) at which rod j snaps
int ampStar(int j) {
  const int frac = 69 - ((bt * 58) >> 8);
  const int fac = e < 0 ? 256 - ((26 * -e) >> 8) : 256 - (((256 - MODEF[rmo[j]]) * e) >> 8);
  return (((rl[j] * frac) >> 4) * fac) >> 8;
}
void shapeInto(int j, int A, int32_t* out) {
  const int m = rmo[j] * N, sg = rsg[j], ep = rep[j];
  for (int i = 0; i < N; i++) {
    const int cc = SHP[N + i];
    int s = e < 0 ? cc + (((SHP[i] - cc) * -e) >> 8) : cc + (((SHP[m + i] - cc) * e) >> 8);
    s += (ep * SHP[4 * N + i]) >> 12;
    out[i] = sg * ((A * s) >> 12);
  }
}
inline int loadF(int j) { return cl((rt[j] * 16) / ((rT[j] >> 8) | 1), 0, 4096); }
int loadAmp(int j) {
  const int f = loadF(j);
  return (ampStar(j) * ((isqrt(f << 12) + f) >> 1)) >> 12;
}
inline int shorten(int A, int L) { return ((((A >> 4) * (A >> 4)) / L) * 614) >> 8; }
// how near a free end the next crack may open
int shield(int j, int side) {
  const uint32_t h = hash((uint32_t)rsd[j] ^ ((uint32_t)(rnk[j] * 2 + side + 1) * 0x85ebca6bu));
  return cl(5 - ((bt * 4) >> 8), 2, 5) + (int)(((h >> 16) * 3u) >> 16);
}

// a crack: a flash and crumbs
void burst(int j, int x8, int y8) {
  for (int l = 0; l < MAXL; l++)
    if (!la[l]) {
      la[l] = 1;
      lx[l] = x8;
      ly[l] = y8;
      lage[l] = 0;
      break;
    }
  const int cnt = ((bt * 5) >> 8) + (int)(esp_random() >> 31), q = cl(rwp[j] / 12, 1, 256);
  for (int k = 0; k < cnt; k++) {
    const uint32_t r = esp_random();
    for (int i = 0; i < MAXC; i++)
      if (!ca[i]) {
        ca[i] = 1;
        cx[i] = x8 * 16;
        cy[i] = y8 * 16;
        cvx[i] = ((int)(r & 1023) - 512) * 3;
        cvy[i] = -((int)((r >> 10) & 1023) * 2) - 300;
        cq[i] = q;
        csh[i] = (int)(r >> 30);
        break;
      }
  }
}
void crackAt(int j, int i) {
  const int o = j * N, len = ry[j] + rl[j] - rys[j];
  burst(j, rx[j] + ((w[o + i] + w[o + i + 1]) >> 5), rys[j] + ((2 * i + 1) * len) / (2 * M));
}

void snap(int j) {
  const int A = ampStar(j), o = j * N;
  shapeInto(j, A, w + o);
  for (int i = 0; i < N; i++) v[o + i] = 0;
  ras[j] = A;
  rpx[j] = rx[j] + ((w[o + 15] + w[o + 16]) >> 5);
  rpa[j] = e < 0 ? cl(-e * 2, 0, 256) : 0;
  rys[j] = ry[j] + shorten(A, rl[j]);
  rg[j] = e < 0 ? -256 : -256 + 2 * e;
  // flawed strengths; the first crack where bending over strength is highest
  const uint32_t flaw = (uint32_t)(102 + bt), seed = (uint32_t)rsd[j];
  for (int i = 0; i < N; i++) thr[o + i] = 1024 - (int)(((hash(seed + (uint32_t)(i + 1) * 0x9e3779b9u) >> 16) * flaw) >> 16);
  int k = 2, kk = 1;
  for (int i = 2; i <= M - 3; i++) {
    const int cv = ab(w[o + i - 1] - 2 * w[o + i] + w[o + i + 1]);
    if ((int64_t)cv * thr[o + k] > (int64_t)kk * thr[o + i]) {
      k = i;
      kk = cv;
    }
  }
  const int kc = (kk * 1024) / thr[o + k];
  const int R = 320 - ((bt * 102) >> 8) + ((77 * tw) >> 8) + ((300 * tw * tw) >> 16);
  for (int i = 0; i < N; i++) thr[o + i] = (((kc * thr[o + i]) >> 10) * R) >> 8;
  ra[j] = k;
  rb[j] = k + 1;
  rwp[j] = WARP0;
  rwa[j] = 0;
  rq[j] = 0;
  rnk[j] = 1;
  rs[j] = CASC;
  rt[j] = 0;
  rtw[j] = tw << 5;
  rsp[j] = (j * 9000) & 65535;
  rdt[j] = shield(j, 0);
  rdb[j] = shield(j, 1);
  crackAt(j, k);
}

// nodes i0..i1 fly off as a stick
void makeFrag(int j, int i0, int i1, bool kick) {
  const int o = j * N, yT = rys[j], len = ry[j] + rl[j] - yT, hy = len / M;
  int sx = 0, sy = 0, sv = 0, num = 0, den = 0;
  for (int i = i0; i <= i1; i++) {
    const int d = 2 * i - i0 - i1;
    sx += rx[j] + (w[o + i] >> 4);
    sy += yT + (len * i) / M;
    sv += v[o + i];
    num += v[o + i] * d;
    den += d * d;
  }
  const int cnt = i1 - i0 + 1;
  const uint32_t r = esp_random();
  int f = 0;
  while (f < MAXF && fa[f]) f++;
  if (f == MAXF) return;
  fa[f] = 1;
  fx[f] = (sx * 16) / cnt;
  fy[f] = (sy * 16) / cnt;
  fth[f] = iatan2((w[o + i1] >> 4) - (w[o + i0] >> 4), (len * i1) / M - (len * i0) / M);
  fhl[f] = (cnt * hy) >> 1;
  int vx = (sv / cnt) * VSC;
  int om = den ? (int)(((int64_t)((num * 2) / den) * 5868) / hy) : 0;
  if (kick) {
    // thrown away from the bow and up, faster the deeper the bow was
    const int spd = (ras[j] >> 6) + 600;
    vx -= rsg[j] * ((spd * (128 + (int)((r >> 24) & 127))) >> 8);
    fvy[f] = -(((int)(r & 4095) * spd) >> 12) - 120;
    om += (int)((r >> 12) & 1023) - 512;
    fq[f] = cl(rwp[j] / 12, 1, 256);
  } else {
    // a stub the clamp lets go of drops with little of its swing
    vx >>= 2;
    om = (om >> 2) + (int)((r >> 12) & 127) - 64;
    fvy[f] = ((int)(r & 1023) - 512) >> 1;
    fq[f] = 256;
  }
  fvx[f] = vx;
  fom[f] = om;
  fdn[f] = rtw[j];
  fsp[f] = rsp[j];
}

// one explicit beam step on a stub from its clamp (fixed) to its free end (fr)
void beamStub(int o, int fixed, int fr, int dir, int g, int mu) {
  const int nn = (fr - fixed) * dir;
  X[0] = (g * w[o + fixed + 2 * dir] + 128) >> 8;
  X[1] = (g * w[o + fixed + dir] + 128) >> 8;
  for (int t = 0; t <= nn; t++) X[t + 2] = w[o + fixed + t * dir];
  const int wa = w[o + fr], wb = w[o + fr - dir], wc = w[o + fr - 2 * dir];
  X[nn + 3] = 2 * wa - wb;
  X[nn + 4] = 4 * wa - 4 * wb + wc;
  for (int t = 1; t <= nn; t++) D4[t] = X[t] - 4 * X[t + 1] + 6 * X[t + 2] - 4 * X[t + 3] + X[t + 4];
  for (int t = 1; t <= nn; t++) {
    const int i = o + fixed + t * dir;
    int vi = v[i] - ((D4[t] * LAM + 128) >> 8);
    vi -= (vi * mu + 32768) >> 16;
    v[i] = vi;
    w[i] += vi;
  }
}

void beam(int j) {
  const int o = j * N, mu = 393 - ((bt * 327) >> 8);
  beamStub(o, 0, ra[j], 1, rg[j], mu);
  beamStub(o, M, rb[j], -1, rg[j], mu);
  // on each stub, a crack at the node nearest its free end bent past its strength
  const int a = ra[j];
  for (int i = a - rdt[j]; i >= 2; i--)
    if (ab(w[o + i - 1] - 2 * w[o + i] + w[o + i + 1]) > thr[o + i]) {
      makeFrag(j, i + 1, a, true);
      ra[j] = i;
      rnk[j]++;
      rq[j] = 0;
      rdt[j] = shield(j, 0);
      crackAt(j, i);
      break;
    }
  const int b = rb[j];
  for (int i = b + rdb[j]; i <= M - 2; i++)
    if (ab(w[o + i - 1] - 2 * w[o + i] + w[o + i + 1]) > thr[o + i]) {
      makeFrag(j, b, i - 1, true);
      rb[j] = i;
      rnk[j]++;
      rq[j] = 0;
      rdb[j] = shield(j, 1);
      crackAt(j, i - 1);
      break;
    }
}

void cascade(int j) {
  rq[j] += STEP;
  const int wp = cl(rwp[j] + (rwp[j] >> 5) + 1, 0, WMAX);
  rwp[j] = wp;
  rwa[j] += wp;
  while (rwa[j] >= 256) {
    rwa[j] -= 256;
    beam(j);
  }
  const int q = wp / 12;
  rtw[j] -= ((rtw[j] >> 5) * q) >> 8;
  rsp[j] = (rsp[j] + ((rtw[j] * q) >> 9)) & 65535;
  if (rt[j] >= CASC_US && rq[j] >= QUIET_US) {
    makeFrag(j, 0, ra[j], false);
    makeFrag(j, rb[j], M, false);
    rs[j] = EMPTY;
    rt[j] = 0;
    rd[j] = 300000 + (int)(esp_random() >> 22) * 1000;
  }
}

void step() {
  for (int j = 0; j < n; j++) {
    rt[j] += STEP;
    const int s = rs[j];
    if (s == EMPTY) {
      if (rt[j] >= rd[j]) spawn(j);
    } else if (s == SLIDE) {
      if (rt[j] >= rd[j]) {
        rs[j] = LOAD;
        rt[j] = 0;
      }
    } else if (s == LOAD) {
      if (rt[j] >= rT[j]) snap(j);
    } else {
      cascade(j);
    }
  }
  for (int f = 0; f < MAXF; f++) {
    if (!fa[f]) continue;
    const int q = cl(fq[f] + (fq[f] >> 5) + 1, 0, 256);
    fq[f] = q;
    fvy[f] += (GRAV * q) >> 8;
    fx[f] += (fvx[f] * q) >> 8;
    fy[f] += (fvy[f] * q) >> 8;
    fth[f] = (fth[f] + ((fom[f] * q) >> 8)) & 65535;
    fsp[f] = (fsp[f] + ((fdn[f] * q) >> 10)) & 65535;
    const int x8 = fx[f] >> 4, y8 = fy[f] >> 4, hl = fhl[f];
    if (y8 - hl > 33280 || x8 + hl < -512 || x8 - hl > 16896 || y8 < -40960) fa[f] = 0;
  }
  for (int i = 0; i < MAXC; i++) {
    if (!ca[i]) continue;
    const int q = cl(cq[i] + (cq[i] >> 5) + 1, 0, 256);
    cq[i] = q;
    cvy[i] += (GRAV * q) >> 8;
    cx[i] += (cvx[i] * q) >> 8;
    cy[i] += (cvy[i] * q) >> 8;
    if (cy[i] > 552960 || cx[i] < -8192 || cx[i] > 270336) ca[i] = 0;
  }
  for (int l = 0; l < MAXL; l++)
    if (la[l] && (lage[l] += STEP) >= FLASH_US) la[l] = 0;
}

void advance(int32_t us) {
  for (int k = 0; k < 7; k++) c[k] += (uint32_t)us * CLK[k];
  acc += us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

// the knobs read the way the JavaScript reads them, then the time
void tick(int32_t us) {
  const float k0 = twist < 0.0f ? 0.0f : twist > 1.0f ? 1.0f : twist;
  const float k1 = rods < 1.0f ? 1.0f : rods > 4.0f ? 4.0f : rods;
  const float k2 = hold < -1.0f ? -1.0f : hold > 1.0f ? 1.0f : hold;
  const float k3 = brittle < -1.0f ? -1.0f : brittle > 1.0f ? 1.0f : brittle;
  tw = PFMath::ifloor(k0 * 256.0f);
  const int nn = cl(PFMath::ifloor(k1 * 3.0f + 0.5f), 3, 12);
  e = PFMath::ifloor(k2 * 256.0f);
  bt = cl(PFMath::ifloor((k3 + 1.0f) * 128.0f), 0, 256);
  if (nn != n) layout(nn);
  if (!primed) {
    primed = true;
    advance(PRIME_US);
  }
  advance(us);
}

void setup() {
  for (int i = 0; i < 1024; i++) SIN[i] = (int16_t)sinpi(i << 3);
  for (int i = 0; i <= 256; i++) {
    const int t = (i - 128) * 2;
    SQ[i] = (int16_t)isqrt(65536 - t * t);
    const int a = iatan2(t, SQ[i]);
    PHI[i] = (int16_t)(a > 32768 ? a - 65536 : a);
  }
  for (int s = 0; s < 256; s++) SECT[s] = (int16_t)isqrt(65536 + s * 4 * (s * 4));
  for (int i = 0; i < 256; i++) {
    const int d = i < 128 ? i : 256 - i;
    STR[i] = (int16_t)(d < 18 ? 256 : d < 42 ? ((42 - d) * 256) / 24 : 0);
  }
  for (int l = 0; l <= 256; l++) {
    const int k = 50 + ((l * 206) >> 8), sp = l > 190 ? ((l - 190) * (l - 190)) >> 5 : 0;
    RR[l] = (uint8_t)cl(((226 * k) >> 8) + sp, 0, 255);
    RG[l] = (uint8_t)cl(((190 * k) >> 8) + sp, 0, 255);
    RB[l] = (uint8_t)cl(((112 * k) >> 8) + ((sp * 3) >> 2), 0, 255);
  }
  for (int d = 0; d < 800; d++) {
    const int q = d < 784 ? 784 - d : 0;
    FL[d] = (int16_t)((q * q) / 2401 + (d < 40 ? (40 - d) * 6 : 0));
  }
  static int32_t shp[5 * N];
  for (int i = 0; i < N; i++) {
    const int s = ((i < M - i ? i : M - i) * 4096) / M, u = (i * 4096) / M, s1 = sinpi(u);
    shp[i] = 3 * s - 4 * ((((s * s) >> 12) * s) >> 12);
    shp[N + i] = s1 >> 2;
    shp[2 * N + i] = (sinpi(2 * u) * s1) >> 16;
    shp[3 * N + i] = (sinpi(3 * u) * s1) >> 16;
    shp[4 * N + i] = sinpi(2 * u) >> 2;
  }
  for (int m = 0; m < 5; m++) {
    int mx = 1;
    for (int i = 0; i < N; i++)
      if (ab(shp[m * N + i]) > mx) mx = ab(shp[m * N + i]);
    for (int i = 0; i < N; i++) SHP[m * N + i] = (int16_t)((shp[m * N + i] * 4096) / mx);
  }
  for (int i = 0; i < N + 2; i++) GLW[i] = 0;
  FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &twist, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &rods, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &hold, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &brittle, -1.0f, 1.0f, 2.0f / 48.0f);
  const uint32_t raw = dt > 0.0f ? (uint32_t)(dt * 1000000.0f + 0.5f) : 0u;
  tick(raw > 200000u ? 200000 : (int32_t)raw);
}

// ---- drawing ----

inline void put(int o, int r, int g, int b, int cov) {
  FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * cov) >> 8));
  FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * cov) >> 8));
  FB[o + 2] = (uint8_t)(FB[o + 2] + (((b - FB[o + 2]) * cov) >> 8));
}
// one LED of a rod: index across it, light across it, stripe phase and strength, glow, coverage
inline void rodPix(int o, int ti, int lp, int ph, int sstr, int gl, int cov) {
  const int lam = cl(((ti - 128) * 2 * lp + SQ[ti] * LZ) >> 8, 0, 256);
  int r = RR[lam], g = RG[lam], b = RB[lam];
  const int sw2 = sstr ? (STR[(ph >> 8) & 255] * sstr) >> 8 : 0;
  if (sw2) {
    const int k = 120 + ((lam * 136) >> 8);
    r += ((((252 * k) >> 8) - r) * sw2) >> 8;
    g += ((((238 * k) >> 8) - g) * sw2) >> 8;
    b += ((((204 * k) >> 8) - b) * sw2) >> 8;
  }
  if (gl) {
    r += ((255 - r) * gl) >> 8;
    g += ((246 - g) * gl) >> 8;
    b += ((222 - b) * gl) >> 8;
  }
  put(o, r, g, b, cov);
}

void drawClamp(int j, int y8, int alpha) {
  const int half = rad + cl(sw / 5, 0, 512), yc = y8 >> 8;
  const int xa = cl((rx[j] - half) >> 8, 0, FRAME_W - 1), xb = cl((rx[j] + half) >> 8, 0, FRAME_W - 1);
  for (int y = yc - 1; y <= yc + 1; y++) {
    if (y < 0 || y >= FRAME_H) continue;
    const bool top = y == yc - 1;
    for (int x = xa; x <= xb; x++) put((y * FRAME_W + x) * 3, top ? 120 : 72, top ? 132 : 82, top ? 148 : 96, alpha);
  }
}

// the press of three-point bending
void drawPress(int j, int xm, int ym, int alpha) {
  const int nr = ((rad * 3) >> 2) + 256, nx = xm - rsg[j] * (rad + nr), ext = nr + 256;
  const int xa = cl((nx - ext) >> 8, 0, FRAME_W - 1), xb = cl((nx + ext) >> 8, 0, FRAME_W - 1);
  const int ya = cl((ym - ext) >> 8, 0, FRAME_H - 1), yb = cl((ym + ext) >> 8, 0, FRAME_H - 1);
  for (int y = ya; y <= yb; y++) {
    const int dy = (y << 8) + 128 - ym;
    for (int x = xa; x <= xb; x++) {
      const int dx = (x << 8) + 128 - nx, cov = nr + 128 - isqrt(dx * dx + dy * dy);
      if (cov <= 0) continue;
      const int lit = cl(190 - ((dx + dy) * 70) / nr, 90, 300);
      put((y * FRAME_W + x) * 3, (112 * lit) >> 8, (126 * lit) >> 8, (146 * lit) >> 8, (cl(cov, 0, 256) * alpha) >> 8);
    }
  }
}

void drawRod(int j) {
  const int s = rs[j], x0 = rx[j];
  int yT, yB = ry[j] + rl[j], a = M, b = 0, dens = tw << 5, sp = (j * 9000) & 65535;
  bool cut = false;
  for (int i = 0; i < N; i++) GLW[i] = 0;
  if (s == SLIDE) {
    const int e1 = 256 - cl(((rt[j] >> 4) * 256) / (SLIDE_US >> 4), 0, 256), off = ((yB + 1024) * ((e1 * e1) >> 8)) >> 8;
    yT = ry[j] - off;
    yB -= off;
    for (int i = 0; i < N; i++) WS[i] = 0;
  } else if (s == LOAD) {
    const int A = loadAmp(j);
    shapeInto(j, A, WS);
    yT = ry[j] + shorten(A, rl[j]);
    // the most bent spot glows as the rod nears its limit
    const int f = loadF(j) >> 4, p2 = (f * f) >> 8, p4 = (p2 * p2) >> 8;
    int mx = 1;
    for (int i = 1; i < M; i++) {
      GLW[i] = ab(WS[i - 1] - 2 * WS[i] + WS[i + 1]);
      if (GLW[i] > mx) mx = GLW[i];
    }
    for (int i = 1; i < M; i++) GLW[i] = (((((GLW[i] * 256) / mx) * p4) >> 8) * 110) >> 8;
  } else {
    const int o = j * N;
    yT = rys[j];
    for (int i = 0; i < N; i++) WS[i] = w[o + i];
    a = ra[j];
    b = rb[j];
    cut = true;
    dens = rtw[j];
    sp = rsp[j];
    // the burst glows where a node is near its strength
    for (int i = 1; i < M; i++) {
      if (i >= a && i <= b) continue;
      const int r = (ab(WS[i - 1] - 2 * WS[i] + WS[i + 1]) * 256) / (thr[o + i] | 1) - 170;
      GLW[i] = r < 0 ? 0 : cl(r * 3, 0, 220);
    }
    for (int i = 1, prev = 0; i < M; i++) {
      const int cc = GLW[i];
      GLW[i] = (prev + 2 * cc + GLW[i + 1]) >> 2;
      prev = cc;
    }
  }
  const int len = yB - yT;
  if (len <= 0) return;
  if (s == LOAD && e < 0) drawPress(j, x0 + ((WS[15] + WS[16]) >> 5), yT + (len >> 1), cl(-e * 2, 0, 256));
  else if (s == CASC && rpa[j] && rt[j] < 600000) drawPress(j, rpx[j], yT + (len >> 1), (rpa[j] * (600000 - rt[j])) / 600000);
  const int inv = (M << 24) / len, invHy = 262144 / ((len / M) | 1), sstr = cl((dens >> 5) * 3, 0, 256);
  const int y0 = cl((yT + 127) >> 8, 0, FRAME_H - 1), y1 = cl((yB - 128) >> 8, 0, FRAME_H - 1);
  for (int y = y0; y <= y1; y++) {
    const int p = (y << 8) + 128 - yT;
    if (p < 0 || p > len) continue;
    const int u = (p * inv) >> 16;
    int i = u >> 8, f = u & 255, wa, wb, ni;
    if (i >= M) {
      i = M - 1;
      f = 256;
    }
    if (cut && u > (a << 8) + 128 && u < (b << 8) - 128) continue;
    if (cut && u <= (a << 8) + 128) {
      // the top stub runs half a node past its last node
      if (i >= a) {
        wa = WS[a];
        wb = 2 * WS[a] - WS[a - 1];
        f = u - (a << 8);
        i = a;
      } else {
        wa = WS[i];
        wb = WS[i + 1];
      }
      ni = cl(i + (f >> 7), 0, a);
    } else if (cut) {
      if (i < b) {
        wa = 2 * WS[b] - WS[b + 1];
        wb = WS[b];
      } else {
        wa = WS[i];
        wb = WS[i + 1];
      }
      ni = cl(i + (f >> 7), b, M);
    } else {
      wa = WS[i];
      wb = WS[i + 1];
      ni = i + (f >> 7);  // up to N, where GLW holds 0
    }
    const int dw = wb - wa, xc = x0 + ((wa + ((dw * f) >> 8)) >> 4);
    const int hw = (rad * SECT[cl((ab(dw) * invHy) >> 16, 0, 255)]) >> 8, invHw = (128 << 16) / hw;
    const int xa = cl((xc - hw) >> 8, 0, FRAME_W - 1), xb = cl((xc + hw) >> 8, 0, FRAME_W - 1), gl = GLW[ni], pd = ((p * dens) >> 8) + sp;
    for (int x = xa; x <= xb; x++) {
      const int dx = (x << 8) + 128 - xc, cov = hw + 128 - ab(dx);
      if (cov <= 0) continue;
      const int ti = cl(128 + ((dx * invHw) >> 16), 0, 256);
      rodPix((y * FRAME_W + x) * 3, ti, LX, pd + PHI[ti], sstr, gl, cl(cov, 0, 256));
    }
  }
}

void drawFrag(int f) {
  const int px = fx[f] >> 4, py = fy[f] >> 4, hl = fhl[f], ai = (fth[f] >> 6) & 1023;
  const int dx = SIN[ai], dy = SIN[(ai + 256) & 1023];
  const int ex = ((hl * ab(dx)) >> 14) + rad + 256, ey = ((hl * ab(dy)) >> 14) + rad + 256;
  if (px + ex < 0 || px - ex >= FRAME_W * 256 || py + ey < 0 || py - ey >= FRAME_H * 256) return;
  const int xa = cl((px - ex) >> 8, 0, FRAME_W - 1), xb = cl((px + ex) >> 8, 0, FRAME_W - 1);
  const int ya = cl((py - ey) >> 8, 0, FRAME_H - 1), yb = cl((py + ey) >> 8, 0, FRAME_H - 1);
  const int lp = (LX * dy - LY * dx) >> 14, invR = (128 << 16) / rad, dens = fdn[f], sp = fsp[f], sstr = cl((dens >> 5) * 3, 0, 256);
  for (int y = ya; y <= yb; y++) {
    const int qy = (y << 8) + 128 - py;
    for (int x = xa; x <= xb; x++) {
      const int qx = (x << 8) + 128 - px, al = (qx * dx + qy * dy) >> 14, pe = (qx * dy - qy * dx) >> 14;
      const int cA = hl + 128 - ab(al), cP = rad + 128 - ab(pe);
      if (cA <= 0 || cP <= 0) continue;
      const int ti = cl(128 + ((pe * invR) >> 16), 0, 256);
      rodPix((y * FRAME_W + x) * 3, ti, lp, ((al * dens) >> 8) + PHI[ti] + sp, sstr, 0, cl(cA < cP ? cA : cP, 0, 256));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!FB) {
    PFCanvas::present();
    return;
  }
  if (!n) tick(0);
  const int ai = (864 + ((100 * SIN[c[2] >> 22]) >> 14) + ((40 * SIN[c[3] >> 22]) >> 14)) & 1023;
  LX = (SIN[ai] * 158) >> 14;
  LY = -((SIN[(ai + 256) & 1023] * 158) >> 14);
  // slate ground and a drifting warm band
  const int yc = 16384 + ((14336 * SIN[c[4] >> 22]) >> 14), bi = 180 + ((76 * SIN[c[5] >> 22]) >> 14);
  for (int y = 0; y < FRAME_H; y++) {
    const int dy = ((y << 8) + 128 - yc) >> 8, bw = 1600 - dy * dy, k = bw < 0 ? 0 : (((bw * 256) / 1600) * bi) >> 8;
    const uint8_t r = (uint8_t)(38 - ((y * 13) >> 7) + ((26 * k) >> 8));
    const uint8_t g = (uint8_t)(44 - ((y * 15) >> 7) + ((20 * k) >> 8));
    const uint8_t b = (uint8_t)(54 - ((y * 18) >> 7) + ((10 * k) >> 8));
    uint8_t* row = FB + y * FRAME_W * 3;
    for (int x = 0; x < FRAME_W; x++, row += 3) {
      row[0] = r;
      row[1] = g;
      row[2] = b;
    }
  }
  for (int j = 0; j < n; j++)
    if (rs[j] != EMPTY) drawRod(j);
  for (int j = 0; j < n; j++) {
    const int s = rs[j];
    if (s == EMPTY) continue;
    const int al = s == SLIDE ? cl(((rt[j] >> 4) * 256) / (SLIDE_US >> 4), 0, 256) : 256;
    drawClamp(j, s == SLIDE ? ry[j] : s == LOAD ? ry[j] + shorten(loadAmp(j), rl[j]) : rys[j], al);
    drawClamp(j, ry[j] + rl[j], al);
  }
  for (int f = 0; f < MAXF; f++)
    if (fa[f]) drawFrag(f);
  for (int k = 0; k < MAXC; k++) {
    if (!ca[k]) continue;
    const int px = cx[k] >> 12, py = cy[k] >> 12, q = csh[k] * 3;
    for (int yy = 0; yy < 2; yy++)
      for (int xx = 0; xx < 2; xx++) {
        const int x = px + xx, y = py + yy, lift = xx + yy == 0 ? 18 : 0;
        if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H) continue;
        const int o = (y * FRAME_W + x) * 3;
        FB[o] = (uint8_t)cl(CRUMB[q] + lift, 0, 255);
        FB[o + 1] = (uint8_t)(CRUMB[q + 1] + lift);
        FB[o + 2] = (uint8_t)(CRUMB[q + 2] + lift);
      }
  }
  for (int l = 0; l < MAXL; l++) {
    if (!la[l]) continue;
    const int I = 256 - (lage[l] * 256) / FLASH_US, I2 = (I * I) >> 8, gx = lx[l], gy = ly[l];
    const int xa = cl((gx >> 8) - 7, 0, FRAME_W - 1), xb = cl((gx >> 8) + 7, 0, FRAME_W - 1);
    const int ya = cl((gy >> 8) - 7, 0, FRAME_H - 1), yb = cl((gy >> 8) + 7, 0, FRAME_H - 1);
    for (int y = ya; y <= yb; y++) {
      const int dy = (y << 8) + 128 - gy;
      for (int x = xa; x <= xb; x++) {
        const int dx = (x << 8) + 128 - gx, add = (FL[cl((dx * dx + dy * dy) >> 12, 0, 799)] * I2) >> 8;
        if (!add) continue;
        const int o = (y * FRAME_W + x) * 3;
        FB[o] = (uint8_t)cl(FB[o] + ((255 * add) >> 8), 0, 255);
        FB[o + 1] = (uint8_t)cl(FB[o + 1] + ((238 * add) >> 8), 0, 255);
        FB[o + 2] = (uint8_t)cl(FB[o + 2] + ((204 * add) >> 8), 0, 255);
      }
    }
  }
  const uint8_t* src = FB;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, src += 3) PFCanvas::setPixel(x, y, src[0], src[1], src[2]);
  PFCanvas::present();
}
}  // namespace SnapCascade
