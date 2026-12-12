// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Crypsis
// Author:  patternflow-lab
// Lineage: natural selection for crypsis, after Kettlewell's peppered moths and Bond and Kamil's virtual moths on a screen (2002), from memory
// Twin:    incoming/pattern-study/patterns/crypsis.js (the JavaScript is the source of truth)
//
// The device's copy of Crypsis, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, and every table is built from integer
// arithmetic, so this copy and the JavaScript build the same ones and draw
// esp_random() in the order the JavaScript draws Math.random(). The glass
// moves a fraction of an LED a second, so a frame redraws a quarter of it,
// every fourth row, and keeps the rest from the frames before. For each of
// those LEDs it finds the nearest two of eight lamps from per-column and
// per-row squared distances and takes one square root from a 1024-entry
// table; the lead's shadow is a multiply by a per-frame table of the lamps'
// distances. While a lamp swings to a new colour, its pane's LEDs are
// recoloured every frame from the light kept for them. The patches are stamped
// from four baked outlines, each only over the box it covers. The bird's
// choice reads the glass at seven spots on each patch, a few times a second.
// The eight LED-sized buffers come from PFMem. No libm call runs after
// setup(), and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Crypsis {
const char* NAME = "Crypsis";
const char* const KNOB_LABELS[4] = {"Eye", "Brood", "Shift", "Flow"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int L = 8;            // lamps behind the glass
constexpr int MAXP = 140;       // patches at most
constexpr int32_t DIE = 524288;  // us the bird takes over a patch
constexpr int32_t GHOST = 262144;  // us the white of a taken patch lasts
constexpr int GH = 8;           // ghosts at once
constexpr int VIEW = 48;        // patches the bird sees at once
constexpr int MS = 15;          // patch outline size

// knobs, opening where the Lab opens them
float eyeK = 0.0f;
float broodK = 2.0f;
float shiftK = 0.0f;
float flowK = 0.06f;

static int16_t SIN[1024];    // Q14, 1024 steps a turn
static uint16_t TSQ[1024];   // floor(16 sqrt(i << 8))
static int32_t EXP[257];     // 256 * 4^(-(i - 128) / 64)
static int32_t EXPW[192];    // 256 * 2^(i / 16)
static int32_t GLOW[641];    // 256 * (0.35 + 0.65 e^(-d / 22 LED)), d in quarter LEDs
static uint8_t PR[256], PG[256], PB[256];
static uint16_t MCOV[4 * MS * MS];
static uint16_t MRIM[4 * MS * MS];

static const uint8_t STOPS[8][3] = {
    {255, 160, 40},   // amber
    {140, 20, 30},    // wine
    {235, 60, 140},   // rose
    {80, 30, 150},    // deep violet
    {50, 90, 240},    // cobalt
    {20, 180, 200},   // teal
    {20, 100, 45},    // bottle green
    {240, 215, 60},   // gold
};
static const int32_t AX[4] = {14, 16, 18, 12};
static const int32_t AY[4] = {18, 20, 22, 17};
static const int32_t OX[7] = {0, -2, 2, -3, 3, -2, 2};
static const int32_t OY[7] = {0, -3, -3, 0, 0, 3, 3};
// how fast each lamp wanders, in 1/256 of a 2^32 turn per scaled us: 460 s to 1050 s a swing
static const int32_t RX[L] = {2400, 1950, 1650, 1350, 2150, 1150, 1800, 1450};
static const int32_t RY[L] = {1550, 2250, 1250, 1900, 1050, 2050, 1400, 1750};

// the state
static uint32_t clk = 0;
static uint32_t phx[L], phy[L], hue[L];
static int32_t hv[L], jr[L];
static int32_t fl = 0, sk = 0, nP = 0;
static int32_t pxA[MAXP], pyA[MAXP], prA[MAXP], pgA[MAXP], pbA[MAXP], pmA[MAXP], ageA[MAXP], dieA[MAXP];
static int32_t gx[GH], gy[GH], gm[GH], gt[GH];
static int32_t gi = 0;
static bool warm = false;
static bool ready = false;
static int32_t huntV = 4096;  // the time between strikes, in 1/4096 of 12.6 s over the number of patches
static int32_t gainV = 4096, nTV = 84, mulV = 256, flowV = 246;

// the frame's scratch
static int32_t DX2[L * W];
static int32_t ROWS[H];          // each row's sum of the glass's brightest channel, before exposure
constexpr int32_t LEVEL = 115;   // the mean brightest channel the exposure holds the glass at
static int32_t DY2[L];
static int32_t WT[MAXP];
static int32_t LX[L], LY[L], CR[L], CG[L], CB[L], CM[L];  // CM: the brightest channel
static int32_t SEAM[L * L];  // for each two lamps, 256 * 65536 / (48 * their distance)
static int32_t SLIM[L * L];  // and 48 times their distance, where the lead's shadow ends

// from PFMem: the glass, kept from frame to frame and redrawn on every fourth row (its colours,
// and the light it lets through at each LED), and the frame
static uint8_t* QR = nullptr;
static uint8_t* QG = nullptr;
static uint8_t* QB = nullptr;
static uint8_t* LB = nullptr;
static uint8_t* RB = nullptr;
static uint8_t* GB = nullptr;
static uint8_t* BB = nullptr;
static uint8_t* PI = nullptr;  // the lamp whose pane each LED is in
static uint32_t fc = 0;     // frames drawn
static bool full = false;   // the glass has been drawn whole once
static int32_t exV = 256 << 8;  // the exposure, Q16
static int32_t MHX[4], MHY[4];  // the half width and half height an outline covers

static int32_t isqrt(uint32_t v) {
  if (v == 0) return 0;
  uint32_t r = 0;
  uint32_t b = 1u << ((31 - __builtin_clz(v)) & ~1);
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}

static inline int32_t rsqrt(uint32_t v) {
  if (v < 1024) return TSQ[v] >> 4;
  const int sh = ((31 - __builtin_clz(v) - 8) >> 1) << 1;
  return ((int32_t)TSQ[v >> sh] << (sh >> 1)) >> 4;
}

static inline uint32_t rnd32() { return esp_random(); }
// a draw in lo..hi: rndSmall for spans up to 65536, rndBig for spans of microseconds
static inline int32_t rndSmall(int32_t lo, int32_t hi) {
  return lo + (int32_t)(((rnd32() >> 16) * (uint32_t)(hi - lo)) >> 16);
}
static inline int32_t rndBig(int32_t lo, int32_t hi) {
  return lo + (int32_t)(((rnd32() >> 16) * ((uint32_t)(hi - lo) >> 12)) >> 4);
}

static void newState() {
  clk = 0;
  for (int i = 0; i < L; i++) {
    phx[i] = rnd32();
    phy[i] = rnd32();
    hue[i] = ((uint32_t)i << 29) + (rnd32() >> 3);
    const int32_t v = rndSmall(500, 1500);
    hv[i] = (rnd32() & 1) ? v : -v;
    jr[i] = 0;
  }
  for (int k = 0; k < GH; k++) gt[k] = GHOST;
  gi = 0;
  fl = rndBig(5000000, 20000000);
  sk = 0;
  nP = 0;
}

static void lamps() {
  for (int i = 0; i < L; i++) {
    LX[i] = 512 + ((416 * (int32_t)SIN[phx[i] >> 22]) >> 14);
    LY[i] = 1024 + ((928 * (int32_t)SIN[phy[i] >> 22]) >> 14);
    const int c = hue[i] >> 24;
    CR[i] = PR[c];
    CG[i] = PG[c];
    CB[i] = PB[c];
    CM[i] = CR[i] > CG[i] ? (CR[i] > CB[i] ? CR[i] : CB[i]) : CG[i] > CB[i] ? CG[i] : CB[i];
  }
  for (int i = 0; i < L; i++)
    for (int k = 0; k < i; k++) {
      const int32_t dx = LX[i] - LX[k];
      const int32_t dy = LY[i] - LY[k];
      int32_t d = isqrt((uint32_t)(dx * dx + dy * dy));
      if (d < 16) d = 16;
      const int32_t v = 16777216 / (48 * d);
      SEAM[i * L + k] = v;
      SEAM[k * L + i] = v;
      SLIM[i * L + k] = 48 * d;
      SLIM[k * L + i] = 48 * d;
    }
}

// the light at an LED from its nearest and second nearest lamp (squared distances, 1/256 LED^2):
// brightest by the lamp, and dark along the lead between two panes, which is where the two are
// equally far; (b2 - b1) / (2 * the lamps' distance) is the LED's distance from that line, so the
// lead is as wide far from the lamps as near them
static inline int32_t glowOf(int32_t b1, int32_t b2, int i1, int i2) {
  int32_t j = rsqrt((uint32_t)b1) >> 2;
  if (j > 640) j = 640;
  const int q = i1 * L + i2;
  const int32_t db = b2 - b1;
  int32_t s = 256;
  if (db < SLIM[q]) s = (db * SEAM[q]) >> 16;
  return (GLOW[j] * (64 + ((192 * s) >> 8))) >> 8;
}

static int GI = 0;  // the pane groundAt() found
static int32_t groundAt(int32_t x, int32_t y) {
  const int32_t qx = x * 16 + 8;
  const int32_t qy = y * 16 + 8;
  int32_t b1 = 1 << 30, b2 = 1 << 30;
  int i1 = 0, i2 = 0;
  for (int i = 0; i < L; i++) {
    const int32_t dx = qx - LX[i];
    const int32_t dy = qy - LY[i];
    const int32_t d = dx * dx + dy * dy;
    if (d < b1) {
      b2 = b1;
      i2 = i1;
      b1 = d;
      i1 = i;
    } else if (d < b2) {
      b2 = d;
      i2 = i;
    }
  }
  GI = i1;
  return glowOf(b1, b2, i1, i2);
}

// how much patch i stands out from the glass around it, 0..1275: the colour difference, and the
// difference in brightness (the brightest channel) counted twice more
static int32_t conspicuous(int i) {
  const int32_t r = prA[i], g = pgA[i], b = pbA[i];
  int32_t m = r > g ? r : g;
  if (b > m) m = b;
  int32_t s = 0;
  for (int k = 0; k < 7; k++) {
    int32_t x = pxA[i] + OX[k];
    int32_t y = pyA[i] + OY[k];
    if (x < 0)
      x = 0;
    else if (x >= W)
      x = W - 1;
    if (y < 0)
      y = 0;
    else if (y >= H)
      y = H - 1;
    const int32_t gl = groundAt(x, y);
    const int32_t dr = r - CR[GI];
    const int32_t dg = g - CG[GI];
    const int32_t db = b - CB[GI];
    const int32_t dm = m - CM[GI];
    s += (gl * ((dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg) + (db < 0 ? -db : db) + 2 * (dm < 0 ? -dm : dm))) >> 8;
  }
  return (s * 37) >> 8;
}

// a newborn in slot i: the emptiest of three spots, and a parent near it (or anywhere, by Flow)
static void respawn(int i) {
  int32_t bx = 0, by = 0, bd = -1;
  for (int c = 0; c < 3; c++) {
    const int32_t x = rndSmall(4, W - 4);
    const int32_t y = rndSmall(5, H - 5);
    int32_t d = 1 << 30;
    for (int j = 0; j < nP; j++) {
      if (j == i) continue;
      const int32_t dx = pxA[j] - x;
      const int32_t dy = pyA[j] - y;
      const int32_t e = dx * dx + dy * dy;
      if (e < d) d = e;
    }
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  pxA[i] = bx;
  pyA[i] = by;
  pmA[i] = rndSmall(0, 4);
  ageA[i] = 0;
  dieA[i] = 0;
  int p = -1;
  const int32_t others = i < nP ? nP - 1 : nP;
  if (others > 0) {
    if ((int32_t)(rnd32() >> 20) < flowV) {
      p = rndSmall(0, others);
      if (i < nP && p >= i) p++;
    } else {
      int32_t d = 1 << 30;
      for (int j = 0; j < nP; j++) {
        if (j == i || dieA[j] > 0) continue;
        const int32_t dx = pxA[j] - bx;
        const int32_t dy = pyA[j] - by;
        const int32_t e = dx * dx + dy * dy;
        if (e < d) {
          d = e;
          p = j;
        }
      }
    }
  }
  if (p < 0) {
    const uint32_t v = rnd32();
    prA[i] = v & 255;
    pgA[i] = (v >> 8) & 255;
    pbA[i] = (v >> 16) & 255;
    return;
  }
  if ((rnd32() & 7) == 0) {
    // now and then a leap to one of the glass colours
    const int c = rndSmall(0, 256);
    prA[i] = PR[c];
    pgA[i] = PG[c];
    pbA[i] = PB[c];
    return;
  }
  const int32_t r = prA[p] + rndSmall(-32, 33);
  const int32_t g = pgA[p] + rndSmall(-32, 33);
  const int32_t b = pbA[p] + rndSmall(-32, 33);
  prA[i] = r < 0 ? 0 : r > 255 ? 255 : r;
  pgA[i] = g < 0 ? 0 : g > 255 ? 255 : g;
  pbA[i] = b < 0 ? 0 : b > 255 ? 255 : b;
}

// the bird picks a patch among those it sees, the ones that stand out far more likely than the ones
// that match, or with a bitter taste the other way round
static void strike() {
  lamps();
  // the bird sees VIEW patches at a time, a run of them from a random one on
  const int32_t s0 = nP <= VIEW ? 0 : rndSmall(0, nP);
  int32_t lo = 1 << 30, hi = -1;
  for (int i = 0; i < nP; i++) {
    int32_t c = -1;
    const int32_t k = i >= s0 ? i - s0 : i + nP - s0;
    if (k < VIEW && dieA[i] == 0 && ageA[i] >= 1000000) {
      c = conspicuous(i);
      if (c < lo) lo = c;
      if (c > hi) hi = c;
    }
    WT[i] = c;
  }
  if (hi < 0) return;
  // likelihood doubles every 16 / gain steps of standing out, counted from the patch that stands
  // out least; with a bitter taste (gain below 0) it is counted the other way, from the loudest
  const int32_t g = gainV;
  int32_t tot = 0;
  for (int i = 0; i < nP; i++) {
    const int32_t c = WT[i];
    int32_t w = 0;
    if (c >= 0) {
      int32_t e = g >= 0 ? ((c - lo) * g) >> 12 : ((hi - c) * -g) >> 12;
      if (e > 191) e = 191;
      w = EXPW[e];
    }
    WT[i] = w;
    tot += w;
  }
  int32_t r = (int32_t)(rnd32() % (uint32_t)tot);
  int i = 0;
  while (i < nP - 1 && r >= WT[i]) {
    r -= WT[i];
    i++;
  }
  dieA[i] = DIE;
}

static void step(int32_t us) {
  clk += (uint32_t)us;
  const int32_t d = (us * mulV) >> 8;  // scaled us: the glass's own clock
  const int32_t mv = (us * 210) >> 6;  // a swing turns 50 palette steps a second, whatever Shift says
  for (int i = 0; i < L; i++) {
    phx[i] += (uint32_t)((RX[i] * d) >> 8);
    phy[i] += (uint32_t)((RY[i] * d) >> 8);
    hue[i] += (uint32_t)((hv[i] * d) >> 8);
    const int32_t j = jr[i];
    if (j > 0) {
      const int32_t s = j < mv ? j : mv;
      jr[i] = j - s;
      hue[i] += (uint32_t)(s << 8);
    } else if (j < 0) {
      const int32_t s = -j < mv ? -j : mv;
      jr[i] = j + s;
      hue[i] -= (uint32_t)(s << 8);
    }
  }
  fl -= d;
  if (fl <= 0) {
    fl += rndBig(20000000, 45000000);
    const int i = rndSmall(0, L);
    const int32_t mag = rndSmall(64, 161) << 16;
    jr[i] = (rnd32() & 1) ? mag : -mag;
  }
  for (int k = 0; k < GH; k++)
    if (gt[k] < GHOST) gt[k] += us;
  for (int i = 0; i < nP; i++) {
    if (ageA[i] < (1 << 30)) ageA[i] += us;
    if (dieA[i] > 0) {
      dieA[i] -= us;
      if (dieA[i] <= 0) {
        const int g = gi;
        gi = (g + 1) & (GH - 1);
        gx[g] = pxA[i];
        gy[g] = pyA[i];
        gm[g] = pmA[i];
        gt[g] = 0;
        respawn(i);
      }
    }
  }
  while (nP > nTV) nP--;
  while (nP < nTV) {
    const int i = nP;
    respawn(i);
    nP++;
  }
  sk -= us;
  if (sk <= 0) {
    sk += ((12600000 / nP) >> 4) * huntV >> 8;
    strike();
  }
}

void setup() {
  if (!QR) QR = (uint8_t*)PFMem::alloc((size_t)NPX * 8);
  if (QR) {
    QG = QR + NPX;
    QB = QG + NPX;
    LB = QB + NPX;
    RB = LB + NPX;
    GB = RB + NPX;
    BB = GB + NPX;
    PI = BB + NPX;
  }
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;  // pi/2 in Q24 is 26353590
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int16_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = (int16_t)(-SIN[j]);
  }
  for (int i = 0; i < 1024; i++) TSQ[i] = (uint16_t)isqrt((uint32_t)i << 8);
  {
    uint64_t up = 1ull << 24, dn = 1ull << 24;
    EXP[128] = 256;
    for (int i = 1; i <= 128; i++) {
      up = (up * 67001ull) / 65536ull;  // times 4^(1/64) = 1.02190
      dn = (dn * 65536ull) / 67001ull;
      EXP[128 - i] = (int32_t)(up >> 16);
      EXP[128 + i] = (int32_t)(dn >> 16);
    }
  }
  {
    int32_t base[16];
    int64_t v = 256 * 65536;
    for (int j = 0; j < 16; j++) {
      base[j] = (int32_t)(v / 65536);
      v = (v * 68438) / 65536;  // times 2^(1/16) = 1.04427
    }
    for (int i = 0; i < 192; i++) EXPW[i] = base[i & 15] << (i >> 4);
  }
  {
    int64_t v = 16777216;
    for (int j = 0; j <= 640; j++) {
      GLOW[j] = 90 + (int32_t)((((v >> 8) * 166) >> 16));
      v = (v * 16587645) / 16777216;  // times e^(-1/88)
    }
  }
  for (int i = 0; i < 256; i++) {
    const uint8_t* a = STOPS[i >> 5];
    const uint8_t* b = STOPS[((i >> 5) + 1) & 7];
    const int32_t f = i & 31;
    PR[i] = (uint8_t)(a[0] + ((((int32_t)b[0] - a[0]) * f) >> 5));
    PG[i] = (uint8_t)(a[1] + ((((int32_t)b[1] - a[1]) * f) >> 5));
    PB[i] = (uint8_t)(a[2] + ((((int32_t)b[2] - a[2]) * f) >> 5));
  }
  for (int m = 0; m < 4; m++) {
    MHX[m] = (AX[m] - 1) >> 2;
    MHY[m] = (AY[m] - 1) >> 2;
  }
  for (int m = 0; m < 4; m++)
    for (int v = -7; v <= 7; v++)
      for (int u = -7; u <= 7; u++) {
        const int32_t e = (u * u * 4096) / (AX[m] * AX[m]) + (v * v * 4096) / (AY[m] * AY[m]);
        int32_t c = (256 - e) * 3;
        if (c < 0) c = 0;
        if (c > 256) c = 256;
        int32_t r = e < 120 ? 0 : ((e - 120) * 15) >> 3;
        if (r > 256) r = 256;
        const int k = m * MS * MS + (v + 7) * MS + (u + 7);
        MCOV[k] = (uint16_t)c;
        MRIM[k] = (uint16_t)r;
      }
  eyeK = 0.0f;
  broodK = 2.0f;
  shiftK = 0.0f;
  flowK = 0.06f;
  warm = false;
  fc = 0;
  full = false;
  exV = 256 << 8;
  newState();
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &eyeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &broodK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shiftK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &flowK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready) return;
  int32_t k1 = PFMath::ifloor(eyeK * 4096.0f);
  int32_t k2 = PFMath::ifloor(broodK * 4096.0f);
  int32_t k3 = PFMath::ifloor(shiftK * 4096.0f);
  int32_t k4 = PFMath::ifloor(flowK * 4096.0f);
  k1 = k1 < -4096 ? -4096 : k1 > 4096 ? 4096 : k1;
  k2 = k2 < 0 ? 0 : k2 > 16384 ? 16384 : k2;
  k3 = k3 < -4096 ? -4096 : k3 > 4096 ? 4096 : k3;
  k4 = k4 < 0 ? 0 : k4 > 4096 ? 4096 : k4;
  gainV = k1 >= 0 ? 4096 : 4096 + 2 * k1;
  huntV = k1 > 0 ? 4096 - (k1 >> 1) : 4096;
  nTV = k2 <= 8192 ? 20 + ((k2 * 32) >> 12) : 84 + (((k2 - 8192) * 28) >> 12);
  mulV = EXP[128 - (k3 >> 6)];
  flowV = k4;
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 50000) us = 50000;
  if (!warm) {
    warm = true;
    for (int k = 0; k < 4800; k++) step(50000);
    for (int k = 0; k < GH; k++) gt[k] = GHOST;
  }
  step(us);
}

// rows y0, y0 + ys, ... of the glass, lit through the exposure
static void glassRows(int y0, int ys) {
  const int32_t ex = exV >> 8;
  for (int y = y0; y < H; y += ys) {
    for (int i = 0; i < L; i++) {
      const int32_t dy = y * 16 + 8 - LY[i];
      DY2[i] = dy * dy;
    }
    int32_t rs = 0;
    for (int x = 0; x < W; x++) {
      int32_t b1 = 1 << 30, b2 = 1 << 30;
      int i1 = 0, i2 = 0;
      for (int i = 0; i < L; i++) {
        const int32_t d = DX2[i * W + x] + DY2[i];
        if (d < b1) {
          b2 = b1;
          i2 = i1;
          b1 = d;
          i1 = i;
        } else if (d < b2) {
          b2 = d;
          i2 = i;
        }
      }
      const int32_t gl = glowOf(b1, b2, i1, i2);
      rs += (CM[i1] * gl) >> 8;
      int32_t ge = (gl * ex) >> 8;
      if (ge > 255) ge = 255;
      const int p = y * W + x;
      LB[p] = (uint8_t)ge;
      PI[p] = (uint8_t)i1;
      QR[p] = (uint8_t)((CR[i1] * ge) >> 8);
      QG[p] = (uint8_t)((CG[i1] * ge) >> 8);
      QB[p] = (uint8_t)((CB[i1] * ge) >> 8);
    }
    ROWS[y] = rs;
  }
}

// a pane in a swing turns faster than the quarter redraw keeps up with, and its rows would stripe,
// so its LEDs take the lamp's new colour every frame under the light they already have
static void swingPanes() {
  for (int i = 0; i < L; i++) {
    if (jr[i] == 0) continue;
    const int32_t r = CR[i], g = CG[i], b = CB[i];
    for (int p = 0; p < NPX; p++) {
      if (PI[p] != i) continue;
      const int32_t ge = LB[p];
      QR[p] = (uint8_t)((r * ge) >> 8);
      QG[p] = (uint8_t)((g * ge) >> 8);
      QB[p] = (uint8_t)((b * ge) >> 8);
    }
  }
}

// the exposure follows the glass's mean level over about four seconds, between 0.8 and 1.3, so a
// window gone deep is lit a little more and one gone bright a little less
static void expose(bool first) {
  int32_t t = 0;
  for (int y = 0; y < H; y++) t += ROWS[y];
  int32_t m = t >> 13;
  if (m < 16) m = 16;
  int32_t e = (LEVEL * 256) / m;
  if (e < 205)
    e = 205;
  else if (e > 333)
    e = 333;
  if (first)
    exV = e << 8;
  else
    exV += ((e << 8) - exV) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!QR || !warm) {
    PFCanvas::present();
    return;
  }
  lamps();
  for (int i = 0; i < L; i++)
    for (int x = 0; x < W; x++) {
      const int32_t dx = x * 16 + 8 - LX[i];
      DX2[i * W + x] = dx * dx;
    }
  // the glass, every fourth row, or all of it the first time, measured once to set the exposure
  // and drawn again with it
  if (!full) {
    full = true;
    glassRows(0, 1);
    expose(true);
    glassRows(0, 1);
  } else {
    glassRows((int)(fc & 3), 4);
    expose(false);
    swingPanes();
  }
  fc++;
  memcpy(RB, QR, NPX);
  memcpy(GB, QG, NPX);
  memcpy(BB, QB, NPX);
  // the patches, their pigment lit by the same glass, a little darker at the rim
  for (int i = 0; i < nP; i++) {
    const int32_t fade = (ageA[i] >> 12) > 256 ? 256 : (ageA[i] >> 12);
    const int32_t cx = pxA[i], cy = pyA[i];
    const int m = pmA[i];
    const int mo = m * MS * MS;
    const int hx = MHX[m], hy = MHY[m];
    for (int v = -hy; v <= hy; v++) {
      const int32_t y = cy + v;
      if (y < 0 || y >= H) continue;
      for (int u = -hx; u <= hx; u++) {
        const int32_t x = cx + u;
        if (x < 0 || x >= W) continue;
        const int k = mo + (v + 7) * MS + (u + 7);
        const int32_t cov = ((int32_t)MCOV[k] * fade) >> 8;
        if (cov == 0) continue;
        const int p = y * W + x;
        const int32_t gl = ((int32_t)LB[p] * (256 - (((int32_t)MRIM[k] * 115) >> 8))) >> 8;
        const int32_t sr = (prA[i] * gl) >> 8;
        const int32_t sg = (pgA[i] * gl) >> 8;
        const int32_t sb = (pbA[i] * gl) >> 8;
        RB[p] = (uint8_t)(RB[p] + (((sr - RB[p]) * cov) >> 8));
        GB[p] = (uint8_t)(GB[p] + (((sg - GB[p]) * cov) >> 8));
        BB[p] = (uint8_t)(BB[p] + (((sb - BB[p]) * cov) >> 8));
      }
    }
  }
  // the bird's eye closing on a patch
  for (int i = 0; i < nP; i++) {
    if (dieA[i] <= 0) continue;
    const int32_t q = dieA[i] >> 12;  // 128 .. 0
    const int32_t rr = 48 + ((q * 7) >> 3);
    const int32_t br = 160 + (((128 - q) * 3) >> 2);
    const int32_t cx = pxA[i], cy = pyA[i];
    for (int v = -11; v <= 11; v++) {
      const int32_t y = cy + v;
      if (y < 0 || y >= H) continue;
      for (int u = -11; u <= 11; u++) {
        const int32_t x = cx + u;
        if (x < 0 || x >= W) continue;
        const int32_t dd = rsqrt((uint32_t)(u * u * 256 + v * v * 256));
        int32_t e = dd - rr;
        if (e < 0) e = -e;
        if (e >= 24) continue;
        const int32_t a = (((24 - e) * br) * 2731) >> 16;
        const int p = y * W + x;
        RB[p] = (uint8_t)(RB[p] + (((255 - RB[p]) * a) >> 8));
        GB[p] = (uint8_t)(GB[p] + (((250 - GB[p]) * a) >> 8));
        BB[p] = (uint8_t)(BB[p] + (((235 - BB[p]) * a) >> 8));
      }
    }
  }
  // what is left of a patch just taken: a white shape that fades
  for (int g = 0; g < GH; g++) {
    if (gt[g] >= GHOST) continue;
    const int32_t a = 256 - (gt[g] >> 10);
    const int32_t cx = gx[g], cy = gy[g];
    const int m = gm[g];
    const int mo = m * MS * MS;
    const int hx = MHX[m], hy = MHY[m];
    for (int v = -hy; v <= hy; v++) {
      const int32_t y = cy + v;
      if (y < 0 || y >= H) continue;
      for (int u = -hx; u <= hx; u++) {
        const int32_t x = cx + u;
        if (x < 0 || x >= W) continue;
        const int32_t c = ((int32_t)MCOV[mo + (v + 7) * MS + (u + 7)] * a) >> 8;
        if (c == 0) continue;
        const int p = y * W + x;
        RB[p] = (uint8_t)(RB[p] + (((255 - RB[p]) * c) >> 8));
        GB[p] = (uint8_t)(GB[p] + (((250 - GB[p]) * c) >> 8));
        BB[p] = (uint8_t)(BB[p] + (((235 - BB[p]) * c) >> 8));
      }
    }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      PFCanvas::setPixel(x, y, RB[p], GB[p], BB[p]);
    }
  PFCanvas::present();
}
}  // namespace Crypsis
