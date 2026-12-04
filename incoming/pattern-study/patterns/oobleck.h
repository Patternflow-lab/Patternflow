// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Oobleck
// Author:  patternflow-lab
// Lineage: oobleck, the cornstarch and water suspension that stiffens under shear (named in Dr. Seuss, Bartholomew and the Oobleck, 1949, year from memory), and the fingers it grows on a vibrating loudspeaker, a museum demonstration; the rules for the fingers and the drawing original, pattern round 346
// Twin:    incoming/pattern-study/patterns/oobleck.js (the JavaScript is the source of truth)
//
// The device's copy of Oobleck, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers: a 64-column puddle, up to 16 fingers and 8
// drops, stepped 60 times a second from the microsecond clock, with every
// random number one esp_random() draw in the order the JavaScript draws
// Math.random(). A tick costs about 16 fingers by a dozen operations and a
// 64-cell diffusion. Drawing writes each finger a row at a time into one
// 8 KB level buffer (a span of a few LED a row, its edge pixels weighted by
// coverage), then one pass over the 8192 LED turns a level into a colour with
// two table reads and three multiplies. setup() builds a 1024-step sine from a
// rational approximation by long division, a 768-byte colour ramp, a ring
// radius table for the cone and a few small profiles. No libm call runs after
// setup(), nothing is allocated after it, and the statics come to about 8 KB
// beside the level buffer PFMem gives setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Oobleck {
const char* NAME = "Oobleck";
const char* const KNOB_LABELS[4] = {"Drive", "Starch", "Burst", "Droop"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t TICK_US = 16667;
constexpr int PRE_TICKS = 420;
constexpr int YB0 = 113;
constexpr int PMAX = 16;
constexpr int DMAX = 8;
constexpr int TH = 170;
constexpr int THS = 210;
constexpr int HDIV = 1024 - TH;
constexpr int HREST = 1536;
constexpr int HFMIN = 640;
constexpr int HFMAX = 3000;
constexpr int HMIN = 40;
constexpr int DROP_H = 960;
constexpr int GRAV = 10;

constexpr uint32_t HA_INC = 1929455u;
constexpr uint32_t HB_INC = 13506186u;
constexpr uint32_t HC_INC = 5225021u;
constexpr uint32_t HD_INC = 52250210u;
constexpr uint32_t TM1_INC = 1733239u;
constexpr uint32_t TM2_INC = 3999038u;
constexpr uint32_t TR1_INC = 510385280u;
constexpr uint32_t TR2_INC = 809601335u;
constexpr uint32_t SH_INC = 957061879u;
constexpr uint32_t WHIP_INC = 143165577u;

// knobs, opening where the Lab opens them
float drive = 0.4f;
float starch = 2.0f;
float burst = 0.0f;
float droop = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
uint8_t BQ[256];       // how a finger bends along its length
uint8_t WPROF[256];    // its width from root to tip, Q8
uint8_t CAPT[16];      // a round tip, Q8
uint8_t DOUGH[256 * 3];
uint8_t TINTA[64];
uint8_t BGX[64 * 3];
uint8_t RD[64 * 16];
uint8_t RING[64];
uint8_t* img = nullptr;  // one level per LED, from setup()
uint8_t trow[FRAME_H];
int32_t trem[64];

const int FIL[8] = {150, 100, 64, 38, 20, 8, 3, 0};
const int SHADE[16] = {255, 250, 236, 214, 194, 176, 158, 140, 124, 108, 94, 80, 68, 58, 52, 60};
const int AO[16] = {150, 164, 178, 192, 204, 216, 226, 235, 242, 247, 251, 253, 255, 255, 255, 255};
const int PUDL[16] = {214, 190, 168, 146, 126, 108, 94, 82, 72, 64, 58, 52, 48, 44, 42, 40};
const int KERN[7] = {1, 2, 3, 4, 3, 2, 1};
const int PUR[3] = {150, 64, 255};
const int TEA[3] = {24, 226, 208};
const int DB[48] = {
  142, 152, 178, 72, 78, 102, 46, 50, 70, 36, 39, 56, 30, 32, 48, 27, 29, 44, 25, 27, 41, 23, 25, 38,
  21, 23, 35, 19, 21, 32, 17, 19, 29, 15, 17, 26, 13, 14, 22, 11, 12, 19, 9, 10, 16, 7, 8, 13,
};

// model state
bool ready = false;
int32_t acc = 0;
uint32_t ha = 0x02000000u, hb = 0x8d2c1a77u, hc = 0x5a3ec4d1u, hd = 0x2468ace0u;
uint32_t tm1 = 0x5851f42du, tm2 = 0x14057b7eu, tr1 = 0x01234567u, tr2 = 0x089abcdeu, shc = 0, rph = 0;
int bt = 12, be = 0, E = 0, eh = 0, shk = 0, gv = 800, gt = 800, gc = 1;
int scale = 720, wb = 60, nmax = 9, hms = 1580, kb = 27, bq = 0, re = 2, sag = 8;
int16_t hf[64];

uint8_t pact[PMAX];
int32_t px[PMAX], pH[PMAX], pHp[PMAX], pw[PMAX], pwx[PMAX], pwxT[PMAX], pwe[PMAX];
int32_t pep[PMAX], pf[PMAX], pfw[PMAX], pamp[PMAX], plean[PMAX], pdir[PMAX], psf[PMAX];
uint32_t pph[PMAX], pinc[PMAX];

uint8_t dact[DMAX], dbn[DMAX];
int32_t dx[DMAX], dy[DMAX], dvx[DMAX], dvy[DMAX], dr[DMAX];

inline int isqrt(int n) {
  int v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

inline int iabs(int v) { return v < 0 ? -v : v; }

void setup() {
  // sine by Bhaskara's rational approximation, long division in 15 bits
  for (int i = 0; i <= 512; i++) {
    const int u = i * (512 - i);
    const int den = 1310720 - 4 * u;
    int rem = u << 4, q = 0;
    for (int b = 0; b < 15; b++) {
      rem <<= 1;
      q <<= 1;
      if (rem >= den) { rem -= den; q |= 1; }
    }
    SIN[i] = (int16_t)((q + 1) >> 1);
  }
  for (int i = 513; i < 1024; i++) SIN[i] = (int16_t)(-SIN[i - 512]);
  for (int t = 0; t < 256; t++) {
    BQ[t] = (uint8_t)((t * t) >> 8);
    WPROF[t] = (uint8_t)(256 - ((t * 56) >> 8));
  }
  for (int k = 0; k < 16; k++) {
    const int a = 2 * k + 1;
    const int v = isqrt((1024 - (32 - a) * (32 - a)) << 6);
    CAPT[k] = (uint8_t)(v > 255 ? 255 : v);
  }
  {
    static const int A[5][4] = {{0, 1, 2, 6}, {40, 32, 44, 100}, {110, 118, 138, 190}, {200, 226, 234, 250}, {255, 255, 255, 255}};
    for (int l = 0; l < 256; l++) {
      int s = 0;
      while (s < 3 && l > A[s + 1][0]) s++;
      for (int c = 0; c < 3; c++)
        DOUGH[l * 3 + c] = (uint8_t)(A[s][c + 1] + (((A[s + 1][c + 1] - A[s][c + 1]) * (l - A[s][0])) / (A[s + 1][0] - A[s][0])));
    }
  }
  for (int h = 0; h < 64; h++) TINTA[h] = (uint8_t)(h < 48 ? (((48 - h) * (48 - h) * 240) / 2304) : 0);
  for (int x = 0; x < 64; x++) {
    const int w = ((64 - x) * (64 - x)) >> 8;
    BGX[x * 3] = (uint8_t)(2 + ((w * 5) >> 4));
    BGX[x * 3 + 1] = (uint8_t)(3 + ((w * 6) >> 4));
    BGX[x * 3 + 2] = (uint8_t)(9 + ((w * 12) >> 4));
  }
  for (int x = 0; x < 64; x++)
    for (int d = 0; d < 16; d++) {
      const int ddx = iabs(2 * x - 63), ddy = (d + 18) * 2;
      RD[x * 16 + d] = (uint8_t)isqrt(ddx * ddx + ddy * ddy);
    }
  for (int k = 0; k < 64; k++) {
    int s = (SIN[(k * 16) & 1023] + 16384) >> 7;
    if (s > 255) s = 255;
    RING[k] = (uint8_t)((s * s) >> 8);
  }
  img = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  for (int i = 0; i < FRAME_W * FRAME_H; i++) img[i] = 0;
  for (int i = 0; i < 64; i++) hf[i] = (int16_t)HREST;
}

inline void spawn(int ed) {
  int i = -1;
  for (int k = 0; k < PMAX; k++)
    if (!pact[k]) { i = k; break; }
  if (i < 0) return;
  const int pfwv = 218 + (int)((((esp_random() >> 24) * 76u)) >> 8);
  const int wq = (wb * pfwv) >> 8;
  int c = 0;
  bool ok = false;
  for (int a = 0; a < 6 && !ok; a++) {
    c = (int)(esp_random() >> 22);
    const int lo = wq + 24, hi = 1023 - wq - 24;
    if (c < lo) c = lo;
    if (c > hi) c = hi;
    ok = true;
    for (int j = 0; j < PMAX; j++) {
      if (!pact[j]) continue;
      const int gap = (((pwe[j] + wq) * 5) >> 2) + 16;
      if (iabs(c - px[j]) < gap) { ok = false; break; }
    }
  }
  if (!ok) return;
  pact[i] = 1;
  px[i] = c;
  pH[i] = 24;
  pHp[i] = 24;
  pw[i] = wq;
  pwx[i] = 0;
  pwxT[i] = 0;
  pwe[i] = wq;
  pfw[i] = pfwv;
  pep[i] = ed;
  pf[i] = 160 + (int)(((esp_random() >> 24) * 96u) >> 8);
  const int fm = 205 + (int)(((esp_random() >> 24) * 153u) >> 8);
  pinc[i] = (WHIP_INC >> 8) * (uint32_t)fm;
  pph[i] = esp_random();
  pdir[i] = (esp_random() >> 31) ? 1 : -1;
  pamp[i] = 0;
  plean[i] = 0;
  psf[i] = 0;
}

// the centre line of finger i at t (0 root .. 255 tip), Q4
inline int centre(int i, int t) {
  const int b = BQ[t];
  const int idx = (int)(((pph[i] >> 22) + (uint32_t)(t * 3)) & 1023u);
  return px[i] + ((plean[i] * b) >> 8) + ((((pamp[i] * b) >> 8) * SIN[idx]) >> 14);
}

inline void bump(int x16, int v, int sh) {
  const int c = x16 >> 4;
  for (int k = -3; k <= 3; k++) {
    int col = c + k;
    col = col < 0 ? 0 : col > 63 ? 63 : col;
    int h = hf[col] + ((v * KERN[k + 3]) >> sh);
    h = h < HFMIN ? HFMIN : h > HFMAX ? HFMAX : h;
    hf[col] = (int16_t)h;
  }
}

void tick() {
  ha += HA_INC;
  hb += HB_INC;
  hc += HC_INC;
  hd += HD_INC;
  tm1 += TM1_INC;
  tm2 += TM2_INC;
  tr1 += TR1_INC;
  tr2 += TR2_INC;
  shc += SH_INC;

  // the drive: a hum that wanders, and thumps
  const int sa = SIN[ha >> 22];
  if (--gc <= 0) {
    gt = 420 + (int)(((esp_random() >> 22) * 604u) >> 10);
    gc = 24 + (int)(esp_random() % 40u);
  }
  gv += (gt - gv) >> 4;
  int hum = 720 + ((150 * sa) >> 14) + ((120 * SIN[hb >> 22]) >> 14) + ((80 * SIN[hc >> 22]) >> 14) + ((60 * SIN[hd >> 22]) >> 14);
  hum = (hum * gv) >> 10;
  if (sa < -12700) hum = (hum * (1024 - (((-sa - 12700) * 285) >> 10))) >> 10;
  if (--bt <= 0) {
    const int thump = 700 + (int)(((esp_random() >> 22) * 500u) >> 10);
    if (sa >= -12700) be = thump;
    bt = ((esp_random() & 3u) == 0) ? 18 : 66 + (int)(esp_random() % 66u);
  } else if (be > 0) {
    be -= (be >> 5) + 1;
    if (be < 0) be = 0;
  }
  const int env = (hum * (256 - ((bq * 180) >> 8)) + be * bq) >> 8;
  int e = (env * scale) >> 10;
  if (e > 1280) e = 1280;
  E = e;
  int ehn = eh - re;
  if (e > ehn) ehn = e;
  eh = ehn;
  shk = e > 600 ? ((SIN[shc >> 22] * (e - 600)) / 4194304) : 0;
  rph += (uint32_t)(4 + (e >> 6));

  // the puddle flows (walls turn it back) and settles toward its depth
  int prev = hf[0];
  for (int i = 0; i < 64; i++) {
    const int cur = hf[i];
    const int l = i > 0 ? prev : cur;
    const int r = i < 63 ? hf[i + 1] : cur;
    hf[i] = (int16_t)(cur + ((l + r - 2 * cur) / 4) + ((HREST - cur) / 64));
    prev = cur;
  }

  // the fingers
  int nAct = 0;
  for (int i = 0; i < PMAX; i++) {
    if (!pact[i]) continue;
    nAct++;
    int ep = pep[i] - re;
    if (e > ep) ep = e;
    pep[i] = ep;
    const int d = ep - TH;
    int ht = d > 0 ? ((((d * hms) / HDIV) * pf[i]) >> 8) : 0;
    if (ht > 1600) ht = 1600;
    int ph = pH[i];
    const int before = ph;
    if (ph < ht) {
      int up = 20 + ((ht - ph) >> 3);
      if (up > 80) up = 80;
      if (up > ht - ph) up = ht - ph;
      ph += up;
    } else if (ph > ht) {
      int dn = ph - ht;
      if (dn > sag) dn = sag;
      ph -= dn;
    }
    pH[i] = ph;
    const int pxi = px[i];
    // the paste it takes from the puddle going up, and gives back going down
    if (ph > before) bump(pxi, -((ph - before) * pw[i]), 11);
    else if (ph < before) bump(pxi, (before - ph) * pw[i], 9);
    int hp = pHp[i] - 1;
    if (ph > hp) hp = ph;
    pHp[i] = hp;
    int sf = hp > 64 ? (((hp - ph) * 256) / hp) : 0;
    sf = sf > 256 ? 256 : sf;
    psf[i] = sf;
    const int leanT = pdir[i] * ((sf * ph * 130) >> 16);
    plean[i] += (leanT - plean[i]) >> 3;
    const int ea = e < 256 ? e * 2 : 512 + (((e - 256) * 2) / 3);
    int A = (((ph * kb) >> 8) * ea) >> 10;
    A = (A * (256 - sf)) >> 8;
    pamp[i] += (A - pamp[i]) >> 2;
    const int pwt = (wb * pfw[i]) >> 8;
    pw[i] += (pwt - pw[i]) / 16;
    pwx[i] += (pwxT[i] - pwx[i]) / 8;
    if (pwxT[i] > 0) pwxT[i] -= (pwxT[i] >> 8) + 1;
    if (pwxT[i] < 0) pwxT[i] = 0;
    pwe[i] = pw[i] + pwx[i];
    pph[i] += pinc[i];

    // a long finger can shed a drop from its tip
    if (ph > DROP_H && e > 520 && sf < 64 && (int)(esp_random() & 1023u) < 5) {
      int k = -1;
      for (int q = 0; q < DMAX; q++)
        if (!dact[q]) { k = q; break; }
      if (k >= 0) {
        const int tipx = centre(i, 255);
        const int idx = (int)(((pph[i] >> 22) + (uint32_t)(255 * 3 + 256)) & 1023u);
        const int r = 40 + (pwe[i] >> 2);
        dact[k] = 1;
        dx[k] = tipx * 16;
        dy[k] = (YB0 * 256) - ph * 16;
        dvx[k] = (SIN[idx] * pamp[i]) >> 16;
        dvy[k] = -(40 + (int)((esp_random() >> 26) << 1));
        dr[k] = r;
        dbn[k] = 0;
        pH[i] = ph - r * 3;
        pHp[i] = pH[i];
      }
    }
    if (pH[i] < HMIN && ht < HMIN) {
      pact[i] = 0;
      nAct--;
      continue;
    }
    // a sagging finger crawls toward the nearest neighbour
    if (sf > 80) {
      int best = -1, bd = 224;
      for (int j = 0; j < PMAX; j++) {
        if (j == i || !pact[j]) continue;
        const int dd = iabs(px[j] - pxi);
        if (dd < bd) { bd = dd; best = j; }
      }
      if (best >= 0) px[i] += (px[best] > pxi ? 1 : -1) * (1 + (sf >> 7));
    }
  }

  // fingers that overlap run together: the softer one goes into the other
  for (int i = 0; i < PMAX; i++) {
    if (!pact[i]) continue;
    for (int j = i + 1; j < PMAX; j++) {
      if (!pact[j]) continue;
      const int lim = ((pwe[i] + pwe[j]) * 5) >> 3;
      if (iabs(px[i] - px[j]) >= lim) continue;
      int a = i, b = j;
      if (psf[i] > psf[j] || (psf[i] == psf[j] && pH[i] < pH[j])) { a = j; b = i; }
      pwxT[a] += pwe[b] >> 1;
      if (pwxT[a] > 120) pwxT[a] = 120;
      pact[b] = 0;
      nAct--;
    }
  }

  // drops
  for (int k = 0; k < DMAX; k++) {
    if (!dact[k]) continue;
    dvy[k] += GRAV;
    dx[k] += dvx[k];
    dy[k] += dvy[k];
    const int wall = dr[k] << 4;
    if (dx[k] < wall) { dx[k] = 2 * wall - dx[k]; dvx[k] = -dvx[k]; }
    else if (dx[k] > 16383 - wall) { dx[k] = 2 * (16383 - wall) - dx[k]; dvx[k] = -dvx[k]; }
    int col = dx[k] >> 8;
    col = col < 0 ? 0 : col > 63 ? 63 : col;
    const int gnd = YB0 * 256 - hf[col];
    const int rr = dr[k] << 4;
    if (dy[k] + rr > gnd) {
      if (e > THS && dbn[k] < 2) {
        dy[k] = gnd - rr;
        dvy[k] = -((dvy[k] * 5) >> 3);
        dbn[k]++;
      } else {
        bump(dx[k] >> 4, dr[k] * dr[k], 5);
        dact[k] = 0;
      }
    }
  }

  // new fingers come up while the drive is over the threshold
  int g = (eh - TH) * 2;
  g = g < 0 ? 0 : g > 1024 ? 1024 : g;
  const int nt = 2 + (((nmax - 2) * g) >> 10);
  if (eh > THS && nAct < nt && (esp_random() & 3u) == 0) spawn(eh);
}

inline float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &drive, 0.4f, 1.0f, 0.6f / 48.0f);
  PFParams::apply(input, 1, &starch, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &burst, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &droop, 0.02f, 1.0f, 0.98f / 48.0f);
  const int u1 = (int)((clampf(drive, 0.4f, 1.0f) - 0.4f) * (1024.0f / 0.6f) + 0.5f);
  const int u2 = (int)((clampf(starch, 1.0f, 3.0f) - 1.0f) * 512.0f + 0.5f);
  const int u3 = (int)(clampf(burst, 0.0f, 1.0f) * 1024.0f + 0.5f);
  const int dq = (int)(clampf(droop, 0.02f, 1.0f) * 256.0f + 0.5f);
  scale = 720 + ((u1 * 304) >> 10);
  wb = 30 + ((u2 * 60) >> 10);
  nmax = 11 - ((u2 * 7) >> 10);
  hms = 1750 - ((u2 * 340) >> 10);
  kb = 48 - ((u2 * 26) >> 10);
  bq = u3 >> 2;
  re = 2 + ((dq * dq * 60) >> 16);
  sag = 4 + re * 2;

  if (!ready) {
    for (int n = 0; n < PRE_TICKS; n++) tick();
    ready = true;
    return;
  }
  acc += (int32_t)((uint32_t)(dt * 1000000.0f + 0.5f));
  int steps = 0;
  while (acc >= TICK_US && steps < 8) {
    acc -= TICK_US;
    tick();
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

// one row of one shape, left edge L to right edge R in Q4 LED, lit from the left
inline void span(int y, int L, int R, int gain) {
  if (R <= L || R <= 0 || L >= 1024 || y < 0) return;
  int x0 = L >> 4, x1 = (R - 1) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > 63) x1 = 63;
  const int inv = (16 << 12) / (R - L);
  uint8_t* row = img + y * FRAME_W;
  for (int x = x0; x <= x1; x++) {
    const int lo = x << 4;
    const int hi = lo + 16 < R ? lo + 16 : R;
    const int lw = lo > L ? lo : L;
    const int c = hi - lw;
    int u = ((lo + 8 - L) * inv) >> 12;
    u = u < 0 ? 0 : u > 15 ? 15 : u;
    const int lv = (((SHADE[u] * gain) >> 8) * c) >> 4;
    if (lv > row[x]) row[x] = (uint8_t)lv;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  const int yB = YB0 + shk;
  const int e = E;

  // the puddle
  const int ampT = 150 + ((e * 250) >> 10);
  const int i1 = (int)(tr1 >> 22), i2 = (int)(tr2 >> 22);
  for (int x = 0; x < 64; x++) trem[x] = hf[x] + ((ampT * (SIN[(x * 53 + i1) & 1023] + SIN[(x * 131 - i2) & 1023])) >> 15);
  for (int x = 0; x < 64; x++) {
    const int hv = trem[x];
    const int n = hv >> 8, fr = (hv >> 4) & 15;
    const int sl = trem[x < 63 ? x + 1 : x] - trem[x > 0 ? x - 1 : x];
    int boost = sl >> 3;
    boost = boost > 40 ? 40 : boost < -40 ? -40 : boost;
    const int ytop = yB - n;
    for (int dd = 0; dd < n; dd++) {
      int lv = PUDL[dd > 15 ? 15 : dd];
      if (dd < 2) lv += boost;
      img[(ytop + dd) * FRAME_W + x] = (uint8_t)lv;
    }
    if (ytop > 0) {
      const int lv = PUDL[0] + boost;
      img[(ytop - 1) * FRAME_W + x] = (uint8_t)((lv * fr) >> 4);
    }
  }

  // the fingers
  for (int i = 0; i < PMAX; i++) {
    if (!pact[i]) continue;
    const int ph = pH[i];
    const int n = ph >> 4;
    if (n < 1) continue;
    int rc = px[i] >> 4;
    rc = rc < 0 ? 0 : rc > 63 ? 63 : rc;
    const int jr0 = hf[rc] >> 8;
    const int jStart = jr0 > 1 ? jr0 - 1 : 0;
    const int inv = (255 << 12) / n;
    const int pwev = pwe[i], sf = psf[i];
    const int lastGain = ((ph & 15) + 1) << 4;
    for (int j = jStart; j <= n; j++) {
      const int y = yB - 1 - j;
      if (y < 0) break;
      int t = (j * inv) >> 12;
      if (t > 255) t = 255;
      const int cx = centre(i, t);
      int hw = (pwev * WPROF[t]) >> 8;
      hw += (hw * ((sf * t) >> 9)) >> 8;
      const int fi = j - jStart;
      if (fi < 8) hw += (pwev * FIL[fi]) >> 8;
      const int r = n - j;
      int R = hw >> 4;
      R = R < 2 ? 2 : R;
      if (r < R) hw = (hw * CAPT[(r * 16) / R]) >> 8;
      int gain = AO[fi > 15 ? 15 : fi];
      if (r == 0) gain = (gain * lastGain) >> 8;
      span(y, cx - hw, cx + hw, gain);
    }
  }

  // the drops
  for (int k = 0; k < DMAX; k++) {
    if (!dact[k]) continue;
    const int cx = dx[k] >> 4, cy = (dy[k] >> 4) + shk * 16, r = dr[k];
    const int y0 = (cy - r) >> 4, y1 = (cy + r) >> 4;
    for (int y = y0; y <= y1; y++) {
      if (y >= yB) break;
      int dyr = y * 16 + 8 - cy;
      dyr = dyr < 0 ? -dyr : dyr;
      if (dyr >= r) continue;
      int q = 15 - ((dyr * 16) / r);
      q = q < 0 ? 0 : q;
      const int hw = (r * CAPT[q]) >> 8;
      span(y, cx - hw, cx + hw, 256);
    }
  }

  // the colour of the light from under the cone
  const int m = 128 + ((100 * SIN[tm1 >> 22]) >> 14) + ((27 * SIN[tm2 >> 22]) >> 14);
  const int t0 = (PUR[0] * (256 - m) + TEA[0] * m) >> 8, t1 = (PUR[1] * (256 - m) + TEA[1] * m) >> 8, t2 = (PUR[2] * (256 - m) + TEA[2] * m) >> 8;
  const int tintS = 150 + ((e * 50) >> 10);
  for (int y = 0; y < yB; y++) {
    const int hy = yB - 1 - y;
    trow[y] = (uint8_t)((TINTA[hy > 63 ? 63 : hy] * tintS) >> 8);
  }
  int ringAmp = 90 + ((e * 165) >> 10);
  if (ringAmp > 255) ringAmp = 255;
  const int rp = (int)(rph >> 4);

  for (int y = 0; y < FRAME_H; y++) {
    if (y < yB) {
      const int a = trow[y];
      for (int x = 0; x < FRAME_W; x++) {
        const int o = y * FRAME_W + x;
        const int v = img[o];
        if (v == 0) {
          PFCanvas::setPixel(x, y, BGX[x * 3], BGX[x * 3 + 1], BGX[x * 3 + 2]);
          continue;
        }
        img[o] = 0;
        const int k = v * 3;
        const int c0 = DOUGH[k], c1 = DOUGH[k + 1], c2 = DOUGH[k + 2];
        const int w = (v + 90) * 190;
        const int r0 = c0 + ((((t0 * w) >> 16) - c0) * a >> 8);
        const int r1 = c1 + ((((t1 * w) >> 16) - c1) * a >> 8);
        const int r2 = c2 + ((((t2 * w) >> 16) - c2) * a >> 8);
        PFCanvas::setPixel(x, y, (uint8_t)r0, (uint8_t)r1, (uint8_t)r2);
      }
    } else {
      const int dyy = y - yB;
      const int b = dyy * 3;
      for (int x = 0; x < FRAME_W; x++) {
        const int g = RING[((RD[x * 16 + dyy] * 8) - rp) & 63];
        const int a = (g * ringAmp) >> 8;
        int r0 = DB[b] + ((t0 * a) >> 8), r1 = DB[b + 1] + ((t1 * a) >> 8), r2 = DB[b + 2] + ((t2 * a) >> 8);
        if (dyy == 0) { r0 = DB[b] + (t0 >> 3); r1 = DB[b + 1] + (t1 >> 3); r2 = DB[b + 2] + (t2 >> 3); }
        PFCanvas::setPixel(x, y, (uint8_t)(r0 > 255 ? 255 : r0), (uint8_t)(r1 > 255 ? 255 : r1), (uint8_t)(r2 > 255 ? 255 : r2));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Oobleck
