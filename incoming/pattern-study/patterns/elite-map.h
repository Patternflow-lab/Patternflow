// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Elite Map
// Author:  patternflow-lab
// Lineage: MAP-Elites, the quality-diversity algorithm of Jean-Baptiste Mouret and Jeff Clune ("Illuminating search spaces by mapping elites", 2015, from memory); the planar arm with a few joints whose hand position is the behaviour is the standard testbed of that line of work (from memory). The three genome to behaviour maps, the wandering targets, the live re-scoring of elites, the flash, the meteors and the LED rendering are original.
// Twin:    incoming/pattern-study/patterns/elite-map.js (the JavaScript is the source of truth)
//
// The device's copy of Elite Map, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic: genomes are 16-bit
// numbers, the sine is a parabola with one correction step (no table, no libm),
// fitness is a squared distance kept in integers and the one square root a
// frame needs per elite is a bitwise integer one, the clocks count
// microseconds, and every random number is one 32-bit draw, so this draws
// esp_random() where the JavaScript draws Math.random() and matches it LED for
// LED. A step is about 40 integer operations plus six sine pairs on the arm.
// The archive (2048 cells, 8 genes of 16 bits each, a copy for rebinning and
// 18 bytes a cell of colour state) and two 64 by 128 frames sit in PFMem,
// 148 KB in 15 blocks taken once in setup(); the statics are the 768 byte
// colour ramp and a few small arrays, 2.6 KB. A frame is a batch of 2 to 22
// steps, one pass over the elites, a pass over the cells and the LEDs.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace EliteMap {
const char* NAME = "Elite Map";
const char* const KNOB_LABELS[4] = {"Terrain", "Mutation", "Cells", "Drift"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NG = 8;
constexpr int NT = 3;
constexpr int MAXC = 2048;
constexpr int NBIN = 128;

// knobs, opening where the Lab opens them
float kTerrain = 1.0f;
float kMutation = 2.0f;
float kCells = 12.0f;
float kDrift = 0.06f;

static const int NGENES[4] = {0, 6, 8, 8};
static const int SIGQ8[4] = {0, 141, 768, 819};
static const int MEAN[4][8] = {
  {0, 0, 0, 0, 0, 0, 0, 0},
  {32768, 32768, 32768, 32768, 32768, 32768, 32768, 32768},
  {32768, 42598, 42598, 39322, 36044, 32768, 32768, 32768},
  {40632, 32768, 32768, 32768, 19661, 32768, 32768, 32768},
};
static const int ARM_L[6] = {2540, 492, 410, 287, 205, 164};
static const int ROT_M[4] = {1, -3, 5, -7};
static const int ROT_A[4] = {32768, 20972, 7864, 3932};
static const int STOP_POS[7] = {0, 43, 87, 133, 184, 224, 255};
static const int STOP_COL[7][3] = {
  {30, 14, 82}, {74, 20, 128}, {136, 30, 168}, {214, 36, 140}, {255, 110, 40}, {255, 190, 70}, {255, 236, 170}};
static const int EMPTY[3] = {12, 8, 30};

uint8_t RAMP[256 * 3];

// the archive and what is drawn from it
uint16_t* gen = nullptr;
uint16_t* tmp = nullptr;
uint8_t* has = nullptr;
int16_t* list = nullptr;
int16_t* pos = nullptr;
int32_t* val = nullptr;
uint8_t* flash = nullptr;
uint8_t* dying = nullptr;
int16_t* fit = nullptr;
int16_t* jit = nullptr;
uint8_t* cr = nullptr;
uint8_t* cg = nullptr;
uint8_t* cb = nullptr;
uint8_t* fb = nullptr;
uint8_t* snap = nullptr;
bool memOk = false;

int16_t ex[33];
int16_t ey[65];
int32_t child[NG];
int32_t hist[NBIN];
int32_t tau[NT * NG];
int32_t tauT[NT * NG];
int32_t off[NT * NG];
int32_t wv[NT * NG];

int nf = 0, terr = 1, ng = 6, cols = 12, rows = 24, ncell = 288;
int pitch = 0, gapDepth = 0, blur = 0, rate = 0, sigma = 0;
int32_t acc = 0, mt = 14000000, lo = 1638, hi = 7373, xf = 0;
bool snapVal = false, ready = false;
int BX = 0, BY = 0;

inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }
inline int iabs(int a) { return a < 0 ? -a : a; }

inline uint32_t rnd32() { return esp_random(); }

// a draw as a bell: four 7-bit pieces summed, centred, a std of about 74
inline int bell(uint32_t r) {
  return (int)(r & 127u) + (int)((r >> 7) & 127u) + (int)((r >> 14) & 127u) + (int)((r >> 21) & 127u) - 254;
}

// index into n things from one draw
inline int pick(uint32_t r, int n) { return (int)(((uint64_t)r * (uint32_t)n) >> 32); }

int isqrt(int n) {
  int r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// sine of a phase (65536 to the turn) in Q14: a parabola with one correction step
inline int isin(int p) {
  p &= 65535;
  const int t = p & 32767;
  int y = (t * (32768 - t)) >> 14;
  y += ((((y * y) >> 14) - y) * 3686) >> 14;
  return p < 32768 ? y : -y;
}
inline int icos(int p) { return isin(p + 16384); }

// genome -> behaviour, written to BX, BY (Q16 of the panel's width and height)
void behave(int t, const uint16_t* g, int o) {
  if (t == 1) {
    int a = 0, x = 0, y = 0;
    for (int i = 0; i < 6; i++) {
      a = (a + (int)g[o + i] - 32768) & 65535;
      x += ARM_L[i] * icos(a);
      y += ARM_L[i] * isin(a);
    }
    BX = 32768 + (((x >> 12) * 2035) >> 10);
    BY = 32768 + (((y >> 12) * 2035) >> 10);
  } else if (t == 2) {
    const int th = g[o];
    int x = 0, y = 0;
    for (int j = 0; j < 4; j++) {
      const int ph = (ROT_M[j] * th + (j > 0 ? (((int)g[o + 4 + j] - 32768) * 9387) >> 16 : 0)) & 65535;
      const int f = 5243 + (((int)g[o + 1 + j] * 15073) >> 14);
      const int a = (ROT_A[j] * f) >> 16;
      x += (a * icos(ph)) >> 14;
      y += (a * isin(ph)) >> 14;
    }
    BX = 32768 + ((((x - y) >> 1) * 31785) >> 15);
    BY = 32768 + ((((x + y) >> 1) * 31785) >> 15);
  } else {
    const bool low = g[o + 4] > 32768;
    int rho = 2621 + (((int)g[o] * 15729) >> 14) + ((((int)g[o + 7] - 32768) * 3932) >> 16);
    rho = rho < 0 ? 0 : rho > 65535 ? 65535 : rho;
    const int arm = g[o + 2] >= 32768 ? 32768 : 0;
    const int tw = ((rho >> 1) * (31294 + ((((int)g[o + 1] - 32768) * 8343) >> 16))) >> 15;
    const int offs = (((((int)g[o + 3] - 32768) * 13559) >> 16) * (26214 + ((rho * 9830) >> 14))) >> 16;
    const int ang = (arm + (low ? -tw : tw) + offs) & 65535;
    const int rc = (rho * icos(ang)) >> 14, rs = (rho * isin(ang)) >> 14;
    BX = 32768 + (((rc >> 1) * 32571) >> 15) + ((((int)g[o + 5] - 32768) * 3277) >> 16);
    BY = (low ? 48824 : 16712) + (((rs >> 1) * 16253) >> 15) + ((((int)g[o + 6] - 32768) * 1638) >> 16);
  }
}

// squared distance (shifted down by 3 bits a gene) to the nearest of the three targets
inline int dist(const uint16_t* g, int o) {
  int best = 0x7fffffff;
  for (int k = 0; k < NT; k++) {
    int s = 0;
    const int t0 = k * NG;
    for (int i = 0; i < ng; i++) {
      const int d = ((int)g[o + i] - tau[t0 + i]) >> 3;
      s += d * d;
    }
    if (s < best) best = s;
  }
  return best;
}
inline int rmsOf(int s) { return isqrt(s / ng); }
inline int fitOf(int rms) { return 8192 - ((rms * 25395) >> 13); }

inline void addCell(int c) {
  pos[c] = (int16_t)nf;
  list[nf++] = (int16_t)c;
  has[c] = 1;
}
inline void removeCell(int c) {
  const int p = pos[c];
  const int last = list[--nf];
  list[p] = (int16_t)last;
  pos[last] = (int16_t)p;
  has[c] = 0;
}

void clearAll() {
  for (int c = 0; c < MAXC; c++) {
    has[c] = 0;
    flash[c] = 0;
    dying[c] = 0;
    val[c] = 0;
  }
  nf = 0;
}

// the cell a behaviour falls in, or -1
inline int cellOf() {
  if (BX < 0 || BX >= 65536 || BY < 0 || BY >= 65536) return -1;
  return ((BY * rows) >> 16) * cols + ((BX * cols) >> 16);
}

void setGrid(int c0) {
  // keep every elite and put it into the new grid, the fitter one where two meet
  const int n = nf;
  for (int i = 0; i < n; i++) {
    const int c = list[i];
    for (int k = 0; k < NG; k++) tmp[i * NG + k] = gen[c * NG + k];
  }
  clearAll();
  cols = c0;
  rows = c0 * 2;
  ncell = c0 * c0 * 2;
  for (int i = 0; i <= cols; i++) ex[i] = (int16_t)((i * 128 + cols) / (2 * cols));
  for (int j = 0; j <= rows; j++) ey[j] = (int16_t)((j * 128 + cols) / (2 * cols));
  pitch = (64 * 256) / cols;
  gapDepth = imax(0, imin(256, ((pitch - 742) * 256) / 307));
  blur = imax(0, imin(115, ((922 - pitch) * 256) / 410));
  rate = 60 + (ncell * 3) / 10;
  for (int i = 0; i < n; i++) {
    behave(terr, tmp, i * NG);
    const int c = cellOf();
    if (c < 0) continue;
    if (!has[c]) {
      addCell(c);
      for (int k = 0; k < NG; k++) gen[c * NG + k] = tmp[i * NG + k];
    } else if (dist(tmp, i * NG) < dist(gen, c * NG)) {
      for (int k = 0; k < NG; k++) gen[c * NG + k] = tmp[i * NG + k];
    }
  }
  snapVal = true;
}

void seed() {
  uint16_t g[NG];
  for (int tries = 0; tries < 80; tries++) {
    for (int i = 0; i < NG; i++) {
      const int v = MEAN[terr][i] + (bell(rnd32()) * 9175) / 74;
      g[i] = (uint16_t)(v < 1311 ? 1311 : v > 64224 ? 64224 : v);
    }
    behave(terr, g, 0);
    if (BX >= 3277 && BX < 62259 && BY >= 3277 && BY < 62259) break;
  }
  int c = cellOf();
  if (c < 0) c = (rows >> 1) * cols + (cols >> 1);
  for (int k = 0; k < NG; k++) gen[c * NG + k] = g[k];
  addCell(c);
  val[c] = 32768;
}

// three targets, each a pose of its own around the terrain's resting pose
void newTargets() {
  for (int j = 0; j < NT * NG; j++) off[j] = (bell(rnd32()) * 9830) / 74;
}

void targetAt(int us, int drift16) {
  const int amp = 12583 + ((drift16 * 23593) >> 16);
  const int spd = 1100 + ((drift16 * 1153) >> 16);
  const int rev = (us * spd) / 187500;
  const int kick = (isqrt(2 * rev * 65536) * 36045) >> 16;
  for (int n = 0; n < NT; n++) {
    for (int i = 0; i < ng; i++) {
      const int j = n * NG + i;
      int w = wv[j];
      w += -((w * rev) >> 16) + (kick * bell(rnd32())) / 74;
      w = w < -85197 ? -85197 : w > 85197 ? 85197 : w;
      wv[j] = w;
      const int v = MEAN[terr][i] + off[j] + (((w >> 1) * amp) >> 15);
      tauT[j] = v < 1966 ? 1966 : v > 63570 ? 63570 : v;
    }
  }
}

inline int tnorm(int f13) {
  const int span = imax(983, hi - lo);
  const int t = ((f13 - lo) * 65536) / span;
  return t < 0 ? 0 : t > 65535 ? 65535 : t;
}

void step() {
  const int pc = list[pick(rnd32(), nf)];
  const int po = pc * NG;
  jit[pc] = (int16_t)((bell(rnd32()) * 5900) / 74);
  const int hit = pick(rnd32(), ng);
  for (int i = 0; i < ng; i++) {
    const uint32_t r = rnd32();
    int v = gen[po + i];
    if (i == hit || (r >> 31)) {
      v += (bell(r) * sigma) / 74;
      if (v < 0) v = -v;
      if (v > 65535) v = 131070 - v;
      v = v < 0 ? 0 : v > 65535 ? 65535 : v;
    }
    child[i] = v;
  }
  uint16_t G[NG];
  for (int i = 0; i < ng; i++) G[i] = (uint16_t)child[i];
  for (int i = ng; i < NG; i++) G[i] = 0;
  behave(terr, G, 0);
  const int c = cellOf();
  if (c < 0) return;
  const int sc = dist(G, 0);
  if (!has[c]) {
    addCell(c);
    for (int k = 0; k < NG; k++) gen[c * NG + k] = G[k];
    flash[c] = 255;
    dying[c] = 0;
    val[c] = tnorm(fitOf(rmsOf(sc)));
  } else {
    const int se = dist(gen, c * NG);
    if (sc < se) {
      for (int k = 0; k < NG; k++) gen[c * NG + k] = G[k];
      const int gain = ((rmsOf(se) - rmsOf(sc)) * 25395) >> 13;
      int fl = 77 + (gain >> 3);
      fl = fl > 255 ? 255 : fl;
      if (fl > flash[c]) flash[c] = (uint8_t)fl;
    }
  }
}

void meteor() {
  if (nf < 40) return;
  const int c0 = list[pick(rnd32(), nf)];
  const int mx = c0 % cols, my = c0 / cols;
  const uint32_t r = rnd32();
  int rq = 1966 + (int)((((r >> 16) * 3769u) >> 16));
  const int reach = (isqrt(nf * 20861) * pitch) >> 8;
  const int rmax = ((reach * 141) >> 8) + 768;
  if (rq > rmax) rq = rmax;
  const int64_t r2 = (int64_t)rq * rq, p2 = (int64_t)pitch * pitch;
  for (int i = nf - 1; i >= 0; i--) {
    if (nf <= 12) break;
    const int c = list[i];
    const int dx = (c % cols) - mx, dy = (c / cols) - my;
    if ((int64_t)(dx * dx + dy * dy) * p2 < r2) {
      removeCell(c);
      dying[c] = 255;
      flash[c] = 255;
    }
  }
}

// one slice of simulated time: the targets, a batch of steps, the meteor clock
void sim(int us, int drift16, bool direct) {
  targetAt(us, drift16);
  const int a = direct ? 65536 : imin(65536, (us * 262) / 1000);
  for (int j = 0; j < NT * NG; j++) {
    if (a >= 65536) tau[j] = tauT[j];
    else tau[j] += ((tauT[j] - tau[j]) * a) >> 16;
  }
  acc += rate * us;
  const int n = acc / 1000000;
  acc -= n * 1000000;
  if (nf > 0)
    for (int i = 0; i < n; i++) step();
  mt -= us;
  if (mt <= 0) {
    meteor();
    mt = 9000000 + (int32_t)(rnd32() >> 12) * 29;
  }
}

// fitness for every elite, and the smoothed 4th to 98.5th percentile the colours are stretched between
void normalise(int us, bool direct) {
  if (nf < 2) return;
  for (int b = 0; b < NBIN; b++) hist[b] = 0;
  for (int i = 0; i < nf; i++) {
    const int c = list[i];
    const int f = fitOf(rmsOf(dist(gen, c * NG)));
    fit[c] = (int16_t)f;
    int b = ((f + 4915) * 128) / 13107;
    b = b < 0 ? 0 : b > NBIN - 1 ? NBIN - 1 : b;
    hist[b]++;
  }
  int a = 0, nlo = -4915, nhi = 8192;
  bool gotLo = false;
  const int qlo = (nf * 41) >> 10, qhi = (nf * 1009) >> 10;
  for (int b = 0; b < NBIN; b++) {
    a += hist[b];
    if (!gotLo && a >= qlo) {
      nlo = -4915 + (b * 13107) / 128;
      gotLo = true;
    }
    if (a >= qhi) {
      nhi = -4915 + ((b + 1) * 13107) / 128;
      break;
    }
  }
  if (nhi < nlo + 983) nhi = nlo + 983;
  if (direct) {
    lo = nlo;
    hi = nhi;
  } else {
    const int k = (us * 2863) >> 16;
    lo += ((nlo - lo) * k) >> 16;
    hi += ((nhi - hi) * k) >> 16;
  }
}

void setup() {
  for (int i = 0; i < 256; i++) {
    int s = 0;
    while (s < 5 && i > STOP_POS[s + 1]) s++;
    const int span = STOP_POS[s + 1] - STOP_POS[s];
    for (int c = 0; c < 3; c++)
      RAMP[i * 3 + c] = (uint8_t)(STOP_COL[s][c] + (((STOP_COL[s + 1][c] - STOP_COL[s][c]) * (i - STOP_POS[s])) / span));
  }
  gen = (uint16_t*)PFMem::alloc(MAXC * NG * sizeof(uint16_t));
  tmp = (uint16_t*)PFMem::alloc(MAXC * NG * sizeof(uint16_t));
  has = (uint8_t*)PFMem::alloc(MAXC);
  list = (int16_t*)PFMem::alloc(MAXC * sizeof(int16_t));
  pos = (int16_t*)PFMem::alloc(MAXC * sizeof(int16_t));
  val = (int32_t*)PFMem::alloc(MAXC * sizeof(int32_t));
  flash = (uint8_t*)PFMem::alloc(MAXC);
  dying = (uint8_t*)PFMem::alloc(MAXC);
  fit = (int16_t*)PFMem::alloc(MAXC * sizeof(int16_t));
  jit = (int16_t*)PFMem::alloc(MAXC * sizeof(int16_t));
  cr = (uint8_t*)PFMem::alloc(MAXC);
  cg = (uint8_t*)PFMem::alloc(MAXC);
  cb = (uint8_t*)PFMem::alloc(MAXC);
  fb = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  snap = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  memOk = gen && tmp && has && list && pos && val && flash && dying && fit && jit && cr && cg && cb && fb && snap;
}

// play `seconds` of growth at once (more when Mutation is small, up to `cap`), then settle the colours where they are
void warm(int seconds, int cap, int drift16, int slow) {
  const int us = 50000;
  const int n = imin(cap * 20, (seconds * 20 * slow) >> 8);
  const int hold = n - 400;
  for (int i = 0; i < n; i++) {
    if (i >= hold && mt < 1000000) mt = 1000000;
    sim(us, drift16, true);
  }
  mt = 9000000 + (int32_t)(rnd32() >> 12) * 5;
  normalise(us, true);
  snapVal = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kTerrain, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kMutation, 1.0f, 8.0f, 7.0f / 48.0f);
  PFParams::apply(input, 2, &kCells, 12.0f, 32.0f, 20.0f / 48.0f);
  PFParams::apply(input, 3, &kDrift, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!memOk) return;

  int us = (int)(dt * 1000000.0f + 0.5f);
  if (us > 50000) us = 50000;
  if (us <= 0) us = 33333;
  const int terrK = PFMath::ifloor(kTerrain * 256.0f + 0.5f);
  const int terrR = (terrK + 128) >> 8;
  const int k2q = PFMath::ifloor(kMutation * 256.0f + 0.5f);
  const int cn = imax(12, imin(32, PFMath::ifloor(kCells + 0.5f)));
  const int drift16 = PFMath::ifloor(kDrift * 65536.0f + 0.5f);

  // Mutation: 0.02 x K^1.25 of the gene range, times the terrain's scale, Q16
  const int s1 = isqrt(k2q << 8), s2 = isqrt(s1 << 8);
  const int p125 = (k2q * s2) >> 8;
  const int slow = imax(256, 155904 / p125);

  if (!ready) {
    ready = true;
    terr = terrR;
    ng = NGENES[terr];
    sigma = (p125 * SIGQ8[terr]) / 50;
    setGrid(cn);
    for (int j = 0; j < NT * NG; j++) wv[j] = (bell(rnd32()) * 36045) / 74;
    newTargets();
    targetAt(50000, drift16);
    for (int j = 0; j < NT * NG; j++) tau[j] = tauT[j];
    seed();
    warm(75, 300, drift16, slow);
  } else if (terrR != terr && iabs(terrK - terr * 256) > 143) {
    memcpy(snap, fb, FRAME_W * FRAME_H * 3);
    xf = 65535;
    terr = terrR;
    ng = NGENES[terr];
    sigma = (p125 * SIGQ8[terr]) / 50;
    clearAll();
    newTargets();
    targetAt(50000, 0);
    for (int j = 0; j < NT * NG; j++) tau[j] = tauT[j];
    seed();
    warm(15, 75, drift16, slow);
  } else if (cn != cols) {
    setGrid(cn);
    normalise(us, true);
  }

  sigma = (p125 * SIGQ8[terr]) / 50;
  sim(us, drift16, false);
  normalise(us, false);

  // colours
  const int span = imax(983, hi - lo);
  const int ease = (us * 30065) >> 16, fadeF = (us * 67) >> 16, fadeD = (us * 49) >> 16;
  const bool snapAll = snapVal;
  snapVal = false;
  for (int c = 0; c < ncell; c++) {
    int r, g, b;
    if (has[c]) {
      int t = (((fit[c] - lo) * 65536) / span) + jit[c];
      t = t < 0 ? 0 : t > 65535 ? 65535 : t;
      if (snapAll) val[c] = t;
      else val[c] += ((t - val[c]) * ease) >> 16;
      int tv = val[c];
      if (blur > 0) {
        // fine cells lean toward their filled neighbours so a large Mutation does not scatter into confetti
        const int x = c % cols;
        int sum = 0, cnt = 0;
        if (x > 0 && has[c - 1]) { sum += val[c - 1]; cnt++; }
        if (x < cols - 1 && has[c + 1]) { sum += val[c + 1]; cnt++; }
        if (c >= cols && has[c - cols]) { sum += val[c - cols]; cnt++; }
        if (c + cols < ncell && has[c + cols]) { sum += val[c + cols]; cnt++; }
        if (cnt > 0) tv += (((sum / cnt) - tv) * blur) >> 8;
      }
      const int i = (tv >> 8) * 3;
      r = RAMP[i]; g = RAMP[i + 1]; b = RAMP[i + 2];
    } else {
      r = EMPTY[0]; g = EMPTY[1]; b = EMPTY[2];
      const int d = dying[c];
      if (d > 0) {
        const int i = (val[c] >> 8) * 3;
        r += ((RAMP[i] - r) * d) >> 8; g += ((RAMP[i + 1] - g) * d) >> 8; b += ((RAMP[i + 2] - b) * d) >> 8;
        dying[c] = (uint8_t)(d > fadeD ? d - fadeD : 0);
      }
    }
    const int fl = flash[c];
    if (fl > 0) {
      const int m = (153 * fl) >> 8;
      r += ((255 - r) * m) >> 8; g += ((255 - g) * m) >> 8; b += ((255 - b) * m) >> 8;
      flash[c] = (uint8_t)(fl > fadeF ? fl - fadeF : 0);
    }
    cr[c] = (uint8_t)r; cg[c] = (uint8_t)g; cb[c] = (uint8_t)b;
  }
  if (xf > 0) {
    const int dec = (us * 7158) >> 16;
    xf = xf > dec ? xf - dec : 0;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!memOk || !ready) {
    PFCanvas::present();
    return;
  }
  const int keep = 256 - gapDepth;
  for (int j = 0; j < rows; j++) {
    const int y0 = ey[j], y1 = ey[j + 1];
    for (int i = 0; i < cols; i++) {
      const int c = j * cols + i;
      const int x0 = ex[i], x1 = ex[i + 1];
      const int r = cr[c], g = cg[c], b = cb[c];
      for (int y = y0; y < y1; y++) {
        const bool gy = y == y1 - 1;
        int o = (y * FRAME_W + x0) * 3;
        for (int x = x0; x < x1; x++) {
          const int m = gy || x == x1 - 1 ? keep : 256;
          fb[o++] = (uint8_t)((r * m) >> 8);
          fb[o++] = (uint8_t)((g * m) >> 8);
          fb[o++] = (uint8_t)((b * m) >> 8);
        }
      }
    }
  }
  const int xf8 = xf >> 8;
  const int e = (xf8 * xf8 * (768 - 2 * xf8)) >> 16;
  int o = 0;
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++, o += 3) {
      int r = fb[o], g = fb[o + 1], b = fb[o + 2];
      if (e > 0) {
        r += ((snap[o] - r) * e) >> 8;
        g += ((snap[o + 1] - g) * e) >> 8;
        b += ((snap[o + 2] - b) * e) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace EliteMap
