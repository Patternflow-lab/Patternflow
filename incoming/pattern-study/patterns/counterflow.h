// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Counterflow
// Author:  patternflow-lab
// Lineage: lane formation in counterflowing pedestrians and driven colloids (Helbing and Molnar's social force model, 1995; Dzubiella, Hoffmann and Lowen, 2002) and the slanting stripes of crossing flows (Cividini, Appert-Rolland and Hilhorst, 2013), done here with a sidestep, a steer and a brake instead of forces at a distance. Original code, pattern round 472.
// Twin:    incoming/pattern-study/patterns/counterflow.js (the JavaScript is the source of truth)
//
// The device's copy of Counterflow, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, sorts the walkers into 512 buckets of 4 by 4
// LEDs (a count, a running sum and a fill). Half the walkers then look round
// them, each in the buckets under a box from 3 LEDs behind it to 10 ahead (a
// wrap, two shifts, a square, two products and a few compares a neighbour;
// at the opening three or four), and a walker held up looks only every
// fourth step. Everyone moves, every other row of the three light planes
// loses an eighth, and every other walker lays its light into nine LEDs from
// the box table. A frame reads every LED through the tone table once a
// channel. The three planes (96 KB) and the walkers' thirteen arrays (15 KB)
// are allocated once in setup(), which also builds the tone and box tables;
// the first update() runs the first 20 s. On the board this comes to about
// 5 ms a frame at the opening and 11 at the most crowded setting.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Counterflow {
const char* NAME = "Counterflow";
const char* const KNOB_LABELS[4] = {"Crowd", "Keep", "Cross", "Door"};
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

float crowdK = 0.0f, keepK = 2.0f, crossK = 0.0f, doorK = 0.06f;  // where the Lab opens them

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
// each kind's heading, 4096ths: amber walks up, cyan walks down at Cross 0 and swings round toward the right as
// Cross grows, walking straight across at 1, and the party walks left
static int32_t HXK[3] = {0, 0, -4096};
static int32_t HYK[3] = {-4096, 4096, 0};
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
static int32_t* ORD = nullptr;
static uint8_t* KD = nullptr;
static int32_t BSTART[NB + 1];
static int32_t BFILL[NB];

static uint32_t seed = 1;
static int32_t nW = 0, nVis = 0;
static int32_t up = 2048, upT = 2048, upW = 0, sw = 0, tw = 0;
static int32_t door = W << 11;
static int32_t cnt[2];
static int32_t TGT[2];
static int32_t k1V = 0, k2V = 0, k3V = 0, k4V = 245;
static int32_t par = 0;
static int32_t ph = 0;
static int32_t tacc = 0;
static bool inited = false;

static bool ready() { return PR && PG && PB && X && Y && VX && VY && PACE && STOP && LIFE && FX && FY && BK && WANT && ORD && KD; }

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
  k2V = imax(0, imin(4096, PFMath::ifloor(keepK * 1024.0f)));
  k3V = imax(0, imin(4096, PFMath::ifloor(crossK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(doorK * 4096.0f)));
}

// how many walk: 126 times 2 to the power 1.15 Crowd, 56 to 279
static inline int32_t crowdOf() { return imin(NMAX, pow2(126, (k1V * 4710) >> 12)); }
// the half door the knob asks for: the whole half panel below 0.1, then closing fast at first, as the square of
// what is left of the turn, down to 4 LEDs at 1
static inline int32_t doorOf() {
  if (k4V <= 410) return W << 11;
  const int32_t v = 4096 - ((k4V - 410) * 4096) / 3686;
  return 16384 + 28 * ((v * v) >> 12);
}

// Cross sets cyan's heading, and with it the box each kind looks in (3 LEDs behind a walker to 10 ahead, and 3.2
// to either side) and how head on the kinds meet
static void aim() {
  const int32_t a = (k3V * 64 + 2048) >> 12;
  HXK[1] = SIN[a];
  HYK[1] = SIN[64 - a];
  for (int k = 0; k < 3; k++) {
    const int32_t hx = HXK[k];
    const int32_t hy = HYK[k];
    int32_t x0 = 1 << 30;
    int32_t x1 = -x0;
    int32_t y0 = x0;
    int32_t y1 = -x0;
    for (int c = 0; c < 4; c++) {
      const int32_t f = c < 2 ? -12288 : 40960;
      const int32_t sd = (c & 1) == 0 ? -13107 : 13107;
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
    }
    nVis = NVIS;
    tw = 2400 + rndInt(2400);
  }
  // the door eases toward what the knob asks
  const int32_t dTarget = doorOf();
  if (door < dTarget) door = imin(dTarget, door + 256);
  else if (door > dTarget) door = imax(dTarget, door - 256);
  const bool wall = door < (W << 11);
  const int32_t fk = k2V;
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
    if (((VX[i] * hx + VY[i] * hy) >> 12) * 4 < PACE[i] ? (i & 3) != ph : ((i ^ par) & 1) != 0) continue;
    const int32_t xi = X[i];
    const int32_t yi = Y[i];
    const int lk = kd * 4;
    const int32_t c0 = (xi + LOOK[lk]) >> 14;
    const int32_t c1 = (xi + LOOK[lk + 1]) >> 14;
    const int32_t r0 = (yi + LOOK[lk + 2]) >> 14;
    const int32_t r1 = (yi + LOOK[lk + 3]) >> 14;
    int32_t fx = 0;
    int32_t fy = 0;
    int32_t lat = 0;  // sidestep, 4096ths of an LED a step, to the walker's right
    int32_t brake = 0;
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
          // ahead, in the walker's own frame: how far in front, and how far to its right
          const int32_t ah = (dx * hx + dy * hy) >> 12;
          if (ah <= 0 || ah >= 2560) continue;
          const int32_t sd = (dy * hx - dx * hy) >> 12;
          if (sd >= 819 || sd <= -819) continue;
          const int32_t nearV = 2560 - ah;
          const int32_t asd = sd < 0 ? -sd : sd;
          const int32_t kj = KD[j];
          if (kj == kd) {
            // going its way: brake when close, and go round one who has all but stopped
            if (ah < 1024) brake += ((1024 - ah) * (819 - asd)) >> 11;
            const int32_t vj = (VX[j] * hx + VY[j] * hy) >> 12;
            if (vj * 3 < PACE[i]) {
              if (ah < 1280) lat += ((sd > 0 ? -1 : 1) * (1280 - ah) * (819 - asd)) >> 14;
            } else {
              // and fall in behind one who is walking
              lat += (((sd * nearV) >> 8) * fk) >> 19;
            }
          } else {
            // another kind: as far as it comes head on, step away from it, to the right when it is dead ahead
            const int32_t ho = HO[kd * 3 + kj];
            if (ho > 0) lat += ((sd > 96 ? -(nearV >> 5) : nearV >> 5) * ho) >> 12;
            // and as far as it comes across, give way to one about to cross the walker's path
            if (ah < 1280 && ho < 4096) {
              const int32_t vs = (VY[j] * hx - VX[j] * hy) >> 12;
              if (asd < 256 || (sd > 0 ? vs < 0 : vs > 0)) brake += ((((1280 - ah) * (819 - asd)) >> 10) * (4096 - ho)) >> 12;
            }
          }
        }
      }
    }
    // the wall: a walker going along the panel is drawn toward the door within 14 LEDs of it
    if (wall) {
      const int32_t wy = ((((yi - (64 << 12)) + 262144) & YM) - 262144) >> 4;
      const int32_t ay = wy < 0 ? -wy : wy;
      if (ay < 3584 && (hy > 2048 || hy < -2048)) {
        const int32_t xc = (xi >> 4) - 8192;
        const int32_t lim = (door >> 4) - 512;
        const int32_t tx = xc > lim ? lim : xc < -lim ? -lim : xc;
        fx += ((tx - xc) * (3584 - ay)) >> 17;
      }
    }
    FX[i] = fx + ((-hy * lat) >> 12);
    FY[i] = fy + ((hx * lat) >> 12);
    // a brake slows the walker along its own way
    const int32_t pace = STOP[i] > 0 ? 0 : PACE[i];
    int32_t want2 = pace - (brake > pace ? pace : brake);
    if (want2 < 0) want2 = 0;
    WANT[i] = want2;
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
    const int32_t nf = vf + ((want2 - vf) >> 4);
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
    int32_t y = (oy + vy) & YM;
    // the wall stops anyone outside the door
    if (wall) {
      const int32_t wy = ((((y - (64 << 12)) + 262144) & YM) - 262144) >> 4;
      const int32_t xc = (x >> 4) - 8192;
      const int32_t lim = (door >> 4) - 128;
      if (wy > -640 && wy < 640 && (xc > lim || xc < -lim)) {
        const int32_t owy = ((((oy - (64 << 12)) + 262144) & YM) - 262144) >> 4;
        y = (64 << 12) + (owy < 0 ? -10240 : 10240);
        VY[i] = 0;
      }
    }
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
    box(X[i] >> 4, Y[i] >> 4, LUM, KD[i]);
  }
}

static void begin() {
  seed = rnd32() | 1u;
  up = 1700 + rndInt(697);
  upT = up;
  upW = 1800 + rndInt(3600);
  sw = 300 + rndInt(1200);
  tw = 1500 + rndInt(1800);
  door = doorOf();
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
  PFParams::apply(input, 1, &keepK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &crossK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &doorK, 0.0f, 1.0f, 1.0f / 48.0f);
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
  // the wall, a cool grey bar four LEDs deep with the door left open
  if (door < (W << 11)) {
    const int32_t lim = door >> 12;
    for (int x = 0; x < W; x++) {
      const int32_t xc = x * 2 + 1 - W;
      if (xc < lim * 2 && xc > -lim * 2) continue;
      for (int y = 62; y < 66; y++) {
        const bool edge = y == 62 || y == 65;
        PFCanvas::setPixel(x, y, edge ? 70 : 34, edge ? 78 : 38, edge ? 96 : 50);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Counterflow
