// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bell Jet
// Author:  patternflow-lab
// Lineage: original, pattern round 346; the pulse-and-glide of jet-propelled medusae (John Dabiri, Sean Colin and John Costello on the vortex rings of Aurelia and fast hydromedusae, 2005 to 2007, years from memory) and follow-the-leader chains for hair and rope (Matthias Mueller, Tae-Yong Kim and Nuttapong Chentanez, 2012, year from memory)
// Twin:    incoming/pattern-study/patterns/bell-jet.js (the JavaScript is the source of truth)
//
// The device's copy of Bell Jet, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The world is integer arithmetic stepped 60 times a second: up to nine
// jellies, each a position and a velocity in Q16, a pulse clock and the push
// the bell gives while it closes, and up to twenty ropes of ten points that
// keep their speed, lose some to drag, are shaken by two slow waves and are
// pulled back to within one link of the point above (one square root and two
// divisions for a point that overshoots). Nothing is drawn from a float. A
// frame clears a 24 KB buffer from PFMem and adds into it: forty specks of sea
// snow, then for each jelly a bell and its ropes. A bell is drawn only inside
// its own box, about 40 by 30 LEDs for the nearest and 12 by 10 for the
// farthest: per column one division and four reads (how far across, the margin's
// sag, the canal and gonad terms), then per LED one multiply for the height,
// two reads for the shape value and one for the colour, and for LEDs in the dome
// one more multiply and three reads for the canals and the gonad. Eight canals
// are one 513-step table rebuilt each frame from the table of angles, and the
// bell's colour is a 160-step ramp rebuilt each frame from the palette, so a
// LED never blends colours. A rope is stamped from eight-by-eight sub-LED
// phases of a baked bump, a 3 by 3 one for the thin tentacles and a 4 by 4 one
// for the thick, one stamp for every 1.6 LED of rope. The ropes are what
// costs: nine jellies with sixteen tentacles each would be the slowest frame,
// so Crowd above 3 thins every jelly's tentacles (640 over the count, in 256ths)
// and the frame stays near the cost of three. setup() builds a 1024-step sine,
// the pulse, four powers of the radius, the shape weights, the canal and gonad
// tables, the stamps and a table of angles, so no libm call runs after it. The
// ropes and the buffer sit in PFMem, the other statics come to about 20 KB. The
// first update runs four seconds of the world in one go so that the tentacles
// are already hanging loose when it opens. The clocks are 32-bit integers that
// wrap by themselves and every random number is one 32-bit draw.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BellJet {
const char* NAME = "Bell Jet";
const char* const KNOB_LABELS[4] = {"Bell", "Strands", "Squeeze", "Crowd"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int TICK_US = 16667;
constexpr int NJ = 9;
constexpr int NP = 10;
constexpr int NSA = 16;
constexpr int NST = 20;
constexpr int PRE_TICKS = 240;
constexpr int SNOW = 40;
constexpr int FADE_STEP = 6;
constexpr int GAM = 1250;
constexpr int SINK = 380;
constexpr int DR = 8;
constexpr int SINKG = 3;
constexpr int PC = 154;

// knobs, opening where the Lab opens them
float bellK = 0.0f;
float strandsK = 6.0f;
float squeezeK = 0.3f;
float crowdK = 3.0f;

// ---- tables ----------------------------------------------------------------------

int16_t SIN[1024];
int16_t CT[1024];
int16_t POWU[4][192];
int16_t BV[4][224];
int16_t WT[224];
int16_t SQ128[129];
int16_t SQ256[256];
uint8_t WI[2][640];
uint8_t WR[2][640];
uint8_t CMASK[160];
int16_t GVT[224];
uint8_t RING[640];
int16_t ACOS[513];
uint8_t CANB[65];
uint8_t STAMP0[64 * 9], STAMP1[64 * 16];
uint8_t LF[NSA];
int16_t PHJ[NSA];

constexpr int KSIZE[2] = {3, 4};
constexpr int KRAD[2] = {24, 32};
constexpr int AMPK[2] = {210, 142};

// colours: rim, interior, tentacle, gonad for violet, pink, teal and blue
const uint8_t PAL[48] = {
  176, 96, 255, 96, 52, 200, 200, 120, 255, 255, 130, 230,
  255, 96, 170, 190, 60, 140, 255, 140, 200, 255, 214, 130,
  40, 235, 214, 20, 150, 180, 110, 255, 230, 220, 130, 255,
  70, 140, 255, 36, 80, 200, 110, 180, 255, 170, 230, 255,
};
const uint8_t PALS0[4] = {0, 1, 2, 2};
const uint8_t PALS1[6] = {0, 2, 3, 1, 2, 3};
const uint8_t PALS2[4] = {3, 3, 2, 3};
const int LGAIN[3] = {230, 180, 115};
const int KICK[3] = {100, 74, 46};
const int ARMS[3] = {4, 3, 0};
const int SNOWV[3] = {655, 1311, 2621};
const int SNOWA[3] = {18, 30, 50};

// scratch for one jelly
uint8_t RAMP[160 * 3];
uint8_t CAN[513];
int16_t COLA[96];
int16_t COLU[96];
int32_t COLY[96];
int16_t COLG[96];

// ---- state -----------------------------------------------------------------------

bool ready = false;
int acc = 0;
uint32_t w1 = 0x2f6e2b1du, w2 = 0x7a1c5e93u;
int N = 3, S = 6, fringe = 256, crowdQ = 256, sq = 77, asp = 243, wsc = 256, kickK = 256, kx = 115, ky = 100, ke = 0, linkFrac = 90;
uint8_t live[NJ], layerOf[NJ], palOf[NJ], ns[NJ];
int16_t fade[NJ], rxB[NJ];
int32_t jx[NJ], jy[NJ], jvx[NJ], jvy[NJ];
uint32_t ph[NJ], inc[NJ], psi[NJ], psiInc[NJ], hA[NJ], hAi[NJ], hB[NJ], hBi[NJ];
int16_t cc[NJ], cp[NJ], glow[NJ], spd[NJ];
int16_t grx[NJ], gry[NJ], ge[NJ];
int32_t sx[SNOW], sy[SNOW], sv[SNOW];
uint32_t sph[SNOW], sinc[SNOW];
int32_t* pts = nullptr;  // NJ * NST * NP points of x, y, previous x, previous y, Q10 LED, from PFMem
uint8_t* fb = nullptr;   // the frame being built, from PFMem

// ---- helpers ---------------------------------------------------------------------

static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }

static uint32_t isqrt(uint32_t n) {
  uint32_t v = n, r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static inline uint32_t hash2(uint32_t a, uint32_t b) {
  uint32_t h = ((a ^ 0x9e3779b1u) * 0x85ebca6bu) ^ ((b + 0x7f4a7c15u) * 0xc2b2ae35u);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return h;
}

static inline int sm(int q) { return (q * q * (768 - 2 * q)) >> 16; }
static inline int rs(int s, int a, int b) { return s <= a ? 0 : s >= b ? 256 : sm(((s - a) * 256) / (b - a)); }

static inline uint32_t rnd32() { return esp_random(); }

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int p = 0; p < 1024; p++) {
    int c;
    if (p < PC) {
      c = sm((p * 256) / PC);
    } else {
      const int q = ((p - PC) * 256) / (1024 - PC);
      const int t = 256 - sm(q);
      c = (t * t) >> 8;
      c -= (26 * ((4 * q * (256 - q)) >> 8)) >> 8;
    }
    CT[p] = (int16_t)c;
  }
  for (int i = 0; i < 192; i++) {
    const int sqr = (int)isqrt((uint32_t)(i * 512));
    const int a = (i * i) >> 6;
    const int b = (i * i * i) >> 13;
    POWU[0][i] = (int16_t)imin(511, a);
    POWU[1][i] = (int16_t)imin(511, (a * sqr) >> 8);
    POWU[2][i] = (int16_t)imin(511, b);
    POWU[3][i] = (int16_t)imin(511, (b * sqr) >> 8);
  }
  for (int k = 0; k < 4; k++)
    for (int j = 0; j < 224; j++) {
      const int v = j - 32;
      BV[k][j] = (int16_t)(v >= 0 ? POWU[k][v] : 256 + -v * 12);
    }
  for (int j = 0; j < 224; j++) {
    const int v = j - 32;
    WT[j] = (int16_t)(v <= 0 ? 128 : v >= 127 ? 1024 : imin(1024, (128 * 128) / (int)isqrt((uint32_t)(16384 - v * v))));
  }
  for (int i = 0; i <= 128; i++) SQ128[i] = (int16_t)isqrt((uint32_t)((16384 - i * i) * 4));
  for (int i = 0; i < 256; i++) SQ256[i] = (int16_t)isqrt((uint32_t)(65536 - i * i));
  for (int s = 0; s < 640; s++) {
    int wr, wi;
    if (s < 256) wr = (255 * rs(s, 110, 252)) >> 8;
    else if (s < 300) wr = 255 - ((175 * rs(s, 256, 300)) >> 8);
    else wr = (80 * (256 - rs(s, 300, 480))) >> 8;
    if (s < 200) wi = 190 + ((34 * rs(s, 0, 200)) >> 8);
    else if (s < 256) wi = 224 - ((84 * rs(s, 200, 256)) >> 8);
    else wi = (140 * (256 - rs(s, 256, 330))) >> 8;
    WR[0][s] = (uint8_t)wr;
    WI[0][s] = (uint8_t)wi;
    if (s < 256) wr = (255 * rs(s, 40, 252)) >> 8;
    else if (s < 330) wr = 255 - ((145 * rs(s, 256, 330)) >> 8);
    else wr = (110 * (256 - rs(s, 330, 560))) >> 8;
    if (s < 256) wi = 150 + ((20 * rs(s, 0, 256)) >> 8);
    else wi = (170 * (256 - rs(s, 256, 380))) >> 8;
    WR[1][s] = (uint8_t)wr;
    WI[1][s] = (uint8_t)wi;
  }
  for (int q = 0; q < 160; q++) {
    const int s = q * 4;
    CMASK[q] = (uint8_t)(s < 180 ? 255 : (255 * (256 - rs(s, 180, 300))) >> 8);
  }
  for (int j = 0; j < 224; j++) {
    const int v = j - 32 - 58;
    int g = (v * v * 256) / (52 * 52);
    if (v > 14) g += (v - 14) * (v - 14) * 12;
    GVT[j] = (int16_t)imin(1023, g);
  }
  for (int g = 0; g < 640; g++) {
    const int dg = g > 256 ? g - 256 : 256 - g;
    if (dg >= 80) {
      RING[g] = 0;
      continue;
    }
    const int t = ((6400 - dg * dg) * 256) / 6400;
    RING[g] = (uint8_t)((t * t * 190) >> 16);
  }
  {
    int p = 512;
    for (int i = 0; i <= 512; i++) {
      const int s = (i - 256) * 64;
      while (p > 0 && SIN[(p - 1 + 256) & 1023] <= s) p--;
      ACOS[i] = (int16_t)p;
    }
  }
  for (int d = 0; d < 65; d++) CANB[d] = (uint8_t)(d >= 14 ? 0 : imin(255, sm(256 - ((d * 256) / 14))));
  for (int k = 0; k < 2; k++) {
    const int ks = KSIZE[k], r2 = KRAD[k] * KRAD[k];
    uint8_t* tab = k == 0 ? STAMP0 : STAMP1;
    for (int fy = 0; fy < 8; fy++)
      for (int fx = 0; fx < 8; fx++)
        for (int b = 0; b < ks; b++)
          for (int a = 0; a < ks; a++) {
            const int dx = k == 0 ? (a - 1) * 16 - (2 * fx - 7) : (a - 1) * 16 - (2 * fx + 1);
            const int dy = k == 0 ? (b - 1) * 16 - (2 * fy - 7) : (b - 1) * 16 - (2 * fy + 1);
            const int d2 = dx * dx + dy * dy;
            tab[(fy * 8 + fx) * ks * ks + b * ks + a] = (uint8_t)(d2 >= r2 ? 0 : (((r2 - d2) * (r2 - d2)) * 255) / (r2 * r2));
          }
  }
  for (int j = 0; j < NSA; j++) {
    LF[j] = (uint8_t)(200 + (int)((hash2((uint32_t)j, 3u) >> 24) % 56u));
    PHJ[j] = (int16_t)(hash2((uint32_t)j, 5u) >> 22);
  }
  if (!pts) pts = (int32_t*)PFMem::alloc((size_t)NJ * NST * NP * 4 * sizeof(int32_t));
  if (!fb) fb = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  ready = false;
}

// ---- the jellies -----------------------------------------------------------------

// the bell's size this tick, Q4 LED
static void geometry(int i) {
  const int c = cc[i];
  const int rxE = (rxB[i] * wsc) >> 8;
  int rx = (rxE * (256 - ((c * kx) >> 8))) >> 8;
  int ry = (((rxE * asp) >> 8) * (256 - ((c * ky) >> 8))) >> 8;
  if (rx < 16) rx = 16;
  if (ry < 16) ry = 16;
  grx[i] = (int16_t)rx;
  gry[i] = (int16_t)ry;
  ge[i] = (int16_t)((rx * 46) >> 8);
}

// where tentacle j hangs from, in Q10 LED, left in ANX and ANY, and how long its links are
int ANX = 0, ANY = 0, ALEN = 0, AAMP = 0;
static void anchor(int i, int j) {
  const int n = ns[i];
  const int rxq = grx[i], eq = ge[i];
  const int x = jx[i] >> 6, y = jy[i] >> 6;
  const int base = ((rxB[i] * 64) * linkFrac) >> 8;
  if (j < NSA) {
    const int u = (((2 * j + 1) * 256) / n) - 256 + ((SIN[psi[i] >> 22] * 12) >> 14);
    const int uu = (u * 230) >> 8;
    const int rf = 168 + ((spd[i] * 88) >> 8);
    ANX = x + ((rxq * uu) >> 2);
    const int rim = (eq * SQ256[uu < 0 ? -uu : uu > 255 ? 255 : uu]) >> 8;
    ANY = y + ((j & 1) ? -(rim >> 1) * 64 : rim * 64);
    ALEN = (((base * (int)LF[j]) >> 8) * rf) >> 8;
    AAMP = base >> 9;
  } else {
    const int na = ARMS[layerOf[i]];
    const int a = j - NSA;
    const int ab = ((rxB[i] * 64) * 100) >> 8;
    const int rf = 200 + ((spd[i] * 56) >> 8);
    ANX = x + (2 * a - (na - 1)) * rxq * 5;
    ANY = y + eq * 48;
    ALEN = (ab * rf) >> 8;
    AAMP = ab >> 7;
  }
}

static void hang(int i, int j) {
  anchor(i, j);
  int o = (i * NST + j) * NP * 4;
  for (int k = 0; k < NP; k++, o += 4) {
    const int y = ANY + k * ALEN;
    pts[o] = ANX;
    pts[o + 1] = y;
    pts[o + 2] = ANX;
    pts[o + 3] = y;
  }
}

// how many tentacles this jelly hangs, for the Strands knob, nearer jellies more
static void setStrands(int i) {
  const int l = layerOf[i];
  int n = l == 0 ? S : l == 1 ? (S * 200) >> 8 : (S * 140) >> 8;
  n = (((n * fringe) >> 8) * crowdQ) >> 8;
  ns[i] = (uint8_t)(n < 3 ? 3 : n > NSA ? NSA : n);
}

static void spawn(int i, bool initial, int fd) {
  const uint32_t r1 = rnd32(), r2 = rnd32(), r3 = rnd32(), r4 = rnd32(), r5 = rnd32(), r6 = rnd32(), r7 = rnd32(), r8 = rnd32(), r9 = rnd32();
  const int layer = i % 3;
  layerOf[i] = (uint8_t)layer;
  static const int RXLO[3] = {176, 120, 72}, RXSP[3] = {56, 40, 28};
  static const int PELO[3] = {210, 170, 130}, PESP[3] = {90, 80, 80};
  rxB[i] = (int16_t)(RXLO[layer] + (int)(((r3 >> 16) * (uint32_t)RXSP[layer]) >> 16));
  const uint8_t* pl = layer == 0 ? PALS0 : layer == 1 ? PALS1 : PALS2;
  const uint32_t pn = layer == 1 ? 6u : 4u;
  palOf[i] = pl[(r6 >> 16) % pn];
  const uint32_t pt = (uint32_t)PELO[layer] + (((r4 >> 16) * (uint32_t)PESP[layer]) >> 16);
  inc[i] = (uint32_t)(4294967296ULL / pt);
  ph[i] = r5;
  psi[i] = r7;
  const uint32_t rt = 2100u + (((r8 >> 8) & 0xffffu) % 3300u);
  const uint32_t pi = (uint32_t)(4294967296ULL / rt);
  psiInc[i] = (r8 & 1u) ? pi : (uint32_t)(0u - pi);
  hA[i] = r9;
  hAi[i] = (uint32_t)(4294967296ULL / (1500u + ((r1 >> 4) & 0x3ffu)));
  hB[i] = r9 * 7u + r2;
  hBi[i] = (uint32_t)(4294967296ULL / (2300u + ((r2 >> 4) & 0x3ffu)));
  jx[i] = (9 << 16) + (int)(r1 >> 16) * 46;
  if (initial) jy[i] = (int)(r2 >> 16) * 84 + (28 << 16);
  else jy[i] = ((H + ((rxB[i] * 3) >> 5) + 3) << 16) + (int)(r2 >> 16) * 16;
  jvx[i] = 0;
  jvy[i] = 0;
  cc[i] = 0;
  cp[i] = 0;
  glow[i] = 0;
  spd[i] = 0;
  live[i] = 1;
  fade[i] = (int16_t)fd;
  ns[i] = 0;
  setStrands(i);
  geometry(i);
  for (int j = 0; j < NST; j++) hang(i, j);
}

static void initSnow() {
  for (int n = 0; n < SNOW; n++) {
    sx[n] = (int)(rnd32() >> 16) * 64;
    sy[n] = (int)(rnd32() >> 16) * 128;
    sph[n] = rnd32();
    const uint32_t h = hash2((uint32_t)n, 9u);
    sinc[n] = 6000000u + ((h >> 12) % 6000000u);
    sv[n] = (SNOWV[n % 3] * (192 + (int)((h >> 24) % 128u))) >> 8;
  }
}

// ---- the world -------------------------------------------------------------------

static void tick() {
  w1 += 42000000u;
  w2 += 24700000u;
  for (int n = 0; n < SNOW; n++) {
    sph[n] += sinc[n];
    sx[n] += (SIN[sph[n] >> 22] * 90) >> 14;
    sy[n] += sv[n];
    if (sy[n] > ((H + 3) << 16)) {
      sy[n] -= (H + 6) << 16;
      sx[n] = (int)(rnd32() >> 16) * 64;
    }
  }
  for (int i = 0; i < NJ; i++) {
    if (!live[i]) continue;
    if (i < N) {
      if (fade[i] < 256) fade[i] = (int16_t)imin(256, fade[i] + FADE_STEP);
    } else {
      fade[i] = (int16_t)(fade[i] - FADE_STEP);
      if (fade[i] <= 0) {
        live[i] = 0;
        fade[i] = 0;
        continue;
      }
    }
    const int layer = layerOf[i];
    ph[i] += inc[i];
    psi[i] += psiInc[i];
    hA[i] += hAi[i];
    hB[i] += hBi[i];

    // the bell shuts and the water goes out behind it
    const int c0 = CT[ph[i] >> 22];
    const int c = (c0 * sq) >> 8;
    const int dcc = c - cp[i];
    cp[i] = (int16_t)c;
    cc[i] = (int16_t)((c0 * (100 + ((sq * 154) >> 8))) >> 8);
    int gl = glow[i] - 3;
    if (c > gl) gl = c;
    glow[i] = (int16_t)(gl < 0 ? 0 : gl);
    int vx = jvx[i], vy = jvy[i];
    if (dcc > 0) {
      const int k = ((dcc * KICK[layer]) * kickK) >> 8;
      const int t = (SIN[hA[i] >> 22] * 40 + SIN[hB[i] >> 22] * 22) >> 14;
      vx += (k * SIN[t & 1023]) >> 14;
      vy -= (k * SIN[(t + 256) & 1023]) >> 14;
    }
    vx -= (vx * GAM) >> 16;
    vy += ((SINK - vy) * GAM) >> 16;
    const int xl = jx[i];
    if (xl < (7 << 16)) vx += ((7 << 16) - xl) >> 11;
    else if (xl > (57 << 16)) vx -= (xl - (57 << 16)) >> 11;
    jvx[i] = vx;
    jvy[i] = vy;
    jx[i] += vx;
    jy[i] += vy;
    const int av = (vy < 0 ? -vy : vy) + ((vx < 0 ? -vx : vx) >> 1);
    int target = av >> 7;
    if (target > 256) target = 256;
    spd[i] = (int16_t)(spd[i] + ((target - spd[i]) >> 4));
    geometry(i);

    // the tentacles
    const int n = ns[i];
    const int na = ARMS[layer];
    const int g1 = (int)(w1 >> 22) + i * 173, g2 = (int)(w2 >> 22) + i * 91;
    int tipMax = -2147483647;
    for (int jj = 0; jj < n + na; jj++) {
      const int j = jj < n ? jj : NSA + (jj - n);
      anchor(i, j);
      int o = (i * NST + j) * NP * 4;
      pts[o] = ANX;
      pts[o + 1] = ANY;
      int lx = ANX, ly = ANY;
      const int L = ALEN, L2 = L * L, amp = AAMP;
      const int pj = PHJ[j & 15];
      for (int k = 1; k < NP; k++) {
        o += 4;
        int x = pts[o], y = pts[o + 1];
        int wx = x - pts[o + 2], wy = y - pts[o + 3];
        wx -= (wx * DR) >> 8;
        wy -= (wy * DR) >> 8;
        const int a1 = SIN[(g1 + pj + k * 83) & 1023], a2 = SIN[(g2 - j * 61 + k * 47) & 1023];
        const int lat = ((a1 * 5 + a2 * 3) * amp * k) >> 20;
        pts[o + 2] = x;
        pts[o + 3] = y;
        x += wx + lat;
        y += wy + SINKG;
        int dx = x - lx, dy = y - ly;
        dx = dx > 32000 ? 32000 : dx < -32000 ? -32000 : dx;
        dy = dy > 32000 ? 32000 : dy < -32000 ? -32000 : dy;
        const int d2 = dx * dx + dy * dy;
        if (d2 > L2) {
          const int r = (int)isqrt((uint32_t)d2);
          x = lx + (dx * L) / r;
          y = ly + (dy * L) / r;
        }
        pts[o] = x;
        pts[o + 1] = y;
        lx = x;
        ly = y;
      }
      if (ly > tipMax) tipMax = ly;
    }
    // gone off the top, or sunk away below: a new one comes in from underneath
    if (i < N && ((jy[i] < -(3 << 16) && tipMax < -3072) || jy[i] > ((H + 90) << 16))) spawn(i, false, 256);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bellK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &strandsK, 6.0f, 16.0f, 10.0f / 48.0f);
  PFParams::apply(input, 2, &squeezeK, 0.3f, 1.0f, 0.7f / 48.0f);
  PFParams::apply(input, 3, &crowdK, 3.0f, 9.0f, 6.0f / 48.0f);
  if (!pts || !fb) return;
  const int bq = PFMath::ifloor(bellK * 256.0f + 0.5f);
  int s = PFMath::ifloor(strandsK + 0.5f);
  s = s < 6 ? 6 : s > 16 ? 16 : s;
  int n = PFMath::ifloor(crowdK + 0.5f);
  n = n < 3 ? 3 : n > 9 ? 9 : n;
  const int bpos = bq > 0 ? bq : 0;
  sq = PFMath::ifloor(squeezeK * 256.0f + 0.5f);
  asp = bq < 0 ? 243 + ((bq * 115) >> 8) : 243 + ((bq * 192) >> 8);
  wsc = bq < 0 ? 256 - ((bq * 56) >> 8) : 256 - ((bq * 72) >> 8);
  kickK = 256 + ((bq * 70) >> 8);
  kx = 115 - ((bq * 30) >> 8);
  ky = 100 + (bq < 0 ? (bq * 34) >> 8 : (bq * 46) >> 8);
  ke = bpos < 64 ? 0 : bpos < 128 ? 1 : bpos < 192 ? 2 : 3;
  linkFrac = ((90 + (s - 6) * 9) * (256 + ((bq * 56) >> 8))) >> 8;
  const int fr = 256 - ((bq * 90) >> 8);
  const int ck = n <= 3 ? 256 : 640 / n;
  N = n;

  if (!ready) {
    S = s;
    fringe = fr;
    crowdQ = ck;
    initSnow();
    for (int i = 0; i < n; i++) spawn(i, true, 256);
    for (int t = 0; t < PRE_TICKS; t++) tick();
    ready = true;
    acc = 0;
    return;
  }
  if (s != S || fr != fringe || ck != crowdQ) {
    S = s;
    fringe = fr;
    crowdQ = ck;
    for (int i = 0; i < NJ; i++) {
      if (!live[i]) continue;
      const int old = ns[i];
      setStrands(i);
      for (int j = old; j < ns[i]; j++) hang(i, j);
    }
  }
  for (int i = 0; i < n; i++)
    if (!live[i]) spawn(i, true, 0);

  const int us = (int)(dt * 1000000.0f + 0.5f);
  acc += us;
  int steps = 0;
  while (acc >= TICK_US && steps < 6) {
    acc -= TICK_US;
    tick();
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

// ---- the frame -------------------------------------------------------------------

// one soft stamp at (X, Y) in Q10 LED, with colour amplitude r g b in 0..300
static void splat(int X, int Y, int k, int r, int g, int b) {
  const int ks = KSIZE[k];
  const int sxx = k == 0 ? X + 512 : X, syy = k == 0 ? Y + 512 : Y;
  const int bx = (sxx >> 10) - 1, by = (syy >> 10) - 1;
  const uint8_t* tab = k == 0 ? STAMP0 : STAMP1;
  int t = (((syy >> 7) & 7) * 8 + ((sxx >> 7) & 7)) * ks * ks;
  for (int q = 0; q < ks; q++) {
    const int py = by + q;
    if (py < 0 || py >= H) {
      t += ks;
      continue;
    }
    for (int p = 0; p < ks; p++, t++) {
      const int px = bx + p;
      const int w = tab[t];
      if (w == 0 || px < 0 || px >= W) continue;
      uint8_t* d = fb + (py * W + px) * 3;
      int v = d[0] + ((w * r) >> 8);
      d[0] = (uint8_t)(v > 255 ? 255 : v);
      v = d[1] + ((w * g) >> 8);
      d[1] = (uint8_t)(v > 255 ? 255 : v);
      v = d[2] + ((w * b) >> 8);
      d[2] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

static void drawBell(int i, int G) {
  const int layer = layerOf[i];
  const int rxq = grx[i], ryq = gry[i], eq = ge[i];
  const int cxq = jx[i] >> 12, cyq = jy[i] >> 12;
  const int gl = glow[i];
  const int Gt = (G * (190 + ((gl * 80) >> 8))) >> 8;
  const int X0 = imax(0, ((cxq - ((rxq * 3) >> 1)) >> 4) - 1), X1 = imin(W - 1, ((cxq + ((rxq * 3) >> 1)) >> 4) + 2);
  const int Y0 = imax(0, ((cyq - ((ryq * 3) >> 1)) >> 4) - 1), Y1 = imin(H - 1, ((cyq + eq + 64) >> 4) + 1);
  if (X1 < X0 || Y1 < Y0) return;

  // colours: rim, interior, gonad, from the palette, by the jelly's brightness
  const int pb = palOf[i] * 12;
  const int tw = layer == 2 ? 1 : 0;
  const uint8_t* wi = WI[tw];
  const uint8_t* wr = WR[tw];
  for (int q = 0; q < 160; q++) {
    const int s = q * 4 + 2;
    const int a = wi[s], b = wr[s];
    for (int c = 0; c < 3; c++) {
      const int v = (((PAL[pb + 3 + c] * a + PAL[pb + c] * b) >> 8) * Gt) >> 8;
      RAMP[q * 3 + c] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
  const int gr = (PAL[pb + 9] * Gt) >> 8, gg = (PAL[pb + 10] * Gt) >> 8, gb = (PAL[pb + 11] * Gt) >> 8;

  // the canals: eight, dark, sliding round as the bell turns
  const int psiq = (int)((psi[i] >> 22) & 127u);
  for (int q = 0; q <= 512; q++) {
    const int phi = ACOS[q];
    const int m1 = (phi + psiq) & 127, m2 = (psiq - phi) & 127;
    const int d1 = m1 > 64 ? 128 - m1 : m1, d2 = m2 > 64 ? 128 - m2 : m2;
    int d = CANB[d1] + CANB[d2];
    if (d > 255) d = 255;
    CAN[q] = (uint8_t)((d * 215) >> 8);
  }

  // per column: how far across the bell it is, and where its margin hangs
  const int nc = X1 - X0 + 1;
  const int16_t* powu = POWU[ke];
  for (int c = 0; c < nc; c++) {
    const int dxq = ((X0 + c) << 4) - cxq;
    const int ad = dxq < 0 ? -dxq : dxq;
    int uq = (ad << 7) / rxq;
    if (uq > 191) uq = 191;
    COLA[c] = powu[uq];
    COLU[c] = (int16_t)(dxq < 0 ? -uq : uq);
    COLY[c] = cyq + (uq < 128 ? (eq * SQ128[uq]) >> 8 : 0);
    const int g = (uq * uq * 256) / 3000;
    COLG[c] = (int16_t)(g > 1023 ? 1023 : g);
  }
  const int invRy = (128 << 16) / ryq;
  const int16_t* bv = BV[ke];
  for (int Y = Y0; Y <= Y1; Y++) {
    const int Yq = Y << 4;
    uint8_t* d = fb + (Y * W + X0) * 3;
    for (int c = 0; c < nc; c++, d += 3) {
      const int A = COLA[c];
      if (A >= 400) continue;
      const int vq = ((COLY[c] - Yq) * invRy) >> 16;
      if (vq < -32 || vq > 191) continue;
      const int s = A + bv[vq + 32];
      if (s >= 560) continue;
      const int q3 = (s >> 2) * 3;
      int r = RAMP[q3], g = RAMP[q3 + 1], b = RAMP[q3 + 2];
      if (s < 330) {
        int si = ((COLU[c] * WT[vq + 32]) >> 6) + 256;
        si = si < 0 ? 0 : si > 512 ? 512 : si;
        const int dk = (CAN[si] * CMASK[s >> 2]) >> 8;
        if (dk > 0) {
          r = (r * (256 - dk)) >> 8;
          g = (g * (256 - dk)) >> 8;
          b = (b * (256 - dk)) >> 8;
        }
        const int gs = COLG[c] + GVT[vq + 32];
        if (gs < 640) {
          const int w = RING[gs];
          if (w) {
            r += (gr * w) >> 8;
            g += (gg * w) >> 8;
            b += (gb * w) >> 8;
          }
        }
      }
      int v = d[0] + r;
      d[0] = (uint8_t)(v > 255 ? 255 : v);
      v = d[1] + g;
      d[1] = (uint8_t)(v > 255 ? 255 : v);
      v = d[2] + b;
      d[2] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

static void drawStrands(int i, int G) {
  const int layer = layerOf[i];
  const int n = ns[i], na = ARMS[layer];
  const int pb = palOf[i] * 12;
  const int kn = (layer == 0 && n <= 9) ? 1 : 0;
  const int amp = AMPK[kn];
  const int Gt = (G * (205 + ((glow[i] * 50) >> 8))) >> 8;
  const int tr = (((PAL[pb + 6] * Gt) >> 8) * amp) >> 8, tg = (((PAL[pb + 7] * Gt) >> 8) * amp) >> 8, tb = (((PAL[pb + 8] * Gt) >> 8) * amp) >> 8;
  const int ar = (((PAL[pb + 9] * Gt) >> 8) * AMPK[1]) >> 10, ag = (((PAL[pb + 10] * Gt) >> 8) * AMPK[1]) >> 10, ab = (((PAL[pb + 11] * Gt) >> 8) * AMPK[1]) >> 10;
  const int bc = (((int)(ph[i] >> 24) * 3) >> 1) - 40;
  for (int jj = 0; jj < n + na; jj++) {
    const bool arm = jj >= n;
    const int j = arm ? NSA + (jj - n) : jj;
    const int jo = PHJ[j & 15] & 63;
    int o = (i * NST + j) * NP * 4;
    int m0 = 0;
    for (int k = 0; k < NP; k++, o += 4) {
      const int t = (k * 256) / (NP - 1);
      int dd = t - bc - jo;
      dd = dd < 0 ? -dd : dd;
      const int bump = dd >= 90 ? 0 : 256 - ((dd * 256) / 90);
      const int m1 = arm ? 200 + ((bump * 40) >> 8) : ((256 - ((t * 150) >> 8)) * (176 + ((bump * 112) >> 8))) >> 8;
      if (k > 0) {
        const int x0 = pts[o - 4], y0 = pts[o - 3], dx = pts[o] - x0, dy = pts[o + 1] - y0;
        const int adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
        const int len = adx > ady ? adx + (ady >> 1) : ady + (adx >> 1);
        const int cnt = 1 + ((len * 5) >> 13);
        for (int s = 0; s < cnt; s++) {
          const int m = m0 + (((m1 - m0) * s) / cnt);
          if (arm) splat(x0 + ((dx * s) / cnt), y0 + ((dy * s) / cnt), 1, (ar * m) >> 8, (ag * m) >> 8, (ab * m) >> 8);
          else splat(x0 + ((dx * s) / cnt), y0 + ((dy * s) / cnt), kn, (tr * m) >> 8, (tg * m) >> 8, (tb * m) >> 8);
        }
      }
      m0 = m1;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb || !pts) {
    PFCanvas::present();
    return;
  }
  for (int p = 0; p < W * H * 3; p++) fb[p] = 0;
  for (int n = 0; n < SNOW; n++) {
    const int a = SNOWA[n % 3];
    splat(sx[n] >> 6, sy[n] >> 6, 0, (a * 190) >> 8, (a * 225) >> 8, a);
  }
  for (int i = 0; i < NJ; i++) {
    if (!live[i]) continue;
    const int G = (LGAIN[layerOf[i]] * fade[i]) >> 8;
    drawBell(i, G);
    drawStrands(i, G);
  }
  const uint8_t* s = fb;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, s += 3) PFCanvas::setPixel(x, y, s[0], s[1], s[2]);
  PFCanvas::present();
}
}  // namespace BellJet
