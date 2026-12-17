// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Breakthrough
// Author:  patternflow-lab
// Lineage: the MEGA-plate (Microbial Evolution and Growth Arena) of Michael Baym, Tami Lieberman, Roy Kishony and colleagues (Science, 2016), a plate 60 by 120 cm whose bands of agar each held about ten times more antibiotic than the last, where E. coli crossed them in about eleven days, from memory; original code, pattern round 575
// Twin:    incoming/pattern-study/patterns/breakthrough.js (the JavaScript is the source of truth)
//
// The device's copy of Breakthrough, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The plate is 256 rows of 64 LEDs kept as a ring, five byte planes and
// one of 16-bit pressure, 112 KB that setup() takes from PFMem with the
// queue of a tick's colonisations. A tick ages one row in eight and looks
// at the empty LEDs from the highest colony down to the bottom of the view,
// eight neighbours each, skipping every row that is already full, so it
// costs what the front and the gaps behind it hold, not what the panel
// holds. A frame works out 129 rows of colour from the planes with a few
// multiplies an LED and blends each pair once; an LED's grain and growth zone
// are multiplied once, when it is taken, and kept in a byte plane. A taken LED
// is given to one of its neighbours by a hash, not a random draw, so the draws
// stay where the JavaScript makes them. Every number is an integer;
// the tables are built from integers in setup() so the JavaScript builds the
// same ones. No libm call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Breakthrough {
const char* NAME = "Breakthrough";
const char* const KNOB_LABELS[4] = {"Dose", "Bands", "Mutate", "Swim"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int RW = 256;
constexpr int32_t TICK_US = 33333;
constexpr int PREWARM = 2250;
constexpr int32_t BANDH[5] = {64, 44, 32, 25, 20};
constexpr int QMAX = 2048;
constexpr int32_t THB = 22000;
constexpr int32_t VIEW_FRONT = 34;
constexpr int32_t HUE_LO = 560;
constexpr int32_t HUE_HI = 1480;

// knobs, opening where the Lab opens them
float doseK = 0.0f;
float bandsK = 2.0f;
float mutateK = 0.0f;
float swimK = 0.06f;

static int32_t P2[256];
static int16_t SIN[1024];
static int32_t SS8[9];
static int32_t RCP[256];
static int16_t WB[256];
static int16_t BRT[256];
static int32_t ZN[16];

// the plate, W x RW each, from PFMem
static uint8_t* own = nullptr;
static uint8_t* age = nullptr;
static uint8_t* nz = nullptr;
static uint8_t* btm = nullptr;
static uint8_t* cand = nullptr;
static uint16_t* pres = nullptr;
// the queue of one tick's colonisations, from PFMem
static int32_t* qi = nullptr;
static int32_t* qy = nullptr;
static uint8_t* ql = nullptr;
static uint8_t* qm = nullptr;

static int32_t emp[RW];
// lineages
static int32_t lres[256], lhue[256], lsat[256], lval[256], lcnt[256], lr[256], lg[256], lb[256];

static int32_t rowA[W * 3], rowB[W * 3];

static int init = 0;
static int32_t acc = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t nxt = 1, VT = 0, LT = 0, FR = 0;
static int32_t bh = 32, c0 = 256, leak1 = 0, leak2 = 0, pm = 0, spd = 256, jit = 100, dz = 256;

static inline uint32_t rnd32() { return esp_random(); }


static inline int32_t pow2q(int32_t e) {
  const int32_t n = e >> 8;
  const int32_t v = P2[e & 255];
  return n >= 0 ? v << n : v >> -n;
}

static inline int32_t hash8(int32_t a, int32_t b) {
  uint32_t h = ((uint32_t)a * 0x9e3779b1u) ^ ((uint32_t)b * 0x85ebca77u);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return (int32_t)(h >> 24);
}

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd() >> 16) * (uint32_t)n) >> 16); }

// an LED's fixed shade once taken: its grain times the zone it grew in
static inline int32_t shade(int32_t x, int32_t wy, int32_t t) {
  return ((216 + (hash8(x, wy) >> 3)) * ZN[(t >> 2) & 15]) >> 8;
}

static void consts() {
  P2[0] = 65536;
  for (int i = 1; i < 256; i++) P2[i] = (int32_t)(((int64_t)P2[i - 1] * 65714) / 65536);
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i <= 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) / 512;
  RCP[0] = 0;
  for (int n = 1; n < 256; n++) RCP[n] = 65536 / n;
  const int32_t w0[6] = {210, 140, 86, 48, 22, 8};
  for (int a = 0; a < 256; a++) {
    WB[a] = (int16_t)(a < 6 ? w0[a] : 0);
    BRT[a] = (int16_t)(a <= 4 ? 240 : a <= 60 ? 240 - ((a - 4) * 100) / 56 : 140 - ((a - 60) * 44) / 195);
  }
  for (int z = 0; z < 16; z++) ZN[z] = 256 - (z * z * 96) / 225;
}

// hue of 1536, saturation and value of 255, to the lineage's colour
static void paint(int id) {
  int32_t h = lhue[id] % 1536;
  if (h < 0) h += 1536;
  const int32_t sat = lsat[id], v = lval[id];
  const int32_t sec = h >> 8, f = h & 255;
  const int32_t p = (v * (256 - sat)) >> 8;
  const int32_t q = (v * (256 - ((sat * f) >> 8))) >> 8;
  const int32_t t = (v * (256 - ((sat * (256 - f)) >> 8))) >> 8;
  int32_t r, g, b;
  if (sec == 0) { r = v; g = t; b = p; }
  else if (sec == 1) { r = q; g = v; b = p; }
  else if (sec == 2) { r = p; g = v; b = t; }
  else if (sec == 3) { r = p; g = q; b = v; }
  else if (sec == 4) { r = t; g = p; b = v; }
  else { r = v; g = p; b = q; }
  lr[id] = r;
  lg[id] = g;
  lb[id] = b;
}

static inline int32_t band(int32_t wy) { return wy >= 0 ? 0 : 1 + (-1 - wy) / bh; }

// the agar's softness at a spot: noise on an 8 LED lattice and a little per LED
static int32_t soft(int32_t x, int32_t wy) {
  const int32_t cx = x >> 3, cy = wy >> 3, fx = SS8[x & 7], fy = SS8[wy & 7];
  const int32_t a = hash8(cx, cy), b = hash8(cx + 1, cy), c = hash8(cx, cy + 1), d = hash8(cx + 1, cy + 1);
  const int32_t top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
  int32_t n = (top * 256 + (bot - top) * fy) >> 16;
  n += (hash8(x + 977, wy) - 128) >> 2;
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

// a fresh row of plate at wy, in the ring slot of the row that falls off the bottom
static void newRow(int32_t wy) {
  const int r0 = (wy & 255) * W;
  for (int x = 0; x < W; x++) {
    const int i = r0 + x;
    const int o = own[i];
    if (o) lcnt[o]--;
    own[i] = 0;
    age[i] = 0;
    btm[i] = 0;
    pres[i] = 0;
    cand[i] = 0;
    nz[i] = (uint8_t)soft(x, wy);
  }
  emp[wy & 255] = W;
}

static int newLin(int parent, int32_t dres) {
  int id = 0;
  for (int n = 0; n < 255; n++) {
    const int c = 1 + ((nxt + n) % 255);
    if (lcnt[c] == 0) {
      id = c;
      break;
    }
  }
  if (!id) return parent;
  nxt = id;
  lres[id] = lres[parent] + dres;
  // a mutant's hue jumps 37 to 98 degrees from its parent's, either way
  const uint32_t a = rnd();
  const int32_t mag = 160 + (int32_t)(((a >> 24) * 260) >> 8);
  int32_t h = lhue[parent] + ((a & 0x10000u) ? -mag : mag);
  if (h < HUE_LO) h = 2 * HUE_LO - h;
  if (h > HUE_HI) h = 2 * HUE_HI - h;
  lhue[id] = h;
  const uint32_t b = rnd();
  lsat[id] = 150 + (int32_t)(((b >> 24) * 80) >> 8);
  lval[id] = 222 + (int32_t)((b >> 16) & 31);
  paint(id);
  return id;
}

static void first() {
  rs = rnd32() | 1u;
  rs = rs ^ (rnd32() & 0xffff0000u);
  if (rs == 0) rs = 1;
  VT = -100 * 256;
  LT = (VT >> 8) - 96;
  for (int32_t wy = LT; wy < LT + RW; wy++) newRow(wy);
  // four founders across the bottom of the plate
  int fid[4] = {0, 0, 0, 0};
  for (int f = 0; f < 4; f++) {
    const int id = f + 1;
    lres[id] = 0;
    lhue[id] = 760 + (int32_t)(((rnd() >> 24) * 160) >> 8);
    lsat[id] = 140 + (int32_t)((rnd() >> 24) & 31);
    lval[id] = 232;
    paint(id);
    fid[f] = id;
  }
  nxt = 5;
  const int32_t cut = 10 + rndi(44);
  for (int32_t wy = 0; wy < 6; wy++) {
    const int r0 = (wy & 255) * W;
    for (int x = 0; x < W; x++) {
      const int f = (((x + cut) * 4) >> 6) & 3;
      const int i = r0 + x;
      own[i] = (uint8_t)fid[f];
      age[i] = 255;
      btm[i] = (uint8_t)shade(x, wy, 0);
      lcnt[fid[f]]++;
      emp[wy & 255]--;
    }
  }
  FR = 0;
}

static inline void look(int j, int32_t w, int32_t k, int32_t& ac, int32_t& best, int32_t& bcap, int32_t& bres,
                        int32_t& par, int32_t& pa) {
  const int L = own[j];
  if (!L) return;
  const int32_t d = k - lres[L];
  const int32_t cap = d < 0 || k == 0 ? 256 : d == 0 ? c0 : d == 1 ? leak1 : d == 2 ? leak2 : 0;
  if (cap) {
    ac += w * cap;
    if (cap > bcap || (cap == bcap && lres[L] > bres)) {
      bcap = cap;
      best = L;
      bres = lres[L];
    }
  }
  if (d >= 1 && !par) {
    par = L;
    pa = age[j];
  }
}

static inline int32_t capOf(int32_t k, int L) {
  const int32_t d = k - lres[L];
  return d < 0 || k == 0 ? 256 : d == 0 ? c0 : d == 1 ? leak1 : d == 2 ? leak2 : 0;
}

// the neighbour of empty LED i that takes it: of those pushing hardest, one drawn by weight
// with a hash of the LED and the tick, so the boundary between two lineages that grow side by
// side wanders the way the sector boundaries of a real colony do
static int pick(int i, int x, int r0, int rm, int rp, int32_t k, int32_t bcap) {
  int js[8];
  int32_t ws[8];
  int n = 0;
  js[n] = rp + x; ws[n++] = 5;
  if (x > 0) { js[n] = r0 + x - 1; ws[n++] = 5; }
  if (x < W - 1) { js[n] = r0 + x + 1; ws[n++] = 5; }
  js[n] = rm + x; ws[n++] = 5;
  if (x > 0) { js[n] = rp + x - 1; ws[n++] = 3; }
  if (x < W - 1) { js[n] = rp + x + 1; ws[n++] = 3; }
  if (x > 0) { js[n] = rm + x - 1; ws[n++] = 3; }
  if (x < W - 1) { js[n] = rm + x + 1; ws[n++] = 3; }
  int32_t tw = 0;
  int L = 0;
  for (int q = 0; q < n; q++) {
    const int N = own[js[q]];
    if (N && capOf(k, N) == bcap) {
      tw += ws[q];
      L = N;
    }
  }
  int32_t r = (hash8(i, T) * tw) >> 8;
  for (int q = 0; q < n; q++) {
    const int N = own[js[q]];
    if (N && capOf(k, N) == bcap) {
      r -= ws[q];
      if (r < 0) return N;
      L = N;
    }
  }
  return L;
}

static void step() {
  T++;
  // age one row in eight each tick
  for (int r = T & 7; r < RW; r += 8) {
    const int r0 = r * W;
    for (int x = 0; x < W; x++) {
      const int i = r0 + x;
      if (own[i] && age[i] < 255) age[i]++;
    }
  }
  const int32_t vt = VT >> 8;
  int32_t ys = FR - 1;
  if (ys < LT + 1) ys = LT + 1;
  int32_t ye = vt + H + 8;
  if (ye > LT + RW - 2) ye = LT + RW - 2;
  int nq = 0;
  for (int32_t wy = ys; wy <= ye; wy++) {
    const int r = wy & 255;
    if (emp[r] == 0) continue;
    const int32_t k = band(wy);
    const int r0 = r * W, rm = ((wy - 1) & 255) * W, rp = ((wy + 1) & 255) * W;
    for (int x = 0; x < W; x++) {
      const int i = r0 + x;
      if (own[i]) continue;
      int32_t ac = 0, best = 0, bcap = 0, bres = -1, par = 0, pa = 0;
      look(rp + x, 5, k, ac, best, bcap, bres, par, pa);
      if (x > 0) look(r0 + x - 1, 5, k, ac, best, bcap, bres, par, pa);
      if (x < W - 1) look(r0 + x + 1, 5, k, ac, best, bcap, bres, par, pa);
      look(rm + x, 5, k, ac, best, bcap, bres, par, pa);
      if (x > 0) look(rp + x - 1, 3, k, ac, best, bcap, bres, par, pa);
      if (x < W - 1) look(rp + x + 1, 3, k, ac, best, bcap, bres, par, pa);
      if (x > 0) look(rm + x - 1, 3, k, ac, best, bcap, bres, par, pa);
      if (x < W - 1) look(rm + x + 1, 3, k, ac, best, bcap, bres, par, pa);
      if (par && nq < QMAX) {
        // the longer the parent has sat at the edge, the more cells have piled up there to
        // mutate: the chance grows with the square of its age, up to 48 age steps
        const int32_t aa = pa < 48 ? pa * pa : 2304;
        if (rnd() < (uint32_t)(((pm >> 4) * aa) >> 4)) {
          qi[nq] = i;
          qy[nq] = wy;
          ql[nq] = (uint8_t)par;
          qm[nq] = 1;
          nq++;
          continue;
        }
      }
      if (ac) {
        const int32_t p = pres[i] + ((ac * spd) >> 8);
        const int32_t th = (THB * (256 + (((nz[i] - 128) * jit) >> 7))) >> 8;
        if (p >= th && nq < QMAX) {
          qi[nq] = i;
          qy[nq] = wy;
          ql[nq] = (uint8_t)pick(i, x, r0, rm, rp, k, bcap);
          qm[nq] = 0;
          nq++;
        } else {
          pres[i] = (uint16_t)(p > 65535 ? 65535 : p);
          cand[i] = (uint8_t)best;
        }
      }
    }
  }
  for (int q = 0; q < nq; q++) {
    const int i = qi[q];
    const int32_t wy = qy[q];
    int L = ql[q];
    if (qm[q]) {
      const uint32_t j = rnd() >> 24;
      L = newLin(L, j < 4 ? 3 : j < 11 ? 2 : 1);
    }
    own[i] = (uint8_t)L;
    age[i] = 0;
    btm[i] = (uint8_t)shade(i & 63, wy, T);
    pres[i] = 0;
    lcnt[L]++;
    emp[wy & 255]--;
    if (wy < FR) FR = wy;
  }
  // the view eases up to keep the highest colony near the top, and the plate below drops off
  const int32_t tgt = (FR - VIEW_FRONT) * 256;
  if (tgt < VT) {
    const int32_t diff = VT - tgt;
    int32_t st = diff >> 4;
    st = st < 24 ? 24 : st > 160 ? 160 : st;
    VT -= st < diff ? st : diff;
  }
  const int32_t lt = (VT >> 8) - 96;
  while (LT > lt) {
    LT--;
    newRow(LT);
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static void setKnobs() {
  const int32_t d = knob256(doseK, -256, 256) + 256;
  int32_t nb = (knob256(bandsK, 0, 1024) + 128) >> 8;
  if (nb > 4) nb = 4;
  const int32_t mz = knob256(mutateK, -256, 256) + 256;
  const int32_t sz = knob256(swimK, -256, 256) + 256;
  dz = d;
  bh = BANDH[nb];
  // above the middle the drug taxes a lineage that only just covers its band: it grows at
  // down to 106/256 of the plain speed there, while one more resistant than it needs does not
  c0 = d > 256 ? 256 - (((d - 256) * 150) >> 8) : 256;
  leak1 = d < 256 ? ((256 - d) * 170) >> 8 : 0;
  leak2 = d < 128 ? ((128 - d) * 140) >> 7 : 0;
  pm = (pow2q(((mz - 256) * 5) >> 1) * 3282) >> 8;
  spd = 110 + ((sz * 300) >> 9);
  jit = 40 + (((512 - sz) * 200) >> 9);
}

static void reset() {
  T = 0;
  nxt = 1;
  VT = 0;
  LT = 0;
  FR = 0;
  for (int i = 0; i < RW; i++) emp[i] = 0;
  for (int i = 0; i < 256; i++) lres[i] = lhue[i] = lsat[i] = lval[i] = lcnt[i] = lr[i] = lg[i] = lb[i] = 0;
  for (int i = 0; i < W * 3; i++) rowA[i] = rowB[i] = 0;
  if (own) {
    memset(own, 0, (size_t)W * RW);
    memset(age, 0, (size_t)W * RW);
    memset(nz, 0, (size_t)W * RW);
    memset(btm, 0, (size_t)W * RW);
    memset(cand, 0, (size_t)W * RW);
    memset(pres, 0, (size_t)W * RW * 2);
  }
}

void setup() {
  consts();
  if (!own) own = (uint8_t*)PFMem::alloc((size_t)W * RW);
  if (!age) age = (uint8_t*)PFMem::alloc((size_t)W * RW);
  if (!nz) nz = (uint8_t*)PFMem::alloc((size_t)W * RW);
  if (!btm) btm = (uint8_t*)PFMem::alloc((size_t)W * RW);
  if (!cand) cand = (uint8_t*)PFMem::alloc((size_t)W * RW);
  if (!pres) pres = (uint16_t*)PFMem::alloc((size_t)W * RW * 2);
  if (!qi) qi = (int32_t*)PFMem::alloc((size_t)QMAX * 4);
  if (!qy) qy = (int32_t*)PFMem::alloc((size_t)QMAX * 4);
  if (!ql) ql = (uint8_t*)PFMem::alloc((size_t)QMAX);
  if (!qm) qm = (uint8_t*)PFMem::alloc((size_t)QMAX);
  init = 0;
  acc = 0;
  reset();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &doseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bandsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &mutateK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &swimK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!own || !age || !nz || !btm || !cand || !pres || !qi || !qy || !ql || !qm) return;
  setKnobs();
  if (!init) {
    init = 1;
    first();
    for (int t = 0; t < PREWARM; t++) step();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK_US) {
    acc -= TICK_US;
    step();
  }
}

// the colours of one row of plate, into out
static void rowColours(int32_t wy, int32_t* out) {
  const int r0 = (wy & 255) * W;
  const int32_t k = band(wy), ku = band(wy - 1);
  const bool edge = ku != k;
  const int32_t hold = 256 - ((leak1 * 3) >> 1);
  // the three rows under the top edge of this row's band, where cells pile up when held
  const int32_t top = k == 0 ? 0 : -k * bh;
  const int32_t dd = wy - top;
  const int32_t DF = dd == 0 ? 256 : dd == 1 ? 150 : dd == 2 ? 70 : 0;
  const int ra = ((top - 1) & 255) * W, re = (top & 255) * W;
  const int32_t kup = band(top - 1);
  for (int x = 0; x < W; x++) {
    const int i = r0 + x;
    const int L = own[i];
    int32_t r, g, b;
    if (L) {
      const int32_t a = age[i];
      const int32_t br = (BRT[a] * btm[i]) >> 8;
      r = (lr[L] * br) >> 8;
      g = (lg[L] * br) >> 8;
      b = (lb[L] * br) >> 8;
      int32_t wb = WB[a];
      if (DF && hold > 0 && own[ra + x] == 0 && own[re + x] && kup > lres[L]) {
        // held under the edge of a band: piled up and brighter, more so the longer the edge
        // cell has waited, with a slow shimmer along it
        const int32_t sh = 80 + (((SIN[(T * 5 + x * 40 + dd * 96) & 1023] + 16384) * 70) >> 15);
        const int32_t ag = age[re + x];
        const int32_t fac = 96 + (ag < 32 ? ag : 32) * 5;
        const int32_t pw = (((((sh * hold) >> 8) * fac) >> 8) * DF) >> 8;
        if (pw > wb) wb = pw;
        const int32_t bo = 256 + ((60 * DF) >> 8);
        r = (r * bo) >> 8;
        g = (g * bo) >> 8;
        b = (b * bo) >> 8;
      }
      if (wb) {
        r += ((255 - (r > 255 ? 255 : r)) * wb) >> 8;
        g += ((255 - (g > 255 ? 255 : g)) * wb) >> 8;
        b += ((255 - (b > 255 ? 255 : b)) * wb) >> 8;
      }
    } else {
      r = 3;
      g = 4;
      b = 8;
      if (edge) {
        r = 26;
        g = 34;
        b = 50;
      }
      const int32_t p = pres[i];
      if (p) {
        const int32_t th = (THB * (256 + (((nz[i] - 128) * jit) >> 7))) >> 8;
        int32_t f = ((p >> 8) * RCP[(th >> 8) & 255]) >> 8;
        f = f > 255 ? 255 : f;
        const int C = cand[i];
        r += (lr[C] * f * 150) >> 16;
        g += (lg[C] * f * 150) >> 16;
        b += (lb[C] * f * 150) >> 16;
      }
    }
    out[x * 3] = r > 255 ? 255 : r;
    out[x * 3 + 1] = g > 255 ? 255 : g;
    out[x * 3 + 2] = b > 255 ? 255 : b;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t v0 = VT >> 8, fr = VT & 255;
  int32_t* A = rowA;
  int32_t* B = rowB;
  rowColours(v0, A);
  for (int y = 0; y < H; y++) {
    if (fr) {
      rowColours(v0 + y + 1, B);
      for (int x = 0; x < W; x++) {
        const int k = x * 3;
        PFCanvas::setPixel(x, y, (uint8_t)(A[k] + (((B[k] - A[k]) * fr) >> 8)),
                           (uint8_t)(A[k + 1] + (((B[k + 1] - A[k + 1]) * fr) >> 8)),
                           (uint8_t)(A[k + 2] + (((B[k + 2] - A[k + 2]) * fr) >> 8)));
      }
      int32_t* t = A;
      A = B;
      B = t;
    } else {
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, (uint8_t)A[x * 3], (uint8_t)A[x * 3 + 1], (uint8_t)A[x * 3 + 2]);
      if (y < H - 1) rowColours(v0 + y + 1, A);
    }
  }
  PFCanvas::present();
}
}  // namespace Breakthrough
