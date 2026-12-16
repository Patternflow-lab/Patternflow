// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Musical Fountain
// Author:  patternflow-lab
// Lineage: the musical fountain, nozzles, pumps and lamps run from a score (Otto Przystawik's Wasserorgel, 1950s); each parcel of a jet on its own ballistic path, so the stream is the locus of parcels launched at successive instants; original, pattern round 551
// Twin:    incoming/pattern-study/patterns/musical-fountain.js (the JavaScript is the source of truth)
//
// The device's copy of Musical Fountain, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The fountain runs 60 ticks a second. A
// tick reads the score for eleven nozzles, launches one parcel from each open
// one, and moves every parcel in flight, up to 2816 of them, with two adds
// and a shift each. Every eighth tick the spray leaves some of itself in a
// half-resolution mist grid, and the grid is blurred once and shifted with
// the wind. A frame copies the mist, spreads each parcel of spray over four
// cells of it and lays in eight clouds, then spreads that grid to the LEDs
// three to one; along a row the column sums slide, so each cell is read once
// a row. Each parcel of the jets' cores is a 3 by 3 or 5 by 5 splat read from
// a table made for the Air knob, and the 26 rows below the water line mirror
// the ones above it, with the water's own colour written in the same pass.
// No libm call runs after setup(), nothing is allocated after it, and the
// parcels, the grids, the splat table and the frame come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace MusicalFountain {
const char* NAME = "Musical Fountain";
const char* const KNOB_LABELS[4] = {"Air", "Jets", "Swing", "Wind"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int WARM = 360;
constexpr int NJ = 11;
constexpr int NH = 256;  // a power of two: a parcel's nozzle is its slot >> 8
constexpr int NP = NJ * NH;
constexpr int WL = 102;
constexpr int32_t WLQ = WL << 12;
constexpr int32_t GQ = 71;
constexpr int CW = 32;
constexpr int CHH = 52;
constexpr int NC = CW * CHH;
constexpr int32_t LMAX = 4095;
constexpr int NCL = 8;

// phrases
constexpr int32_t CHASE = 0, SWAY = 1, BEAT = 2, FAN = 3, SWELL = 4, FINALE = 5;

// the nozzle spacing for 3, 5, 7, 9 and 11 nozzles, Q12 LEDs
static const int32_t SPN[5] = {73728, 53248, 38912, 29696, 23757};

// knobs, opening where the Lab opens them
float airK = 0.0f;
float jetsK = 2.0f;
float swingK = 0.0f;
float windK = 0.06f;

static int16_t SIN[1024];
static int16_t FALL[256];
static int16_t HUMP[257];
static uint8_t TM[LMAX + 1];
static int16_t LA[17 * 256];
static int16_t SPL[64];
static int16_t RF[H - WL];
static int16_t POOL[7 * 15];
static int16_t SKY[WL * 3];
static bool tabled = false;

// from PFMem
static int32_t* PQ = nullptr;   // PX, PY, VX, VY: 4 * NP
static int16_t* PF = nullptr;   // NP
static uint8_t* PAB = nullptr;  // PA, PB: 2 * NP
static int32_t* GR = nullptr;   // MI, MT, CB: 3 * NC * 3
static int32_t* LB = nullptr;   // NPX * 3
static int16_t* KT = nullptr;   // 16 * 16 * 25
static int32_t *PX = nullptr, *PY = nullptr, *VX = nullptr, *VY = nullptr;
static uint8_t *PA = nullptr, *PB = nullptr;
static int32_t *MI = nullptr, *MT = nullptr, *CB = nullptr;

static int init = 0;
static int32_t acc = 0, tk = 0;
static uint32_t sq = 1, se = 1;  // two shift registers: the score's own and the spray's
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, n = 7, ai = 8, A3 = 3604, wb = 573, wind = 0;
static int32_t pt = SWAY, ptk = 0, plen = 240, pv = 0, pdir = 0, pp = 100, hs = 340, pl = 0, pcp = 0, fin = 7000, gust = 0, gamp = 0;
static int32_t h1 = 0, h2 = 0;
static int32_t PAL3[9];  // this phrase's three lamp colours
static int32_t NX[NJ], NHT[NJ], NA[NJ], NF[NJ], HT[NJ], AT[NJ], FT[NJ], SPT[NJ];
static int32_t LC[NJ * 3], LT[NJ * 3], LV[NJ], LVT[NJ], head[NJ];
static int32_t SV[W], SS[W], SPX[CW * 3];
static int32_t mwx = 0;
static int32_t SC[NJ * 3], DC[NJ * 3];  // spray and splash colours
static int32_t JC[NJ * 3];                         // the cores' colours this frame
static int32_t CX[NCL], CYY[NCL], CR[NCL], CY2[NCL], CV[NCL], CBR[NCL];
static int32_t kai = -1;

static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
// a product that wraps the way the JavaScript's does when it meets a shift
static inline int32_t mulw(int32_t a, int32_t b) { return (int32_t)((uint32_t)a * (uint32_t)b); }
static inline uint32_t rnd32() { return esp_random(); }
static int32_t isqrt(int32_t n0) {
  if (n0 <= 0) return 0;
  uint32_t v = (uint32_t)n0;
  uint32_t bit = 1u << ((31 - __builtin_clz(v)) & ~1);
  uint32_t res = 0;
  while (bit) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int32_t)res;
}

static inline uint32_t xq() {
  uint32_t x = sq;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  sq = x;
  return x;
}
static inline uint32_t xe() {
  uint32_t x = se;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  se = x;
  return x;
}
static inline int32_t rq(int32_t m) { return (int32_t)(((xq() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t re(int32_t m) { return (int32_t)(((xe() >> 16) * (uint32_t)m) >> 16); }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    int32_t f = 16384;
    for (int i = 0; i < 256; i++) {
      FALL[i] = (int16_t)((f + 32) >> 6);
      f = (f * 15880) >> 14;
    }
  }
  for (int i = 0; i <= 256; i++) HUMP[i] = (int16_t)((256 + (SIN[(256 + (i << 1)) & 1023] >> 6)) >> 1);
  for (int i = 0; i <= LMAX; i++) TM[i] = (uint8_t)(i < 160 ? i : 160 + (95 * (i - 160)) / (i - 160 + 95));
  for (int k = 0; k < 17; k++) {
    const int32_t len = 230 - k * 9;
    const int32_t m = 16384 - 16384 / len;
    int32_t f = 16384;
    for (int a = 0; a < 256; a++) {
      LA[k * 256 + a] = (int16_t)(f >> 6);
      f = (f * m) >> 14;
    }
  }
  {
    int32_t f = 16384;
    for (int i = 0; i < 64; i++) {
      SPL[i] = (int16_t)(((f >> 6) * (64 - i)) >> 6);  // dies away, gone 64 ticks after the break
      f = (f * 16000) >> 14;
    }
  }
  for (int d = 0; d < H - WL; d++) RF[d] = (int16_t)(84 - (d * 40) / (H - WL));
  for (int dy = 0; dy < 7; dy++)
    for (int dx = -7; dx <= 7; dx++) {
      const int32_t u = (dx * dx * 64) / 36 + (dy * dy * 64) / 9;
      POOL[dy * 15 + dx + 7] = (int16_t)(u < 256 ? FALL[u] : 0);
    }
  for (int y = 0; y < WL; y++) {
    const int32_t t = (y * 256) / WL;
    SKY[y * 3] = (int16_t)(4 + ((t * t * 30) >> 16));
    SKY[y * 3 + 1] = (int16_t)(7 + ((t * t * 22) >> 16));
    SKY[y * 3 + 2] = (int16_t)(26 + ((t * 52) >> 8));
  }
  tabled = true;
}

static void reset() {
  init = 0;
  acc = 0;
  tk = 0;
  sq = se = 1;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15;
  n = 7; ai = 8; A3 = 3604; wb = 573; wind = 0;
  pt = SWAY; ptk = 0; plen = 240; pv = 0; pdir = 0; pp = 100; hs = 340; pl = 0; pcp = 0; fin = 7000; gust = 0; gamp = 0;
  h1 = h2 = 0;
  for (int i = 0; i < 9; i++) PAL3[i] = 0;
  for (int j = 0; j < NJ; j++) {
    NX[j] = NHT[j] = NA[j] = NF[j] = HT[j] = AT[j] = FT[j] = SPT[j] = 0;
    LV[j] = LVT[j] = head[j] = 0;
  }
  for (int i = 0; i < NJ * 3; i++) LC[i] = LT[i] = 0;
  for (int x = 0; x < W; x++) SV[x] = SS[x] = 0;
  for (int i = 0; i < CW * 3; i++) SPX[i] = 0;
  for (int k = 0; k < NCL; k++) CX[k] = CYY[k] = CR[k] = CY2[k] = CV[k] = CBR[k] = 0;
  mwx = 0;
  kai = -1;
  memset(PQ, 0, 4 * NP * sizeof(int32_t));
  memset(PF, 0, NP * sizeof(int16_t));
  memset(PAB, 0, 2 * NP);
  memset(GR, 0, 3 * NC * 3 * sizeof(int32_t));
}

void setup() {
  if (!tabled) tables();
  if (!PQ) PQ = (int32_t*)PFMem::alloc(4 * NP * sizeof(int32_t));
  if (!PF) PF = (int16_t*)PFMem::alloc(NP * sizeof(int16_t));
  if (!PAB) PAB = (uint8_t*)PFMem::alloc(2 * NP);
  if (!GR) GR = (int32_t*)PFMem::alloc(3 * NC * 3 * sizeof(int32_t));
  if (!LB) LB = (int32_t*)PFMem::alloc(NPX * 3 * sizeof(int32_t));
  if (!KT) KT = (int16_t*)PFMem::alloc(16 * 16 * 25 * sizeof(int16_t));
  if (PQ) {
    PX = PQ;
    PY = PQ + NP;
    VX = PQ + 2 * NP;
    VY = PQ + 3 * NP;
  }
  if (PAB) {
    PA = PAB;
    PB = PAB + NP;
  }
  if (GR) {
    MI = GR;
    MT = GR + NC * 3;
    CB = GR + 2 * NC * 3;
  }
  if (PQ && PF && PAB && GR && LB && KT) reset();
}

static bool ready() { return PQ && PF && PAB && GR && LB && KT; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static void knobs() {
  ai = (k1 + 256) >> 5;  // 0..16
  n = 3 + 2 * ((k2 + 128) >> 8);
  A3 = ((k3 + 256) * 7209) >> 9;  // the swing, up to 0.11 of a turn
  wb = ((k4 + 256) * (k4 + 256)) >> 7;  // the wind, rising with the square of the knob, up to half an LED a tick
  const int32_t sp = SPN[(n - 3) >> 1];
  for (int j = 0; j < NJ; j++) NX[j] = 32 * 4096 + (((2 * j - n + 1) * sp) >> 1);
}

// a lamp colour on the colour wheel, 1536 steps a turn, softened a little
static void hueRGB(int32_t h, int32_t* out) {
  h %= 1536;
  const int32_t f = h & 255, g = 255 - f, seg = h >> 8;
  const int32_t r = seg == 0 || seg == 5 ? 255 : seg == 1 ? g : seg == 4 ? f : 0;
  const int32_t gr = seg == 1 || seg == 2 ? 255 : seg == 0 ? f : seg == 3 ? g : 0;
  const int32_t b = seg == 3 || seg == 4 ? 255 : seg == 2 ? f : seg == 5 ? g : 0;
  out[0] = 24 + ((r * 231) >> 8);
  out[1] = 24 + ((gr * 231) >> 8);
  out[2] = 24 + ((b * 231) >> 8);
}

// the phrase's three lamp colours: two hues and the first nearly white; a finale's are white and a tinted white
static void makePalette() {
  hueRGB(h1, PAL3);
  hueRGB(h2, PAL3 + 3);
  for (int ch = 0; ch < 3; ch++) PAL3[6 + ch] = (PAL3[ch] + 765) >> 2;
  if (pt == FINALE)
    for (int ch = 0; ch < 3; ch++) {
      PAL3[3 + ch] = PAL3[6 + ch];
      PAL3[ch] = 255;
    }
}

static void lampTargets() {
  for (int j = 0; j < NJ; j++) {
    int c;
    const int32_t u = n > 1 ? (imin(j, n - 1) * 256) / (n - 1) : 128;  // a nozzle past the row keeps the last one's colour
    if (pcp == 0) c = (j & 1) ? 3 : 0;
    else if (pcp == 1) c = iabs(2 * j - n + 1) <= 1 ? 6 : 0;
    else if (pcp == 2) {
      for (int ch = 0; ch < 3; ch++) LT[j * 3 + ch] = PAL3[ch] + (((PAL3[3 + ch] - PAL3[ch]) * u) >> 8);
      continue;
    } else c = pdir ? 3 : 0;
    for (int ch = 0; ch < 3; ch++) LT[j * 3 + ch] = PAL3[c + ch];
  }
}

static void newPhrase() {
  if (pt == FINALE) {
    pt = SWELL;
    plen = 420 + rq(300);
  } else if (fin <= 0) {
    pt = FINALE;
    plen = 390;
    fin = 6600 + rq(4200);
  } else {
    int32_t p = rq(5);
    if (p == pt) p = (p + 1) % 5;
    pt = p;
    plen = 420 + rq(300);
  }
  ptk = 0;
  pv = rq(4);
  pdir = rq(2);
  pp = 80 + rq(70);
  hs = 250 + rq(144);
  pl = rq(1025) - 512;
  h1 = (h1 + 256 + rq(1024)) % 1536;  // at least sixty degrees on from the last phrase
  const int32_t side = rq(2);
  const int32_t apart = 256 + rq(512);
  h2 = (h1 + (side ? apart : 1536 - apart)) % 1536;
  pcp = pt == FINALE ? 3 : rq(4);
  if (pt == FINALE) pdir = 1;
  makePalette();
  lampTargets();
}

static void newCloud(int k, int anywhere) {
  CR[k] = (14 + re(22)) << 8;  // half its length, Q8 LEDs
  CY2[k] = (CR[k] * (80 + re(60))) >> 8;  // half its height
  CYY[k] = (4 + re(80)) << 8;
  CX[k] = anywhere ? re(W + 40) << 8 : -CR[k];
  CV[k] = 3 + re(5);  // Q8 LEDs a tick, 0.7 to 1.9 LEDs a second
  CBR[k] = 120 + re(136);
}

// what the score asks of every nozzle this tick
static void score() {
  const int32_t c2 = n - 1;  // twice the middle
  for (int j = 0; j < NJ; j++) {
    const int32_t ia = (mulw(tk, 5) >> 2) + j * 181, ib = (mulw(tk, 4) >> 2) + j * 97 + 333;
    const int32_t idle = (A3 * ((SIN[ia & 1023] * 3) + (SIN[(mulw(ib, 13) >> 4) & 1023] * 2))) >> 19;
    int32_t h = 0, a = 0, f = 256, lv = 230;
    if (j >= n) {
      HT[j] = 0;
      AT[j] = 0;
      FT[j] = 0;
      LVT[j] = 0;
      continue;
    }
    const int32_t u = n > 1 ? (j * 256) / (n - 1) : 128;
    const int32_t off = iabs(2 * j - c2);  // distance from the middle, in half spacings
    switch (pt) {
      case CHASE: {
        const int32_t span = (n + 2) * 256;
        int32_t q = ((ptk % pp) * span) / pp - 256;
        if ((pv & 1) && ((ptk / pp) & 1)) q = (n - 1) * 256 - q;
        if (pdir) q = (n - 1) * 256 - q;
        int32_t d = iabs(j * 256 - q);
        int32_t b = d < 384 ? HUMP[(d * 2) / 3] : 0;
        if (pv >= 2) {
          d = iabs(j * 256 - ((n - 1) * 256 - q));
          const int32_t b2 = d < 384 ? HUMP[(d * 2) / 3] : 0;
          if (b2 > b) b = b2;
        }
        h = 14 + ((b * 64) >> 8);
        lv = 120 + ((b * 136) >> 8);
        break;
      }
      case SWAY: {
        const int32_t ph = (ptk * 1024) / pp;
        int32_t phi = 0;
        if (pv == 1) phi = (j & 1) << 9;
        else if (pv == 2) phi = (j * 1024) / n;
        else if (pv == 3) phi = 2 * j < c2 ? 512 : 0;
        a = (A3 * SIN[(ph + phi) & 1023]) >> 14;
        h = 52 + ((SIN[(tk >> 1) & 1023] * 6) >> 14) + ((pv == 2 ? off : 0) * 2);
        break;
      }
      case BEAT: {
        // bursts that throw slugs: in two alternating halves, in groups growing out from the middle, a trio running down the row, or as they fall
        const int32_t bp = 18 + (pp & 15);
        const int32_t beat = ptk / bp, bt = ptk % bp;
        int32_t on = 0;
        if (pv == 0) on = (j + beat) & 1;
        else if (pv == 1) on = (off >> 1) <= beat % ((c2 >> 1) + 1) ? 1 : 0;
        else if (pv == 2) on = iabs((pdir ? n - 1 - j : j) - (beat % n)) <= 1 ? 1 : 0;
        else on = (int32_t)((((uint32_t)beat * 2654435761u) >> (j + 3)) & 1u);
        f = on && bt < bp - 7 ? 256 : 0;
        h = 44 + ((beat * 7 + j * 3) % 5) * 6 - off;
        lv = f ? 255 : 60;
        a = ((u - 128) * (A3 >> 2)) >> 7;
        break;
      }
      case FAN: {
        const int32_t spread = (A3 * (192 + ((SIN[((ptk * 1024) / pp) & 1023] * 64) >> 14))) >> 8;
        a = ((u - 128) * spread) >> 7;
        const int32_t e = iabs(u - 128);
        h = (pv & 1) ? 34 + ((e * 34) >> 7) : 72 - ((e * 38) >> 7);
        break;
      }
      case SWELL: {
        // all together, from the middle out, from one end, or every other jet first
        const int32_t lag = pv == 1 ? off * 18 : pv == 2 ? (pdir ? n - 1 - j : j) * 24 : pv == 3 ? (j & 1) * 90 : 0;
        const int32_t lvl = clampi(((ptk - lag) * 256) / imax(60, plen - 120), 0, 256);
        h = 8 + ((lvl * (64 + ((SIN[(mulw(tk, 6) + j * 200) & 1023] * 8) >> 14))) >> 8);
        lv = 90 + ((lvl * 165) >> 8);
        break;
      }
      case FINALE: {
        const int32_t st = (off >> 1) * 12;
        if (ptk >= st && ptk < 300) {
          h = 128 + (j & 1) * 10;
          lv = 255;
        } else if (ptk >= 300) {
          f = 0;
          h = 20;
          lv = 50;
        } else {
          f = 0;
          h = 20;
          lv = 120;
        }
        a = ((u - 128) * (A3 >> 3)) >> 7;
        break;
      }
      default:
        break;
    }
    if (pt != FINALE) {  // this phrase's own height and lean
      h = (h * hs) >> 8;
      a += (A3 * pl) >> 10;
    }
    // a nozzle that sputters on air in its pipe
    if (SPT[j] > 0) {
      if ((SPT[j] >> 2) & 1) f = 0;
    }
    HT[j] = h << 12;
    AT[j] = clampi(a + idle, -8500, 8500);
    FT[j] = f;
    LVT[j] = f ? lv : lv >> 2;
  }
}

static void tick() {
  tk++;
  ptk++;
  fin--;
  if (ptk >= plen) newPhrase();
  // wind: two slow swells and the odd gust
  if (gust > 0) gust--;
  else if (re(2400) == 0) {
    gust = 90 + re(150);
    gamp = 180 + re(260);
  }
  const int32_t ws = 214 + ((SIN[(mulw(tk, 3) >> 4) & 1023] * 40) >> 14) + ((SIN[((mulw(tk, 9) >> 5) + 400) & 1023] * 26) >> 14);
  wind = ((wb * ws) >> 8) + (gust > 0 ? (gamp * wb) >> 9 : 0);
  // the clouds drift with the wind up there; one that has gone comes back in at the left as another cloud
  for (int k = 0; k < NCL; k++) {
    CX[k] += CV[k] + (wb >> 8);
    if (CX[k] - CR[k] > W << 8) newCloud(k, 0);
  }
  score();
  int32_t* const px = PX;
  int32_t* const py = PY;
  int32_t* const vx = VX;
  int32_t* const vy = VY;
  int16_t* const pf = PF;
  uint8_t* const pa = PA;
  uint8_t* const pb = PB;
  int32_t* const mi = MI;
  for (int j = 0; j < NJ; j++) {
    // pumps, servos, valves and lamps follow the score at their own pace
    const int32_t dh = HT[j] - NHT[j];
    NHT[j] += clampi(dh, -14336, 9830);
    NA[j] += clampi(AT[j] - NA[j], -150, 150);
    NF[j] += clampi(FT[j] - NF[j], -64, 64);
    for (int ch = 0; ch < 3; ch++) LC[j * 3 + ch] += (LT[j * 3 + ch] - LC[j * 3 + ch]) >> 4;
    LV[j] += (LVT[j] - LV[j]) >> 3;
    if (SPT[j] > 0) SPT[j]--;
    else if (j < n && re(5200) == 0) SPT[j] = 40 + re(40);
    // a new parcel
    const int slot = j * NH + head[j];
    head[j] = (head[j] + 1) % NH;
    if (NF[j] <= 0 || j >= n) {
      pf[slot] = 0;
      continue;
    }
    const int32_t v = isqrt(2 * GQ * NHT[j]);
    const int32_t sa = SIN[(NA[j] >> 6) & 1023], ca = SIN[((NA[j] >> 6) + 256) & 1023];
    px[slot] = NX[j];
    py[slot] = WLQ - 2048;
    vx[slot] = (v * sa) >> 14;
    vy[slot] = -((v * ca) >> 14);
    pf[slot] = (int16_t)NF[j];
    pa[slot] = 0;
    const int32_t tap = v / GQ;  // ticks to the top
    const int32_t brk = ai <= 8 ? 410 - ai * 26 : 202 - (ai - 8) * 4;  // Q8 of the time to the top
    pb[slot] = (uint8_t)clampi(((tap * brk) >> 8) + re(1 + (tap >> 3)), 3, 250);
  }
  // the parcels fly
  const int32_t wd = wind;
  const int32_t kick = 60 + ai * 14;
  const int32_t white = 64 + ai * 8;
  for (int q = 0; q < NJ * 3; q++) {
    SC[q] = LC[q] + (((255 - LC[q]) * white) >> 8);
    DC[q] = LC[q] + (((255 - LC[q]) * 160) >> 8);
  }
  const bool mist = (tk & 7) == 0;  // every eighth tick the spray leaves some of itself in the air
  for (int i = 0; i < NP; i++) {
    if (pf[i] <= 0) continue;
    const int32_t age = ++pa[i];
    const int j = i >> 8;  // i / NH
    const int32_t brk = pb[i];
    if (age < brk) {
      vy[i] += GQ;
      vx[i] += (wd - vx[i]) >> (vy[i] > 0 ? 5 : 8);
    } else {
      if (age == brk) {
        vx[i] += re(2 * kick + 1) - kick;
        vy[i] += re(2 * kick + 1) - kick;
      }
      vy[i] += GQ - (vy[i] >> 5);
      vx[i] += (wd - vx[i]) >> 3;
    }
    px[i] += vx[i];
    py[i] += vy[i];
    if (py[i] >= WLQ && vy[i] > 0) {
      const int32_t x = px[i] >> 12;
      if (x >= 0 && x < W) {
        SV[x] -= (vy[i] * pf[i]) >> 13;
        const int32_t a = (pf[i] * 40) >> 8;
        for (int ch = 0; ch < 3; ch++) SPX[(x >> 1) * 3 + ch] += (DC[j * 3 + ch] * a) >> 8;
      }
      pf[i] = 0;
      continue;
    }
    if (px[i] < -16384 || px[i] >= (W + 4) << 12 || age >= 255) {
      pf[i] = 0;
      continue;
    }
    if (!mist || age < brk || py[i] < 0) continue;
    const int32_t A = (pf[i] * SPL[imin(63, age - brk)]) >> 8;
    if (A <= 0) continue;
    const int32_t hx = (px[i] >> 9) - 8, hy = (py[i] >> 9) - 8;
    const int32_t ix = hx >> 4, iy = hy >> 4, fx = hx & 15, fy = hy & 15;
    const int32_t w00 = (16 - fx) * (16 - fy), w10 = fx * (16 - fy), w01 = (16 - fx) * fy, w11 = fx * fy;
    const bool r0 = iy >= 0 && iy < CHH, r1 = iy + 1 >= 0 && iy + 1 < CHH;
    const bool c0 = ix >= 0 && ix < CW, c1 = ix + 1 >= 0 && ix + 1 < CW;
    const int q0 = (iy * CW + ix) * 3, q1 = q0 + CW * 3;
    const int32_t* const sc = SC + j * 3;
    for (int ch = 0; ch < 3; ch++) {
      const int32_t v = (sc[ch] * A) >> 9;
      if (r0) {
        if (c0) mi[q0 + ch] += (v * w00) >> 8;
        if (c1) mi[q0 + 3 + ch] += (v * w10) >> 8;
      }
      if (r1) {
        if (c0) mi[q1 + ch] += (v * w01) >> 8;
        if (c1) mi[q1 + 3 + ch] += (v * w11) >> 8;
      }
    }
  }
  // the splash fades fast
  for (int q = 0; q < CW * 3; q++) SPX[q] -= (SPX[q] + 3) >> 2;
  // the mist: it spreads a little, thins, and drifts with the wind
  if (mist) {
    int32_t* const mt = MT;
    for (int y = 0; y < CHH; y++)
      for (int x = 0; x < CW; x++) {
        const int p = (y * CW + x) * 3;
        const int pl0 = x > 0 ? p - 3 : p, pr = x < CW - 1 ? p + 3 : p, pu = y > 0 ? p - CW * 3 : p, pd = y < CHH - 1 ? p + CW * 3 : p;
        for (int ch = 0; ch < 3; ch++) {
          const int32_t v = (mi[p + ch] * 4 + mi[pl0 + ch] + mi[pr + ch] + mi[pu + ch] + mi[pd + ch]) >> 3;
          mt[p + ch] = v - ((v + 31) >> 5);
        }
      }
    mwx += wd * 8;
    const int sh = imin(2, mwx >> 13);
    mwx = imin(8191, mwx - (sh << 13));  // two cells a step at most, so a gale does not bank up
    if (sh) {
      const int s3 = sh * 3;
      for (int y = 0; y < CHH; y++) {
        int32_t* const row = mi + y * CW * 3;
        const int32_t* const src = mt + y * CW * 3;
        for (int q = CW * 3 - 1; q >= s3; q--) row[q] = src[q - s3];
        for (int q = 0; q < s3; q++) row[q] = 0;
      }
    } else {
      memcpy(mi, mt, NC * 3 * sizeof(int32_t));
    }
  }
  // the basin's surface rocks and settles
  for (int x = 0; x < W; x++) {
    const int32_t l = x > 0 ? SS[x - 1] : SS[x], r = x < W - 1 ? SS[x + 1] : SS[x];
    SV[x] += (l + r - 2 * SS[x]) >> 2;
    SV[x] = (SV[x] * 15) / 16;
  }
  for (int x = 0; x < W; x++) SS[x] = (clampi(SS[x] + SV[x], -20000, 20000) * 31) / 32;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &airK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &jetsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &swingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(airK, -256, 256);
  k2 = knob256(jetsK, 0, 1024);
  k3 = knob256(swingK, -256, 256);
  k4 = knob256(windK, -256, 256);
  knobs();
  if (!init) {
    init = 1;
    sq = rnd32() | 1u;
    se = sq ^ 0x9e3779b9u;
    if (se == 0) se = 1;
    h1 = rq(1536);
    h2 = (h1 + 512 + rq(512)) % 1536;
    pt = SWAY;
    pv = 1 + rq(2);
    pdir = rq(2);
    pp = 100 + rq(40);
    pcp = rq(3);
    plen = WARM + 420 + rq(120);
    ptk = 0;
    fin = 5400 + rq(3600);
    makePalette();
    lampTargets();
    for (int j = 0; j < NJ * 3; j++) LC[j] = LT[j];
    for (int k = 0; k < NCL; k++) newCloud(k, 1);
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  int32_t* const L = LB;
  int32_t* const cb = CB;
  const int32_t* const px = PX;
  const int32_t* const py = PY;
  const int32_t* const vx = VX;
  const int32_t* const vy = VY;
  const int16_t* const pf = PF;
  const uint8_t* const pa = PA;
  const uint8_t* const pb = PB;
  // the mist, the spray as it is now, the splash along the line and the clouds, in the half-resolution grid
  memcpy(cb, MI, NC * 3 * sizeof(int32_t));
  {
    const int32_t white = 64 + ai * 8;
    for (int q = 0; q < NJ * 3; q++) SC[q] = LC[q] + (((255 - LC[q]) * white) >> 8);
  }
  for (int i = 0; i < NP; i++) {
    if (pf[i] <= 0) continue;
    const int32_t age = pa[i], brk = pb[i];
    if (age < brk || py[i] < 0) continue;
    const int32_t A = (pf[i] * SPL[imin(63, age - brk)]) >> 8;
    if (A <= 0) continue;
    const int j = i >> 8;  // i / NH
    const int32_t hx = (px[i] >> 9) - 8, hy = (py[i] >> 9) - 8;
    const int32_t ix = hx >> 4, iy = hy >> 4, fx = hx & 15, fy = hy & 15;
    const int32_t w00 = (16 - fx) * (16 - fy), w10 = fx * (16 - fy), w01 = (16 - fx) * fy, w11 = fx * fy;
    const bool r0 = iy >= 0 && iy < CHH, r1 = iy + 1 >= 0 && iy + 1 < CHH;
    const bool c0 = ix >= 0 && ix < CW, c1 = ix + 1 >= 0 && ix + 1 < CW;
    const int q0 = (iy * CW + ix) * 3, q1 = q0 + CW * 3;
    const int32_t* const sc = SC + j * 3;
    for (int ch = 0; ch < 3; ch++) {
      const int32_t v = (sc[ch] * A) >> 8;
      if (r0) {
        if (c0) cb[q0 + ch] += (v * w00) >> 8;
        if (c1) cb[q0 + 3 + ch] += (v * w10) >> 8;
      }
      if (r1) {
        if (c0) cb[q1 + ch] += (v * w01) >> 8;
        if (c1) cb[q1 + 3 + ch] += (v * w11) >> 8;
      }
    }
  }
  {
    int32_t* const o = cb + ((WL >> 1) - 1) * CW * 3;
    for (int q = 0; q < CW * 3; q++) o[q] += SPX[q];
  }
  // the clouds, lit warm from below by the town
  for (int k = 0; k < NCL; k++) {
    const int32_t rx = CR[k], ry = CY2[k], br = CBR[k];
    const int32_t x0 = imax(0, (CX[k] - rx) >> 9), x1 = imin(CW - 1, (CX[k] + rx) >> 9);
    const int32_t y0 = imax(0, (CYY[k] - ry) >> 9), y1 = imin(WL >> 1, (CYY[k] + ry) >> 9);
    const int32_t irx = (1 << 24) / rx, iry = (1 << 24) / ry;
    for (int32_t cy = y0; cy <= y1; cy++) {
      const int32_t dy = ((cy * 512 + 256 - CYY[k]) * iry) >> 16;  // Q8 of the half height
      const int32_t lit = 150 + (cy * 106) / (WL >> 1);
      for (int32_t cx = x0; cx <= x1; cx++) {
        const int32_t dx = ((cx * 512 + 256 - CX[k]) * irx) >> 16;
        const int32_t u = (dx * dx + dy * dy) >> 10;
        if (u >= 256) continue;
        const int32_t v = (((FALL[u] * br) >> 8) * lit) >> 8;
        int32_t* const c = cb + (cy * CW + cx) * 3;
        c[0] += (v * 1900) >> 8;
        c[1] += (v * 1150) >> 8;
        c[2] += (v * 1250) >> 8;
      }
    }
  }
  // the sky with all that over it, two LEDs a cell, spread to the LEDs three to one: down first, then along
  for (int y = 0; y < WL; y++) {
    const int cy = y >> 1, oy = clampi((y & 1) ? cy + 1 : cy - 1, 0, CHH - 1);
    const int32_t* __restrict const ca = cb + cy * CW * 3;
    const int32_t* __restrict const cc = cb + oy * CW * 3;
    const int32_t r = SKY[y * 3], g = SKY[y * 3 + 1], bl = SKY[y * 3 + 2];
    int32_t* __restrict row = L + y * W * 3;
    // the even LED of a cell leans on the cell to its left, the odd one on the cell to its right;
    // the column sums slide along the row, so each cell is read once
    int32_t c0 = 3 * ca[0] + cc[0], c1 = 3 * ca[1] + cc[1], c2 = 3 * ca[2] + cc[2];
    int32_t l0 = c0, l1 = c1, l2 = c2;
    for (int cx = 0; cx < CW; cx++, row += 6) {
      int32_t n0 = c0, n1 = c1, n2 = c2;
      if (cx < CW - 1) {
        const int k = (cx + 1) * 3;
        n0 = 3 * ca[k] + cc[k];
        n1 = 3 * ca[k + 1] + cc[k + 1];
        n2 = 3 * ca[k + 2] + cc[k + 2];
      }
      const int32_t t0 = 3 * c0, t1 = 3 * c1, t2 = 3 * c2;
      row[0] = r + ((t0 + l0) >> 8);
      row[1] = g + ((t1 + l1) >> 8);
      row[2] = bl + ((t2 + l2) >> 8);
      row[3] = r + ((t0 + n0) >> 8);
      row[4] = g + ((t1 + n1) >> 8);
      row[5] = bl + ((t2 + n2) >> 8);
      l0 = c0; l1 = c1; l2 = c2;
      c0 = n0; c1 = n1; c2 = n2;
    }
  }
  // the water's own colour goes in with the reflection below: nothing else draws under the line before it
  // the jets' cores
  const int32_t wid = 14 + ((ai * 3) >> 2);  // the core's radius, sixteenths of an LED
  int16_t* const kt = KT;
  if (kai != ai) {
    kai = ai;
    const int32_t IW = (64 << 12) / (wid * wid);
    for (int fy = 0; fy < 16; fy++)
      for (int fx = 0; fx < 16; fx++)
        for (int dy = -2; dy <= 2; dy++)
          for (int dx = -2; dx <= 2; dx++) {
            const int32_t ddx = dx * 16 + 8 - fx, ddy = dy * 16 + 8 - fy;
            const int32_t u = ((ddx * ddx + ddy * ddy) * IW) >> 12;
            kt[(fy * 16 + fx) * 25 + (dy + 2) * 5 + dx + 2] = (int16_t)(u < 256 ? FALL[u] : 0);
          }
  }
  const int RW = wid > 22 ? 2 : 1;
  const int32_t whiten = ai * 12;  // foam is white
  const int lao = ai * 256;
  for (int q = 0; q < NJ * 3; q++) JC[q] = LC[q] + (((255 - LC[q]) * whiten) >> 8);
  for (int i = 0; i < NP; i++) {
    if (pf[i] <= 0) continue;
    const int32_t age = pa[i];
    if (age >= pb[i] || py[i] < 0 || py[i] >= WLQ) continue;
    const int j = i >> 8;  // i / NH
    const int32_t ax = iabs(vx[i]), ay = iabs(vy[i]);
    const int32_t spd = ax > ay ? ax + (ay >> 1) : ay + (ax >> 1);
    const int32_t wgt = imin(4096, spd + 256) >> 4;  // how much path this parcel stands for, Q8
    int32_t I = (pf[i] * LA[lao + imin(255, age)]) >> 8;
    if (age + 6 >= pb[i] && ai < 12) I += (I * (12 - ai)) >> 3;  // light leaks where the jet breaks
    if (ai > 8) I = (I * (200 + (int32_t)((((uint32_t)i * 2654435761u) >> ((age >> 2) & 15)) & 63u))) >> 8;  // foam texture
    I = (I * wgt) >> 8;
    I = (I * (64 + LV[j])) >> 8;
    if (I <= 0) continue;
    const int R = I >= 48 ? RW : 1;  // a faint parcel's outer ring would add nothing the eye sees
    const int32_t cr = JC[j * 3], cg = JC[j * 3 + 1], cbl = JC[j * 3 + 2];
    const int32_t cx = px[i] >> 12, cy = py[i] >> 12;
    const int16_t* const k0 = kt + (((py[i] >> 8) & 15) * 16 + ((px[i] >> 8) & 15)) * 25 + 12;
    if (cx >= R && cx < W - R && cy >= R && cy < WL - R) {  // the whole splat inside: no edges to test
      for (int dy = -R; dy <= R; dy++) {
        const int16_t* const kr = k0 + dy * 5;
        int32_t* const lrow = L + ((cy + dy) * W + cx) * 3;
        for (int dx = -R; dx <= R; dx++) {
          const int32_t f = (kr[dx] * I) >> 8;
          int32_t* const p = lrow + dx * 3;
          p[0] += (cr * f) >> 8;
          p[1] += (cg * f) >> 8;
          p[2] += (cbl * f) >> 8;
        }
      }
      continue;
    }
    for (int dy = -R; dy <= R; dy++) {
      const int32_t yy = cy + dy;
      if (yy < 0 || yy >= WL) continue;
      const int16_t* const kr = k0 + dy * 5;
      int32_t* const lrow = L + yy * W * 3;
      for (int dx = -R; dx <= R; dx++) {
        const int32_t xx = cx + dx;
        if (xx < 0 || xx >= W) continue;
        const int32_t f = (kr[dx] * I) >> 8;
        int32_t* const p = lrow + xx * 3;
        p[0] += (cr * f) >> 8;
        p[1] += (cg * f) >> 8;
        p[2] += (cbl * f) >> 8;
      }
    }
  }
  // where each jet leaves the water, a white boil
  for (int j = 0; j < n; j++) {
    if (NF[j] <= 0) continue;
    const int32_t hh = imin(60, NHT[j] >> 12);
    const int32_t I = (NF[j] * (40 + hh * 3)) >> 8;
    const int32_t cx = NX[j] >> 12;
    const int32_t rw = 2 + (hh >> 4);
    for (int dy = -2; dy <= 0; dy++)
      for (int dx = -rw - 1; dx <= rw + 1; dx++) {
        const int32_t xx = cx + dx, yy = WL - 1 + dy;
        if (xx < 0 || xx >= W) continue;
        const int32_t u = (dx * dx * 64) / (rw * rw) + dy * dy * 40;
        if (u >= 256) continue;
        const int32_t f = (FALL[u] * I) >> 8;
        const int q = (yy * W + xx) * 3;
        for (int ch = 0; ch < 3; ch++) L[q + ch] += (f * (200 + (LC[j * 3 + ch] >> 3))) >> 8;
      }
  }
  // below the line: the reflection, broken by the surface, and the lamps' pools
  static int32_t SL[W];  // the surface's slope at each column, the same for every row
  for (int x = 0; x < W; x++) SL[x] = ((x < W - 1 ? SS[x + 1] : SS[x]) - (x > 0 ? SS[x - 1] : SS[x])) >> 10;
  const int32_t t3 = mulw(tk, 3), t4 = mulw(tk, 4);
  for (int y = WL; y < H; y++) {
    const int32_t dy = y - WL;
    const int32_t rf = RF[dy];
    const int32_t sway = (SIN[(dy * 70 + t4 + 300) & 1023] * (dy >> 3)) >> 14;
    const int32_t wa = 1 + (dy >> 3), wp = dy * 45 + t3;
    for (int x = 0; x < W; x++) {
      const int32_t sl = SL[x];
      const int32_t wv = (SIN[(wp + x * 21) & 1023] * wa) >> 14;
      const int32_t sx = clampi(x + sl + sway, 0, W - 1);
      const int32_t sy = clampi(WL - 1 - dy + wv + (iabs(sl) >> 1), 0, WL - 1);
      const int p = (sy * W + sx) * 3, q = (y * W + x) * 3;
      L[q] = 3 + ((L[p] * rf) >> 8);
      L[q + 1] = 6 + ((L[p + 1] * rf) >> 8);
      L[q + 2] = 20 + ((L[p + 2] * (rf + 16)) >> 8);
    }
  }
  for (int j = 0; j < n; j++) {
    const int32_t lv = LV[j];
    if (lv <= 0) continue;
    const int32_t cx = NX[j] >> 12;
    for (int dy = 0; dy < 7; dy++)
      for (int dx = -7; dx <= 7; dx++) {
        const int32_t xx = cx + dx, yy = WL + 1 + dy;
        if (xx < 0 || xx >= W || yy >= H) continue;
        const int32_t f = (POOL[dy * 15 + dx + 7] * lv) >> 9;
        const int q = (yy * W + xx) * 3;
        for (int ch = 0; ch < 3; ch++) L[q + ch] += (LC[j * 3 + ch] * f) >> 8;
      }
  }
  const int32_t* p = L;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, p += 3)
      PFCanvas::setPixel(x, y, TM[imin(p[0], LMAX)], TM[imin(p[1], LMAX)], TM[imin(p[2], LMAX)]);
  PFCanvas::present();
}
}  // namespace MusicalFountain
