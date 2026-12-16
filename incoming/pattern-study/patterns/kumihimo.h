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
// colour blend give its light. The cords above the point are at most 32
// short lines.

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
constexpr int NSEG = 16;
constexpr int NBEAD = 10;
constexpr int32_t LWRAP = 262143;

// knobs, opening where the Lab opens them
float layK = 0.0f;
float cordsK = 2.0f;
float weightK = 0.0f;
float slackK = 0.06f;

static const int32_t SILK[12][3] = {
    {36, 62, 178},  {228, 62, 34},  {240, 178, 40}, {238, 228, 204}, {26, 160, 104}, {134, 40, 150},
    {242, 124, 156}, {32, 168, 192}, {196, 22, 62},  {126, 160, 34},  {104, 156, 246}, {84, 82, 104},
};
constexpr uint32_t NSILK = 12;
static const uint8_t SETS[8][4] = {
    {0, 1, 2, 3}, {5, 6, 3, 4}, {7, 8, 2, 11}, {4, 2, 0, 3}, {1, 3, 11, 7}, {10, 0, 3, 6}, {8, 9, 2, 0}, {5, 2, 7, 3},
};
constexpr uint32_t NSETS = 8;
static const int32_t MS[5] = {4, 6, 8, 12, 16};

static int16_t SIN[1024];
static int16_t SQ[4097];
static int16_t ASIN[2049];
static int16_t LAM[2049];
static int16_t SHN[2049];
static int16_t TAPER[16];
static int16_t DIVE[512];
static uint8_t LAY[5 * 5 * 2 * MMAX];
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

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i <= 4096; i++) {
    const int64_t v = (int64_t)i * (8192 - i);
    SQ[i] = (int16_t)((v * 65536) / (83886080 - v));
  }
  {
    int i = 0;
    for (int k = 0; k <= 1024; k++) {
      const int32_t t = k * 16;
      while (i < 4096 && SQ[i] < t) i++;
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
static int32_t len = 0, mv = -1, len0 = 0, gap = 0, moves = 0, mcount = 0, kick = 1;
static int32_t phi = 0, om = 0, rest = 0, rrate = 0, rtime = 0;
static int32_t sx = 0, sv = 0;
static int32_t seg[NSEG * 13];
static int32_t nseg = 0;
static int32_t chg = -1, chgSlot = 0, chgAll = 0;
static int32_t chgTo[12];
static int32_t ctime = 0, ptime = 0, btime = 0;
static int32_t bead[NBEAD * 4];
static int32_t cs[MMAX * 3], cz[MMAX * 3];
static int32_t acr[256], acx[256];
static int32_t bg[W * 3];
static int32_t pal[12];
static int32_t cxs[2 * MMAX], cyt[2 * MMAX], cdep[2 * MMAX], cdx[2 * MMAX], ccol[2 * MMAX], cord[2 * MMAX];

static void setPal(int at, uint32_t set) {
  for (int s = 0; s < 4; s++) {
    const int32_t* c = SILK[SETS[set][s]];
    seg[at + 1 + 3 * s] = c[0];
    seg[at + 2 + 3 * s] = c[1];
    seg[at + 3 + 3 * s] = c[2];
  }
}

static int pushSeg() {
  const int last = ((nseg + NSEG - 1) % NSEG) * 13;
  const int at = (nseg % NSEG) * 13;
  for (int k = 1; k < 13; k++) seg[at + k] = seg[last + k];
  seg[at] = len;
  nseg++;
  return at;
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
  kick = 1;
  om = 0;
  sx = sv = 0;
  chg = -1;
  chgSlot = 0;
  chgAll = 0;
  for (int i = 0; i < NSEG * 13; i++) seg[i] = 0;
  for (int i = 0; i < 12; i++) chgTo[i] = 0;
  for (int i = 0; i < NBEAD * 4; i++) bead[i] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  len = rin(1 << 20, 1 << 24);
  seg[0] = (int32_t)((uint32_t)len - (40u << 16));
  setPal(0, rnd() % NSETS);
  nseg = 1;
  const int at = pushSeg();
  seg[at] = (int32_t)((uint32_t)len - (uint32_t)rin(9000, 20000));
  const uint32_t slot = rnd() & 3u;
  const int32_t* c = SILK[rnd() % NSILK];
  seg[at + 1 + 3 * slot] = c[0];
  seg[at + 2 + 3 * slot] = c[1];
  seg[at + 3 + 3 * slot] = c[2];
  phi = (int32_t)(rnd() & 0xffffffu);
  rest = phi;
  rrate = rin(0, 1600) - 800;
  rtime = rin(1500, 4000);
  gap = rin(10, 30);
  moves = rin(40, 120);
  ctime = rin(2000, 4500);
  ptime = rin(18000, 30000);
  btime = rin(1500, 5000);
  for (int b = 0; b < 2; b++) {
    bead[4 * b] = 1;
    bead[4 * b + 1] = (int32_t)(rnd() & 0xffffu);
    bead[4 * b + 2] = (int32_t)((uint32_t)len - (uint32_t)rin(4000, 50000));
    bead[4 * b + 3] = (int32_t)(rnd() & 1u);
  }
  built = true;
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
      gap = rin(12, 30);
      if (--moves <= 0) {
        moves = rin(40, 120);
        gap = rin(300, 800);
      }
    }
  } else if (chg < 0 && --gap <= 0) {
    mv = 0;
    len0 = len;
    mcount++;
    kick = -kick;
    om += kick * rin(1500, 4000);
    sv += kick * rin(600, 1800);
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
  if (chg >= 0) {
    if (++chg >= 160) {
      const int at = pushSeg();
      for (int s = 0; s < 4; s++) {
        if (chgAll || s == chgSlot)
          for (int c = 0; c < 3; c++) seg[at + 1 + 3 * s + c] = chgTo[3 * s + c];
      }
      chg = -1;
      gap = rin(20, 60);
    }
  } else if (mv < 0) {
    if (--ptime <= 0) {
      ptime = rin(24000, 42000);
      ctime = rin(2500, 5500);
      chg = 0;
      chgAll = 1;
      const uint8_t* set = SETS[rnd() % NSETS];
      for (int s = 0; s < 4; s++)
        for (int c = 0; c < 3; c++) chgTo[3 * s + c] = SILK[set[s]][c];
    } else if (--ctime <= 0) {
      ctime = rin(2500, 5500);
      chg = 0;
      chgAll = 0;
      chgSlot = (int32_t)(rnd() & 3u);
      const int cur = ((nseg + NSEG - 1) % NSEG) * 13;
      const int32_t* c = SILK[0];
      for (int tries = 0; tries < 8; tries++) {
        c = SILK[rnd() % NSILK];
        bool used = false;
        for (int s = 0; s < 4; s++)
          if (seg[cur + 1 + 3 * s] == c[0] && seg[cur + 2 + 3 * s] == c[1] && seg[cur + 3 + 3 * s] == c[2]) used = true;
        if (!used) break;
      }
      for (int k = 0; k < 3; k++) chgTo[3 * chgSlot + k] = c[k];
    }
  }
  for (int b = 0; b < NBEAD; b++)
    if (bead[4 * b] && (int32_t)((uint32_t)len - (uint32_t)bead[4 * b + 2]) > 160000) bead[4 * b] = 0;
  if (--btime <= 0) {
    btime = rin(3500, 8000);
    for (int b = 0; b < NBEAD; b++) {
      if (!bead[4 * b]) {
        bead[4 * b] = 1;
        bead[4 * b + 1] = (int32_t)(rnd() & 0xffffu);
        bead[4 * b + 2] = len;
        bead[4 * b + 3] = (int32_t)(rnd() & 1u);
        break;
      }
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

static void bandColours(int at, int ci, int32_t m, int la, int lb, int32_t lt) {
  for (int f = 0; f < 2; f++) {
    int32_t* out = f ? cz : cs;
    const int A = ((ci * 5 + la) * 2 + f) * MMAX;
    const int B = ((ci * 5 + lb) * 2 + f) * MMAX;
    for (int i = 0; i < m; i++) {
      const int a = at + 1 + 3 * LAY[A + i];
      const int b = at + 1 + 3 * LAY[B + i];
      for (int c = 0; c < 3; c++) out[3 * i + c] = seg[a + c] + (((seg[b + c] - seg[a + c]) * lt) >> 8);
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

  const int newest = ((nseg + NSEG - 1) % NSEG) * 13;
  const int32_t tq = chg < 40 ? 0 : chg >= 120 ? 256 : (chg - 40) * 3 + 16;
  for (int s = 0; s < 4; s++) {
    for (int c = 0; c < 3; c++) {
      const int32_t a = seg[newest + 1 + 3 * s + c];
      int32_t b = a;
      if (chg >= 0 && (chgAll || s == chgSlot)) b = chgTo[3 * s + c];
      pal[3 * s + c] = a + (((b - a) * tq) >> 8);
    }
  }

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

  int32_t segp = nseg - 1;
  int segAt = -1;
  for (int y = 0; y < H; y++) {
    const int32_t dyl = y - 30;
    int32_t ly = 256 - (dyl * dyl * 256) / 6400;
    if (ly < 0) ly = 0;
    for (int x = 0; x < W; x++) {
      const int32_t dxl = x - 6;
      int32_t lx = 256 - (dxl * dxl * 256) / 1600;
      if (lx < 0) lx = 0;
      const int32_t l = (lx * ly) >> 8;
      bg[3 * x] = 4 + ((l * 44) >> 8);
      bg[3 * x + 1] = 4 + ((l * 32) >> 8);
      bg[3 * x + 2] = 8 + ((l * 20) >> 8);
    }
    if (y < Y0) {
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
            const int32_t v = (pal[col + k] * shade) >> 8;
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
    while (segp > 0 && nseg - segp < NSEG && (int32_t)((uint32_t)lrow - (uint32_t)seg[(segp % NSEG) * 13]) < 0) segp--;
    const int at = (segp % NSEG) * 13;
    if (at != segAt) {
      segAt = at;
      bandColours(at, ci, m, la, lb, lt);
    }
    const int32_t vm = m * (lrow & LWRAP);
    const int32_t shx = cx + 8 * 256;
    const int32_t shw = (r * 220) >> 8;
    const int32_t RI = 67108864 / r;
    int32_t sacc = (128 - cx) * RI;
    const int32_t sstep = 256 * RI;
    for (int x = 0; x < W; x++, sacc += sstep) {
      int32_t rr = bg[3 * x];
      int32_t gg = bg[3 * x + 1];
      int32_t bb = bg[3 * x + 2];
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
          const int32_t ia = a >> 16;
          const int32_t ib = b >> 16;
          const int32_t par = (ia + ib) & 3;
          const bool topS = par < 2;
          int32_t bump, along, dir, ax;
          if (ws && (topS || !wz)) {
            const int col = 3 * (ia % m);
            bump = topS ? ws : (ws * 150) >> 8;
            along = topS ? (par << 8) + fb : 256;
            dir = -1;
            ax = acx[fa];
            rr = cs[col];
            gg = cs[col + 1];
            bb = cs[col + 2];
          } else {
            const int col = 3 * (ib % m);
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
            int32_t si = idx + dir * 70 + ((ax * 40) >> 8) + 300;
            if (si < 0) si = 0;
            if (si > 2048) si = 2048;
            const int32_t gl = (SHN[si] * bump * DIVE[along]) >> 16;
            rr = ((rr * sh) >> 8) + ((gl * (170 + (rr >> 2))) >> 8);
            gg = ((gg * sh) >> 8) + ((gl * (160 + (gg >> 2))) >> 8);
            bb = ((bb * sh) >> 8) + ((gl * (140 + (bb >> 2))) >> 8);
          }
        } else {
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
    if (c < 3000) continue;
    const int32_t r = (R * TAPER[dy < 15 ? dy : 15]) >> 8;
    const int32_t bx = (CX0 + ((sway * dy) >> 7) + ((sinT(th) * r) >> 14)) >> 8;
    const int32_t by = Y0 + dy;
    const bool gold = bead[4 * k + 3] != 0;
    const int32_t br = 120 + ((c * 136) >> 14);
    for (int j = 0; j < 4; j++) {
      const int x = bx + (j & 1);
      const int y = by + (j >> 1);
      if (x < 0 || x >= W || y >= H) continue;
      const int32_t hi = j == 0 ? 256 : 150;
      const int32_t v = (br * hi) >> 8;
      if (gold)
        put(x, y, v, (v * 190) >> 8, (v * 60) >> 8);
      else
        put(x, y, (v * 200) >> 8, (v * 230) >> 8, v);
    }
  }
  PFCanvas::present();
}

}  // namespace Kumihimo
