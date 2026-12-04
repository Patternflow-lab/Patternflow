// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Magic Eye
// Author:  patternflow-lab
// Lineage: the electron-ray tuning indicator of 1930s valve radios, the "magic eye" (RCA 6E5, 1935; the Philips EM series, 1930s to 1950s; years from memory), whose green fluorescent target is shadowed by a control electrode driven from the receiver's automatic gain control voltage; the band of stations, the dial, the fades, the crackle and the drawing original, pattern round 347
// Twin:    incoming/pattern-study/patterns/magic-eye.js (the JavaScript is the source of truth)
//
// The device's copy of Magic Eye, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The radio is a few dozen integer operations a step and seven
// resonance reads, 60 steps a second whatever the frame rate (one a frame at
// 60, two at 30). A frame starts with 125 radial table rows, 46 bar columns and
// 64 dial columns, then one pass over the 8192 LEDs, of which only the two
// boxes round the tubes (3844 and 2760 LEDs) and the five top rows do any
// work and the rest are written black. A LED of the round eye costs two table
// reads for its radius and angle, one multiply to fold the angle to the nearest
// wedge, one for the edge and a few reads of the colour ramps; a LED of the bar
// costs a depth read, three small tables and four multiplies. setup() builds a
// 2048-step sine as an integer series, a CORDIC polar angle and an integer-root
// radius for every LED of the round eye, the bar window's rounded edge and the
// colour ramps. No libm call runs anywhere, the 26 KB of LED tables come from
// PFMem once, and the statics come to about 12 KB. The one random generator is
// a xorshift32 seeded by one esp_random() draw, and the first update() runs
// 25 s of steps before the first frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MagicEye {
const char* NAME = "Magic Eye";
const char* const KNOB_LABELS[4] = {"Sectors", "Squelch", "Wander", "Rim"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t STEP_US = 16666;
constexpr int PRIME = 1500;
constexpr int NST = 7;

constexpr int EX0 = 1, EY0 = 2, EW = 62, EH = 62;
constexpr int RP = 384;
constexpr int ROUT = 432;
constexpr int BX0 = 9, BY0 = 66, BW = 46, BH = 60;
constexpr int BAR_HALF = 336;

static const int SC[4][4] = {{0, 0, 0, 0}, {-144, 144, 0, 0}, {-224, 0, 224, 0}, {-252, -84, 84, 252}};
static const int SBW[4] = {192, 112, 88, 64};

static const int32_t SP[NST] = {5600, 14300, 21200, 31000, 39400, 49800, 59200};
static const int32_t SS[NST] = {150, 235, 120, 256, 175, 215, 105};
static const int32_t SW[NST] = {900, 760, 1000, 640, 880, 700, 1050};
static const int32_t SF[NST] = {90, 150, 200, 70, 130, 170, 210};
static const uint32_t FA[NST] = {380u, 544u, 810u, 314u, 472u, 641u, 877u};
static const uint32_t FB[NST] = {1161u, 999u, 1481u, 728u, 1301u, 914u, 1867u};
constexpr int HOME = 4;
constexpr int BAND_LO = 2600;
constexpr int BAND_HI = 62900;

static const int ATN[14] = {8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1};

// knobs, opening where the Lab opens them
float sectors = 1.0f;
float squelch = 2.0f;
float wander = 0.0f;
float rim = 0.06f;

int16_t SIN[2048];     // Q14, 2048 steps a turn
int32_t SMT[257];      // smoothstep, Q16 over 0..256
uint8_t SOFTC[129];    // the shadow's edge
int32_t LOR[256];      // a station's resonance curve, Q16
uint8_t GRN[256 * 3];  // phosphor green
uint8_t ORG[256 * 3];  // cathode orange
uint8_t BZ[256 * 3];   // the bezel by depth
uint8_t CAPW[125];
uint8_t HAL[16];
uint8_t HIA[128];
uint8_t HIR[125];

uint16_t* RQ = nullptr;     // the round eye's radius, 1/16 LED, 62 by 62, from PFMem
uint16_t* AQ = nullptr;     // and polar angle, 4096 a turn
int16_t* BD = nullptr;      // the bar window's depth below its edge, 46 by 60
uint8_t* BHEAT = nullptr;   // the foot's glow
uint8_t* BHI = nullptr;     // the window's glass highlight

// what the knobs came to
int N = 1, th = 0, inv = 0, wan = 128, wanPick = 128, rimQ = 128, qQ = 32768;

// the dial
int32_t D = SP[HOME] << 8, Vq = 0, T = SP[HOME], dwell = 0;
uint32_t pa[NST], pb[NST];
uint32_t pd1 = 0x2545f491u, pd2 = 0x9e3779b1u, pt1 = 0x6d2b79f5u, pt2 = 0x85ebca6bu;
// the receiver
int32_t vAgc = 0, mBar = 0, hp = 65536, clLeft = 0, clWait = 150, cr = 0;
uint32_t rng = 1;
bool primed = false;
int32_t acc = 0;

// this frame's tables
int32_t dialPos = SP[HOME];
int32_t AMP[NST];
int32_t NDL[FRAME_W], TIC[FRAME_W];
int32_t RB[125], HR[125], KK[125], HX[BW], CO[BW], BGH[4];
uint8_t SID[BW];

inline int iabs(int a) { return a < 0 ? -a : a; }

inline int isqrt(int n) {
  int res = 0;
  int bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

inline uint32_t rnd() {
  uint32_t x = rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng = x;
  return x;
}

inline int angle4096(int y, int x) {
  const int ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  int X = ax << 6, Y = ay << 6, z = 0;
  for (int i = 0; i < 14; i++) {
    if (Y > 0) {
      const int nx = X + (Y >> i);
      Y -= X >> i;
      X = nx;
      z += ATN[i];
    } else {
      const int nx = X - (Y >> i);
      Y += X >> i;
      X = nx;
      z -= ATN[i];
    }
  }
  int a;
  if (x >= 0) a = y >= 0 ? z : 65536 - z;
  else a = y >= 0 ? 32768 - z : 32768 + z;
  return ((a + 8) >> 4) & 4095;
}

// a colour ramp from key points {index, r, g, b}
inline void ramp(const int (*keys)[4], int n, uint8_t* out) {
  for (int s = 0; s + 1 < n; s++) {
    const int i0 = keys[s][0], i1 = keys[s + 1][0];
    for (int i = i0; i <= i1; i++)
      for (int c = 0; c < 3; c++)
        out[i * 3 + c] = (uint8_t)(keys[s][c + 1] + (((keys[s + 1][c + 1] - keys[s][c + 1]) * (i - i0)) / (i1 - i0)));
  }
}

void setup() {
  // sine, a fifth-order series in integers
  for (int i = 0; i <= 512; i++) {
    const int x = (i * 51472) >> 9;
    const int x2 = (x * (x >> 4)) >> 11;
    int t = 32768;
    t = 32768 - (x2 * (t >> 3)) / (72 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (42 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (20 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (6 * 4096);
    int v = (x * t) >> 16;
    if (i == 512) v = 16384;
    SIN[i] = (int16_t)v;
    SIN[1024 - i] = (int16_t)v;
    SIN[1024 + i] = (int16_t)-v;
    if (i > 0) SIN[2048 - i] = (int16_t)-v;
  }
  for (int i = 0; i <= 256; i++) SMT[i] = (i * i * (768 - 2 * i)) >> 8;
  for (int j = 0; j <= 128; j++) SOFTC[j] = (uint8_t)((SMT[j << 1] * 255) >> 16);
  for (int i = 0; i < 256; i++) LOR[i] = (65536 * 1024) / (1024 + i * i);

  static const int KG[7][4] = {{0, 0, 0, 0}, {24, 0, 18, 6}, {64, 2, 70, 26}, {128, 8, 156, 56}, {192, 44, 226, 94}, {232, 120, 250, 132}, {255, 210, 255, 196}};
  static const int KO[6][4] = {{0, 0, 0, 0}, {50, 70, 12, 0}, {110, 200, 56, 4}, {170, 255, 120, 8}, {220, 255, 180, 44}, {255, 255, 232, 150}};
  static const int KB[7][4] = {{0, 10, 14, 12}, {2, 50, 62, 56}, {4, 74, 92, 84}, {14, 74, 92, 84}, {16, 36, 44, 40}, {18, 8, 10, 9}, {19, 0, 0, 0}};
  ramp(KG, 7, GRN);
  ramp(KO, 6, ORG);
  ramp(KB, 7, BZ);

  for (int i = 0; i < 125; i++) {
    const int rc = i * 4 + 2;
    int v = rc >= 96 ? 0 : ((96 - rc) * 256) / 56;
    v = v > 256 ? 256 : v;
    CAPW[i] = (uint8_t)((SMT[v] * 255) >> 16);
    const int d = rc > 352 ? rc - 352 : 352 - rc;
    HIR[i] = d >= 30 ? 0 : (uint8_t)((SMT[((30 - d) * 256) / 30] * 255) >> 16);
  }
  for (int i = 0; i < 16; i++) HAL[i] = (uint8_t)(((16 - i) * (16 - i) * 56) >> 8);
  for (int j = 0; j < 128; j++) {
    const int d = j > 80 ? j - 80 : 80 - j;
    HIA[j] = d >= 11 ? 0 : (uint8_t)((SMT[((11 - d) * 256) / 11] * 255) >> 16);
  }

  RQ = (uint16_t*)PFMem::alloc(EW * EH * sizeof(uint16_t));
  AQ = (uint16_t*)PFMem::alloc(EW * EH * sizeof(uint16_t));
  BD = (int16_t*)PFMem::alloc(BW * BH * sizeof(int16_t));
  BHEAT = (uint8_t*)PFMem::alloc(BW * BH);
  BHI = (uint8_t*)PFMem::alloc(BW * BH);
  if (!RQ || !AQ || !BD || !BHEAT || !BHI) return;
  for (int y = 0; y < EH; y++)
    for (int x = 0; x < EW; x++) {
      const int dx = 16 * (EX0 + x) - 504, dy = 16 * (EY0 + y) - 520;
      RQ[y * EW + x] = (uint16_t)isqrt(dx * dx + dy * dy);
      AQ[y * EW + x] = (uint16_t)angle4096(dy, dx);
    }
  for (int y = 0; y < BH; y++)
    for (int x = 0; x < BW; x++) {
      const int dx = iabs(16 * (BX0 + x) + 8 - 512), dy = iabs(16 * (BY0 + y) + 8 - 1536);
      const int qx = dx - 224, qy = dy - 336;
      const int sd = (qx > 0 && qy > 0) ? isqrt(qx * qx + qy * qy) - 144 : (qx > qy ? qx : qy) - 144;
      BD[y * BW + x] = (int16_t)-sd;
      const int hy = dy - 376;
      const int q = 16 * (BY0 + y) + 8 > 1536 ? ((dx * dx * 256) / 5184 + (hy * hy * 256) / 1936) : 256;
      const int w = q >= 256 ? 0 : ((256 - q) * (256 - q)) >> 8;
      BHEAT[y * BW + x] = (uint8_t)(w > 255 ? 255 : w);
      const int hxs = iabs(16 * (BX0 + x) + 8 - 200), hys = iabs(16 * (BY0 + y) + 8 - 1272);
      const int hq = (hxs * hxs * 256) / 576 + (hys * hys * 256) / 30976;
      const int hw2 = hq >= 256 ? 0 : ((256 - hq) * (256 - hq)) >> 8;
      BHI[y * BW + x] = (uint8_t)(hw2 > 255 ? 255 : hw2);
    }
  for (int k = 0; k < NST; k++) {
    pa[k] = 0;
    pb[k] = 0;
  }
}

// where the dial goes next and how long it stays
inline void pickTarget() {
  const int w = wan;
  const int reach = (w * 36000) >> 8;
  const int cen = SP[HOME] + (((32768 - SP[HOME]) * w) >> 8);
  const int lo = cen - reach < BAND_LO ? BAND_LO : cen - reach;
  const int hi = cen + reach > BAND_HI ? BAND_HI : cen + reach;
  const uint32_t r = rnd();
  int pos = lo + (int)(((r >> 16) * (uint32_t)((hi - lo) >> 4)) >> 12);
  if (((r >> 8) & 7u) < 5u || hi - lo < 4000) {
    int best = 0, bd = 1 << 30, sec = 0, sd = 1 << 30;
    for (int k = 0; k < NST; k++) {
      const int d = iabs(SP[k] - pos);
      if (d < bd) {
        sec = best;
        sd = bd;
        best = k;
        bd = d;
      } else if (d < sd) {
        sec = k;
        sd = d;
      }
    }
    if (hi - lo < 4000) best = HOME;
    else if (iabs(SP[best] - (D >> 8)) < 2500) best = sec;
    pos = SP[best] + (((((int)((r >> 11) & 255u) - 128) * SW[best]) >> 8) * 3 >> 2);
  }
  T = pos < BAND_LO ? BAND_LO : pos > BAND_HI ? BAND_HI : pos;
  const int base = 90 + (int)((rnd() >> 8) % 240u);
  dwell = (base * (320 - ((w * 200) >> 8))) >> 8;
  wanPick = w;
}

// one step of the radio, 1/60 s
inline void step() {
  for (int k = 0; k < NST; k++) {
    pa[k] += (uint32_t)STEP_US * FA[k];
    pb[k] += (uint32_t)STEP_US * FB[k];
  }
  pd1 += (uint32_t)STEP_US * 253u;
  pd2 += (uint32_t)STEP_US * 681u;
  pt1 += (uint32_t)STEP_US * 5333u;
  pt2 += (uint32_t)STEP_US * 3187u;

  dwell--;
  const int dw = wan - wanPick;
  if (dwell <= 0 || dw > 24 || dw < -24) pickTarget();
  const int e = T - (D >> 8);
  Vq += (e * 369) >> 8;
  Vq -= ((Vq >> 3) * 1229) >> 10;
  D += Vq;
  if (D < (BAND_LO << 8)) {
    D = BAND_LO << 8;
    Vq = 0;
  } else if (D > (BAND_HI << 8)) {
    D = BAND_HI << 8;
    Vq = 0;
  }
  const int drA = 150 + ((wan * 480) >> 8);
  const int drift = (SIN[pd1 >> 21] * ((drA * 3) >> 2) + SIN[pd2 >> 21] * (drA >> 2)) >> 14;
  const int trem = (SIN[pt1 >> 21] * 70 + SIN[pt2 >> 21] * 40) >> 14;
  const int dd = (D >> 8) + drift + trem;
  dialPos = dd;

  int A = 0;
  for (int k = 0; k < NST; k++) {
    const int f = 128 + ((SIN[pa[k] >> 21] + SIN[pb[k] >> 21]) >> 8);
    const int fq = 256 - ((SF[k] * (256 - f)) >> 8);
    const int amp = (SS[k] * fq) >> 8;
    AMP[k] = amp;
    const int dx = dd > SP[k] ? dd - SP[k] : SP[k] - dd;
    int idx = (dx << 5) / SW[k];
    idx = idx > 255 ? 255 : idx;
    A += (amp * LOR[idx]) >> 8;
  }
  const uint32_t r1 = rnd();
  A += 1600 + (int)(r1 & 4095u);
  A = A > 65535 ? 65535 : A;

  if (clLeft > 0) {
    clLeft--;
    const uint32_t r = rnd();
    cr = (r & 7u) < 5u ? 190 + (int)((r >> 3) & 63u) : 0;
    if (clLeft == 0) {
      cr = 0;
      clWait = 100 + (int)((rnd() >> 8) % 420u);
    }
  } else if (--clWait <= 0) {
    clLeft = 14 + (int)((rnd() >> 8) % 50u);
  }

  if (A > vAgc) vAgc += (A - vAgc) >> 1;
  else vAgc -= ((vAgc - A) * 2731) >> 16;
  const int vc = vAgc + ((((int)(r1 >> 16) - vAgc) * cr) >> 8);
  int x = ((vc - th) * inv) >> 8;
  x = x < 0 ? 0 : x > 65535 ? 65535 : x;
  const int c = SMT[x >> 8];
  const int gt = 65536 - c;
  if (gt < hp) hp += (gt - hp) >> 1;
  else hp += (gt - hp) >> 4;
  int Ab = A + cr * 100;
  Ab = Ab > 65535 ? 65535 : Ab;
  if (Ab > mBar) mBar += (Ab - mBar) >> 2;
  else mBar -= (mBar - Ab) >> 6;
}

inline void prime() {
  rng = esp_random() | 1u;
  primed = true;
  for (int s = 0; s < PRIME; s++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sectors, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &squelch, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &wander, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rim, -1.0f, 1.0f, 2.0f / 48.0f);
  const int n = PFMath::ifloor(sectors + 0.5f);
  N = n < 1 ? 1 : n > 4 ? 4 : n;
  const float sq = squelch < 0.0f ? 0.0f : squelch > 4.0f ? 4.0f : squelch;
  qQ = (int)((sq / 4.0f) * 65536.0f);
  th = 1500 + (((qQ >> 4) * 42000) >> 12);
  inv = 16777216 / (32000 - (((qQ >> 4) * 17000) >> 12));
  const int w = PFMath::ifloor((wander + 1.0f) * 128.0f);
  wan = w < 0 ? 0 : w > 256 ? 256 : w;
  const int t = PFMath::ifloor((rim + 1.0f) * 128.0f);
  rimQ = t < 0 ? 0 : t > 256 ? 256 : t;
  if (!primed) prime();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  acc += (int32_t)us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed || !RQ || !AQ || !BD || !BHEAT || !BHI) {
    PFCanvas::present();
    return;
  }
  const int rimv = rimQ;

  // this frame's levels
  const int cl = cr;
  const int open = hp;
  const int hmin = 44 * N;
  const int hfold = hmin + (((780 - hmin) * open) >> 16);
  int gain = 216 + ((65536 - open) >> 11) + (cl >> 2);
  gain = gain > 300 ? 300 : gain;
  const int capG = 200 + (SIN[pd2 >> 21] >> 9) + (cl >> 1);
  const int haloG = 150 + (cl >> 1);
  const int thb = ((qQ >> 4) * 22000) >> 12;
  for (int k = 0; k < N; k++) {
    int mq = ((mBar - thb - k * 4500) * 5) >> 2;
    mq = mq < 0 ? 0 : mq > 65536 ? 65536 : mq;
    BGH[k] = 14 + ((242 * (65536 - mq)) >> 16);
  }

  // the round eye's rows of the radius
  const int rin = 296 - ((176 * rimv) >> 8);
  const int span = RP - rin;
  for (int i = 0; i < 125; i++) {
    const int rc = i * 4 + 2;
    int u = ((rc - rin) * 256) / span;
    u = u < 0 ? 0 : u > 256 ? 256 : u;
    const int c1 = (u * u) >> 8, c3 = isqrt(u << 8);
    const int cu = rimv < 128 ? c1 + (((u - c1) * (rimv * 2)) >> 8) : u + (((c3 - u) * ((rimv - 128) * 2)) >> 8);
    int ed = ((RP + 10 - rc) * 256) / 20;
    ed = ed < 0 ? 0 : ed > 256 ? 256 : ed;
    const int b = (cu * (SMT[ed] >> 8)) >> 8;
    RB[i] = b > 255 ? 255 : b;
    HR[i] = (hfold * (150 + ((106 * (rc > RP ? RP : rc)) / RP))) >> 8;
    KK[i] = (rc * 1609) / (N * (14 + (rc >> 4)));
  }
  // the bar
  const int flo = 30 + ((185 * rimv) >> 8);
  const int bw = SBW[N - 1];
  for (int x = 0; x < BW; x++) {
    const int cx = 16 * (BX0 + x) + 8 - 512;
    int dx = 1 << 20, ks = 0;
    for (int k = 0; k < N; k++) {
      const int c = cx - SC[N - 1][k];
      const int a = c < 0 ? -c : c;
      if (a < dx) {
        dx = a;
        ks = k;
      }
    }
    SID[x] = (uint8_t)ks;
    int u = (dx * 256) / bw;
    u = u > 256 ? 256 : u;
    const int pr = flo + (((256 - flo) * ((u * u) >> 8)) >> 8);
    int ed = ((bw + 12 - dx) * 256) / 24;
    ed = ed < 0 ? 0 : ed > 256 ? 256 : ed;
    int hz = ((bw + 12 + 96 - dx) * 256) / 96;
    hz = hz < 0 ? 0 : hz > 256 ? 256 : hz;
    const int hx = (pr * (SMT[ed] >> 8)) >> 8;
    const int haze = (((hz * hz) >> 8) * 56) >> 8;
    HX[x] = hx > haze ? hx : haze;
    CO[x] = (((u * u) >> 8) * 20) >> 8;
  }

  // the dial scale along the top: the needle at the dial's place and a tick for each station
  const int pc = 96 + ((dialPos * 816) >> 16);
  for (int x = 0; x < FRAME_W; x++) {
    const int hi = pc + 16 < 16 * x + 16 ? pc + 16 : 16 * x + 16;
    const int lo = pc - 16 > 16 * x ? pc - 16 : 16 * x;
    NDL[x] = hi > lo ? (hi - lo) * 15 : 0;
    TIC[x] = 0;
  }
  for (int k = 0; k < NST; k++) TIC[6 + ((SP[k] * 51) >> 16)] = 36 + ((AMP[k] * 100) >> 8);

  const int foldAdd = (4096 - 1024 * N) & 4095;
  for (int y = 0; y < FRAME_H; y++) {
    const bool inEye = y >= EY0 && y < EY0 + EH;
    const bool inBar = y >= BY0 && y < BY0 + BH;
    for (int x = 0; x < FRAME_W; x++) {
      int r = 0, g = 0, bl = 0;
      if (inEye && x >= EX0 && x < EX0 + EW) {
        const int i = (y - EY0) * EW + (x - EX0);
        const int rq = RQ[i];
        if (rq < 496) {
          const int idx = rq >> 2;
          const int pb = RB[idx];
          if (pb) {
            const int u = (AQ[i] * N + foldAdd) & 4095;
            const int e = u < 2048 ? u : 4096 - u;
            int tt = HR[idx] - e;
            tt = tt < -1023 ? -1023 : tt > 1023 ? 1023 : tt;
            int j = 64 + ((tt * KK[idx]) >> 14);
            j = j < 0 ? 0 : j > 128 ? 128 : j;
            const int cov = SOFTC[j];
            int b = (pb * (256 - ((cov * 246) >> 8))) >> 8;
            b = (b * gain) >> 8;
            b = b > 255 ? 255 : b;
            r = GRN[b * 3];
            g = GRN[b * 3 + 1];
            bl = GRN[b * 3 + 2];
          }
          if (rq >= 397) {
            const int d = ROUT - rq;
            if (d >= 0) {
              const int k = (d >> 1) * 3;
              r += BZ[k];
              g += BZ[k + 1];
              bl += BZ[k + 2];
            } else {
              const int hv = (HAL[(-d) >> 2] * haloG) >> 8;
              r += GRN[hv * 3];
              g += GRN[hv * 3 + 1];
              bl += GRN[hv * 3 + 2];
            }
          } else if (rq < 96) {
            int cw = (CAPW[idx] * capG) >> 8;
            cw = cw > 255 ? 255 : cw;
            r += ORG[cw * 3];
            g += ORG[cw * 3 + 1];
            bl += ORG[cw * 3 + 2];
          }
          const int hr = HIR[idx];
          if (hr) {
            const int hl = (HIA[AQ[i] >> 5] * hr) >> 8;
            r += (hl * 70) >> 8;
            g += (hl * 90) >> 8;
            bl += (hl * 80) >> 8;
          }
        }
      } else if (inBar && x >= BX0 && x < BX0 + BW) {
        const int i = (y - BY0) * BW + (x - BX0);
        const int d = BD[i];
        if (d >= 0) {
          if (d < 36) {
            const int k = (d >> 1) * 3;
            r = BZ[k];
            g = BZ[k + 1];
            bl = BZ[k + 2];
          }
          const int dy = iabs(16 * y + 8 - 1536), off = CO[x - BX0];
          const int ge = dy - BGH[SID[x - BX0]] - off;
          int gc = ((ge + 20) * 13) >> 1;
          gc = gc < 0 ? 0 : gc > 256 ? 256 : gc;
          int en = (BAR_HALF - off + 14 - dy) * 9;
          en = en < 0 ? 0 : en > 256 ? 256 : en;
          int b = (HX[x - BX0] * (((SMT[gc] >> 8) * (SMT[en] >> 8)) >> 8)) >> 8;
          if (ge >= 0 && ge < 128) b = (b * (256 + (((128 - ge) * (128 - ge)) >> 8))) >> 8;
          b = (b * gain) >> 8;
          b = b > 255 ? 255 : b;
          if (b && d >= 40) {
            r += GRN[b * 3];
            g += GRN[b * 3 + 1];
            bl += GRN[b * 3 + 2];
          }
          const int hs = BHI[i];
          if (hs && d >= 36) {
            r += (hs * 56) >> 8;
            g += (hs * 72) >> 8;
            bl += (hs * 64) >> 8;
          }
          const int hw = BHEAT[i];
          if (hw && d >= 36) {
            int cw = (hw * capG) >> 8;
            cw = cw > 255 ? 255 : cw;
            r += ORG[cw * 3];
            g += ORG[cw * 3 + 1];
            bl += ORG[cw * 3 + 2];
          }
        }
      }
      if (y < 5) {
        const int nd = NDL[x];
        if (nd) {
          const int o = (nd * 200) >> 8;
          r += ORG[o * 3];
          g += ORG[o * 3 + 1];
          bl += ORG[o * 3 + 2];
        }
        const int tc = TIC[x];
        if (tc && y >= 2) {
          r += (tc * 205) >> 8;
          g += tc;
          bl += (tc * 235) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
    }
  }
  PFCanvas::present();
}
}  // namespace MagicEye
