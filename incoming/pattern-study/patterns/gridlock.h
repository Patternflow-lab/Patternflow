// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Gridlock
// Author:  patternflow-lab
// Lineage: the Biham-Middleton-Levine traffic model (Ofer Biham, A. Alan Middleton and Dov Levine, 1992), whose two kinds of cars on a torus, each moving only into an empty cell, lock into one diagonal jam above a critical density; crossing pedestrian flows (Cividini, Appert-Rolland and Hilhorst, 2013). Here the cars are walkers with places and speeds in fractions of an LED, and they lose patience. Original code, pattern round 472.
// Twin:    incoming/pattern-study/patterns/gridlock.js (the JavaScript is the source of truth)
//
// The device's copy of Gridlock, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, sorts the walkers into 512 buckets of 4 by 4
// LEDs (a count, a running sum and a fill). Half the walkers then look round
// them, each in the buckets under a box from 3 LEDs behind it to 3.5 ahead
// and 3 to either side (a wrap, two shifts, a square, two products and a few
// compares a neighbour; at the opening three or four), and a walker held up
// looks only every fourth step. Everyone moves, every other row of the three
// light planes loses an eighth, and every other walker lays its light into
// nine LEDs from the box table. A frame reads every LED through the tone
// table once a channel, then draws the pillar over its own square. The three
// planes (96 KB) and the walkers' fourteen arrays (16 KB) are allocated once
// in setup(), which also builds the tone and box tables; the first update()
// runs the first 20 s. On the board this comes to about 6 ms a frame at the
// opening and 8 at the most crowded setting.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Gridlock {
const char* NAME = "Gridlock";
const char* const KNOB_LABELS[4] = {"Crowd", "Patience", "Bearing", "Pillar"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t XM = (W << 12) - 1;  // places wrap in 4096ths of an LED
constexpr int32_t YM = (H << 12) - 1;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 1200;    // steps run before the first frame, 20 s
constexpr int NMAX = 280;        // walkers at Crowd 1
constexpr int NVIS = 32;         // a party cutting across
constexpr int NT = NMAX + NVIS;
constexpr int NB = 512;         // buckets of 4 by 4 LEDs, 16 across and 32 down
constexpr int32_t LUM = 400;    // light a walker lays down every other step
constexpr int32_t CX = 32 << 8;  // the pillar's middle, 256ths of an LED
constexpr int32_t CY = 64 << 8;

float crowdK = 0.0f, patienceK = 2.0f, bearingK = 0.0f, pillarK = 0.06f;  // where the Lab opens them

// colours, 256ths of each channel: amber, the crowd going up, cyan, the other, and rose, a party cutting across
static const int32_t COL[9] = {
    255, 150, 30,   //
    20,  170, 255,  //
    255, 70,  150,
};
// a quarter of a sine wave in 64 steps, 4096ths
static const int32_t SIN[65] = {
    0, 101, 201, 301, 401, 501, 601, 700, 799, 897, 995, 1092, 1189, 1285, 1380, 1474, 1567, 1660, 1751, 1842, 1931, 2019, 2106, 2191, 2276, 2359, 2440, 2520, 2598, 2675, 2751, 2824, 2896, 2967, 3035, 3102, 3166, 3229, 3290, 3349, 3406, 3461, 3513, 3564, 3612, 3659, 3703, 3745, 3784, 3822, 3857, 3889, 3920, 3948, 3973, 3996, 4017, 4036, 4052, 4065, 4076, 4085, 4091, 4095, 4096,
};
// each kind's heading, 4096ths: amber walks up, cyan walks right at the opening and turns toward up-right or
// down-right with Bearing, and the party walks left
static int32_t HXK[3] = {0, 4096, -4096};
static int32_t HYK[3] = {-4096, 0, 0};
// the box each kind looks in round a walker, 4096ths of an LED (left, right, top, bottom), whether it walks more
// along the panel than across, and for each pair of kinds how head on they meet, 4096ths
static int32_t LOOK[12];
static bool VERT[3];
static int32_t HO[9];

static uint8_t TONE[4096];
static int32_t KW[64 * 9];

// the light planes, one a channel
static int32_t* PR = nullptr;
static int32_t* PG = nullptr;
static int32_t* PB = nullptr;
// walkers: place and speed (4096ths of an LED, a step), own pace, the steps left in a stop, a visitor's steps
// left, the forces of this step, and the buckets
static int32_t* X = nullptr;
static int32_t* Y = nullptr;
static int32_t* VX = nullptr;
static int32_t* VY = nullptr;
static int32_t* PACE = nullptr;
static int32_t* STOP = nullptr;
static int32_t* LIFE = nullptr;
static int32_t* FX = nullptr;
static int32_t* FY = nullptr;
static int32_t* BK = nullptr;
static int32_t* WANT = nullptr;
static int32_t* WAIT = nullptr;  // steps a walker has stood blocked
static int32_t* ORD = nullptr;
static uint8_t* KD = nullptr;
static int32_t BSTART[NB + 1];
static int32_t BFILL[NB];

static uint32_t seed = 1;
static int32_t nW = 0, nVis = 0;
static int32_t up = 2048, upT = 2048, upW = 0, sw = 0, tw = 0;
static int32_t pil = 0;  // the pillar's radius, 256ths of an LED, as it eases
static int32_t cnt[2];
static int32_t TGT[2];
static int32_t k1V = 0, k2V = 0, k3V = 0, k4V = 245;
static int32_t par = 0;
static int32_t ph = 0;
static int32_t tacc = 0;
static bool inited = false;

static bool ready() { return PR && PG && PB && X && Y && VX && VY && PACE && STOP && LIFE && FX && FY && BK && WANT && WAIT && ORD && KD; }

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
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t lo = 0;
  int64_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// 2 to the power y/4096 times b, for y from -8192 to 8192: a whole power of two, and the fraction of an octave
// left read off 1 + 0.6565 t + 0.3435 t^2
static int32_t pow2(int32_t b, int32_t y) {
  const int32_t e = y >> 12;
  const int32_t f = y - (e << 12);
  const int32_t fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const int32_t v = b * fr;
  return e >= 0 ? (v >> 12) << e : v >> (12 - e);
}

void setup() {
  // the tone a channel's summed light gives, a soft knee held at 235
  for (int32_t k = 0; k < 4096; k++) TONE[k] = (uint8_t)((235 * isqrt(((int64_t)65536 * k) / (k + 200))) / 256);
  // a light is a box two LEDs wide centred on it: its share of each of the nine LEDs round it, for its place in
  // eighths of an LED
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++)
      for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++) {
          const int32_t ox = imax(0, imin(fx + 16, i * 8 + 8) - imax(fx, i * 8));
          const int32_t oy = imax(0, imin(fy + 16, j * 8 + 8) - imax(fy, j * 8));
          KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
        }
  if (!PR) {
    PR = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    PG = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    PB = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    X = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    Y = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    VX = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    VY = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    PACE = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    STOP = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    LIFE = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    FX = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    FY = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    BK = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    WANT = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    WAIT = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    ORD = (int32_t*)PFMem::alloc(NT * sizeof(int32_t));
    KD = (uint8_t*)PFMem::alloc(NT);
  }
  if (!ready()) return;
  for (int p = 0; p < NPIX; p++) {
    PR[p] = 0;
    PG[p] = 0;
    PB[p] = 0;
  }
  for (int i = 0; i < NT; i++) {
    X[i] = 0;
    Y[i] = 0;
    VX[i] = 0;
    VY[i] = 0;
    PACE[i] = 0;
    STOP[i] = 0;
    LIFE[i] = 0;
    FX[i] = 0;
    FY[i] = 0;
    BK[i] = 0;
    WANT[i] = 0;
    WAIT[i] = 0;
    ORD[i] = 0;
    KD[i] = 0;
  }
  nW = 0;
  nVis = 0;
  par = 0;
  ph = 0;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(crowdK * 4096.0f)));
  k2V = imax(0, imin(4096, PFMath::ifloor(patienceK * 1024.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(bearingK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(pillarK * 4096.0f)));
}

// how many walk: 185 times 2 to the power 0.56 Crowd, 125 to 273
static inline int32_t crowdOf() { return imin(NMAX, pow2(185, (k1V * 2300) >> 12)); }
// the pillar's radius the knob asks for: none below 0.1, 8 LEDs at 1
static inline int32_t pillarOf() { return k4V <= 410 ? 0 : ((k4V - 410) * 2048) / 3686; }
// steps a blocked walker waits before it tries to slip round: 15 times 2 to the power 2.5 Patience, a quarter of
// a second at 0, eight seconds at the opening and four minutes at 4
static inline int32_t patienceOf() { return pow2(15, k2V * 10); }

// Bearing sets cyan's heading, 60 to 120 degrees round from amber's, and with it the box each kind looks in (3
// LEDs behind a walker to 3.5 ahead, and 3 to either side) and how head on the kinds meet
static void aim() {
  const int32_t a = 64 + ((k3V * 21 + 2048) >> 12);
  HXK[1] = a <= 64 ? SIN[a] : SIN[128 - a];
  HYK[1] = a <= 64 ? -SIN[64 - a] : SIN[a - 64];
  for (int k = 0; k < 3; k++) {
    const int32_t hx = HXK[k];
    const int32_t hy = HYK[k];
    int32_t x0 = 1 << 30;
    int32_t x1 = -x0;
    int32_t y0 = x0;
    int32_t y1 = -x0;
    for (int c = 0; c < 4; c++) {
      const int32_t f = c < 2 ? -12288 : 14336;
      const int32_t sd = (c & 1) == 0 ? -12288 : 12288;
      const int32_t x = (f * hx - sd * hy) >> 12;
      const int32_t y = (f * hy + sd * hx) >> 12;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    LOOK[k * 4] = x0;
    LOOK[k * 4 + 1] = x1;
    LOOK[k * 4 + 2] = y0;
    LOOK[k * 4 + 3] = y1;
    VERT[k] = (hy < 0 ? -hy : hy) >= (hx < 0 ? -hx : hx);
    for (int l = 0; l < 3; l++) {
      const int32_t d = (hx * HXK[l] + hy * HYK[l]) >> 12;
      HO[k * 3 + l] = d < 0 ? -d : 0;
    }
  }
}

// which crowd a new walker joins: amber in the share the balance has reached
static inline int32_t kindFor() { return rndInt(4096) < up ? 0 : 1; }

// the crowd the floor is shorter of against what the balance asks, or -1 when neither is short
static int32_t kindNeed() {
  TGT[0] = (nW * up) >> 12;
  TGT[1] = nW - TGT[0];
  int32_t best = -1;
  int32_t most = 0;
  for (int k = 0; k < 2; k++) {
    const int32_t d = TGT[k] - cnt[k];
    if (d > most) {
      most = d;
      best = k;
    }
  }
  return best;
}

static void place(int i, int32_t kd) {
  KD[i] = (uint8_t)kd;
  X[i] = rndInt(65536) << 2;
  Y[i] = rndInt(65536) << 3;
  PACE[i] = 860 + rndInt(320);
  VX[i] = (HXK[kd] * PACE[i]) >> 12;
  VY[i] = (HYK[kd] * PACE[i]) >> 12;
  STOP[i] = 0;
  LIFE[i] = 0;
  FX[i] = 0;
  FY[i] = 0;
  WANT[i] = PACE[i];
  WAIT[i] = 0;
}

static void box(int32_t X8, int32_t Y8, int32_t l, int32_t kd) {
  const int32_t cx = (X8 >> 8) - 1;
  const int32_t cy = (Y8 >> 8) - 1;
  const int32_t kb = (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  const int32_t cr = COL[kd * 3];
  const int32_t cg = COL[kd * 3 + 1];
  const int32_t cb = COL[kd * 3 + 2];
  for (int jy = 0; jy < 3; jy++) {
    const int32_t y = (cy + jy) & (H - 1);
    for (int jx = 0; jx < 3; jx++) {
      const int32_t x = (cx + jx) & (W - 1);
      const int32_t e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e == 0) continue;
      const int32_t p = y * W + x;
      PR[p] += (e * cr) >> 8;
      PG[p] += (e * cg) >> 8;
      PB[p] += (e * cb) >> 8;
    }
  }
}

static inline bool absent(int i, int32_t n) { return (i >= n && i < NMAX) || (i >= NMAX && LIFE[i] <= 0); }

static void step() {
  aim();
  // the balance wanders: a new heading for it every one to three minutes
  if (--upW <= 0) {
    upT = 1300 + rndInt(1497);
    upW = 3600 + rndInt(7200);
  }
  if (up < upT) up++;
  else if (up > upT) up--;
  // the crowd follows Crowd a walker or two a step
  const int32_t want = crowdOf();
  for (int k = 0; k < 2 && nW < want; k++) {
    const int32_t nk = kindNeed();
    const int32_t kd = nk < 0 ? kindFor() : nk;
    place(nW, kd);
    cnt[kd]++;
    nW++;
  }
  if (nW > want) nW = imax(want, nW - 2);
  // now and then someone stops for six to fifteen seconds
  if (--sw <= 0) {
    const int32_t i = rndInt(nW);
    STOP[i] = 360 + rndInt(540);
    sw = 900 + rndInt(2100);
  }
  // every minute or so a party of 32, packed 12 LEDs deep and 24 tall, comes in at the right edge and cuts across
  // to the left
  if (--tw <= 0) {
    const int32_t y0 = rndInt(H);
    for (int v = 0; v < NVIS; v++) {
      const int i = NMAX + v;
      KD[i] = 2;
      const int32_t col = W - 13 + rndInt(12);
      X[i] = (col << 12) + rndInt(4096);
      const int32_t row = (y0 + rndInt(24)) & (H - 1);
      Y[i] = (row << 12) + rndInt(4096);
      PACE[i] = 1000 + rndInt(200);
      VX[i] = -PACE[i];
      VY[i] = 0;
      STOP[i] = 0;
      LIFE[i] = 1800;
      FX[i] = 0;
      FY[i] = 0;
      WANT[i] = PACE[i];
      WAIT[i] = 0;
    }
    nVis = NVIS;
    tw = 2400 + rndInt(2400);
  }
  // the pillar eases toward what the knob asks
  const int32_t pt = pillarOf();
  if (pil < pt) pil = imin(pt, pil + 16);
  else if (pil > pt) pil = imax(pt, pil - 16);
  const int32_t pat = patienceOf();
  const int32_t n = nW;
  ph = (ph + 1) & 3;
  par = ph & 1;
  // who is walking: the floor's walkers, then the visitors still on their way
  const int32_t nl = nVis > 0 ? NT : n;
  // sort into buckets, and count the kinds on the floor
  for (int b = 0; b < NB; b++) BFILL[b] = 0;
  for (int k = 0; k < 2; k++) cnt[k] = 0;
  for (int i = 0; i < nl; i++) {
    if (absent(i, n)) continue;
    if (i < n) cnt[KD[i]]++;
    const int32_t b = (Y[i] >> 14) * 16 + (X[i] >> 14);
    BK[i] = b;
    BFILL[b]++;
  }
  BSTART[0] = 0;
  for (int b = 0; b < NB; b++) {
    BSTART[b + 1] = BSTART[b] + BFILL[b];
    BFILL[b] = BSTART[b];
  }
  for (int i = 0; i < nl; i++) {
    if (absent(i, n)) continue;
    ORD[BFILL[BK[i]]++] = i;
  }
  // what each walker sees
  for (int i = 0; i < nl; i++) {
    if (absent(i, n)) continue;
    const int32_t kd = KD[i];
    const int32_t hx = HXK[kd];
    const int32_t hy = HYK[kd];
    // a walker on its way looks round every other step, one held up every fourth
    const bool slow = ((VX[i] * hx + VY[i] * hy) >> 12) * 4 < PACE[i];
    if (slow ? (i & 3) != ph : ((i ^ par) & 1) != 0) continue;
    const int32_t xi = X[i];
    const int32_t yi = Y[i];
    const int lk = kd * 4;
    const int32_t c0 = (xi + LOOK[lk]) >> 14;
    const int32_t c1 = (xi + LOOK[lk + 1]) >> 14;
    const int32_t r0 = (yi + LOOK[lk + 2]) >> 14;
    const int32_t r1 = (yi + LOOK[lk + 3]) >> 14;
    int32_t fx = 0;
    int32_t fy = 0;
    int32_t lat = 0;       // sidestep, 4096ths of an LED a step, to the walker's right
    int32_t lim = PACE[i];  // the most it may walk this step
    int32_t ba = 4096;      // how far in front the nearest one in its way stands, 256ths of an LED
    int32_t bs = 0;         // and how far to its right
    for (int32_t r = r0; r <= r1; r++) {
      const int32_t row = (r & 31) * 16;
      for (int32_t c = c0; c <= c1; c++) {
        const int32_t b = row + (c & 15);
        const int32_t e = BSTART[b + 1];
        for (int32_t q = BSTART[b]; q < e; q++) {
          const int32_t j = ORD[q];
          if (j == i) continue;
          const int32_t dx = ((((X[j] - xi) + 131072) & XM) - 131072) >> 4;  // 256ths of an LED
          const int32_t dy = ((((Y[j] - yi) + 262144) & YM) - 262144) >> 4;
          const int32_t d2 = dx * dx + dy * dy;
          // bodies: pushed apart inside 3 LEDs
          if (d2 < 589824) {
            const int32_t w = 589824 - d2;
            if (d2 == 0) fx += i < j ? -64 : 64;
            else {
              fx -= (dx * w) >> 19;
              fy -= (dy * w) >> 19;
            }
          }
          // right in front, in the walker's own frame: within 3.5 LEDs ahead and 2.5 to either side
          const int32_t ah = (dx * hx + dy * hy) >> 12;
          if (ah <= 0 || ah >= 896) continue;
          const int32_t sd = (dy * hx - dx * hy) >> 12;
          if (sd >= 640 || sd <= -640) continue;
          if (ah < ba) {
            ba = ah;
            bs = sd;
          }
          const int32_t kj = KD[j];
          if (kj == kd) {
            // its own kind: no faster than the one in front
            const int32_t vj = (VX[j] * hx + VY[j] * hy) >> 12;
            if (vj < lim) lim = vj < 0 ? 0 : vj;
          } else if (kd != 2) {
            // another kind: stop dead, and as far as it comes head on, step away from it; the party stops for
            // no one and shoulders its way through
            lim = 0;
            const int32_t ho = HO[kd * 3 + kj];
            if (ho > 0) lat += ((sd > 96 ? -96 : 96) * ho) >> 12;
          }
        }
      }
    }
    // the pillar: pushed out of it, and stopped in front of it
    if (pil > 0) {
      const int32_t px = ((((CX << 4) - xi + 131072) & XM) - 131072) >> 4;
      const int32_t py = ((((CY << 4) - yi + 262144) & YM) - 262144) >> 4;
      const int32_t reach = pil + 896;
      if (px < reach && px > -reach && py < reach && py > -reach && px * px + py * py < reach * reach) {
        const int32_t inner = pil + 384;
        if (px * px + py * py < inner * inner) {
          fx -= px >> 3;
          fy -= py >> 3;
        }
        const int32_t pa = (px * hx + py * hy) >> 12;
        const int32_t ps = (py * hx - px * hy) >> 12;
        if (pa > 0 && ps < pil + 320 && ps > -pil - 320) {
          lim = 0;
          if (pa < ba) {
            ba = pa;
            bs = ps;
          }
        }
      }
    }
    // a walker kept standing long enough tries to slip round whoever is in its way
    if (lim * 4 < PACE[i] && ba < 4096) {
      WAIT[i] += slow ? 4 : 2;
      if (WAIT[i] > pat) lat += bs > 0 ? -160 : bs < 0 ? 160 : (i & 1) == 1 ? 160 : -160;
    } else WAIT[i] = 0;
    FX[i] = fx + ((-hy * lat) >> 12);
    FY[i] = fy + ((hx * lat) >> 12);
    WANT[i] = STOP[i] > 0 ? 0 : lim;
  }
  // move
  const int32_t cap = 1600;
  for (int i = 0; i < nl; i++) {
    if (absent(i, n)) continue;
    const int32_t kd = KD[i];
    const int32_t hx = HXK[kd];
    const int32_t hy = HYK[kd];
    const int32_t want2 = WANT[i];
    // ease toward the walker's own pace along its way and toward standing still across it
    const int32_t vf = (VX[i] * hx + VY[i] * hy) >> 12;
    const int32_t vs = (VY[i] * hx - VX[i] * hy) >> 12;
    const int32_t nf = vf + ((want2 - vf) >> 2);
    const int32_t ns = vs - (vs >> 3);
    int32_t vx = ((hx * nf - hy * ns) >> 12) + FX[i];
    vx += (int32_t)(nextR() >> 26) - 32;
    int32_t vy = ((hy * nf + hx * ns) >> 12) + FY[i];
    vy += (int32_t)(nextR() >> 26) - 32;
    if (vx > cap) vx = cap;
    else if (vx < -cap) vx = -cap;
    if (vy > cap) vy = cap;
    else if (vy < -cap) vy = -cap;
    VX[i] = vx;
    VY[i] = vy;
    const int32_t ox = X[i];
    const int32_t oy = Y[i];
    const int32_t x = (ox + vx) & XM;
    const int32_t y = (oy + vy) & YM;
    // off one end: a new walker comes in, of the kind the crowd is short of
    const bool wrapped = VERT[kd] ? (y - oy > 65536 || oy - y > 65536) : (x - ox > 65536 || ox - x > 65536);
    X[i] = x;
    Y[i] = y;
    if (STOP[i] > 0) STOP[i]--;
    if (i >= NMAX) {
      // a visitor leaves by the far end, or gives up after half a minute
      if (wrapped || --LIFE[i] <= 0) {
        LIFE[i] = 0;
        nVis--;
      }
    } else if (wrapped) {
      const int32_t nk = kindNeed();
      if (nk >= 0 && nk != kd && cnt[kd] > TGT[kd]) {
        cnt[kd]--;
        cnt[nk]++;
        KD[i] = (uint8_t)nk;
        const int32_t p = PACE[i];
        VX[i] = (HXK[nk] * p) >> 12;
        VY[i] = (HYK[nk] * p) >> 12;
      }
    }
  }
  // light: every other row of the planes loses an eighth (each row every other step), then each walker lays
  // down its own
  for (int32_t y = par; y < H; y += 2) {
    const int32_t e = y * W + W;
    for (int32_t p = y * W; p < e; p++) {
      PR[p] -= (PR[p] + 7) >> 3;
      PG[p] -= (PG[p] + 7) >> 3;
      PB[p] -= (PB[p] + 7) >> 3;
    }
  }
  for (int i = par; i < nl; i += 2) {
    if (absent(i, n)) continue;
    // a visitor out of time fades over its last two seconds
    const int32_t l = i >= NMAX && LIFE[i] < 120 ? (LUM * LIFE[i]) / 120 : LUM;
    box(X[i] >> 4, Y[i] >> 4, l, KD[i]);
  }
}

static void begin() {
  seed = rnd32() | 1u;
  up = 1700 + rndInt(697);
  upT = up;
  upW = 1800 + rndInt(3600);
  sw = 300 + rndInt(1200);
  tw = 1500 + rndInt(1800);
  pil = pillarOf();
  for (int p = 0; p < NPIX; p++) {
    PR[p] = 0;
    PG[p] = 0;
    PB[p] = 0;
  }
  nW = crowdOf();
  aim();
  for (int i = 0; i < nW; i++) place(i, kindFor());
  for (int32_t k = 0; k < PRE; k++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &crowdK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &patienceK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bearingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pillarK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  for (int p = 0; p < NPIX; p++) {
    const int32_t r = PR[p] >> 1;
    const int32_t g = PG[p] >> 1;
    const int32_t b = PB[p] >> 1;
    PFCanvas::setPixel(p & 63, p >> 6, TONE[r > 4095 ? 4095 : r], TONE[g > 4095 ? 4095 : g], TONE[b > 4095 ? 4095 : b]);
  }
  // the pillar, seen from above: a dark grey disc with a lighter rim
  if (pil > 0) {
    const int32_t rr = (pil >> 8) + 1;
    const int32_t p2 = pil * pil;
    const int32_t q = pil > 256 ? pil - 256 : 0;
    const int32_t q2 = q * q;
    for (int32_t y = 64 - rr; y <= 64 + rr; y++) {
      const int32_t dy = y * 256 + 128 - CY;
      for (int32_t x = 32 - rr; x <= 32 + rr; x++) {
        const int32_t dx = x * 256 + 128 - CX;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= p2) continue;
        if (d2 >= q2) PFCanvas::setPixel(x, y, 70, 78, 96);
        else PFCanvas::setPixel(x, y, 30, 33, 44);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Gridlock
