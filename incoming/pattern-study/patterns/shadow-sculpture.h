// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Shadow Sculpture
// Author:  patternflow-lab
// Lineage: original, pattern round 570; the double shadow sculpture, a heap that throws two different shadows from two lamps (Shigeo Fukuda's shadow art of the 1980s and Tim Noble and Sue Webster's light projections, from memory), placed by the epipolar rule that two lamps at the same distance from a wall throw each point's shadows into one column
// Twin:    incoming/pattern-study/patterns/shadow-sculpture.js (the JavaScript is the source of truth)
//
// The device's copy of Shadow Sculpture, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A frame turns each bit about the thread and
// rocks it about the hook, stamps its two shadows as soft discs on two 32x64
// grids, widens them and blends each LED from its two nearest rows and
// columns, darkens the bare wall with them and draws the heap over it. Each
// row of a disc or a bit runs over its chord, read a little wide from a
// square-root table, with no test inside the loop, and each grid row keeps
// the first and last cell it was touched in, so the wall is shaded only
// between them. The bare wall's light and colour are built only when Throw
// moves, and everywhere else the wall copies them. The heap's faces are read
// from a table by distance and height. The figures are worked into bit places
// only when the bits are hung. No libm call runs after setup(), nothing is
// allocated after it, and the bits, the shadow grids, the wall and the frame
// come from PFMem, 87 KB in all.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ShadowSculpture {
const char* NAME = "Shadow Sculpture";
const char* const KNOB_LABELS[4] = {"Pair", "Bits", "Throw", "Turn"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int SW = 32;
constexpr int SH = 64;
constexpr int32_t D = 320;
constexpr int32_t LAY = -24;
constexpr int32_t LBY = 152;
constexpr int32_t S = LBY - LAY;
constexpr int32_t VD = 640;
constexpr int32_t TOPY = 26;
constexpr int32_t BOTY = 102;
constexpr int R = 17;
constexpr int32_t FS = 336;
constexpr int BOXV = 20;
constexpr int NCOL = 2 * R + 1;
constexpr int MAXB = 210;
static const int32_t COUNTS[5] = {20, 60, 120, 170, 210};
static const int32_t RADII[5] = {620, 590, 570, 530, 500};
constexpr int32_t STEP_US = 4167;
constexpr int32_t HOOKY = -40;
constexpr int32_t KICK = 7000;
constexpr int32_t RKICK = 1900;
constexpr int32_t GLIDE_US = 3500000;
constexpr int32_t MOVE_US = 524288;
constexpr int32_t PIECE_US = 16000000;
constexpr int32_t DRAUGHT_US = 6000000;
constexpr int NFIG = 15;

float pairK = 0.0f;
float bitsK = 2.0f;
float throwK = 0.0f;
float turnK = 0.06f;

static int32_t SIN[1024];
static int32_t SM[257];
static int32_t NZ[300];
static int32_t GLINT[256];
static uint8_t FR[37 * 32], FG[37 * 32], FB[37 * 32];
static int32_t COV[300];
static uint16_t SQ[2048];
static bool tabled = false;

// the bits, Q8 LED: tx..tz are their places for this pair of figures and fx..fz where they glide
// from; px..pz is where they hang now, qx..qz after the twist and the rock
static int32_t* BITS = nullptr;
static int32_t *tx, *ty, *tz, *sz, *fx, *fy, *fz, *px, *py, *pz, *qx, *qy, *qz;
static uint8_t* sa = nullptr;
static uint8_t* sb = nullptr;
static uint8_t* ea = nullptr;
static uint8_t* eb = nullptr;
static uint8_t* pa = nullptr;
static uint8_t* pb = nullptr;
static uint8_t* lit = nullptr;
static uint8_t* fr = nullptr;
static int32_t litPool = -1;

static int8_t rowsA[NCOL * 41], rowsB[NCOL * 41];
static int32_t nA[NCOL], nB[NCOL], cum[NCOL];
static int32_t lo[SH], hi[SH];
static int16_t slotI[MAXB], permI[MAXB];

static int32_t init = 0;
static int32_t n = 0, rb = 560, mode = -1, logB = -1;
static int32_t pivX = 32 * 256, pivZ = 40 * 256, fromPX = 32 * 256, fromPZ = 40 * 256, toPX = 32 * 256, toPZ = 40 * 256;
static int32_t glide = GLIDE_US, piece = 0, figA = 0, figB = 1, dealt = NFIG + 1;
static int8_t deck[NFIG];
static int32_t ang = 0, vel = 0, rk = 0, rv = 0, rest = 0, sway = 0, acc = 0, draught = 0, lamp = 400, pool = 1300;

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int q = 0; q < 300; q++) {
    if (q >= 256) { NZ[q] = 0; continue; }
    const int32_t m = 65025 - ((65025 * q) >> 8);
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= m) r++;
    NZ[q] = r;
  }
  for (int i = 0; i < 256; i++) {
    int32_t v = i;
    for (int k = 0; k < 4; k++) v = (v * v) >> 8;
    GLINT[i] = v;
  }
  for (int qi = 0; qi < 37; qi++) {
    const int32_t q = qi * 8 + 4;
    const int32_t nz = NZ[q < 299 ? q : 299];
    for (int k = 0; k < 32; k++) {
      const int32_t ny = k * 16 - 248;
      int32_t wa = (60 * nz - 236 * ny) >> 8, wb = (60 * nz + 236 * ny) >> 8;
      wa = wa < 0 ? 0 : wa > 255 ? 255 : wa;
      wb = wb < 0 ? 0 : wb > 255 ? 255 : wb;
      const int32_t ga = GLINT[wa], gb = GLINT[wb];
      FR[qi * 32 + k] = (uint8_t)(9 + ((wa * 92 + wb * 14 + ga * 150 + gb * 30) >> 8));
      FG[qi * 32 + k] = (uint8_t)(7 + ((wa * 52 + wb * 34 + ga * 110 + gb * 90) >> 8));
      FB[qi * 32 + k] = (uint8_t)(7 + ((wa * 18 + wb * 84 + ga * 50 + gb * 170) >> 8));
    }
  }
  for (int q = 0; q < 300; q++) COV[q] = q < 236 ? 256 : q >= 290 ? 0 : ((290 - q) * 256) / 54;
  for (int32_t k = 0, r = 0; k < 2048; k++) {
    while (r * r < (k + 1) * 16384) r++;
    SQ[k] = (uint16_t)r;
  }
  tabled = true;
}

// the figures, u and v in cells from the figure's centre, inside |u|, |v| <= 17; every one covers every column
static bool inFigure(int k, int32_t u, int32_t v) {
  const int32_t au = u < 0 ? -u : u, av = v < 0 ? -v : v, d2 = u * u + v * v;
  switch (k) {
    case 0: return d2 <= 306;
    case 1: return d2 <= 306 && d2 >= 100;
    case 2: return true;
    case 3: return v >= 2 * au - 17;
    case 4: return v <= 17 - 2 * au;
    case 5: return au <= 5 || av <= 5;
    case 6: return au + av <= 17;
    case 7: return au <= av;
    case 8: return av <= au;
    case 9: { const int32_t e = v - au + 8; return e <= 4 && e >= -4; }
    case 10: { const int32_t e = au - av; return e <= 4 && e >= -4; }
    case 11: return (au - 9) * (au - 9) + v * v <= 81;
    case 12: return v <= 2 && d2 <= 306;
    case 13: return d2 <= 42 || (d2 >= 132 && d2 <= 306);
    default: return d2 <= 306 && u * u + (v + 7) * (v + 7) > 200;
  }
}

static inline bool inBox(int k, int32_t u, int32_t v) { return u >= -R && u <= R && v >= -R && v <= R && inFigure(k, u, v); }
static inline bool inA(int32_t u, int32_t v) {
  if (mode != 2) return inBox(figA, u, v);
  return u >= -R && u <= R && v >= -BOXV && v <= BOXV && !inBox(figB, u, v);
}
static bool deepA(int32_t u, int32_t v, int32_t e, int32_t d) {
  return inA(u, v) && inA(u - e, v) && inA(u + e, v) && inA(u, v - e) && inA(u, v + e) &&
         inA(u - d, v - d) && inA(u + d, v - d) && inA(u - d, v + d) && inA(u + d, v + d);
}
static bool deepB(int k, int32_t u, int32_t v, int32_t e, int32_t d) {
  return inBox(k, u, v) && inBox(k, u - e, v) && inBox(k, u + e, v) && inBox(k, u, v - e) && inBox(k, u, v + e) &&
         inBox(k, u - d, v - d) && inBox(k, u + d, v - d) && inBox(k, u - d, v + d) && inBox(k, u + d, v + d);
}

static void pickFigures() {
  if (dealt >= NFIG) {
    const int32_t last = dealt == NFIG + 1 ? -1 : figB;
    for (int i = 0; i < NFIG; i++) deck[i] = (int8_t)i;
    for (int i = NFIG - 1; i > 0; i--) {
      const int32_t j = rndi(i + 1);
      const int8_t t = deck[i];
      deck[i] = deck[j];
      deck[j] = t;
    }
    if (deck[0] == last) {
      const int32_t j = 1 + rndi(NFIG - 1);
      const int8_t t = deck[0];
      deck[0] = deck[j];
      deck[j] = t;
    }
    dealt = 0;
  }
  figB = deck[dealt++];
  if (mode == 0) figA = figB;
  else if (mode == 1) {
    const int32_t a = rndi(NFIG - 1);
    figA = a >= figB ? a + 1 : a;
  } else figA = figB;
}

static void hang() {
  int32_t e = (rb * 4 + 512) >> 10, d = (e * 3 + 1) >> 2, total = 0;
  for (int tries = 0; tries < 2 && total == 0; tries++) {
    if (tries == 1) e = d = 0;
    for (int c = 0; c < NCOL; c++) {
      const int32_t u = c - R;
      int32_t na = 0, nb = 0;
      for (int32_t v = -BOXV; v <= BOXV; v++) {
        if (deepB(figB, u, v, e, d)) rowsB[c * 41 + nb++] = (int8_t)v;
        if (deepA(u, v, e, d)) rowsA[c * 41 + na++] = (int8_t)v;
      }
      nA[c] = na;
      nB[c] = nb;
      total += na > 0 && nb > 0 ? (na > nb ? na : nb) : 0;
      cum[c] = total;
    }
  }
  const int32_t ox = rndi(13) - 6;
  const int32_t oa = rndi(5);
  const int32_t ob = -rndi(5);
  for (int i = 0; i < n; i++) slotI[i] = (int16_t)i;
  for (int i = n - 1; i > 0; i--) {
    const int32_t j = rndi(i + 1);
    const int16_t t = slotI[i];
    slotI[i] = slotI[j];
    slotI[j] = t;
  }
  int32_t sx = 0, szs = 0, k = 0, before = 0;
  for (int c = 0; c < NCOL; c++) {
    const int32_t upto = (cum[c] * n) / total, m = upto - before;
    before = upto;
    if (m <= 0) continue;
    const int32_t na = nA[c], nb = nB[c];
    for (int j = 0; j < m; j++) permI[j] = (int16_t)j;
    for (int j = m - 1; j > 0; j--) {
      const int32_t q = rndi(j + 1);
      const int16_t t = permI[j];
      permI[j] = permI[q];
      permI[q] = t;
    }
    for (int j = 0; j < m; j++) {
      int32_t ia = (j * na + rndi(na)) / m;
      int32_t ib = (permI[j] * nb + rndi(nb)) / m;
      // with two or more bits in a column, one sits at each end of each figure's rows
      if (m > 1) {
        if (j == 0) ia = 0;
        else if (j == m - 1) ia = na - 1;
        if (permI[j] == 0) ib = 0;
        else if (permI[j] == m - 1) ib = nb - 1;
      }
      const int32_t va = rowsA[c * 41 + ia];
      const int32_t vb = rowsB[c * 41 + ib];
      const int32_t ju = rndi(256) - 128;
      const int32_t ja = rndi(256) - 128;
      const int32_t jb = rndi(256) - 128;
      const int i = slotI[k++];
      sz[i] = (rb * (192 + rndi(128))) >> 8;
      const int32_t x = (32 + ox) * 256 + ((((c - R) * 256 + ju) * FS) >> 8);
      const int32_t ya = (BOTY + oa) * 256 + (((va * 256 + ja) * FS) >> 8);
      const int32_t yb = (TOPY + ob) * 256 + (((vb * 256 + jb) * FS) >> 8);
      const int32_t t14 = (S * 256 * 16384) / (ya - yb + S * 256);
      const int32_t bx = 32 * 256 + (((x - 32 * 256) * t14) >> 14);
      const int32_t by = LAY * 256 + (((ya - LAY * 256) * t14) >> 14);
      const int32_t bz = (D * 256 * (16384 - t14)) >> 14;
      tx[i] = bx;
      ty[i] = by;
      tz[i] = bz;
      sx += bx;
      szs += bz;
    }
  }
  toPX = sx / n;
  toPZ = szs / n;
}

static void rehang() {
  for (int i = 0; i < n; i++) {
    fx[i] = px[i];
    fy[i] = py[i];
    fz[i] = pz[i];
  }
  fromPX = pivX;
  fromPZ = pivZ;
  hang();
  glide = 0;
}

static void begin(int32_t nn, int32_t r) {
  n = nn;
  rb = r;
  hang();
  for (int i = 0; i < n; i++) {
    px[i] = fx[i] = tx[i];
    py[i] = fy[i] = ty[i];
    pz[i] = fz[i] = tz[i];
  }
  pivX = fromPX = toPX;
  pivZ = fromPZ = toPZ;
  glide = GLIDE_US;
}

static bool ready() { return BITS && sa && sb && ea && eb && pa && pb && lit && fr; }

void setup() {
  if (!BITS) BITS = (int32_t*)PFMem::alloc(MAXB * 13 * 4);
  if (!sa) sa = (uint8_t*)PFMem::alloc(SW * SH);
  if (!sb) sb = (uint8_t*)PFMem::alloc(SW * SH);
  if (!ea) ea = (uint8_t*)PFMem::alloc(W * SH);
  if (!eb) eb = (uint8_t*)PFMem::alloc(W * SH);
  if (!pa) pa = (uint8_t*)PFMem::alloc(W * H);
  if (!pb) pb = (uint8_t*)PFMem::alloc(W * H);
  if (!lit) lit = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!fr) fr = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!ready()) return;
  tx = BITS; ty = BITS + MAXB; tz = BITS + 2 * MAXB; sz = BITS + 3 * MAXB;
  fx = BITS + 4 * MAXB; fy = BITS + 5 * MAXB; fz = BITS + 6 * MAXB;
  px = BITS + 7 * MAXB; py = BITS + 8 * MAXB; pz = BITS + 9 * MAXB;
  qx = BITS + 10 * MAXB; qy = BITS + 11 * MAXB; qz = BITS + 12 * MAXB;
  if (!tabled) tables();
  init = 0;
  n = 0; rb = 560; mode = -1; logB = -1;
  pivX = fromPX = toPX = 32 * 256;
  pivZ = fromPZ = toPZ = 40 * 256;
  glide = GLIDE_US; piece = 0; figA = 0; figB = 1; dealt = NFIG + 1;
  ang = 0; vel = 0; rk = 0; rv = 0; rest = 0; sway = 0; acc = 0; draught = 0; lamp = 400; pool = 1300;
  litPool = -1;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pairK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bitsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &throwK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &turnK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  const float pair = pairK < -1.0f ? -1.0f : pairK > 1.0f ? 1.0f : pairK;
  int32_t lb = PFMath::ifloor(bitsK + 0.5f);
  lb = lb < 0 ? 0 : lb > 4 ? 4 : lb;
  const float thr = throwK < -1.0f ? -1.0f : throwK > 1.0f ? 1.0f : throwK;
  const float turn = turnK < -1.0f ? -1.0f : turnK > 1.0f ? 1.0f : turnK;
  const int32_t md = pair < -1.0f / 3.0f ? 0 : pair > 1.0f / 3.0f ? 2 : 1;
  const int32_t s = PFMath::ifloor((thr + 1.0f) * 2048.0f);
  const int32_t s2 = (s * s) >> 12;
  lamp = 128 + (s2 >> 1) + ((((s2 * s) >> 14) * 7) >> 3);
  pool = 200 + (s2 >> 1);
  const int32_t c = PFMath::ifloor((turn + 1.0f) * 2048.0f) - 2048;
  rest = ((((c * c) >> 11) * c) >> 11) * 8;

  if (!init) {
    mode = md;
    logB = lb;
    pickFigures();
    begin(COUNTS[lb], RADII[lb]);
    piece = PIECE_US + rndi(400) * 10000;
    draught = DRAUGHT_US + rndi(400) * 10000;
    ang = rest - KICK;
    rv = RKICK;
    init = 1;
  } else if (lb != logB) {
    logB = lb;
    begin(COUNTS[lb], RADII[lb]);
  } else if (md != mode) {
    mode = md;
    pickFigures();
    rehang();
    piece = PIECE_US + rndi(400) * 10000;
    draught = DRAUGHT_US + rndi(400) * 10000;
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;

  acc += us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    sway = (sway + 14) & 65535;
    const int32_t rs = rest + ((sinA(sway) * 273) >> 14);
    vel += (-((ang - rs) * 3520) - vel * 3200) >> 20;
    ang += (vel * 4369) >> 20;
    rv += (-(rk * 25520) - rv * 3495) >> 20;
    rk += (rv * 4369) >> 20;
  }
  draught -= us;
  if (draught <= 0) {
    const uint32_t r = rnd32();
    const int32_t sign = (r >> 31) ? 1 : -1;
    const int32_t sign2 = ((r >> 30) & 1) ? 1 : -1;
    vel += sign * ((KICK * (180 + rndi(152))) >> 8);
    rv += sign2 * ((RKICK * (180 + rndi(152))) >> 8);
    draught = 1 << 30;
  }
  piece -= us;
  if (piece <= 0) {
    pickFigures();
    rehang();
    piece = PIECE_US + rndi(400) * 10000;
    draught = DRAUGHT_US + rndi(400) * 10000;
  }

  int32_t e = 256;
  if (glide < GLIDE_US) {
    glide += us;
    if (glide > GLIDE_US) glide = GLIDE_US;
    e = SM[(glide * 256) / GLIDE_US];
  }
  const int32_t step = (GLIDE_US - MOVE_US) / n;
  for (int i = 0; i < n; i++) {
    int32_t k = (glide - i * step) >> 11;
    k = k < 0 ? 0 : k > 256 ? 256 : k;
    const int32_t ek = SM[k];
    px[i] = fx[i] + (((tx[i] - fx[i]) * ek) >> 8);
    py[i] = fy[i] + (((ty[i] - fy[i]) * ek) >> 8);
    pz[i] = fz[i] + (((tz[i] - fz[i]) * ek) >> 8);
  }
  pivX = fromPX + (((toPX - fromPX) * e) >> 8);
  pivZ = fromPZ + (((toPZ - fromPZ) * e) >> 8);
}

// a soft disc into a shadow buffer, centre and radius Q8, edge the width of the soft rim Q8; lo and
// hi keep the first and last cell each row was touched in. Each row runs over its chord from the
// square-root table, a little wide, and the cells past the true edge come out zero
static void stamp(uint8_t* buf, int32_t cx, int32_t cy, int32_t ro, int32_t ro2, int32_t inv) {
  int32_t y0 = (cy - ro + 127) >> 8, y1 = (cy + ro - 128) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > SH - 1) y1 = SH - 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - cy, e2 = ro2 - dy * dy;
    if (e2 <= 0) continue;
    const int32_t hw = e2 < 33554432 ? SQ[e2 >> 14] : ro;
    int32_t x0 = (cx - hw + 127) >> 8, x1 = (cx + hw - 128) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > SW - 1) x1 = SW - 1;
    if (x0 > x1) continue;
    if (x0 < lo[y]) lo[y] = x0;
    if (x1 > hi[y]) hi[y] = x1;
    uint8_t* row = buf + y * SW;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = x * 256 + 128 - cx;
      int32_t cv = ((e2 - dx * dx) * inv) >> 16;
      cv = cv < 0 ? 0 : cv > 255 ? 255 : cv;
      const int32_t o = row[x];
      row[x] = (uint8_t)(cv > o ? cv : o);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(sa, 0, SW * SH);
  memset(sb, 0, SW * SH);
  for (int j = 0; j < SH; j++) {
    lo[j] = SW;
    hi[j] = -1;
  }
  const int32_t ca = cosA(ang), sn = sinA(ang), cr = cosA(rk), sr = sinA(rk);
  for (int i = 0; i < n; i++) {
    const int32_t dx = px[i] - pivX, dz = pz[i] - pivZ;
    qx[i] = pivX + ((dx * ca - dz * sn) >> 14);
    const int32_t tzz = (dx * sn + dz * ca) >> 14, dy = py[i] - HOOKY * 256;
    qy[i] = HOOKY * 256 + ((dy * cr - tzz * sr) >> 14);
    int32_t rz = pivZ + ((dy * sr + tzz * cr) >> 14);
    if (rz < 256) rz = 256;
    if (rz > (D - 64) * 256) rz = (D - 64) * 256;
    qz[i] = rz;
  }
  for (int i = 0; i < n; i++) {
    const int32_t rx = qx[i], rz = qz[i], yy = qy[i];
    const int32_t sc = (D * 256 * 4096) / (D * 256 - rz);
    const int32_t ax = 32 * 256 + (((rx - 32 * 256) * sc) >> 12);
    const int32_t ay = LAY * 256 + (((yy - LAY * 256) * sc) >> 12);
    const int32_t by = LBY * 256 + (((yy - LBY * 256) * sc) >> 12);
    const int32_t r = (sz[i] * sc) >> 13, edge = (180 + ((lamp * (sc - 4096)) >> 12)) >> 1;
    const int32_t ro = r + (edge >> 1);
    int32_t ri = r - (edge >> 1);
    if (ri < 0) ri = 0;
    const int32_t ro2 = ro * ro, ri2 = ri * ri;
    const int32_t inv = (255 * 65536) / (ro2 - ri2 + 1);
    stamp(sa, ax >> 1, ay >> 1, ro, ro2, inv);
    stamp(sb, ax >> 1, by >> 1, ro, ro2, inv);
  }
  for (int j = 0; j < SH; j++) {
    const int row = j * SW, out = j * W;
    memset(ea + out, 0, W);
    memset(eb + out, 0, W);
    if (hi[j] < 0) continue;
    // a cell reaches the LED either side of it, so one cell past each end of the row's span
    const int32_t ks = lo[j] > 0 ? lo[j] - 1 : 0, ke = hi[j] < SW - 1 ? hi[j] + 1 : SW - 1;
    for (int k = ks; k <= ke; k++) {
      const int l = k > 0 ? k - 1 : 0, r = k < SW - 1 ? k + 1 : SW - 1;
      ea[out + 2 * k] = (uint8_t)((sa[row + l] + sa[row + k] * 3) >> 2);
      ea[out + 2 * k + 1] = (uint8_t)((sa[row + k] * 3 + sa[row + r]) >> 2);
      eb[out + 2 * k] = (uint8_t)((sb[row + l] + sb[row + k] * 3) >> 2);
      eb[out + 2 * k + 1] = (uint8_t)((sb[row + k] * 3 + sb[row + r]) >> 2);
    }
  }
  if (litPool != pool) {
    litPool = pool;
    for (int y = 0; y < H; y++) {
      const int32_t ya = y - BOTY, yb = y - TOPY;
      for (int x = 0; x < W; x++) {
        const int32_t ex = x - 32, ex2 = ex * ex;
        const int i = y * W + x;
        const int32_t a = 8 + (247 * pool) / (pool + ex2 * 2 + ya * ya);
        const int32_t b = 8 + (247 * pool) / (pool + ex2 * 2 + yb * yb);
        pa[i] = (uint8_t)a;
        pb[i] = (uint8_t)b;
        const int32_t r = 5 + ((a * 250 + b * 60) >> 8), g = 4 + ((a * 160 + b * 132) >> 8), bl = 7 + ((a * 56 + b * 250) >> 8);
        lit[i * 3] = (uint8_t)(r > 255 ? 255 : r);
        lit[i * 3 + 1] = (uint8_t)(g > 255 ? 255 : g);
        lit[i * 3 + 2] = (uint8_t)(bl > 255 ? 255 : bl);
      }
    }
  }
  for (int y = 0; y < H; y++) {
    const int m = y >> 1;
    int j0, j1, w0, w1;
    if (y & 1) { j0 = m; j1 = m < SH - 1 ? m + 1 : SH - 1; w0 = 3; w1 = 1; }
    else { j0 = m > 0 ? m - 1 : 0; j1 = m; w0 = 1; w1 = 3; }
    const uint8_t* e0a = ea + j0 * W;
    const uint8_t* e1a = ea + j1 * W;
    const uint8_t* e0b = eb + j0 * W;
    const uint8_t* e1b = eb + j1 * W;
    const uint8_t* rpa = pa + y * W;
    const uint8_t* rpb = pb + y * W;
    uint8_t* o = fr + y * W * 3;
    const uint8_t* l = lit + y * W * 3;
    // only the columns the two rows' shadows reach, each half cell spreading to four LED
    const int32_t l0 = lo[j0] < lo[j1] ? lo[j0] : lo[j1], h0 = hi[j0] > hi[j1] ? hi[j0] : hi[j1];
    if (h0 < 0) {
      memcpy(o, l, W * 3);
      continue;
    }
    const int32_t xs = l0 > 0 ? 2 * l0 - 1 : 0, xe = 2 * h0 + 2 < W - 1 ? 2 * h0 + 2 : W - 1;
    memcpy(o, l, xs * 3);
    memcpy(o + (xe + 1) * 3, l + (xe + 1) * 3, (W - 1 - xe) * 3);
    o += xs * 3;
    l += xs * 3;
    for (int x = xs; x <= xe; x++, o += 3, l += 3) {
      const int32_t ka = (e0a[x] * w0 + e1a[x] * w1) >> 2, kb = (e0b[x] * w0 + e1b[x] * w1) >> 2;
      if ((ka | kb) == 0) {
        o[0] = l[0];
        o[1] = l[1];
        o[2] = l[2];
        continue;
      }
      const int32_t a = (rpa[x] * (255 - ka)) >> 8;
      const int32_t b = (rpb[x] * (255 - kb)) >> 8;
      int32_t r = 5 + ((a * 250 + b * 60) >> 8);
      int32_t g = 4 + ((a * 160 + b * 132) >> 8);
      int32_t bl = 7 + ((a * 56 + b * 250) >> 8);
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      o[0] = (uint8_t)r;
      o[1] = (uint8_t)g;
      o[2] = (uint8_t)bl;
    }
  }
  for (int i = 0; i < n; i++) {
    const int32_t rx = qx[i], rz = qz[i];
    const int32_t vs = (VD * 256 * 4096) / (VD * 256 - rz);
    const int32_t cx = 32 * 256 + (((rx - 32 * 256) * vs) >> 12);
    const int32_t cy = 64 * 256 + (((qy[i] - 64 * 256) * vs) >> 12);
    const int32_t rvv = (sz[i] * vs) >> 12;
    const int32_t ro = rvv + 64, ro2 = ro * ro;
    const int32_t inv2 = (65536 * 256) / (rvv * rvv);
    const int32_t invr = (65536 * 255) / rvv;
    int32_t y0 = (cy - ro + 127) >> 8, y1 = (cy + ro - 128) >> 8;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t ddy = y * 256 + 128 - cy, dy2 = ddy * ddy, e2 = ro2 - dy2;
      if (e2 <= 0) continue;
      int32_t ny = (ddy * invr) >> 16;
      ny = ny < -256 ? -256 : ny > 255 ? 255 : ny;
      const int32_t k = (ny + 256) >> 4;
      const int32_t hw = e2 < 33554432 ? SQ[e2 >> 14] : ro;
      int32_t x0 = (cx - hw + 127) >> 8, x1 = (cx + hw - 128) >> 8;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      // across the row's chord; past the lump's edge the cover is zero and the wall stays as it was
      uint8_t* o = fr + (y * W + x0) * 3;
      for (int32_t x = x0; x <= x1; x++, o += 3) {
        const int32_t ddx = x * 256 + 128 - cx, d2 = ddx * ddx + dy2;
        int32_t q = (d2 * inv2) >> 16;
        if (q > 295) q = 295;
        const int32_t out = (ro2 - 1 - d2) >> 31;
        q = (q & ~out) | (295 & out);
        const int32_t f = (q >> 3) * 32 + k, cov = COV[q];
        o[0] = (uint8_t)(o[0] + (((FR[f] - o[0]) * cov) >> 8));
        o[1] = (uint8_t)(o[1] + (((FG[f] - o[1]) * cov) >> 8));
        o[2] = (uint8_t)(o[2] + (((FB[f] - o[2]) * cov) >> 8));
      }
    }
  }
  for (int y = 0, j = 0; y < H; y++)
    for (int x = 0; x < W; x++, j += 3) PFCanvas::setPixel(x, y, fr[j], fr[j + 1], fr[j + 2]);
  PFCanvas::present();
}

}  // namespace ShadowSculpture
