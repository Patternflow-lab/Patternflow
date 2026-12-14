// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Counterflow
// Author:  patternflow-lab
// Lineage: lane formation in counterflowing pedestrians and driven colloids (Helbing and Molnar's social force model, 1995; Dzubiella, Hoffmann and Lowen, 2002), done here with a sidestep and a brake instead of forces at a distance. Original code, pattern round 472.
// Twin:    incoming/pattern-study/patterns/counterflow.js (the JavaScript is the source of truth)
//
// The device's copy of Counterflow, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, sorts the walkers into 128 buckets of 8 by 8
// LEDs (a count, a running sum and a fill), lets each walker look at the
// walkers in the nine buckets round it (a wrap, two shifts, a square and a few
// compares each; at the opening about thirty), moves it, then takes a 16th
// off every lit LED of the three light planes with shifts and lays each
// walker's light into nine LEDs from the box table. A frame adds the heads,
// reads every LED through the tone table once a channel, and takes the heads
// away again. The three planes (96 KB) and the walkers' eleven arrays (29 KB)
// are allocated once in setup(), which also builds the tone and box tables;
// the first update() runs the first 20 s.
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
constexpr int NMAX = 312;        // walkers at Crowd 1
constexpr int NVIS = 32;         // a train's visitors
constexpr int NT = NMAX + NVIS;
constexpr int NB = 512;         // buckets of 4 by 4 LEDs, 16 across and 32 down
constexpr int32_t LUM = 400;    // light a walker lays down every other step

float crowdK = 0.0f, keepK = 2.0f, crossK = 0.0f, doorK = 0.06f;  // where the Lab opens them

// heading of each kind: up, down, right, left
static const int32_t HXK[4] = {0, 0, 1, -1};
static const int32_t HYK[4] = {-1, 1, 0, 0};
// colours, 256ths of each channel: amber up, cyan down, rose right, mint left
static const int32_t COL[12] = {
    255, 150, 30,   //
    20,  170, 255,  //
    255, 70,  150,  //
    90,  255, 160,
};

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
static int32_t cnt[4];
static int32_t TGT[4];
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
  k2V = imax(-4096, imin(4096, PFMath::ifloor((keepK - 2.0f) * 2048.0f)));
  k3V = imax(0, imin(4096, PFMath::ifloor(crossK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(doorK * 4096.0f)));
}

// how many walk: 140 times 2 to the power 1.15 Crowd, 63 to 310
static inline int32_t crowdOf() { return imin(NMAX, pow2(140, (k1V * 4710) >> 12)); }
// the half door the knob asks for: the whole half panel below 0.1, down to 4 LEDs at 1
static inline int32_t doorOf() {
  if (k4V <= 410) return W << 11;
  return (W << 11) - ((k4V - 410) * 114688) / 3686;
}

// which kind a new walker is: across in the share Cross asks (up to half), along otherwise, up in the share the
// balance has reached
static int32_t kindFor() {
  const int32_t cross = k3V >> 1;
  if (rndInt(4096) < cross) return 2 + (int32_t)(nextR() & 1u);
  return rndInt(4096) < up ? 0 : 1;
}

// the kind the floor is shortest of against what the knobs and the balance ask, or -1 when none is short
static int32_t kindNeed() {
  const int32_t n = nW;
  const int32_t tc = (n * (k3V >> 1)) >> 12;
  TGT[2] = tc >> 1;
  TGT[3] = tc - TGT[2];
  const int32_t tv = n - tc;
  TGT[0] = (tv * up) >> 12;
  TGT[1] = tv - TGT[0];
  int32_t best = -1;
  int32_t most = 0;
  for (int k = 0; k < 4; k++) {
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
  VX[i] = HXK[kd] * PACE[i];
  VY[i] = HYK[kd] * PACE[i];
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
  // every minute or two a train empties a block of one crowd at one end
  if (--tw <= 0) {
    const int32_t kd = (int32_t)(nextR() & 1u);
    for (int v = 0; v < NVIS; v++) {
      const int i = NMAX + v;
      KD[i] = (uint8_t)kd;
      X[i] = rndInt(65536) << 2;
      const int32_t row = kd == 0 ? H - 12 + rndInt(11) : rndInt(11);
      Y[i] = (row << 12) + rndInt(4096);
      PACE[i] = 1000 + rndInt(260);
      VX[i] = 0;
      VY[i] = HYK[kd] * PACE[i];
      STOP[i] = 0;
      LIFE[i] = 1800;
      FX[i] = 0;
      FY[i] = 0;
      WANT[i] = PACE[i];
    }
    nVis = NVIS;
    tw = 3600 + rndInt(3600);
  }
  // the door eases toward what the knob asks
  const int32_t dTarget = doorOf();
  if (door < dTarget) door = imin(dTarget, door + 256);
  else if (door > dTarget) door = imax(dTarget, door - 256);
  const bool wall = door < (W << 11);
  const int32_t hb = k2V;
  const int32_t n = nW;
  ph = (ph + 1) & 3;
  par = ph & 1;
  // who is walking: the floor's walkers, then the visitors still on their way
  const int32_t nl = nVis > 0 ? NT : n;
  // sort into buckets, and count the kinds on the floor
  for (int b = 0; b < NB; b++) BFILL[b] = 0;
  for (int k = 0; k < 4; k++) cnt[k] = 0;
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
    if ((VX[i] * hx + VY[i] * hy) * 4 < PACE[i] ? (i & 3) != ph : ((i ^ par) & 1) != 0) continue;
    const int32_t xi = X[i];
    const int32_t yi = Y[i];
    // the box it looks in: 3 LEDs behind it to 10 ahead, and 3.2 to either side
    const int32_t c0 = (hx > 0 ? xi - 12303 : hx < 0 ? xi - 40959 : xi - 13119) >> 14;
    const int32_t c1 = (hx > 0 ? xi + 40959 : hx < 0 ? xi + 12303 : xi + 13119) >> 14;
    const int32_t r0 = (hy > 0 ? yi - 12303 : hy < 0 ? yi - 40959 : yi - 13119) >> 14;
    const int32_t r1 = (hy > 0 ? yi + 40959 : hy < 0 ? yi + 12303 : yi + 13119) >> 14;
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
          const int32_t ah = dx * hx + dy * hy;
          if (ah <= 0 || ah >= 2560) continue;
          const int32_t sd = dy * hx - dx * hy;
          if (sd >= 819 || sd <= -819) continue;
          const int32_t nearV = 2560 - ah;
          const int32_t kj = KD[j];
          const int32_t asd = sd < 0 ? -sd : sd;
          if (kj == (kd ^ 1)) {
            // coming straight at it: step away, toward the habit when dead ahead
            int32_t s;
            if (sd > 96) s = -1;
            else if (sd < -96) s = 1;
            else s = hb > 0 ? 1 : hb < 0 ? -1 : (i & 1) * 2 - 1;
            lat += (s * nearV * (4096 + (s * hb > 0 ? (s * hb * 3) >> 1 : 0))) >> 17;
            // and a lean toward the habit whatever side it is on
            lat += (hb * nearV) >> 20;
          } else if (kj == kd) {
            // going its way: brake when close, and go round one who has all but stopped
            if (ah < 1024) brake += ((1024 - ah) * (819 - asd)) >> 11;
            const int32_t vj = VX[j] * hx + VY[j] * hy;
            if (vj * 3 < PACE[i]) {
              if (ah < 1280) lat += ((sd > 0 ? -1 : 1) * (1280 - ah) * (819 - asd)) >> 14;
            } else {
              // and fall in behind one who is walking
              lat += (sd * nearV) >> 16;
            }
          } else if (ah < 1280) {
            // crossing its way: give way
            brake += ((1280 - ah) * (819 - asd)) >> 10;
          }
        }
      }
    }
    // the wall: a walker going along the panel is drawn toward the door within 14 LEDs of it
    if (wall) {
      const int32_t wy = ((((yi - (64 << 12)) + 262144) & YM) - 262144) >> 4;
      const int32_t ay = wy < 0 ? -wy : wy;
      if (ay < 3584 && hy != 0) {
        const int32_t xc = (xi >> 4) - 8192;
        const int32_t lim = (door >> 4) - 512;
        const int32_t tx = xc > lim ? lim : xc < -lim ? -lim : xc;
        fx += ((tx - xc) * (3584 - ay)) >> 17;
      }
    }
    FX[i] = fx + hy * -lat;
    FY[i] = fy + hx * lat;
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
    const int32_t vf = VX[i] * hx + VY[i] * hy;
    const int32_t vs = VY[i] * hx - VX[i] * hy;
    const int32_t nf = vf + ((want2 - vf) >> 4);
    const int32_t ns = vs - (vs >> 3);
    int32_t vx = hx * nf - hy * ns + FX[i] + ((int32_t)(nextR() >> 26) - 32);
    int32_t vy = hy * nf + hx * ns + FY[i] + ((int32_t)(nextR() >> 26) - 32);
    if (vx > cap) vx = cap;
    else if (vx < -cap) vx = -cap;
    if (vy > cap) vy = cap;
    else if (vy < -cap) vy = -cap;
    VX[i] = vx;
    VY[i] = vy;
    const int32_t oy = Y[i];
    const int32_t x = (X[i] + vx) & XM;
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
    const bool wrapped = (hy < 0 && y > oy + 65536) || (hy > 0 && y < oy - 65536) || (hx > 0 && x < X[i] - 65536) || (hx < 0 && x > X[i] + 65536);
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
        VX[i] = HXK[nk] * p;
        VY[i] = HYK[nk] * p;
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
  tw = 1500 + rndInt(3000);
  door = doorOf();
  for (int p = 0; p < NPIX; p++) {
    PR[p] = 0;
    PG[p] = 0;
    PB[p] = 0;
  }
  nW = crowdOf();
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
