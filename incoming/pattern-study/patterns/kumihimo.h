// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Kumihimo
// Author:  patternflow-lab
// Lineage: Japanese kumihimo round braiding on the marudai stand; the braid's skin is a biaxial two-over-two lattice on a cylinder, one family of strands climbing each way; original, pattern round 532
// Twin:    incoming/pattern-study/patterns/kumihimo.js (the JavaScript is the source of truth)
//
// The device's copy of Kumihimo, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer and nothing is allocated. Each LED inside the
// braid's outline takes its angle round the cylinder from a 2049-entry
// arcsine table, walked across the row with one add, and its place along the
// braid from its row; two lattice coordinates, a few table reads and a
// colour blend give its light, and the sheen is added only where its table
// is not zero. The four colours are blended once a row, and the wall is
// worked out only where it shows. The cords above the point are at most 32
// short lines. The PC estimate is 6.9 ms on the board at the opening and
// 7.7 ms with the braid at its fattest.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Kumihimo {
const char* NAME = "Kumihimo";
const char* const KNOB_LABELS[4] = {"Lay", "Cords", "Weight", "Slack"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t STEP = 10;
constexpr int MMAX = 16;
constexpr int32_t Y0 = 18;
constexpr int32_t CX0 = 32 * 256;
constexpr int NKEY = 32;
constexpr int32_t KEYLEN = 6144;
constexpr int NBEAD = 24;
constexpr int32_t LWRAP = 262143;

// knobs, opening where the Lab opens them
float layK = 0.0f;
float cordsK = 2.0f;
float weightK = 0.0f;
float slackK = 0.06f;

static const int32_t SILK[16][3] = {
    {36, 62, 178},   {196, 22, 62},  {134, 40, 150}, {26, 160, 104}, {238, 228, 204}, {240, 178, 40},
    {242, 124, 156}, {104, 156, 246}, {228, 62, 34},  {32, 168, 192}, {126, 160, 34},  {156, 124, 226},
    {70, 68, 88},    {28, 36, 96},    {78, 26, 70},   {22, 70, 58},
};
static const int32_t HUE[16] = {0, 1, 2, 3, 4, 5, 1, 0, 1, 0, 3, 2, 4, 0, 2, 3};
static const int32_t BEADW[25] = {-1, 0, 0, 0, -1, 0, 300, 250, 180, 0, 0, 250, 220, 150, 0, 0, 180, 150, 100, 0, -1, 0, 0, 0, -1};
static const int32_t MS[5] = {4, 6, 8, 12, 16};

static int16_t SIN[1024];
static int16_t ASIN[2049];
static int16_t LAM[2049];
static int16_t SHN[2560];
static int16_t TAPER[16];
static int16_t DIVE[512];
static uint8_t LAY[5 * 5 * 2 * MMAX];
static int32_t LX[W];
static int32_t LY[H];
static bool tabled = false;

// division rounding down, as Math.floor does
static inline int32_t fdiv(int32_t a, int32_t b) {
  int32_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

static int32_t isqrt(int64_t n0) {
  uint32_t n = (uint32_t)n0;
  uint32_t x = 0;
  uint32_t b = 1u << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= x + b) {
      n -= x + b;
      x = (x >> 1) + b;
    } else {
      x >>= 1;
    }
    b >>= 2;
  }
  return (int32_t)x;
}

// a fine quarter sine, 4096 steps to a quarter turn, Q14
static inline int32_t sq(int32_t i) {
  const int64_t v = (int64_t)i * (8192 - i);
  return (int32_t)((v * 65536) / (83886080 - v));
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    int i = 0;
    for (int k = 0; k <= 1024; k++) {
      const int32_t t = k * 16;
      while (i < 4096 && sq(i) < t) i++;
      ASIN[1024 + k] = (int16_t)(i * 4);
      ASIN[1024 - k] = (int16_t)(-i * 4);
    }
    for (int k = 0; k <= 2048; k++) {
      const int32_t s = k - 1024;
      const int32_t c = isqrt(1048576 - s * s);
      int32_t d = -440 * s + 860 * c;
      if (d < 0) d = 0;
      LAM[k] = (int16_t)(54 + ((d * 201) >> 20));
    }
  }
  for (int k = 0; k < 2560; k++) SHN[k] = 0;
  for (int k = 0; k <= 2048; k++) {
    const int64_t d = k - 1024;
    const int32_t f = 4096 - (int32_t)((d * d * 4096) / (150 * 150));
    SHN[k] = (int16_t)(f > 0 ? (((f * f) >> 12) * f) >> 16 : 0);
  }
  for (int d = 0; d < 16; d++)
    TAPER[d] = (int16_t)(d >= 12 ? 256 : 70 + (isqrt((int64_t)((d * 65536) / 12) * 186 * 186) >> 8));
  for (int t = 0; t < 512; t++) {
    const int32_t e = t < 256 ? t : 511 - t;
    int32_t v = 64 + (e * 192) / 96;
    if (v > 256) v = 256;
    DIVE[t] = (int16_t)v;
  }
  for (int x = 0; x < W; x++) {
    const int32_t d = x - 6;
    const int32_t l = 256 - (d * d * 256) / 1600;
    LX[x] = l < 0 ? 0 : l;
  }
  for (int y = 0; y < H; y++) {
    const int32_t d = y - 30;
    const int32_t l = 256 - (d * d * 256) / 6400;
    LY[y] = l < 0 ? 0 : l;
  }
  for (int c = 0; c < 5; c++) {
    const int32_t m = MS[c];
    for (int l = 0; l < 5; l++) {
      for (int i = 0; i < m; i++) {
        int32_t s, z;
        if (l == 0) {
          s = 0;
          z = 1;
        } else if (l == 1) {
          s = ((i >> 1) & 1) ? 2 : 0;
          z = 3;
        } else if (l == 2) {
          s = i < (m >> 1) ? 0 : 1;
          z = i < (m >> 1) ? 2 : 1;
        } else if (l == 3) {
          s = i == 0 ? 1 : i == (m >> 1) ? 2 : 3;
          z = s;
        } else {
          s = i & 3;
          z = (m - i) & 3;
        }
        LAY[((c * 5 + l) * 2 + 0) * MMAX + i] = (uint8_t)s;
        LAY[((c * 5 + l) * 2 + 1) * MMAX + i] = (uint8_t)z;
      }
    }
  }
  tabled = true;
}
static inline int32_t sinT(int32_t t) { return SIN[(t >> 6) & 1023]; }
static inline int32_t cosT(int32_t t) { return SIN[((t >> 6) + 256) & 1023]; }

static uint32_t rs = 1;
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rin(int32_t a, int32_t b) { return a + (int32_t)(rnd() % (uint32_t)(b - a + 1)); }

// the state
static bool built = false;
static bool first = true;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int32_t len = 0, mv = -1, len0 = 0, gap = 0, moves = 0, mcount = 0, push = 0;
static int32_t phi = 0, om = 0, rest = 0, rrate = 0, rtime = 0;
static int32_t sx = 0, sv = 0;
static int32_t key[NKEY * 13];
static int32_t nkey = 0;
static int32_t dfrom[4], dto[4], dprog[4], drate[4], dhold[4];
static int32_t cur[12];
static int32_t btime = 0;
static int32_t brun = 0, bcord = 0, bz = 0, bspace = 0, bkind = 0;
static int32_t bead[NBEAD * 4];
static int32_t cs[MMAX * 3], cz[MMAX * 3];
static int32_t acr[256], acx[256];
static int32_t bg[W * 3];
static int32_t pal[12];
static int32_t mod3[8 * MMAX];
static int32_t cxs[2 * MMAX], cyt[2 * MMAX], cdep[2 * MMAX], cdx[2 * MMAX], ccol[2 * MMAX], cord[2 * MMAX];

static bool clash(int s, int32_t c) {
  if (HUE[c] == 4) return false;
  for (int k = 0; k < 4; k++)
    if (k != s && (HUE[dfrom[k]] == HUE[c] || HUE[dto[k]] == HUE[c])) return true;
  return false;
}

// the dye along each cord: it holds a colour, then shades into another of its four
static void dye() {
  for (int s = 0; s < 4; s++) {
    if (drate[s]) {
      dprog[s] += drate[s];
      if (dprog[s] >= 4096) {
        dfrom[s] = dto[s];
        dprog[s] = 0;
        drate[s] = 0;
        dhold[s] = rin(50, 160);
      }
    } else if (--dhold[s] <= 0) {
      const int32_t c = 4 * s + ((dfrom[s] - 4 * s + rin(1, 3)) & 3);
      if (clash(s, c)) {
        dhold[s] = rin(5, 20);
      } else {
        dto[s] = c;
        drate[s] = rin(140, 520);
      }
    }
    const int32_t* a = SILK[dfrom[s]];
    const int32_t* b = SILK[dto[s]];
    for (int c = 0; c < 3; c++) cur[3 * s + c] = a[c] + (((b[c] - a[c]) * dprog[s]) >> 12);
  }
  const int last = ((nkey + NKEY - 1) % NKEY) * 13;
  if (nkey == 0 || (int32_t)((uint32_t)len - (uint32_t)key[last]) >= KEYLEN) {
    const int at = (nkey % NKEY) * 13;
    key[at] = len;
    for (int k = 0; k < 12; k++) key[at + 1 + k] = cur[k];
    nkey++;
  }
}

void setup() {
  if (!tabled) tables();
  built = false;
  first = true;
  tr = 0;
  acc = 0;
  k1s = k2s = k3s = k4s = 0;
  mv = -1;
  len0 = 0;
  mcount = 0;
  om = 0;
  sx = sv = 0;
  nkey = 0;
  for (int i = 0; i < NKEY * 13; i++) key[i] = 0;
  for (int i = 0; i < 4; i++) dfrom[i] = dto[i] = dprog[i] = drate[i] = dhold[i] = 0;
  for (int i = 0; i < NBEAD * 4; i++) bead[i] = 0;
  brun = bcord = bz = bspace = bkind = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  len = rin(1 << 20, 1 << 24);
  for (int k = 0; k < 4; k++) dfrom[k] = dto[k] = 4;
  for (int k = 0; k < 4; k++) {
    dfrom[k] = dto[k] = 4 * k + (int32_t)(rnd() & 3u);
    for (int t = 0; t < 8 && clash(k, dfrom[k]); t++) dfrom[k] = dto[k] = 4 * k + (int32_t)(rnd() & 3u);
    dhold[k] = rin(1, 60);
  }
  len = (int32_t)((uint32_t)len - 120u * 1024u);
  for (int k = 0; k < 240; k++) {
    len = (int32_t)((uint32_t)len + 512u);
    dye();
  }
  phi = (int32_t)(rnd() & 0xffffffu);
  rest = phi;
  rrate = rin(0, 1600) - 800;
  rtime = rin(1500, 4000);
  gap = rin(10, 30);
  moves = rin(40, 120);
  btime = rin(1500, 5000);
  push = rin(500, 3000);
  for (int b = 0; b < 2; b++) {
    bead[4 * b] = 1;
    bead[4 * b + 1] = (int32_t)(rnd() & 0xffffu);
    bead[4 * b + 2] = (int32_t)((uint32_t)len - (uint32_t)rin(4000, 50000));
    bead[4 * b + 3] = (int32_t)(rnd() & 1u);
  }
  built = true;
}

static void thread(int32_t angle, int32_t kind) {
  for (int b = 0; b < NBEAD; b++) {
    if (!bead[4 * b]) {
      bead[4 * b] = 1;
      bead[4 * b + 1] = angle & 0xffff;
      bead[4 * b + 2] = len;
      bead[4 * b + 3] = kind;
      return;
    }
  }
}

static void step() {
  if (mv >= 0) {
    mv++;
    const int32_t t = mv;
    const int32_t e = (t * t * (66 - 2 * t) * 4096) / (22 * 22 * 22);
    len = (int32_t)((uint32_t)len0 + (uint32_t)((e * 512) >> 12));
    if (mv >= 22) {
      mv = -1;
      len = (int32_t)((uint32_t)len0 + 512u);
      dye();
      if (brun > 0 && --bspace <= 0) {
        const int32_t m = MS[(k2s + 512) >> 10];
        const int32_t lw = len & 65535;
        thread((((bcord % m) << 16) + 32768) / m + (bz ? -lw : lw), bkind);
        brun--;
        bspace = 5;
      }
      gap = rin(12, 30);
      if (--moves <= 0) {
        moves = rin(40, 120);
        gap = rin(300, 800);
      }
    }
  } else if (--gap <= 0) {
    mv = 0;
    len0 = len;
    mcount++;
  }
  if (--push <= 0) {
    push = rin(2000, 6000);
    const int32_t sg = (rnd() & 1u) ? 1 : -1;
    sv += sg * rin(300, 900);
  }
  om += ((int32_t)((uint32_t)rest - (uint32_t)phi) >> 16) - (om >> 9);
  phi = (int32_t)((uint32_t)phi + (uint32_t)om);
  rest = (int32_t)((uint32_t)rest + (uint32_t)rrate);
  if (--rtime <= 0) {
    rtime = rin(1500, 5000);
    rrate = rin(0, 1600) - 800;
  }
  sv += -(sx >> 10) - (sv >> 8);
  sx += sv;
  for (int b = 0; b < NBEAD; b++)
    if (bead[4 * b] && (int32_t)((uint32_t)len - (uint32_t)bead[4 * b + 2]) > 110000) bead[4 * b] = 0;
  if (--btime <= 0) {
    btime = rin(3500, 8000);
    if (rnd() & 1u) {
      const int32_t angle = (int32_t)rnd();
      thread(angle, (int32_t)(rnd() & 1u));
    } else {
      brun = rin(6, 14);
      bcord = (int32_t)(rnd() & 15u);
      bz = (int32_t)(rnd() & 1u);
      bspace = 1;
      bkind = (int32_t)(rnd() & 1u);
    }
  }
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = layK < -1.0f ? -1.0f : layK > 1.0f ? 1.0f : layK;
  const float k2 = cordsK < 0.0f ? 0.0f : cordsK > 4.0f ? 4.0f : cordsK;
  const float k3 = weightK < -1.0f ? -1.0f : weightK > 1.0f ? 1.0f : weightK;
  const float k4 = slackK < -1.0f ? -1.0f : slackK > 1.0f ? 1.0f : slackK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  tr -= msu * 1000u;
  if (msu > 250u) msu = 250u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  k2s = t2;
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &layK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cordsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &weightK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slackK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// ---- drawing ----------------------------------------------------------------

static inline int32_t lerp3(int32_t k, int32_t a, int32_t b, int32_t c) {
  return k < 0 ? b + (((b - a) * k) >> 12) : b + (((c - b) * k) >> 12);
}

static void cordColours(int ci, int32_t m, int la, int lb, int32_t lt) {
  for (int f = 0; f < 2; f++) {
    int32_t* out = f ? cz : cs;
    const int A = ((ci * 5 + la) * 2 + f) * MMAX;
    const int B = ((ci * 5 + lb) * 2 + f) * MMAX;
    if (lt == 0) {
      for (int i = 0; i < m; i++) {
        const int a = 3 * LAY[A + i];
        out[3 * i] = pal[a];
        out[3 * i + 1] = pal[a + 1];
        out[3 * i + 2] = pal[a + 2];
      }
    } else {
      for (int i = 0; i < m; i++) {
        const int a = 3 * LAY[A + i];
        const int b = 3 * LAY[B + i];
        for (int c = 0; c < 3; c++) out[3 * i + c] = pal[a + c] + (((pal[b + c] - pal[a + c]) * lt) >> 8);
      }
    }
  }
}

static inline void put(int x, int y, int32_t r, int32_t g, int32_t b) {
  PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int ci = (k2s + 512) >> 10;
  const int32_t m = MS[ci];
  const int32_t p = (k1s + 4096) * 2;
  int la = p >> 12;
  int32_t fr = p & 4095;
  if (la >= 4) {
    la = 4;
    fr = 0;
  }
  int lb = la;
  int32_t lt = 0;
  if (fr > 1600) {
    lb = la + 1;
    lt = fr >= 2496 ? 256 : ((fr - 1600) * 256) / 896;
  }
  const int lay = lt > 128 ? lb : la;
  const int32_t R = (lerp3(k3s, 23 * 256, 17 * 256, 11 * 256) * (256 + (k4s >> 7))) >> 8;
  const int32_t tanA = lerp3(k3s, 7094, 4096, 2365);
  const int32_t dl = (int32_t)(((int64_t)tanA * 268435456) / ((int64_t)25736 * R));
  const int32_t wq = lerp3(k4s, 250, 214, 134);
  const int32_t hw = wq >> 1;
  for (int f = 0; f < 256; f++) {
    const int32_t d = f - 128;
    const int32_t ad = d < 0 ? -d : d;
    if (ad >= hw) {
      acr[f] = 0;
      acx[f] = 0;
    } else {
      const int32_t q = fdiv(d * 256, hw);
      acr[f] = 257 - ((q * q) >> 8);
      acx[f] = q;
    }
  }
  const int32_t phiT = (phi >> 8) & 0xffff;
  const int32_t OFFA = (5 * m) << 16;
  const int32_t OFFB = m << 16;
  const int32_t sway = sx >> 8;

  for (int i = 0; i < 8 * m; i++) mod3[i] = 3 * (i % m);

  const int n = 2 * m;
  const int32_t lift = mv >= 0 ? SIN[(mv * 512) / 22] : 0;
  const int32_t lp = mcount % m;
  const int32_t lw = len & 65535;
  for (int c = 0; c < n; c++) {
    const int32_t i = c >> 1;
    const int z = c & 1;
    int32_t psi = ((((i << 16) + 32768) / m) + (z ? -lw : lw) - phiT);
    int32_t yt = -28 * 256;
    if (i == lp && lift) {
      psi += ((z ? -lift : lift) * 6000) >> 14;
      yt -= (lift * 5) >> 6;
    }
    const int32_t s = sinT(psi);
    const int32_t cy = cosT(psi);
    const int32_t xt = CX0 + ((s * 52) >> 6);
    yt += (cy * 10) >> 6;
    cxs[c] = xt;
    cyt[c] = yt;
    cdep[c] = cy;
    cdx[c] = fdiv((CX0 - xt) * 256, Y0 * 256 - yt);
    ccol[c] = LAY[((ci * 5 + lay) * 2 + z) * MMAX + i];
    int k = c;
    while (k > 0 && cdep[cord[k - 1]] > cy) {
      cord[k] = cord[k - 1];
      k--;
    }
    cord[k] = c;
  }

  int32_t kp = nkey - 1;
  for (int y = 0; y < H; y++) {
    const int32_t ly = LY[y];
    if (y < Y0) {
      for (int x = 0; x < W; x++) {
        const int32_t l = (LX[x] * ly) >> 8;
        bg[3 * x] = 4 + ((l * 32) >> 8);
        bg[3 * x + 1] = 4 + ((l * 32) >> 8);
        bg[3 * x + 2] = 8 + ((l * 42) >> 8);
      }
      for (int j = 0; j < n; j++) {
        const int c = cord[j];
        if ((y << 8) < cyt[c]) continue;
        const int32_t xc = cxs[c] + ((((y << 8) - cyt[c]) * cdx[c]) >> 8);
        const int col = 3 * ccol[c];
        const int32_t shade = 150 + ((cdep[c] * 106) >> 14);
        const int x0 = (xc >> 8) - 1;
        for (int x = x0; x <= x0 + 2; x++) {
          if (x < 0 || x >= W) continue;
          int32_t d = (x << 8) + 128 - xc;
          if (d < 0) d = -d;
          int32_t cov = 460 - d;
          if (cov <= 0) continue;
          if (cov > 256) cov = 256;
          for (int k = 0; k < 3; k++) {
            const int32_t v = (cur[col + k] * shade) >> 8;
            bg[3 * x + k] += ((v - bg[3 * x + k]) * cov) >> 8;
          }
        }
      }
      for (int x = 0; x < W; x++) put(x, y, bg[3 * x], bg[3 * x + 1], bg[3 * x + 2]);
      continue;
    }
    const int32_t dy = y - Y0;
    const int32_t r = (R * TAPER[dy < 15 ? dy : 15]) >> 8;
    const int32_t cx = CX0 + ((sway * dy) >> 7);
    const int32_t lrow = (int32_t)((uint32_t)len - (uint32_t)((dy * dl) >> 4));
    while (kp > 0 && nkey - kp < NKEY && (int32_t)((uint32_t)lrow - (uint32_t)key[(kp % NKEY) * 13]) < 0) kp--;
    const int at = (kp % NKEY) * 13;
    const int32_t gap0 = (int32_t)((uint32_t)lrow - (uint32_t)key[at]);
    if (kp == nkey - 1 || gap0 < 0) {
      const int32_t span = (int32_t)((uint32_t)len - (uint32_t)key[at]);
      const int32_t t = gap0 <= 0 || span <= 0 ? 0 : (int32_t)(((int64_t)gap0 * 256) / span);
      for (int k = 0; k < 12; k++) pal[k] = key[at + 1 + k] + (((cur[k] - key[at + 1 + k]) * t) >> 8);
    } else {
      const int nx = ((kp + 1) % NKEY) * 13;
      const int32_t span = (int32_t)((uint32_t)key[nx] - (uint32_t)key[at]);
      const int32_t t = (int32_t)(((int64_t)gap0 * 256) / span);
      for (int k = 0; k < 12; k++) pal[k] = key[at + 1 + k] + (((key[nx + 1 + k] - key[at + 1 + k]) * t) >> 8);
    }
    const int32_t rowk = 256 - (dy * 70) / 110;
    for (int k = 0; k < 12; k++) pal[k] = (pal[k] * rowk) >> 8;
    cordColours(ci, m, la, lb, lt);
    const int32_t vm = m * (lrow & LWRAP);
    const int32_t shx = cx + 8 * 256;
    const int32_t shw = (r * 220) >> 8;
    const int32_t RI = 67108864 / r;
    int32_t sacc = (128 - cx) * RI;
    const int32_t sstep = 256 * RI;
    for (int x = 0; x < W; x++, sacc += sstep) {
      int32_t rr = 0;
      int32_t gg = 0;
      int32_t bb = 0;
      int wall = 1;
      const int32_t idx = 1024 + (sacc >> 16);
      if (idx > 0 && idx < 2048) {
        const int32_t th = ASIN[idx];
        int32_t u = (th + phiT) * m;
        int32_t a = u - vm + OFFA;
        int32_t b = u + vm + OFFB;
        int32_t fa = (a >> 8) & 255;
        int32_t fb = (b >> 8) & 255;
        int32_t ws = acr[fa];
        int32_t wz = acr[fb];
        bool back = false;
        if (!ws && !wz) {
          u = (32768 - th + phiT) * m;
          a = u - vm + OFFA;
          b = u + vm + OFFB;
          fa = (a >> 8) & 255;
          fb = (b >> 8) & 255;
          ws = acr[fa];
          wz = acr[fb];
          back = true;
        }
        if (ws || wz) {
          wall = 0;
          const int32_t ia = a >> 16;
          const int32_t ib = b >> 16;
          const int32_t par = (ia + ib) & 3;
          const bool topS = par < 2;
          int32_t bump, along, dir, ax;
          if (ws && (topS || !wz)) {
            const int col = mod3[ia];
            bump = topS ? ws : (ws * 150) >> 8;
            along = topS ? (par << 8) + fb : 256;
            dir = -1;
            ax = acx[fa];
            rr = cs[col];
            gg = cs[col + 1];
            bb = cs[col + 2];
          } else {
            const int col = mod3[ib];
            bump = topS ? (wz * 150) >> 8 : wz;
            along = topS ? 256 : ((par - 2) << 8) + fa;
            dir = 1;
            ax = acx[fb];
            rr = cz[col];
            gg = cz[col + 1];
            bb = cz[col + 2];
          }
          if (back) {
            const int32_t k = (bump * 60) >> 8;
            rr = (rr * k) >> 8;
            gg = (gg * k) >> 8;
            bb = (bb * k) >> 8;
          } else {
            const int32_t sh = (((LAM[idx] * (96 + ((bump * 160) >> 8))) >> 8) * DIVE[along]) >> 8;
            const int32_t sg = SHN[idx + dir * 70 + ((ax * 40) >> 8) + 300];
            if (sg) {
              const int32_t gl = (((sg * bump * DIVE[along]) >> 16) * rowk) >> 8;
              rr = ((rr * sh) >> 8) + ((gl * (170 + (rr >> 2))) >> 8);
              gg = ((gg * sh) >> 8) + ((gl * (160 + (gg >> 2))) >> 8);
              bb = ((bb * sh) >> 8) + ((gl * (140 + (bb >> 2))) >> 8);
            } else {
              rr = (rr * sh) >> 8;
              gg = (gg * sh) >> 8;
              bb = (bb * sh) >> 8;
            }
          }
        } else {
          wall = 2;
        }
      }
      if (wall) {
        const int32_t l = (LX[x] * ly) >> 8;
        rr = 4 + ((l * 32) >> 8);
        gg = 4 + ((l * 32) >> 8);
        bb = 8 + ((l * 42) >> 8);
        if (dy > 4) {
          int32_t d = (x << 8) + 128 - shx;
          if (d < 0) d = -d;
          if (d < shw + 512) {
            const int32_t k = d < shw ? 120 : 120 + (((d - shw) * 136) >> 9);
            rr = (rr * k) >> 8;
            gg = (gg * k) >> 8;
            bb = (bb * k) >> 8;
          }
        }
        if (wall == 2) {
          rr = (rr * 70) >> 8;
          gg = (gg * 70) >> 8;
          bb = (bb * 70) >> 8;
        }
      }
      put(x, y, rr, gg, bb);
    }
  }

  for (int k = 0; k < NBEAD; k++) {
    if (!bead[4 * k]) continue;
    const int32_t dy = fdiv((int32_t)(((uint32_t)len - (uint32_t)bead[4 * k + 2]) << 4), dl);
    if (dy < 2 || dy >= H - Y0) continue;
    const int32_t th = (bead[4 * k + 1] - phiT) & 0xffff;
    const int32_t c = cosT(th);
    if (c < 7400) continue;
    const int32_t r = (R * TAPER[dy < 15 ? dy : 15]) >> 8;
    const int32_t bx = (CX0 + ((sway * dy) >> 7) + ((sinT(th) * r) >> 14)) >> 8;
    const int32_t by = Y0 + dy;
    const bool gold = bead[4 * k + 3] != 0;
    const int32_t br = ((60 + ((c - 7400) * 196) / 8984) * (256 - (dy * 70) / 110)) >> 8;
    for (int j = 0; j < 25; j++) {
      const int32_t w = BEADW[j];
      if (w < 0) continue;
      const int x = bx - 2 + (j % 5);
      const int y = by - 2 + j / 5;
      if (x < 0 || x >= W || y >= H) continue;
      if (w == 0) {
        put(x, y, 8, 6, 10);
        continue;
      }
      const int32_t v = (br * w) >> 8;
      if (gold)
        put(x, y, v, (v * 200) >> 8, (v * 90) >> 8);
      else
        put(x, y, (v * 215) >> 8, (v * 230) >> 8, v);
    }
  }
  PFCanvas::present();
}

}  // namespace Kumihimo
