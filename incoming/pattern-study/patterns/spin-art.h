// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Spin Art
// Author:  patternflow-lab
// Lineage: the spin-art toy; the outward flow of a thin film on a spinning disc (Emslie, Bonner and Peck, 1958, year from memory), whose rate grows with the spin squared and falls with the viscosity, and the Coriolis turn that bends what slides over a turning card into a curve; the drawing original, pattern round 332
// Twin:    incoming/pattern-study/patterns/spin-art.js (the JavaScript is the source of truth)
//
// The device's copy of Spin Art, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The paint is whole-number arithmetic. The card is 152 by 152 bytes
// (colour in three bits, the time it was painted in five, in 4 s units),
// 22.6 KB taken from PFMem in setup() and not a static. A step of 1/60 s moves
// up to 160 particles, each a handful of multiplies and, for the streak it
// leaves, a stamp of 4 to 37 cell writes from an offset list, one stamp for
// every LED of flow or of arc, so a step is a few thousand cycles, and a
// frame runs two. The first update, and a knob that has been moved by a tenth
// of its range and left alone for half a second, owe the card a catch-up of
// 3600 or 1200 steps, paid at most 90 steps and 12000 units of work to a
// frame, which keeps those frames at 4.5 to 5.6 ms on the board estimate. The
// sweep that clears dried paint visits 48 cells a step and counts the painted
// ones on its way round. A LED costs two adds for the card's turn, one read of
// the card and one of an 8 by 32 table of colour by age: no multiply, no
// branch on a knob. That table is rebuilt from the base one, 6 by 32 entries,
// at most every half second and only when the card's age scale has moved. No libm call runs at all,
// in setup() or after it: the sine is a Taylor series in whole numbers and the
// power-of-two table is built by integer steps, so both match the JavaScript
// to the digit. Nothing is allocated after setup() and the statics come to
// about 10.5 KB. A steady frame is about 2.8 ms on the board estimate at each
// of 81 knob positions timed, the draw being most of it. The heaviest step
// counted in 400 s at 21 settings, Viscosity -1, Fling 4, Drops -1, Curl 0.125,
// is 4700 units of work against the 12000 a catch-up frame is held to, so a
// steady frame stays under 4 ms.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SpinArt {
const char* NAME = "Spin Art";
const char* const KNOB_LABELS[4] = {"Viscosity", "Fling", "Drops", "Curl"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int PW = 152;   // the card, in cells, with a margin so no stamp needs a bounds check
constexpr int PC = 76;    // the card's middle, on the corner between four cells
constexpr int NCELL = PW * PW;
constexpr int MAXP = 160;
constexpr uint32_t STEP_US = 16666;
constexpr int R0 = 3 << 8;
constexpr int RMAX = 72 << 8;
constexpr int MAXDR = 6 << 8;
constexpr int PRE_STEPS = 3600;
constexpr int PRE_PER_CALL = 90;   // at most, and no more work than WORK_BUDGET
constexpr int WORK_BUDGET = 12000;  // cell writes, particle updates and steps, the catch-up's share of a frame
constexpr int CATCH_STEPS = 1200;
constexpr int SETTLE_FRAMES = 15;
constexpr int MAX_STEPS_CALL = 8;
constexpr int SWEEP = 48;
constexpr int DEAD = 26;
constexpr int RDROP = 16 << 8;
constexpr int GMAX = 5500;
constexpr int GMIN = 90;     // thick paint on a slow card still creeps this fast
constexpr int GREF = 130;    // below this flow paint ages faster, in proportion, up to AGE_CAP (Q8)
constexpr int AGE_CAP = 1500;
constexpr int BASE_STEP = 48;  // how fast that follows a knob, Q8 per half second
constexpr int FORKED = 0x7fffffff;
constexpr int DISCN = 16300;   // cells of the card that paint can reach
constexpr int COV0 = 185;      // the painted share of those cells (Q8) above which the card is too full, and
constexpr int COV1 = 215;      // the share at which paint ages at its fastest
constexpr int E_STEP = 6;      // how fast the card's answer to that grows and falls, in Q8 per half second
constexpr int AGE_GAIN = 1024; // paint on a full card ages five times as fast

// knobs, opening where the Lab opens them
float viscosity = 0.0f;
float fling = 2.0f;
float drops = 0.0f;
float curl = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
int32_t POW2[201];     // 65536 * 2^((i-100)/32)
int8_t OFFX[256], OFFY[256];
int OFFS[8], OFFN[8];
uint8_t COL[8 * 32 * 3];
static const uint8_t MOOD[16] = {0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 4, 5};
static const int PAPER[3] = {10, 8, 34};
static const int PAINT[6][3] = {{255, 38, 128}, {150, 66, 255}, {0, 208, 255}, {120, 236, 44}, {255, 224, 36}, {255, 236, 208}};
static const int DRIED[6][3] = {{124, 14, 74}, {72, 30, 150}, {0, 98, 134}, {22, 112, 46}, {24, 122, 58}, {146, 56, 122}};

uint8_t* paper = nullptr;
int32_t pr[MAXP], pt[MAXP], pk[MAXP], pc[MAXP], pv[MAXP], pl[MAXP], pf[MAXP];
uint8_t pcol[MAXP], pD[MAXP];
int alive = 0;

bool ready = false;
uint32_t acc = 0;
int pre = 0;
int32_t kn[4], lastKn[4], baseKn[4];
int settle = 0;
int work = 0;
int tn = 0, tsub = 0, sweepAt = 0;
uint32_t phi = 0;
uint32_t c1 = 0x2545f491u, c2 = 0x4f1bbcdcu, c3 = 0x1b873593u, cm = 0xcbaf7c57u;
int G = 0, OM = 0, HK = 0, BURN = 4, DRY = 256, Wspin = 0, pDrop = 0, Dbase = 4, nBase = 2, forkP = 128;
int ageT = 256, ageB = 256;   // paint's age scale for the flow, wanted and as it follows
int cnt = 0, cov = 0, eAns = 0;
uint8_t amap[32];             // the age a cell is drawn and swept at, from its own age
uint8_t COLA[8 * 32 * 3];     // the colour table by the cell's own age

inline uint32_t rnd32() { return esp_random(); }

// the knobs as whole numbers, so this and the JavaScript agree to the digit
inline void setKnobs() {
  const int v = PFMath::ifloor(viscosity * 1024.0f + 0.5f);
  const int f = PFMath::ifloor(fling * 1024.0f + 0.5f);
  const int d = PFMath::ifloor(drops * 1024.0f + 0.5f);
  const int c = PFMath::ifloor(curl * 8192.0f + 0.5f);
  // flow per step, Q16: 0.45 a second at the opening, faster as the paint thins (2^-3 per unit) and with the square of the spin
  const int nuf = POW2[100 - ((v * (v > 0 ? 76 : 96)) >> 10)];
  const int ff = (f * f) >> 6;
  const int g = (((491 * nuf) >> 16) * ff) >> 16;
  kn[0] = v;
  kn[1] = f;
  kn[2] = d;
  kn[3] = c;
  G = g > GMAX ? GMAX : (g < GMIN ? GMIN : g);
  ageT = g >= GREF ? 256 : (((GREF * 256) / g) < AGE_CAP ? ((GREF * 256) / g) : AGE_CAP);
  // the card's slip against the paint, Q20 turns a step, and how much it grows with the radius
  const int om = (((c * f * 58) >> 16) * nuf) >> 16;
  OM = g < GMIN ? (om * GMIN) / g : om;
  HK = ((((c * c) >> 10) * 455) >> 10);
  BURN = 2 + ((v + 1024) >> 9);
  DRY = v >= 0 ? 256 + (v >> 3) : 256 + ((v * 85) >> 10);
  // the card's turn a step in Q32 turns: 0.095 turns a second at 2 and, below that, hardly slower, above it faster with the spin
  Wspin = f >= 2048 ? f * 2800 + 1070000 : 6804400 - (2048 - f) * 150;
  pDrop = (560 * POW2[100 + (((d > 0 ? d * 10 : d * 30) + v * 8) >> 10)]) >> 16;
  const int size = ((1024 - d) * 640) >> 11;
  const int thick = (v + 1024) >> 3;
  Dbase = 2 + ((size + thick) >> 8);
  nBase = ((1024 - v) * 5) >> 12;
  forkP = (1024 - v) >> 4;
}

// a round dab of D LED across at radius r (Q8) and angle th (Q20 turns) on the card
inline void stamp(int r, int th, int D, uint8_t val) {
  const int i = th >> 10, fr = (th >> 2) & 255;
  const int a = SIN[(i + 256) & 1023], b = SIN[(i + 257) & 1023];
  const int e = SIN[i], f = SIN[(i + 1) & 1023];
  const int X = (r * (a + (((b - a) * fr) >> 8))) >> 14;
  const int Y = (r * (e + (((f - e) * fr) >> 8))) >> 14;
  int ix, iy;
  if (D & 1) {
    ix = PC + (X >> 8);
    iy = PC + (Y >> 8);
  } else {
    ix = PC + ((X + 128) >> 8);
    iy = PC + ((Y + 128) >> 8);
  }
  const int o = OFFS[D], n = OFFN[D];
  work += n + 4;
  uint8_t* base = paper + iy * PW + ix;
  for (int k = 0; k < n; k++) base[OFFY[o + k] * PW + OFFX[o + k]] = val;
}

inline int freeSlot() {
  for (int j = 0; j < MAXP; j++)
    if (pcol[j] == 0) return j;
  return -1;
}

// a drop: its splash on the card, and the particles it throws
void drop() {
  const uint32_t q = rnd32();
  const int mood = (int)(((cm >> 16) * 6u) >> 16);
  const int col = ((mood + MOOD[q >> 28]) % 6) + 1;
  const int D0 = Dbase + (int)((q >> 27) & 1) > 7 ? 7 : Dbase + (int)((q >> 27) & 1);
  int n = nBase + (int)((q >> 26) & 1);
  if (n < 1) n = 1;
  const uint32_t q2 = rnd32();
  const int ra = (int)(q2 >> 16), rb = (int)(q2 & 0xffffu);
  const int r0 = (int)((uint32_t)((ra > rb ? ra : rb) * RDROP) >> 16);
  const int th0 = (int)(rnd32() >> 12);
  const uint8_t val = (uint8_t)(col | (tn << 3));
  stamp(r0, th0, D0 + 1 > 7 ? 7 : D0 + 1, val);
  for (int k = 0; k < n; k++) {
    const int j = freeSlot();
    if (j < 0) break;
    const uint32_t qi = rnd32();
    const uint32_t qj = rnd32();
    pr[j] = r0;
    pt[j] = (th0 + (((int)(qj & 31u) - 16) * 1024)) & 0xfffff;
    pk[j] = 160 + (((int)(qi & 255u) * 200) >> 8);
    pc[j] = 128 + (int)((qi >> 8) & 255u);
    pv[j] = (110 + (int)((qi >> 16) & 63u) * 2) << 8;
    pl[j] = (400 + (int)(qi >> 27) * 100) << 8;
    pf[j] = r0 + ((10 + (int)((qj >> 5) & 15u)) << 8);
    pcol[j] = (uint8_t)col;
    pD[j] = (uint8_t)D0;
    alive++;
  }
}

// the age a cell is drawn at and swept at, from the paint's own age: faster when the card is full and when the flow is slow
void ageTable() {
  const int k = ((256 + ((eAns * AGE_GAIN) >> 8)) * ageB) >> 8;
  for (int a = 0; a < 32; a++) {
    const int v = (a * k) >> 8;
    amap[a] = (uint8_t)(v > 31 ? 31 : v);
  }
  // the colours by the cell's own age, so a LED is still one lookup
  for (int p = 1; p < 7; p++)
    for (int a = 0; a < 32; a++) {
      const int from = (p * 32 + amap[a]) * 3, to = (p * 32 + a) * 3;
      COLA[to] = COL[from];
      COLA[to + 1] = COL[from + 1];
      COLA[to + 2] = COL[from + 2];
    }
}

void step() {
  work += 40;
  // clocks
  c1 += 1934000u;   // 37 s
  c2 += 1174000u;   // 61 s
  c3 += 1352000u;   // 53 s
  cm += 339247u;    // 211 s
  if (++tsub == 240) {
    tsub = 0;
    tn = (tn + 1) & 31;
  }
  // the card turns
  const int w = Wspin;
  phi += (uint32_t)w + (uint32_t)((w >> 8) * ((SIN[c3 >> 22] * 38) >> 14));
  // drops fall, more in some minutes than others
  const int mod = 256 + ((SIN[c1 >> 22] * 70) >> 14) + ((SIN[c2 >> 22] * 50) >> 14);
  if ((int)(rnd32() >> 16) < ((pDrop * mod) >> 8)) drop();

  const int tstamp = tn << 3;
  for (int i = 0; i < MAXP; i++) {
    const int col = pcol[i];
    if (col == 0) continue;
    work += 10;
    int r = pr[i], th = pt[i];
    const int kp = (G * pk[i]) >> 8;
    int dr = ((r + R0) * kp) >> 16;
    if (dr > MAXDR) dr = MAXDR;
    int om = (OM * pc[i]) >> 8;
    om = (om * (256 + ((HK * (r >> 4)) >> 10))) >> 8;
    // a stamp every LED of the way, along the radius or round the arc, whichever is longer
    const int arc = ((r >> 4) * (om >> 4)) >> 9;
    int nsub = 1 + ((dr > arc ? dr : arc) >> 8);
    if (nsub > 24) nsub = 24;
    const int drs = dr / nsub;
    const int oms = om / nsub;
    const int D0 = pD[i];
    const uint8_t val = (uint8_t)(col | tstamp);
    const int v = pv[i] - ((dr * BURN) >> 1);
    pv[i] = v;
    for (int s = 0; s < nsub; s++) {
      r += drs;
      th = (th + oms) & 0xfffff;
      if (r < RMAX) stamp(r, th, 2 + (((D0 - 2) * (v >> 8) + 128) >> 8), val);
    }
    pr[i] = r;
    pt[i] = th;
    pl[i] -= DRY;
    if (pl[i] <= 0 || v <= 0 || r >= RMAX) {
      pcol[i] = 0;
      alive--;
      continue;
    }
    if (r >= pf[i]) {
      const uint32_t qq = rnd32();
      pf[i] = r + ((10 + (int)((qq >> 24) % 20u)) << 8);
      if ((int)((qq >> 16) & 255u) < forkP && alive < MAXP - 6) {
        const int j = freeSlot();
        if (j >= 0) {
          pr[j] = r;
          pt[j] = th;
          pk[j] = (pk[i] * (192 + (int)((qq >> 8) & 127u))) >> 8;
          pc[j] = 100 + (int)(qq & 255u) * 2;
          pv[j] = (pv[i] * 179) >> 8;
          pv[i] = (pv[i] * 179) >> 8;
          pl[j] = pl[i];
          pf[j] = FORKED;
          pcol[j] = (uint8_t)col;
          pD[j] = (uint8_t)D0;
          alive++;
        }
      }
    }
  }

  // dried paint goes back to bare card, a few cells a step
  // and, once round the card, how much of it is painted: the fuller it is, the faster paint ages
  int s = sweepAt, cn = cnt;
  for (int n = 0; n < SWEEP; n++) {
    const int c = paper[s];
    if ((c & 7) != 0) {
      if (amap[(tn - (c >> 3)) & 31] >= DEAD) paper[s] = 0;
      else cn++;
    }
    if (++s == NCELL) {
      s = 0;
      const int v = (cn << 8) / DISCN;
      cov = v > 256 ? 256 : v;
      cn = 0;
    }
  }
  sweepAt = s;
  cnt = cn;
  if (tsub % 30 == 0) {
    const int want = cov <= COV0 ? 0 : (cov >= COV1 ? 256 : ((cov - COV0) * 256) / (COV1 - COV0));
    int e = eAns;
    if (want > e) e = (want - e > E_STEP) ? e + E_STEP : want;
    else e = (e - want > E_STEP) ? e - E_STEP : want;
    int b = ageB;
    if (ageT > b) b = (ageT - b > BASE_STEP) ? b + BASE_STEP : ageT;
    else b = (b - ageT > BASE_STEP) ? b - BASE_STEP : ageT;
    if (e != eAns || b != ageB) {
      eAns = e;
      ageB = b;
      ageTable();
    }
  }
}

void setup() {
  // sine in Q14 from the first quadrant by a Taylor series in whole numbers
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8;
    const int t = (q & 1) ? 256 - (i & 255) : i & 255;
    const int a = (t * 25736) >> 8;   // the angle in Q14 radians
    const int x2 = (a * a) >> 14;
    int p = 16384 - x2 / 72;
    p = 16384 - ((x2 * p) >> 14) / 42;
    p = 16384 - ((x2 * p) >> 14) / 20;
    p = 16384 - ((x2 * p) >> 14) / 6;
    const int v = (a * p) >> 14;
    SIN[i] = (int16_t)((q & 2) ? -v : v);
  }
  POW2[100] = 65536;
  for (int i = 101; i <= 200; i++) POW2[i] = (int32_t)(((uint64_t)POW2[i - 1] * 66971u + 32768u) >> 16);
  for (int i = 99; i >= 0; i--) POW2[i] = (int32_t)(((uint64_t)POW2[i + 1] * 64131u + 32768u) >> 16);
  // stamps: a round dab of D LED across, D = 2..7, as the cells whose centres lie within D/2 of the dab's
  // middle, which is a corner for an even D and a cell centre for an odd one
  int n = 0;
  for (int D = 2; D <= 7; D++) {
    OFFS[D] = n;
    const int lo = (D & 1) ? -((D - 1) >> 1) : -(D >> 1);
    const int hi = (D & 1) ? (D - 1) >> 1 : (D >> 1) - 1;
    for (int oy = lo; oy <= hi; oy++)
      for (int ox = lo; ox <= hi; ox++) {
        const int d2 = (D & 1) ? 4 * (ox * ox + oy * oy) : (2 * ox + 1) * (2 * ox + 1) + (2 * oy + 1) * (2 * oy + 1);
        if (d2 <= D * D) {
          OFFX[n] = (int8_t)ox;
          OFFY[n] = (int8_t)oy;
          n++;
        }
      }
    OFFN[D] = n - OFFS[D];
  }
  // paper and six paints; each paint at each age from 0 to 31 four-second units
  for (int a = 0; a < 32; a++) {
    for (int c = 0; c < 3; c++) COL[a * 3 + c] = COL[(7 * 32 + a) * 3 + c] = (uint8_t)PAPER[c];
    for (int p = 1; p <= 6; p++)
      for (int c = 0; c < 3; c++) {
        int v;
        if (a <= 4) v = PAINT[p - 1][c];
        else if (a <= 12) v = PAINT[p - 1][c] + (((DRIED[p - 1][c] - PAINT[p - 1][c]) * (a - 4)) / 8);
        else if (a <= 25) v = PAPER[c] + (((DRIED[p - 1][c] - PAPER[c]) * (25 - a)) / 13);
        else v = PAPER[c];
        COL[(p * 32 + a) * 3 + c] = (uint8_t)v;
      }
  }
  for (int a = 0; a < 32; a++) amap[a] = (uint8_t)a;
  for (int i = 0; i < 8 * 32 * 3; i++) COLA[i] = COL[i];
  if (!paper) paper = (uint8_t*)PFMem::alloc(NCELL);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &viscosity, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fling, 0.8f, 4.0f, 3.2f / 48.0f);
  PFParams::apply(input, 2, &drops, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &curl, 0.0f, 0.125f, 0.125f / 48.0f);
  if (!paper) return;
  setKnobs();
  if (!ready) {
    ready = true;
    pre = PRE_STEPS;
    ageB = ageT;
    ageTable();
    for (int i = 0; i < 4; i++) baseKn[i] = lastKn[i] = kn[i];
  } else {
    // a knob that was moved and has been still for half a second, a tenth of its range or more away
    // from where the painting last caught up, brings the card up to date
    bool moved = false;
    for (int i = 0; i < 4; i++)
      if (kn[i] != lastKn[i]) moved = true;
    for (int i = 0; i < 4; i++) lastKn[i] = kn[i];
    if (moved) settle = 0;
    else if (settle < 255) settle++;
    if (settle == SETTLE_FRAMES) {
      const int d0 = kn[0] - baseKn[0], d1 = kn[1] - baseKn[1], d2 = kn[2] - baseKn[2], d3 = kn[3] - baseKn[3];
      if ((d0 < 0 ? -d0 : d0) > 200 || (d1 < 0 ? -d1 : d1) > 330 || (d2 < 0 ? -d2 : d2) > 200 || (d3 < 0 ? -d3 : d3) > 100) {
        for (int i = 0; i < 4; i++) baseKn[i] = kn[i];
        if (pre < CATCH_STEPS) pre = CATCH_STEPS;
      }
    }
  }
  acc += (uint32_t)(dt * 1000000.0f + 0.5f);
  int n = 0;
  while (acc >= STEP_US && n < MAX_STEPS_CALL) {
    step();
    acc -= STEP_US;
    n++;
  }
  if (acc >= STEP_US) acc %= STEP_US;
  // the catch-up, a few steps a call until it is done
  work = 0;
  for (int m = 0; pre > 0 && m < PRE_PER_CALL && work < WORK_BUDGET; m++) {
    step();
    pre--;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!paper) {
    PFCanvas::present();
    return;
  }
  // the card's turn, the sine and cosine of its angle, Q14
  const int i = (int)(phi >> 22), fr = (int)((phi >> 14) & 255u);
  const int ca = SIN[(i + 256) & 1023], cb = SIN[(i + 257) & 1023];
  const int sa = SIN[i], sb = SIN[(i + 1) & 1023];
  const int c = ca + (((cb - ca) * fr) >> 8);
  const int s = sa + (((sb - sa) * fr) >> 8);
  const int c2x = 2 * c, s2x = 2 * s;
  for (int y = 0; y < FRAME_H; y++) {
    const int dy = 2 * y - 127;
    int U = (PC << 15) - 63 * c - dy * s;
    int V = (PC << 15) - 63 * s + dy * c;
    for (int x = 0; x < FRAME_W; x++) {
      const int cell = paper[(V >> 15) * PW + (U >> 15)];
      const int k = (((cell & 7) << 5) + ((tn - (cell >> 3)) & 31)) * 3;
      PFCanvas::setPixel(x, y, COLA[k], COLA[k + 1], COLA[k + 2]);
      U += c2x;
      V += s2x;
    }
  }
  PFCanvas::present();
}
}  // namespace SpinArt
