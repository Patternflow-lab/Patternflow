// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sympathetic Strings
// Author:  patternflow-lab
// Lineage: original, pattern round 440; sympathetic resonance (the sympathetic strings of the viola d'amore and the sitar), drawn as coupled modes in a rotating frame, each pair of partials trading amplitude by an exact rotation every step
// Twin:    incoming/pattern-study/patterns/sympathetic-strings.js (the JavaScript is the source of truth)
//
// The device's copy of Sympathetic Strings, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step turns each of up to 132 partials (22 strings, six partials) by
// its own frequency with one sine-table read pair and four multiplies, sorts
// them by frequency with an insertion sort that barely moves, and lets each
// pair closer than the bridge's window trade amplitude by an exact rotation:
// two table reads and eight multiplies. A frame then walks each string row by
// row: six multiply-adds for its partials' swing at that row, one division for
// the colour of each channel, and a few LEDs across the spindle from a profile
// arcsine table. setup() builds the sine, sine-squared, pitch-class, width,
// light and arcsine tables from integer series and loops; no libm call runs after it.
// Once, 0.4 s before the first frame, the opening scores every string's kin,
// at most 22 by 21 strings by 36 partial pairs.
// The frame (24 KB) is allocated once in setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SympatheticStrings {
const char* NAME = "Sympathetic Strings";
const char* const KNOB_LABELS[4] = {"Tuning", "Strings", "Partials", "Bridge"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int NS = 22;            // strings at most
constexpr int NH = 6;             // partials a string
constexpr int NM = NS * NH;       // modes
constexpr int32_t TICK = 16667;   // microseconds a step
constexpr int WARM = 420;         // steps run before the first frame: 7 s
constexpr int32_t FADE = 4;       // a string fades in or out by 4/256 a step
constexpr int NT = 16;
// each place on the scale and its mirror, long for short
static const int32_t TM[NT] = {15, 5, 7, 10, 6, 1, 4, 2, 9, 8, 3, 13, 14, 11, 12, 0};
constexpr int32_t MIDL = 1100;  // the middle length a set of strings is kept around, sixteenths of an LED
constexpr int32_t GHI = 140000;  // the spindles' light above which the player waits
constexpr int32_t GLO = 105000;  // and below which it plucks sooner
constexpr int32_t OMQ = 342;      // a frequency unit turns the rotating frame by 342/256 of a 65536th of a turn a step

// the lengths one harmonic scale gives, sixteenths of an LED, the long string 120 LEDs
static const int32_t TUNE[NT] = {1920, 960, 1280, 1440, 640, 1152, 1536, 768, 480, 1600, 720, 1200, 384, 853, 1707, 320};
// a partial's pitch above its string's, 256ths of a semitone: 12 log2 n
static const int32_t H12[NH] = {0, 3072, 4869, 6144, 7133, 7941};
// the twelve pitch classes' colours: rose, orange, amber, yellow, lime, green, teal, azure, blue, violet, purple, magenta
static const int32_t PC[36] = {255, 70, 95, 255, 115, 50, 255, 175, 40, 235, 230, 60, 150, 240, 60, 50, 230, 110, 30, 220, 200, 45, 170, 255, 75, 105, 255, 145, 80, 255, 215, 70, 255, 255, 60, 185};
// what a partial keeps a step, 65536ths
static const int32_t DMP[NH] = {65303, 65200, 65097, 64994, 64892, 64790};
// each partial's weight, out of 4096, at nine places on Partials
static const int32_t PW[9 * NH] = {
    4096, 0,    0,    0,    0,    0,    4096, 600,  0,    0,    0,    0,    4096, 1300, 300,  0,    0,    0,
    4096, 1900, 800,  250,  0,    0,    4096, 2400, 1300, 650,  300,  100,  4096, 2800, 1800, 1100, 650,  350,
    4096, 3200, 2300, 1600, 1100, 700,  4096, 3500, 2800, 2100, 1600, 1150, 4096, 3800, 3300, 2700, 2200, 1700};
// the bridge's coupling and its window, at nine places on Bridge
static const int32_t KAP[9] = {2, 10, 40, 100, 160, 230, 320, 450, 640};
static const int32_t WIN[9] = {40, 100, 220, 380, 520, 700, 950, 1300, 1800};

static int16_t SIN[4097];  // Q15, 4096 steps a turn and one more
static int32_t SQ[256];    // sin squared over half a turn, Q15
static int16_t PCL[2048];  // a length in sixteenths to its pitch class, 256ths of a semitone
static int16_t WT[1024];   // a swing to the spindle's half-width, sixteenths of an LED
static int16_t LT[1024];   // a swing to the spindle's light, out of 255
static int16_t AC[257];    // a swinging string's time left of x, middle to rim, out of 4096

static uint8_t* OUT = nullptr;  // the finished frame

static int32_t rl[NS], ri[NS], th[NS], yr[NS], hr[NS], dp[NS], dr[NS], env[NS], life[NS], len[NS];
static int32_t re[NM], im[NM], fq[NM], ord[NM];
static int32_t pluckT = 0, strumT = 0, sdir = 0, sat = 0, sleft = 0, scd = 0, restrT = 0, cueT = 0;
static int32_t glowV = -1;  // the spindles' light at the last frame, -1 before the first
static uint32_t seed = 1;
static int32_t tacc = 0;
static bool inited = false;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;

float tuningK = 0.0f, stringsK = 2.0f, partialsK = 0.0f, bridgeK = 0.06f;  // where the Lab opens them

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }

// floor division by a positive divisor, as the JavaScript's Math.floor(a / b)
static inline int32_t fdiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }
static inline int32_t mini(int32_t a, int32_t b) { return a < b ? a : b; }

// the sine of a in 65536ths of a turn, Q15, read between table steps
static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  const int32_t f = a & 15;
  return (int32_t)SIN[i] + ((((int32_t)SIN[i + 1] - (int32_t)SIN[i]) * f) >> 4);
}

// a value at nine places across a knob's range, read between them; t runs 0..4096
static inline int32_t lerp9(const int32_t* tab, int32_t t) {
  const int32_t p = t * 8;
  const int32_t i = p >> 12;
  if (i >= 8) return tab[8];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}
// column n of the nine-row table, read at t
static inline int32_t lerp9Col(const int32_t* tab, int n, int32_t t) {
  const int32_t p = t * 8;
  const int32_t i = p >> 12;
  if (i >= 8) return tab[8 * NH + n];
  return tab[i * NH + n] + (((tab[(i + 1) * NH + n] - tab[i * NH + n]) * (p & 4095)) >> 12);
}

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  for (int k = 0; k < 256; k++) {
    const int32_t s = SIN[k * 8];
    SQ[k] = (s * s) >> 15;
  }
  for (int32_t l = 256; l < 2048; l++) {
    int32_t e = 8;
    int64_t x = (int64_t)l * 256;
    while (x >= 131072) {
      x = x / 2;
      e++;
    }
    int32_t y = 0;
    for (int b = 15; b >= 0; b--) {
      x = (x * x) / 65536;
      if (x >= 131072) {
        x = x / 2;
        y += 1 << b;
      }
    }
    const int64_t lg = (int64_t)(e - 11) * 65536 + y;
    PCL[l] = (int16_t)((-lg * 3072 + 32768) / 65536);
  }
  for (int32_t k = 0; k < 1024; k++) {
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= k * 256) r++;
    WT[k] = (int16_t)((r * 51) >> 8);
  }
  for (int32_t k = 0; k < 1024; k++) LT[k] = (int16_t)((255 * k) / (k + 24));
  for (int32_t k = 0; k <= 256; k++) {
    const int32_t t = k * 128;
    int32_t a = 0;
    while (a < 1024 && SIN[a + 1] <= t) a++;
    int32_t a16 = a * 16;
    if (a < 1024) a16 += ((t - SIN[a]) * 16) / (SIN[a + 1] - SIN[a]);
    AC[k] = (int16_t)(2048 + (a16 >> 3));
  }
  if (!OUT) OUT = (uint8_t*)PFMem::alloc(N * 3);
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
  inited = false;
  tacc = 0;
}

static void newString(int i) {
  rl[i] = 288 + rndInt(1697);
  ri[i] = rndInt(NT);
  th[i] = rndInt(7373) - 3687;
  yr[i] = rndInt(65536) << 8;
  dp[i] = rndInt(65536) << 8;
  dr[i] = 2800 + rndInt(4200);
  hr[i] = 1100 + rndInt(1700);
  for (int n = 0; n < NH; n++) {
    re[i * NH + n] = 0;
    im[i * NH + n] = 0;
  }
}

static void initWorld() {
  uint32_t s = rnd32();
  if (s == 0) s = 0x9e3779b9u;
  seed = s;
  for (int i = 0; i < NS; i++) {
    newString(i);
    env[i] = 256;
    life[i] = 0;
  }
  pluckT = 30;
  cueT = WARM - 24;
  glowV = -1;
  strumT = 900 + rndInt(1800);
  restrT = 240 + rndInt(480);
  sleft = 0;
  scd = 0;
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
}

static inline int32_t acdf(int32_t k) {
  if (k >= 256) return 4096;
  if (k <= -256) return 0;
  return k >= 0 ? AC[k] : 4096 - AC[-k];
}

static inline int32_t countOf() { return 6 + (k2V >> 10); }

static inline int32_t clampA(int32_t v) { return v > 16383 ? 16383 : v < -16383 ? -16383 : v; }

static void pluck(int i, int32_t amp) {
  if (env[i] < 128) return;
  const int32_t pos = 7864 + rndInt(15073);
  const int32_t t3 = (k3V + 4096) >> 1;
  for (int n = 0; n < NH; n++) {
    const int32_t w = (lerp9Col(PW, n, t3) * amp) >> 12;
    if (w <= 0) continue;
    const int32_t s = sinQ(((n + 1) * pos) >> 1);
    const int32_t a = fdiv(((s * w) >> 15) * 3, 2 * (n + 1));
    const int32_t q = rndInt(65536);
    const int m = i * NH + n;
    re[m] = clampA(re[m] + ((a * sinQ(q + 16384)) >> 15));
    im[m] = clampA(im[m] + ((a * sinQ(q)) >> 15));
  }
}

static int32_t lengthOf(int i) {
  const int32_t k = k1V - th[i];
  const int32_t f = k <= -205 ? 0 : k >= 205 ? 410 : k + 205;
  const int32_t base = rl[i] + fdiv((TUNE[ri[i]] - rl[i]) * f, 410);
  return base + ((base * ((sinQ(dp[i] >> 8) * 61) >> 15)) >> 12);
}

// the string with the most kin inside the bridge's window: the opening plucks it
static int32_t kinned() {
  const int32_t ns = countOf();
  const int32_t t3 = (k3V + 4096) >> 1;
  const int32_t win = lerp9(WIN, (k4V + 4096) >> 1);
  int32_t best = 0;
  int32_t top = -1;
  for (int i = 0; i < ns; i++) {
    if (env[i] < 128) continue;
    const int32_t fi = 4194304 / len[i];
    int32_t sc = 0;
    for (int j = 0; j < ns; j++) {
      if (j == i || env[j] < 128) continue;
      const int32_t fj = 4194304 / len[j];
      for (int n = 0; n < NH; n++) {
        const int32_t wn = lerp9Col(PW, n, t3);
        if (wn <= 0) continue;
        for (int m = 0; m < NH; m++) {
          const int32_t wm = lerp9Col(PW, m, t3);
          if (wm <= 0) continue;
          int32_t df = (n + 1) * fi - (m + 1) * fj;
          if (df < 0) df = -df;
          if (df >= win) continue;
          sc += (((wn * wm) >> 12) * (4096 - (df * 4096) / win)) >> 12;
        }
      }
    }
    if (sc > top) {
      top = sc;
      best = i;
    }
  }
  return best;
}

static void step() {
  const int32_t ns = countOf();
  if (--restrT <= 0) {
    restrT = 480 + rndInt(480);
    const int32_t j = rndInt(ns);
    if (life[j] == 0) life[j] = -1;
  }
  for (int i = 0; i < NS; i++) {
    dp[i] = (dp[i] + dr[i]) & 0xffffff;
    yr[i] = (yr[i] + hr[i]) & 0xffffff;
    if (life[i] < 0) {
      env[i] -= FADE;
      if (env[i] <= 0) {
        env[i] = 0;
        newString(i);
        // keep the set even: a new string that would push the set further the way it already leans is mirrored
        const int32_t ns2 = countOf();
        if (i < ns2) {
          int32_t tot = 0;
          for (int j = 0; j < ns2; j++)
            if (j != i) tot += len[j];
          const bool lng = tot > MIDL * (ns2 - 1);
          if (lng == (lengthOf(i) > MIDL)) {
            rl[i] = 2272 - rl[i];
            ri[i] = TM[ri[i]];
          }
        }
        life[i] = 1;
      }
    } else if (life[i] > 0) {
      env[i] += FADE;
      if (env[i] >= 256) {
        env[i] = 256;
        life[i] = 0;
      }
    }
    len[i] = lengthOf(i);
  }
  if (--pluckT <= 0) {
    if (glowV > GHI) pluckT = 12;
    else {
      pluckT = glowV >= 0 && glowV < GLO ? 18 + rndInt(42) : 36 + rndInt(84);
      pluck(rndInt(ns), 4096);
    }
  }
  if (cueT > 0 && --cueT == 0) pluck(kinned(), 4096);
  if (--strumT <= 0) {
    strumT = 1800 + rndInt(2400);
    sleft = 4 + rndInt(4);
    sdir = rndInt(2) * 2 - 1;
    sat = sdir > 0 ? rndInt(ns >> 1) : ns - 1 - rndInt(ns >> 1);
    scd = 0;
  }
  if (sleft > 0 && --scd <= 0) {
    scd = 7;
    if (sat >= 0 && sat < ns) pluck(sat, 3000);
    sat += sdir;
    sleft--;
  }
  const int32_t t3 = (k3V + 4096) >> 1;
  int nm = 0;
  for (int i = 0; i < NS; i++) {
    const bool on = i < ns && env[i] > 0;
    const int32_t inv = 4194304 / len[i];
    for (int n = 0; n < NH; n++) {
      const int m = i * NH + n;
      if (!on) {
        re[m] = 0;
        im[m] = 0;
        continue;
      }
      const int32_t f = (n + 1) * inv;
      fq[m] = f;
      const int32_t a = (f * OMQ) >> 8;
      const int32_t c = sinQ(a + 16384);
      const int32_t s = sinQ(a);
      int32_t r = re[m];
      int32_t q = im[m];
      const int32_t r2 = (r * c + q * s) >> 15;
      const int32_t q2 = (q * c - r * s) >> 15;
      r = (r2 * DMP[n]) >> 16;
      q = (q2 * DMP[n]) >> 16;
      if (r > -3 && r < 3) r = 0;
      if (q > -3 && q < 3) q = 0;
      re[m] = r;
      im[m] = q;
      if (lerp9Col(PW, n, t3) > 0) ord[nm++] = m;
    }
  }
  for (int a = 1; a < nm; a++) {
    const int32_t m = ord[a];
    const int32_t f = fq[m];
    int b = a - 1;
    while (b >= 0 && (fq[ord[b]] > f || (fq[ord[b]] == f && ord[b] > m))) {
      ord[b + 1] = ord[b];
      b--;
    }
    ord[b + 1] = m;
  }
  const int32_t t4 = (k4V + 4096) >> 1;
  const int32_t kap = lerp9(KAP, t4);
  const int32_t win = lerp9(WIN, t4);
  for (int a = 0; a < nm; a++) {
    const int32_t u = ord[a];
    const int32_t iu = u / NH;
    const int32_t wu = lerp9Col(PW, u - iu * NH, t3);
    for (int b = a + 1; b < nm; b++) {
      const int32_t v = ord[b];
      const int32_t df = fq[v] - fq[u];
      if (df >= win) break;
      const int32_t iv = v / NH;
      if (iv == iu) continue;
      const int32_t wv = lerp9Col(PW, v - iv * NH, t3);
      const int32_t nr = 4096 - (df * 4096) / win;
      const int32_t k = (((((kap * wu) >> 12) * wv) >> 12) * nr) >> 12;
      if (k <= 0) continue;
      const int32_t c = sinQ(k + 16384);
      const int32_t s = sinQ(k);
      const int32_t ar = re[u];
      const int32_t ai = im[u];
      const int32_t br = re[v];
      const int32_t bi = im[v];
      re[u] = (ar * c - bi * s) >> 15;
      im[u] = (ai * c + br * s) >> 15;
      re[v] = (br * c - ai * s) >> 15;
      im[v] = (bi * c + ar * s) >> 15;
    }
  }
}

static inline void addPx(int p, int32_t r, int32_t g, int32_t b) {
  const int32_t vr = OUT[p] + r;
  const int32_t vg = OUT[p + 1] + g;
  const int32_t vb = OUT[p + 2] + b;
  OUT[p] = (uint8_t)(vr > 255 ? 255 : vr);
  OUT[p + 1] = (uint8_t)(vg > 255 ? 255 : vg);
  OUT[p + 2] = (uint8_t)(vb > 255 ? 255 : vb);
}

static void render() {
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
  int32_t glow = 0;
  const int32_t ns = countOf();
  const int32_t sp16 = 1024 / ns;
  const int32_t wmax = mini(96, (sp16 * 7) / 8);
  int32_t en[NH], cr[NH], cg[NH], cb[NH];
  for (int i = 0; i < ns; i++) {
    const int32_t ev = env[i];
    if (ev == 0) continue;
    const int32_t xc = (((i * 2 + 1) * sp16) >> 1) >> 4;
    const int32_t l16 = len[i];
    const int32_t L = l16 >> 4;
    const int32_t yq = 32768 + ((sinQ(yr[i] >> 8) * 32767) >> 15);  // 65536ths of the room left
    const int32_t y0 = 1 + (((125 - L) * yq) >> 16);
    const int32_t pcs = PCL[l16];
    for (int n = 0; n < NH; n++) {
      const int m = i * NH + n;
      const int32_t r = re[m];
      const int32_t q = im[m];
      en[n] = (r * r + q * q) >> 14;
      const int32_t p = (pcs + H12[n]) % 3072;
      const int32_t c = p >> 8;
      const int32_t f = p & 255;
      const int32_t c2 = c == 11 ? 0 : c + 1;
      cr[n] = PC[c * 3] + (((PC[c2 * 3] - PC[c * 3]) * f) >> 8);
      cg[n] = PC[c * 3 + 1] + (((PC[c2 * 3 + 1] - PC[c * 3 + 1]) * f) >> 8);
      cb[n] = PC[c * 3 + 2] + (((PC[c2 * 3 + 2] - PC[c * 3 + 2]) * f) >> 8);
    }
    const int32_t br = (cr[0] * 72 * ev) >> 16;
    const int32_t bg = (cg[0] * 72 * ev) >> 16;
    const int32_t bb = (cb[0] * 72 * ev) >> 16;
    const int32_t rl16 = 16777216 / L;
    for (int32_t yy = 0; yy <= L; yy++) {
      const int32_t y = y0 + yy;
      const int32_t t = (yy * rl16) >> 16;
      int32_t tot = 0, sr = 0, sg = 0, sb = 0;
      for (int n = 0; n < NH; n++) {
        if (en[n] == 0) continue;
        const int32_t mm = (en[n] * SQ[(t * (n + 1)) & 255]) >> 15;
        tot += mm;
        sr += mm * cr[n];
        sg += mm * cg[n];
        sb += mm * cb[n];
      }
      const int row = y * W;
      addPx((row + xc) * 3, br, bg, bb);
      if (tot < 4) continue;
      const int32_t ti = (tot >> 2) > 1023 ? 1023 : (tot >> 2);
      int32_t w16 = WT[ti];
      if (w16 > wmax) w16 = wmax;
      if (w16 < 6) w16 = 6;
      const int32_t lv = (LT[ti] * ev) >> 8;
      const int32_t r = sr / tot;
      const int32_t g = sg / tot;
      const int32_t b = sb / tot;
      const int32_t rw = 65536 / w16;
      const int32_t gain = (w16 * 2 + 16) * 11;
      const int32_t R = (w16 >> 4) + 1;
      for (int32_t dx = -R; dx <= R; dx++) {
        const int32_t x = xc + dx;
        if (x < 0 || x >= W) continue;
        const int32_t x16 = dx * 16;
        const int32_t sh = acdf(((x16 + 8) * rw) >> 8) - acdf(((x16 - 8) * rw) >> 8);
        if (sh <= 0) continue;
        int32_t pv = (sh * gain) >> 8;
        if (pv > 4096) pv = 4096;
        const int32_t v = (lv * pv) >> 12;
        glow += v;
        addPx((row + x) * 3, (r * v) >> 8, (g * v) >> 8, (b * v) >> 8);
      }
    }
    const int32_t pv = (90 * ev) >> 8;
    for (int e = 0; e < 2; e++) {
      const int32_t y = e == 0 ? y0 : y0 + L;
      for (int32_t dx = -1; dx <= 1; dx++) {
        const int32_t x = xc + dx;
        if (x < 0 || x >= W) continue;
        addPx((y * W + x) * 3, (230 * pv) >> 8, (205 * pv) >> 8, (180 * pv) >> 8);
      }
    }
  }
  glowV = glow;
}

static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(tuningK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(stringsK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(partialsK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(bridgeK * 4096.0f), -4096, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tuningK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stringsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &partialsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &bridgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
  render();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = (row + x) * 3;
      PFCanvas::setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace SympatheticStrings
