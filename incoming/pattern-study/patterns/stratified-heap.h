// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Stratified Heap
// Author:  patternflow-lab
// Lineage: spontaneous stratification of granular mixtures (Hernán Makse, Shlomo Havlin, Peter King, H. Eugene Stanley, Nature 1997), where grains of two sizes and roughnesses poured into a Hele-Shaw cell lay alternating layers by a kink that climbs the slope; the kinematic model of funnel flow (Nedderman and Tüzün, 1979); original, pattern round 559
// Twin:    incoming/pattern-study/patterns/stratified-heap.js (the JavaScript is the source of truth)
//
// The device's copy of Stratified Heap, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The heap is kept as a stack of layer tops
// in each of the 64 columns, up to 112 a column, two 14 KB arrays from
// PFMem. A tick moves the spouts, runs each spout's avalanche, its front or
// its climbing step, and lays a pair of layers at the columns a step
// passes: a few dozen adds a spout. While the gate is open a tick also lowers every layer top by
// a bell read from a table, one multiply and two table reads a top, about
// four thousand tops. A frame walks each column from the floor up, one
// layer index for 128 LEDs, and a sand LED costs one hash of three
// multiplies and one multiply for its colour. No libm call runs after
// setup(), nothing is allocated after it.

#pragma once

#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace StratifiedHeap {
const char* NAME = "Stratified Heap";
const char* const KNOB_LABELS[4] = {"Grit", "Spouts", "Gap", "Gate"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int WARM = 2400;
constexpr int NS = 112;
constexpr int NID = 4096;
constexpr int NB = 5;
constexpr int NSP = 5;
constexpr int32_t HMAX = 32512;
constexpr int32_t SLQ = 160;
constexpr int32_t VF = 154;
constexpr int32_t FT = 384;

// knobs, opening where the Lab opens them
float gritK = 0.0f;
float spoutsK = 2.0f;
float gapK = 0.0f;
float gateK = 0.06f;

static int16_t SIN[1025];
static int32_t GT[64];
static const int32_t PALE[3] = {232, 216, 180};
static const int32_t BAG[NB][3] = {
    {140, 70, 58},   // brick
    {86, 98, 120},   // slate
    {110, 130, 70},  // olive
    {190, 132, 64},  // ochre
    {44, 100, 104},  // teal
};

static uint16_t* CT = nullptr;  // layer tops, Q8 LEDs, NS a column
static uint16_t* CI = nullptr;  // layer ids
static int32_t CN[W];
static uint8_t LS[NID], LB[NID], LM[NID];
static uint32_t PA[NSP], PB[NSP];
static int32_t FA[NSP], FB[NSP], SX[NSP], SD[NSP];
static int32_t SJ[NSP], SO[NSP], SN[NSP], SY0[NSP], SY1[NSP];
static int32_t VA[128], INV[128];

static int init = 0;
static int32_t acc = 0;
static uint32_t T = 0;
static int32_t fp = 0;
static int32_t nid = 0, nsp = 2, bag = 0, avn = 0;
// each spout's avalanche: 0 none, 1 the sheet runs down, 2 the step climbs back, 3 a pause
static int32_t AV[NSP], AD[NSP], AX[NSP], AFT[NSP], AF[NSP], AK[NSP], AN[NSP], AIA[NSP], AIB[NSP];
static int32_t ATV[NSP], ASG[NSP], AVK[NSP], AT[NSP];
static int32_t dr = 0, dx0 = 32, dtk = 0, dc = 0, dopen = 0, dh = 0, hv = 0;
static int32_t gk = -9999;
static int32_t k1 = 0, k3 = 0, k4 = 15;

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  uint32_t nn = (uint32_t)v;
  uint32_t bit = 1u << ((31 - __builtin_clz(nn)) & ~1);
  uint32_t res = 0;
  while (bit) {
    if (nn >= res + bit) {
      nn -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int32_t)res;
}

static inline uint32_t hash(uint32_t a) {
  a = (a ^ (a >> 16)) * 0x7feb352du;
  a = (a ^ (a >> 15)) * 0x846ca68bu;
  return a ^ (a >> 16);
}

static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023, f = a & 63;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 6);
}

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  SIN[1024] = SIN[0];
  for (int z = 0; z < 64; z++) {
    const int32_t t = 4096 - z * z;
    int32_t g = 4096;
    for (int i = 0; i < 8; i++) g = (g * t) >> 12;
    GT[z] = g >> 4;
  }
}

static inline int32_t top(int x) { return CN[x] ? CT[x * NS + CN[x] - 1] : 0; }

static void push(int x, int32_t h, int32_t id) {
  const int b = x * NS;
  if (CN[x] >= NS) {
    // full: the lowest layer gives way to the one above it
    for (int j = 1; j < NS; j++) {
      CT[b + j - 1] = CT[b + j];
      CI[b + j - 1] = CI[b + j];
    }
    CN[x] = NS - 1;
  }
  CT[b + CN[x]] = (uint16_t)h;
  CI[b + CN[x]] = (uint16_t)id;
  CN[x]++;
}

static int32_t newId(int32_t sp) {
  const int32_t id = nid;
  nid = (nid + 1) & 65535;
  const int32_t r = id & (NID - 1);
  LS[r] = (uint8_t)sp;
  LB[r] = (uint8_t)bag;
  LM[r] = (uint8_t)(k1 > 255 ? 255 : k1 > 0 ? k1 : 0);  // a byte: 1 would wrap to 0
  return id;
}

// where the spouts stand: spread along the top, each set off its share's middle by up to a third
// of the share for as long as one bag lasts, and wandering in nearly a third of it
static void spouts() {
  const int32_t n = nsp;
  for (int j = 0; j < n; j++) {
    const int32_t c = (2 * j + 1) * 32 * 256 / n + 64 * SJ[j] / n;
    const int32_t amp = 64 * 77 / n;
    const int32_t w = 3 * sin16((int32_t)((PA[j] >> 16) & 65535)) + 2 * sin16((int32_t)((PB[j] >> 16) & 65535));
    int32_t x = c + amp * w / (5 * 16384);
    x = x < 512 ? 512 : x > 15872 ? 15872 : x;
    SX[j] = x;
  }
}

// the drain: how fast a layer's top at height h sinks at a distance from the slot
static void gateTables() {
  const int32_t q = k4;
  const int32_t s0 = 384 + (((q + 256) * 896) >> 9);
  const int32_t v0 = 26 + (((q + 256) * 77) >> 9);
  for (int h = 0; h < 128; h++) {
    const int32_t sg = s0 + h * 77;
    VA[h] = (v0 * isqrt(s0 * 65536 / sg)) >> 8;
    INV[h] = 1048576 / sg;
  }
  gk = q;
}

static void drain() {
  const int32_t x0 = dx0;
  for (int x = 0; x < W; x++) {
    const int b = x * NS, n = CN[x];
    const int32_t dx = x < x0 ? x0 - x : x - x0;
    int32_t prev = 0;
    int w = 0;
    for (int j = 0; j < n; j++) {
      const int32_t h = CT[b + j];
      const int32_t hl = h >> 8;
      const int32_t z = (dx * INV[hl]) >> 8;
      int32_t nh = z >= 64 ? h : h - ((VA[hl] * GT[z]) >> 8);
      if (nh < prev) nh = prev;
      if (nh > prev) {
        CT[b + w] = (uint16_t)nh;
        CI[b + w] = CI[b + j];
        w++;
        prev = nh;
      }
    }
    CN[x] = w;
  }
}

// lay an avalanche's pair at one column
static void deposit(int j, int x) {
  const int32_t px = AX[j], atv = ATV[j];
  const int32_t dx = x < px ? px - x : x - px;
  const int32_t ap = top(px);
  int32_t lb = ap + (atv >> 1) - SLQ * dx;
  if (lb > HMAX) lb = HMAX;
  const int32_t S = top(x);
  if (lb <= S + 8) return;
  const int32_t span = AFT[j] > px ? AFT[j] - px : px - AFT[j];
  const int32_t u = span ? dx * 256 / span : 0;
  int32_t fa = 112 + ((ASG[j] * (128 - u)) >> 8);
  fa = fa < 0 ? 0 : fa > 256 ? 256 : fa;
  // an avalanche carries only so much: a hollow fills over several
  if (lb - S > atv + (atv >> 1)) lb = S + atv + (atv >> 1);
  const int32_t d = lb - S;
  const int32_t la = S + ((d * fa) >> 8);
  if (la > S + 8) push(x, la, AIA[j]);
  if (lb > (la > S + 8 ? la : S) + 8) push(x, lb, AIB[j]);
}

static void newBag() {
  bag = (bag + 1 + rndi(NB - 1)) % NB;
  for (int j = 0; j < NSP; j++) SJ[j] = rndi(180) - 90;
}

// start an avalanche under spout j, down the flank it did not take last time
static void start(int j) {
  int32_t dir = SD[j];
  SD[j] = -dir;
  const int32_t px = SX[j] >> 8;
  if (px + dir < 0 || px + dir >= W) dir = -dir;
  const int32_t atv = k3 <= 0 ? 1792 + ((k3 * 1024) >> 8) : 1792 + ((k3 * 1280) >> 8);
  AD[j] = dir;
  AX[j] = px;
  ASG[j] = k1 < 0 ? -k1 : 0;
  ATV[j] = atv;
  const int32_t ap = top(px);
  int32_t foot = px;
  for (int32_t x = px + dir; x >= 0 && x < W; x += dir) {
    const int32_t dx = x < px ? px - x : x - px;
    if (ap + (atv >> 1) - SLQ * dx <= top(x) + 8) break;
    foot = x;
  }
  AFT[j] = foot;
  AIA[j] = newId(0);
  AIB[j] = newId(1);
  AF[j] = px << 8;
  AN[j] = foot;
  AVK[j] = 64 + rndi(48);
  AV[j] = 1;
  avn++;
  if (avn >= 80) {
    avn = 0;
    newBag();
  }
}

// one tick of spout j's avalanche
static void avalanche(int j) {
  const int32_t a = AV[j];
  if (a == 0) {
    if (SO[j]) start(j);
  } else if (a == 1) {
    const int32_t dir = AD[j], ft = AFT[j] << 8;
    AF[j] += dir * VF;
    if ((dir > 0 && AF[j] >= ft) || (dir < 0 && AF[j] <= ft)) {
      AF[j] = ft;
      AK[j] = ft;
      AV[j] = 2;
    }
  } else if (a == 2) {
    const int32_t dir = AD[j];
    AK[j] -= dir * AVK[j];
    for (;;) {
      const int32_t nx = AN[j];
      const bool reached = dir > 0 ? (nx << 8) >= AK[j] : (nx << 8) <= AK[j];
      if (!reached) break;
      deposit(j, nx);
      if (nx == AX[j]) {
        AV[j] = 3;
        AT[j] = 10 + rndi(24);
        break;
      }
      AN[j] = nx - dir;
    }
  } else {
    if (--AT[j] <= 0) AV[j] = 0;
  }
}

static int32_t maxTop() {
  int32_t m = 0;
  for (int x = 0; x < W; x++) {
    const int32_t t = top(x);
    if (t > m) m = t;
  }
  return m;
}

static void tick() {
  T++;
  for (int j = 0; j < NSP; j++) {
    PA[j] += (uint32_t)FA[j];
    PB[j] += (uint32_t)FB[j];
  }
  spouts();
  // a spout now and then runs dry for a while, as long as another still pours
  int on = 0;
  for (int j = 0; j < nsp; j++) on += SO[j];
  if (on == 0) {
    SO[0] = 1;
    SY0[0] = 0;
    SY1[0] = 0;
  }
  for (int j = 0; j < nsp; j++) {
    if (--SN[j] <= 0) {
      if (SO[j]) {
        int others = 0;
        for (int k = 0; k < nsp; k++)
          if (k != j && SO[k]) others++;
        if (others > 0) {
          SO[j] = 0;
          SN[j] = 360 + rndi(900);
        } else {
          SN[j] = 600 + rndi(1800);
        }
      } else {
        SO[j] = 1;
        SN[j] = 1200 + rndi(2400);
        SY0[j] = 0;
        SY1[j] = 0;
      }
    }
    // the stream's head falls from the spout, and its tail follows when the spout stops
    if (SO[j]) {
      SY1[j] += 384;
      if (SY1[j] > 32768) SY1[j] = 32768;
    } else {
      SY0[j] += 384;
      if (SY0[j] > 32768) SY0[j] = 32768;
    }
  }
  fp = (int32_t)((uint32_t)fp + (uint32_t)VF);
  // the gate
  const int32_t q = k4;
  const int32_t hon = (q > 0 ? 29696 - ((q * 9216) >> 8) : 29696 - ((q * 1024) >> 8)) - hv;
  const int32_t hoff = hon - (q > 0 ? 7168 - ((q * 6656) >> 8) : 7168 - ((q * 8192) >> 8)) - dh;
  // and stays shut a while before it opens again: long at -1, not at all at 1
  const int32_t cmin = q < 0 ? 300 + ((-q * 900) >> 8) : ((256 - q) * 300) >> 8;
  const int32_t mh = maxTop();
  if (!dr && mh >= hon && dc >= cmin) {
    dr = 1;
    if (dc > 300 || dopen == 0) dx0 = 10 + rndi(44);
    dh = q > 0 ? (rndi(36 * 256) * (256 - q)) >> 8 : rndi(36 * 256);
    dopen = 1;
    dtk = 0;
  } else if (dr && (top(dx0) <= hoff || dtk >= 1200)) {
    // shut when the sand over the slot is down, or after twenty seconds at most
    dr = 0;
    if (dtk > 60) {
      newBag();
      avn = 0;
    }
    // the next fill stops at a height of its own
    hv = q > 0 ? (rndi(20 * 256) * (256 - q)) >> 8 : rndi(20 * 256);
    dc = 0;
  }
  if (dr) {
    dtk++;
    drain();
  } else {
    dc++;
  }
  // the avalanches, one under each spout
  for (int j = 0; j < nsp; j++) avalanche(j);
}

// the first bag, poured and drained at once
static void first() {
  for (int j = 0; j < NSP; j++) {
    PA[j] = rnd32();
    PB[j] = rnd32();
    FA[j] = 800000 + rndi(600000);
    FB[j] = 1600000 + rndi(1000000);
    SD[j] = (rnd32() & 1) ? 1 : -1;
    SO[j] = 1;
    SN[j] = 600 + rndi(2400);
    SY0[j] = 0;
    SY1[j] = 32768;
  }
  bag = rndi(NB);
  for (int j = 0; j < NSP; j++) SJ[j] = rndi(180) - 90;
  spouts();
  const int32_t goal = 22528 + rndi(4096);
  for (int i = 0; i < 400 && maxTop() < goal; i++) {
    const int j = i % nsp;
    start(j);
    for (int32_t x = AFT[j];; x -= AD[j]) {
      deposit(j, (int)x);
      if (x == AX[j]) break;
    }
    AV[j] = 0;
  }
  dx0 = 14 + rndi(36);
  for (int t = 0; t < 420; t++) drain();
  dc = 0;
  dopen = 1;
  newBag();
  avn = 0;
}

static void reset() {
  for (int x = 0; x < W; x++) CN[x] = 0;
  T = 0;
  fp = 0;
  nid = 0;
  nsp = 2;
  bag = 0;
  avn = 0;
  dr = 0;
  dx0 = 32;
  dtk = 0;
  dc = 0;
  dopen = 0;
  dh = 0;
  hv = 0;
  for (int j = 0; j < NSP; j++) {
    PA[j] = 0;
    PB[j] = 0;
    FA[j] = 0;
    FB[j] = 0;
    SX[j] = 0;
    SD[j] = 0;
    SJ[j] = 0;
    SO[j] = 0;
    SN[j] = 0;
    SY0[j] = 0;
    SY1[j] = 0;
    AV[j] = AD[j] = AX[j] = AFT[j] = AF[j] = AK[j] = AN[j] = AIA[j] = AIB[j] = 0;
    ATV[j] = ASG[j] = AVK[j] = AT[j] = 0;
  }
}

void setup() {
  consts();
  if (!CT) CT = (uint16_t*)PFMem::alloc(W * NS * 2);
  if (!CI) CI = (uint16_t*)PFMem::alloc(W * NS * 2);
  init = 0;
  acc = 0;
  gk = -9999;
  reset();
}

static bool ready() { return CT && CI; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gritK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &spoutsK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gapK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gateK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(gritK, -256, 256);
  const int32_t k2 = knob256(spoutsK, 256, 1280);
  k3 = knob256(gapK, -256, 256);
  k4 = knob256(gateK, -256, 256);
  const int32_t n = (k2 + 128) >> 8;
  if (n != nsp) {
    for (int j = n; j < NSP; j++) AV[j] = 0;
    nsp = n;
  }
  if (k4 != gk) gateTables();
  if (!init) {
    init = 1;
    first();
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

static inline void tone(int32_t sp, int32_t bg, int32_t lum, int32_t& r, int32_t& g, int32_t& b) {
  const int32_t* c = sp == 0 ? PALE : BAG[bg];
  r = (c[0] * lum) >> 8;
  g = (c[1] * lum) >> 8;
  b = (c[2] * lum) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  for (int x = 0; x < W; x++) {
    const int b = x * NS, n = CN[x];
    const int32_t st = n ? CT[b + n - 1] : 0;
    // the flowing sheet over this column, if an avalanche runs here
    int32_t fl = 0;
    for (int k = 0; k < nsp && !fl; k++) {
      const int32_t a = AV[k];
      if (a != 1 && a != 2) continue;
      const int32_t e = a == 1 ? AF[k] >> 8 : AK[k] >> 8, px = AX[k];
      if (AD[k] > 0 ? x >= px && x <= e : x <= px && x >= e) fl = AD[k];
    }
    // the stream from a spout over this column
    int sw = 0;
    int32_t sy0 = 0, sy1 = 0;
    for (int j = 0; j < nsp; j++) {
      if (SY0[j] >= SY1[j]) continue;
      const int32_t c = SX[j] >> 8;
      int k = 0;
      if (x == c) k = 2;
      else if (x == c + 1 && (SX[j] & 255) >= 128) k = 1;
      else if (x == c - 1 && (SX[j] & 255) < 128) k = 1;
      if (k > sw) {
        sw = k;
        sy0 = SY0[j];
        sy1 = SY1[j];
      }
    }
    const int32_t sh = (int32_t)((uint32_t)(x << 8) - (uint32_t)fl * (uint32_t)fp) >> 8;
    int j = 0;
    for (int y = H - 1; y >= 0; y--) {
      const int32_t hc = ((H - 1 - y) << 8) + 128;
      while (j < n && CT[b + j] <= hc) j++;
      int32_t r = 5, g = 6, bl = 9;
      if (j < n) {
        const uint32_t id = CI[b + j];
        const int ri = (int)(id & (NID - 1));
        const int32_t depth = (CT[b + j] - hc) >> 8;
        const uint32_t hv = hash((id * 0x9e3779b1u) ^ ((uint32_t)(x + 1) * 0x85ebca77u) ^ ((uint32_t)(depth + 1) * 0xc2b2ae3du));
        int32_t sp = LS[ri];
        if ((int32_t)((hv >> 8) & 511) < (int32_t)LM[ri]) sp ^= 1;
        int32_t lum = 196 + (int32_t)(hv & 63);
        if (j == n - 1 && depth == 0) lum += 34;
        if (sp == 0 && (int32_t)((hv >> 20) & 255) < 5) lum += 70;
        tone(sp, LB[ri], lum, r, g, bl);
      } else if (fl && hc < st + FT) {
        // grains sliding down the flank
        const uint32_t hv = hash((uint32_t)sh * 0x85ebca77u ^ (uint32_t)(y + 7) * 0xc2b2ae3du);
        const int32_t lum = 150 + (int32_t)(hv & 127);
        tone(((hv >> 12) & 1) ? 0 : 1, bag, lum, r, g, bl);
      } else if (sw && (y << 8) >= sy0 && (y << 8) < sy1) {
        // the falling stream
        const uint32_t hv = hash((uint32_t)(x + 3) * 0x85ebca77u ^ (uint32_t)(y - ((int32_t)(T * 3u) >> 1)) * 0xc2b2ae3du);
        const bool on = sw == 2 ? (hv & 3) != 0 : (hv & 3) == 0;
        if (on) {
          const int32_t lum = 120 + (int32_t)((hv >> 4) & 127);
          tone(((hv >> 12) & 1) ? 0 : 1, bag, lum, r, g, bl);
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
    }
  }
  PFCanvas::present();
}

}  // namespace StratifiedHeap
