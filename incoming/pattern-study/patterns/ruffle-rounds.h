// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ruffle Rounds
// Author:  patternflow-lab
// Lineage: crocheted hyperbolic planes (Daina Taimina, 2001, year from memory), where one stitch in a few is doubled so the circumference outruns the radius; the arc-length table, the stitches and the drawing original, pattern round 345
// Twin:    incoming/pattern-study/patterns/ruffle-rounds.js (the JavaScript is the source of truth)
//
// The device's copy of Ruffle Rounds, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic on tables setup()
// builds: the radius and angle of every LED of the tilted ground (84 rows), a
// log-radius that says which round a radius falls in, a 1024-step sine, the
// stitch shapes for 16 degrees of loft, and the arc-length table that turns a
// round's stitch count into the steepest slope of its waves. A round is a few
// integers (count, wave height and phase, yarn). A LED of the cloth costs two
// reads of the ground, a wave from two table reads, a stitch from one, and
// three multiplies for the yarn; a LED of felt costs one table read and a
// hash. No libm call runs after setup(), nothing is allocated, and the
// statics come to about 24 KB. The clocks are 32-bit integers that wrap by
// themselves, and every random number is one 32-bit draw, four a round.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RuffleRounds {
const char* NAME = "Ruffle Rounds";
const char* const KNOB_LABELS[4] = {"Increase", "Stripe", "Loft", "Slant"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int Y0 = 26;
constexpr int ROWS = 84;
constexpr int32_t RING_US = 7000000;
constexpr int NLOFT = 16;
constexpr int SW = 6;

constexpr float YC = 71.5f;
constexpr float LAM = 1.25f;
constexpr float RREF = 26.2f;
constexpr float TILT = 0.88f;

// knobs, opening where the Lab opens them
float increase = 0.0f;
float stripe = 2.0f;
float loft = 0.0f;
float slant = 0.06f;

int16_t SIN[1024];
uint8_t RHO[64 * ROWS];
uint16_t TH[64 * ROWS];
int16_t LOGK[256];
uint8_t FADE[256], COLF[256];
uint8_t ROWV[128], COLV[64], SHAD[16], NZ[256];
int16_t QT[64];
int16_t CT[257];
uint8_t VT[NLOFT * 256];
int CFLAT256 = 0;

static const int YARN[3][3] = {{246, 234, 204}, {150, 28, 38}, {208, 152, 30}};

// the rounds, the last 32 kept
uint8_t cnt[32], rcol[96], mm[32];
uint16_t offs[32], psi[32], seed[32];
int16_t amp[32], zc[32], dpsi[32];
bool ready = false;
int kcur = 0;
int32_t rt = 0, ringUs = RING_US;
int curYarn = 0, bandLeft = 0, tint = 0, warm = 0;
int incQ = 0, stripeQ = 512, loftQ = 0, slantQ = 0;
uint32_t oL1 = 0x2545f491u, oL2 = 0x6a09e667u;

static inline int rnd(float x) { return PFMath::ifloor(x + 0.5f); }
static inline float sstepF(float a, float b, float r) {
  float t = (r - a) / (b - a);
  t = t < 0.0f ? 0.0f : t > 1.0f ? 1.0f : t;
  return t * t * (3.0f - 2.0f * t);
}

void setup() {
  for (int i = 0; i < 1024; i++) SIN[i] = (int16_t)rnd(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f);
  const float lnl = logf(LAM);
  CFLAT256 = rnd((TWO_PI / lnl) * 256.0f);
  for (int y = 0; y < ROWS; y++)
    for (int x = 0; x < 64; x++) {
      const float X = (float)x - 31.5f;
      const float Y = ((float)(y + Y0) - YC) / TILT;
      int r = rnd(8.0f * sqrtf(X * X + Y * Y));
      RHO[y * 64 + x] = (uint8_t)(r > 255 ? 255 : r);
      TH[y * 64 + x] = (uint16_t)(rnd(atan2f(Y, X) / TWO_PI * 1024.0f) & 1023);
    }
  for (int i = 0; i < 256; i++) {
    const float r = (float)i / 8.0f;
    int l = i == 0 ? -16000 : rnd(256.0f * logf(r / RREF) / lnl);
    LOGK[i] = (int16_t)(l < -16000 ? -16000 : l);
    FADE[i] = (uint8_t)rnd(255.0f * sstepF(8.0f, 17.0f, r));
    COLF[i] = (uint8_t)rnd(255.0f * sstepF(2.5f, 8.0f, r));
  }
  for (int y = 0; y < 128; y++) {
    const float d = ((float)y - YC) / 46.0f;
    ROWV[y] = (uint8_t)rnd(255.0f * expf(-d * d));
  }
  for (int x = 0; x < 64; x++) {
    const float d = ((float)x - 31.5f) / 30.0f;
    COLV[x] = (uint8_t)rnd(255.0f * expf(-d * d));
  }
  for (int i = 0; i < 16; i++) SHAD[i] = (uint8_t)rnd(255.0f * (1.0f - 0.42f * expf(-(float)i / 4.0f)));
  {
    uint32_t h = 0x1234567u;
    for (int i = 0; i < 256; i++) {
      h = h * 1664525u + 1013904223u;
      NZ[i] = (uint8_t)(h >> 28);
    }
  }
  // steepest wave slope q for a round g times the flat length
  {
    float cq[32];
    for (int j = 0; j < 32; j++) cq[j] = cosf((TWO_PI / 4.0f) * (((float)j + 0.5f) / 32.0f));
    for (int i = 0; i < 64; i++) {
      const float g = (float)(256 + 4 * i) / 256.0f;
      float lo = 0.0f, hi = 8.0f;
      for (int it = 0; it < 24; it++) {
        const float q = (lo + hi) * 0.5f;
        float sum = 0.0f;
        for (int j = 0; j < 32; j++) sum += sqrtf(1.0f + q * q * cq[j] * cq[j]);
        if (sum / 32.0f < g) lo = q;
        else hi = q;
      }
      QT[i] = (int16_t)rnd((lo + hi) * 0.5f * 256.0f);
    }
  }
  for (int i = 1; i <= 256; i++) {
    const float g = (float)i / 256.0f;
    float s = sqrtf(1.0f - g * g) / g;
    s = s > 0.75f ? 0.75f : s;
    CT[i] = (int16_t)(i >= 256 ? 0 : rnd(s * 1024.0f));
  }
  // the stitch: a V of two strands, apex towards the middle, 16 by 16, for 16 degrees of loft
  for (int l = 0; l < NLOFT; l++) {
    const float t = (float)l / (float)(NLOFT - 1);
    const float sw = 0.2f - 0.06f * t;
    const float gap = 0.04f + 0.12f * t;
    const float low = 0.8f - 0.42f * t;
    const float dark = 0.62f - 0.36f * t;
    for (int v = 0; v < 16; v++)
      for (int u = 0; u < 16; u++) {
        const float uu = ((float)u + 0.5f) / 16.0f, vv = ((float)v + 0.5f) / 16.0f;
        float best = 9.0f;
        for (int sg = -1; sg <= 1; sg += 2) {
          const float tx = 0.38f * (float)sg, ty = 0.88f;
          float k = ((uu - 0.5f) * tx + (vv - 0.12f) * ty) / (tx * tx + ty * ty);
          k = k < 0.0f ? 0.0f : k > 1.0f ? 1.0f : k;
          const float dx = uu - 0.5f - tx * k, dy = vv - 0.12f - ty * k;
          const float d = sqrtf(dx * dx + dy * dy);
          best = d < best ? d : best;
        }
        float b = low + (1.0f - low) * expf(-(best * best) / (sw * sw * 0.6f));
        b *= 0.8f + 0.3f * vv;
        float e = uu;
        e = (1.0f - uu) < e ? (1.0f - uu) : e;
        e = vv * 1.2f < e ? vv * 1.2f : e;
        e = (1.0f - vv) < e ? (1.0f - vv) : e;
        float w = e / (gap + 0.04f);
        w = w < 0.0f ? 0.0f : w > 1.0f ? 1.0f : w;
        b *= dark + (1.0f - dark) * w * w * (3.0f - 2.0f * w);
        int q = rnd(b * 255.0f);
        VT[l * 256 + v * 16 + u] = (uint8_t)(q > 255 ? 255 : q < 24 ? 24 : q);
      }
  }
}

// a new round: stitch count, wave and yarn from the knobs, four draws
static void newRing() {
  const int k = ++kcur;
  const int i = k & 31, p = (k - 1) & 31;
  const uint32_t r0 = esp_random(), r1 = esp_random(), r2 = esp_random(), r3 = esp_random();
  const int gk = 307 + ((154 * incQ) >> 8);  // 0.6 .. 1.8 of the flat length
  const int g256 = gk + (((int)(r3 >> 8) & 63) - 32);  // each round strays a little from it
  int c = (CFLAT256 * g256) >> 16;
  c = c < 20 ? 20 : c > 120 ? 120 : c;
  int m = (((CFLAT256 * gk) >> 16) + (SW >> 1)) / SW;
  m = m < 3 ? 3 : m > 14 ? 14 : m;
  int q = 0, slope = 0;
  if (g256 > 256) {
    const int qi = (g256 - 256) >> 2;
    q = QT[qi > 63 ? 63 : qi];
  } else {
    slope = CT[g256];
  }
  int a = (q * 4) / m;
  a = (a * (150 + (int)(r3 & 127))) >> 8;
  ringUs = (RING_US >> 8) * (205 + ((((int)(r3 >> 16) & 255) * 102) >> 8));
  cnt[i] = (uint8_t)c;
  mm[i] = (uint8_t)m;
  amp[i] = (int16_t)a;
  zc[i] = (int16_t)((zc[p] * 931 + slope * 93) >> 10);
  const int step = ((int)((r2 >> 8) & 255) - 128) * 2;
  dpsi[p] = (int16_t)step;
  psi[i] = (uint16_t)((psi[p] + step) & 1023);
  dpsi[i] = 0;
  offs[i] = (uint16_t)(r1 & 1023);
  seed[i] = (uint16_t)(r1 >> 16);
  if (bandLeft <= 0) {
    curYarn = (curYarn + 1 + (int)(r0 & 1)) % 3;
    const int len = (stripeQ * (170 + ((((int)(r0 >> 8) & 255) * 171) >> 8)) + 32768) >> 16;
    bandLeft = len < 1 ? 1 : len;
  }
  bandLeft--;
  // the dye lot drifts from round to round: a little lighter or darker, a little warmer or cooler
  tint += ((((int)(r2 >> 16) & 255) - 128) >> 4) - (tint >> 3);
  warm += ((((int)(r2 >> 24)) - 128) >> 4) - (warm >> 3);
  const int* yc = YARN[curYarn];
  const int tr = (yc[0] * (256 + tint + warm)) >> 8, tg = (yc[1] * (256 + tint)) >> 8, tb = (yc[2] * (256 + tint - warm)) >> 8;
  rcol[i * 3] = (uint8_t)(tr > 255 ? 255 : tr);
  rcol[i * 3 + 1] = (uint8_t)(tg > 255 ? 255 : tg);
  rcol[i * 3 + 2] = (uint8_t)(tb > 255 ? 255 : tb);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &increase, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stripe, 1.0f, 6.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &loft, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slant, 0.0f, 1.0f, 1.0f / 48.0f);
  incQ = rnd((increase < -1.0f ? -1.0f : increase > 1.0f ? 1.0f : increase) * 256.0f);
  stripeQ = rnd((stripe < 1.0f ? 1.0f : stripe > 6.0f ? 6.0f : stripe) * 256.0f);
  loftQ = rnd((loft < -1.0f ? -1.0f : loft > 1.0f ? 1.0f : loft) * 256.0f);
  slantQ = rnd((slant < 0.0f ? 0.0f : slant > 1.0f ? 1.0f : slant) * 256.0f);
  if (!ready) {
    ready = true;
    for (int i = 0; i < 34; i++) newRing();
    rt = (int32_t)((float)ringUs * 0.37f);
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  oL1 += us * 105u;
  oL2 += us * 248u;
  rt += (int32_t)us;
  while (rt >= ringUs) {
    rt -= ringUs;
    newRing();
  }
}

static inline uint8_t c8(int v) { return (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  const int kc = kcur;
  const int p16 = (int)(((uint64_t)(uint32_t)rt << 16) / (uint32_t)ringUs);
  const int n8 = (kc << 8) + (p16 >> 8);
  const int rot = (768 - (p16 >> 6)) & 1023;  // the work turns under the hook, which stays at twelve o'clock
  const int thL = (663 + ((130 * SIN[oL1 >> 22]) >> 14) + ((60 * SIN[oL2 >> 22]) >> 14)) & 1023;
  const int sl4 = slantQ;
  int lf = ((loftQ + 256) * (NLOFT - 1)) >> 9;
  lf = lf < 0 ? 0 : lf > NLOFT - 1 ? NLOFT - 1 : lf;
  const uint8_t* vt = VT + lf * 256;
  const int done = (p16 * cnt[kc & 31]) >> 16;
  int core[3];
  {
    int r = 0, g = 0, b = 0;
    for (int j = 9; j < 17; j++) {
      const int q = ((kc - j) & 31) * 3;
      r += rcol[q];
      g += rcol[q + 1];
      b += rcol[q + 2];
    }
    core[0] = (r * 179) >> 11;
    core[1] = (g * 179) >> 11;
    core[2] = (b * 179) >> 11;
  }
  int hookY = 999;

  for (int y = 0; y < FRAME_H; y++) {
    const bool inTab = y >= Y0 && y < Y0 + ROWS;
    const int row = (y - Y0) * 64;
    const int rv = ROWV[y];
    int dyE = 0, shadeE = 240;
    for (int x = 0; x < FRAME_W; x++) {
      const int nz = NZ[(x * 57 + y * 131 + (x ^ y) * 29) & 255];
      const int base = 34 + ((rv * COLV[x]) >> 12) + (nz >> 1);
      const int bgr = base + 4, bgg = base, bgb = base - 3;
      if (!inTab) {
        PFCanvas::setPixel(x, y, c8(bgr), c8(bgg), c8(bgb));
        continue;
      }
      const int idx0 = row + x;
      const int r0 = RHO[idx0];
      if ((x & 1) == 0) {
        // pass 1, once for a pair of LEDs: the height of the cloth here, from the round this ground lies in
        dyE = 0;
        shadeE = 240;
        if (r0 >= 64 && r0 < 255) {
          const int ths = TH[idx0];
          const int th = (ths - rot) & 1023;
          const int kap = n8 + LOGK[r0] - ((sl4 * th) >> 10);
          int k0 = kap >> 8;
          int v0 = kap & 255;
          if (k0 > kc) {
            k0 = kc;
            v0 = 0;
          }
          const int i0 = k0 & 31;
          const int i1 = (k0 < kc ? k0 + 1 : k0) & 31;
          const int A = amp[i0] + (((amp[i1] - amp[i0]) * v0) >> 8);
          const int Zc = zc[i0] + (((zc[i1] - zc[i0]) * v0) >> 8);
          const int m = mm[i0];
          const int ph = (m * th + psi[i0] + ((dpsi[i0] * v0) >> 8)) & 1023;
          const int sP = SIN[ph], cP = SIN[(ph + 256) & 1023];
          const int zr = Zc + ((A * sP) >> 14);
          dyE = (((r0 * zr) >> 10) * 205) >> 11;  // rows the cloth is lifted on screen
          const int ang = (ths - thL) & 1023;
          const int cl_ = SIN[(ang + 256) & 1023], sl = SIN[ang];
          const int zt = (A * m * cP) >> 14;
          const int sh = 240 - ((((zr * cl_ - zt * sl) >> 14) * 80) >> 8) + ((sP * A) >> 18);
          shadeE = sh < 150 ? 150 : sh > 330 ? 330 : sh;
        }
      }
      if (r0 >= 255) {
        PFCanvas::setPixel(x, y, c8(bgr), c8(bgg), c8(bgb));
        continue;
      }
      const int dy = dyE, shade = shadeE;

      // pass 2: the stitch the lifted LED shows
      const int yy = y + dy - Y0;
      if (yy < 0 || yy >= ROWS) {
        PFCanvas::setPixel(x, y, c8(bgr), c8(bgg), c8(bgb));
        continue;
      }
      const int idx1 = (yy << 6) + x;
      const int r1 = RHO[idx1];
      if (r1 >= 255) {
        PFCanvas::setPixel(x, y, c8(bgr), c8(bgg), c8(bgb));
        continue;
      }
      const int th1 = (TH[idx1] - rot) & 1023;
      const int kap1 = n8 + LOGK[r1] - ((sl4 * th1) >> 10);
      const int k1 = kap1 >> 8;
      bool felt = k1 > kc;
      int R = 0, G = 0, B = 0;
      if (!felt) {
        const int cf = COLF[r1];
        if (cf == 0) {
          const int dm = (shade * (150 + r1 * 5)) >> 8;  // the magic ring's dimple
          R = (core[0] * dm) >> 8;
          G = (core[1] * dm) >> 8;
          B = (core[2] * dm) >> 8;
        } else {
          const int j = k1 & 31;
          const int c = cnt[j];
          const int sp = th1 * c + offs[j] + ((sl4 * (kap1 & 255)) >> 6);
          int s = sp >> 10;
          if (s >= c) s -= c;
          const int u = (sp & 1023) >> 6;
          int newer = 99;
          if (k1 == kc) {
            if (s >= done) felt = true;
            else newer = done - s;
          }
          if (!felt) {
            int b = vt[(((kap1 & 255) >> 4) << 4) + u];
            const int f = FADE[r1];
            if (f < 255) b = 170 + (((b - 170) * f) >> 8);
            const int hv = (int)((((uint32_t)(s + 1) * 0x9e3779b1u) ^ ((uint32_t)seed[j] * 0x85ebca6bu)) >> 28);
            b = (b * (232 + hv)) >> 8;
            b = (b * shade) >> 8;
            if (newer < 5) b += (5 - newer) * 14;
            R = (rcol[j * 3] * b) >> 8;
            G = (rcol[j * 3 + 1] * b) >> 8;
            B = (rcol[j * 3 + 2] * b) >> 8;
            if (cf < 255) {
              const int cr = (core[0] * shade) >> 8, cg = (core[1] * shade) >> 8, cb = (core[2] * shade) >> 8;
              R = cr + (((R - cr) * cf) >> 8);
              G = cg + (((G - cg) * cf) >> 8);
              B = cb + (((B - cb) * cf) >> 8);
            }
            if (x >= 31 && x <= 32 && y < hookY) hookY = y;
          }
        }
      }
      if (felt) {
        int dk = n8 + LOGK[r0] - ((sl4 * ((TH[idx0] - rot) & 1023)) >> 10) - ((kc + 1) << 8);  // rounds past the rim, on the ground
        dk = dk < 0 ? 0 : dk >> 4;
        const int sh = SHAD[dk > 15 ? 15 : dk];
        R = (bgr * sh) >> 8;
        G = (bgg * sh) >> 8;
        B = (bgb * sh) >> 8;
      }
      PFCanvas::setPixel(x, y, c8(R), c8(G), c8(B));
    }
  }

  // the working yarn, from the hook up to the top edge, two LED wide with soft sides
  if (hookY < 999) {
    const uint8_t* yc = rcol + (kc & 31) * 3;
    const int t0 = (int)(oL1 >> 22), t1 = (int)(oL2 >> 22);
    for (int y = hookY - 1; y >= 0; y--) {
      int sw = ((72 * SIN[(t0 + y * 10) & 1023]) >> 14) + ((40 * SIN[(t1 * 3 + y * 18) & 1023]) >> 14);
      sw = (sw * (hookY - y)) / hookY;
      const int fx = 31 * 16 + 8 + sw;
      const int nzr = NZ[(y * 131) & 255];
      const int twist = 200 + ((SIN[(y * 40) & 1023] * 40) >> 14) + nzr;
      for (int px = (fx >> 4) - 2; px <= (fx >> 4) + 2; px++) {
        if (px < 0 || px > 63) continue;
        int d = px * 16 + 8 - fx;
        d = d < 0 ? -d : d;
        const int cov = d >= 24 ? 0 : d <= 8 ? 16 : 24 - d;
        if (cov == 0) continue;
        const int lit = (twist * (px * 16 + 8 < fx ? 250 : 190)) >> 8;
        const int bx = 34 + ((ROWV[y] * COLV[px]) >> 12) + (NZ[(px * 57 + y * 131 + (px ^ y) * 29) & 255] >> 1);
        PFCanvas::setPixel(px, y, c8((bx + 4) + ((((yc[0] * lit) >> 8) - bx - 4) * cov >> 4)),
                           c8(bx + ((((yc[1] * lit) >> 8) - bx) * cov >> 4)),
                           c8((bx - 3) + ((((yc[2] * lit) >> 8) - bx + 3) * cov >> 4)));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace RuffleRounds
