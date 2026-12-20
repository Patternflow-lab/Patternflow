// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Critical Angle
// Author:  patternflow-lab
// Lineage: frustrated total internal reflection in edge-lit glass; original, pattern round 624
// Twin:    incoming/pattern-study/patterns/critical-angle.js (the JavaScript is the source of truth)
// Round:   624
//
// The device's copy of Critical Angle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine and takes about
// 165 KB from the heap in one piece: two sweeps of the streams' paths, each
// spout's flow over the last 128 ticks, the glass's pull, the film the water
// leaves, and four frame-sized buffers for drawing. A tick sweeps every
// stream down the 128 rows. A frame draws the water, measures how far each
// wet LED is from dry glass in two passes, and scans the three lamps' light
// in along every row and column. The first update() works out the glass and
// runs 600 ticks before the panel opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CriticalAngle {
const char* NAME = "Critical Angle";
const char* const KNOB_LABELS[4] = {"Wetting", "Spouts", "Pump", "Clarity"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 600;     // ticks the pump has run before the panel opens: ten seconds
constexpr int32_t NS = 20;       // streams in a row at most
constexpr int32_t MS = 12;       // spouts at most
constexpr int32_t NB = 120;      // beads at most
constexpr int32_t NG = 10;       // greasy spots on the glass
constexpr int32_t QMIN = 6;      // the least flow that wets the glass
constexpr int32_t HYS = 180;     // how much of where a row ran last tick it keeps, Q8
constexpr int32_t RS = 2 * H * NS;

// the knobs' anchors at -1, 0 and 1
static const int32_t SPA[5] = {1, 3, 5, 8, 12};  // spouts
static const int32_t WKA[3] = {20, 70, 260};     // a stream's width to the root of its flow, Q8 LED
static const int32_t QTA[3] = {300, 1400, 4000};  // the pump's flow
static const int32_t RWA[3] = {10, 64, 150};     // how thick a roll wave is, Q8 of the flow
static const int32_t RUA[3] = {600, 4200, 12000}, RVA[3] = {400, 2400, 4000};  // ticks the pump runs between stops
static const int32_t PLA[3] = {256, 0, 0};       // how far a stream beads, Q8
static const int32_t ABR[3] = {250, 60, 10}, ABG[3] = {90, 25, 5}, ABB[3] = {200, 50, 8};  // what the glass drinks, Q12
static const int32_t SCA[3] = {260, 120, 40};    // what it scatters, Q12
// the lamps: left, right and bottom
static const int32_t LR[3] = {255, 20, 150}, LG[3] = {120, 190, 40}, LB[3] = {20, 230, 255};

float wettingK = 0.0f, spoutsK = 2.0f, pumpK = 0.0f, clarityK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static bool tablesBuilt = false;

static int16_t* QH = nullptr;  // each spout's flow over the last 128 ticks
static int16_t* X = nullptr;   // a stream's middle, Q8 LED
static int16_t* V = nullptr;   // its slope, Q8 LED a row
static int16_t* WD = nullptr;  // its width when the pump runs steady, Q8 LED
static int16_t* K = nullptr;   // the spouts that feed it
static int16_t* S = nullptr;   // its share of their flow, Q8
static int16_t* FX = nullptr;  // the glass's pull sideways
static uint16_t* C = nullptr;  // how much of each LED the water covers, of 256
static uint16_t* T = nullptr;  // how much of the light it takes gets out
static uint16_t* E = nullptr;  // the frame
static uint8_t* M = nullptr;   // the film the water leaves
static uint8_t* D = nullptr;   // how far each LED is from dry glass, thirds of a LED

static int32_t init = 0, acc = 0, tc = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t cur = 0, nsp = 0;
static int32_t SPX[MS], SPV[MS], SPF[MS], SPT[MS], QN[MS];
static int32_t RN[2 * H];
static uint8_t US[NS];
static int32_t GX[NG], GY[NG], GR[NG], GL[NG];
static uint16_t GM[H];
static int32_t nb = 0;
static int32_t BX[NB], BY[NB], BR[NB], BT[NB];
static int32_t pon = 1, pt = 0, qf = 0, rst = 0, rpt = 0, rper = 40;
static int32_t l1 = 0, l2 = 0, l3 = 0, d1 = 0, d2 = 0;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
// the highest set bit of a mask that is not empty
static inline int32_t top(int32_t m) { return 31 - __builtin_clz((uint32_t)m); }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a hash of two lattice points and a salt, -127..127
static int32_t hsh(int32_t i, int32_t j, int32_t s) {
  uint32_t h = ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)j * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b9u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  h = h ^ (h >> 15);
  return (int32_t)(h % 255u) - 127;
}

static void tables() {
  if (tablesBuilt) return;
  if (!QH) {
    const size_t s16 = (size_t)MS * H + (size_t)RS * 5 + (size_t)N * 3 + (size_t)N * 3;
    const size_t sz = s16 * 2 + (size_t)N * 2;
    uint8_t* m = (uint8_t*)PFMem::alloc(sz);
    if (!m) return;
    QH = (int16_t*)m;
    X = QH + MS * H;
    V = X + RS;
    WD = V + RS;
    K = WD + RS;
    S = K + RS;
    FX = S + RS;
    C = (uint16_t*)(FX + N);
    T = C + N;
    E = T + N;
    M = (uint8_t*)(E + N * 3);
    D = M + N;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

// the glass's unevenness at a point: noise on lattices 12 and 5 LEDs apart
static int32_t uneven(int32_t seed, int32_t x, int32_t y) {
  int32_t u = 0;
  for (int32_t o = 0; o < 2; o++) {
    const int32_t c = o == 0 ? 12 : 5;
    const int32_t gx = x * 256 / c, gy = y * 256 / c;
    const int32_t ix = gx >> 8, iy = gy >> 8, fx = gx & 255, fy = gy & 255;
    const int32_t sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
    const int32_t a = hsh(ix, iy, seed + o), b = hsh(ix + 1, iy, seed + o);
    const int32_t cc = hsh(ix, iy + 1, seed + o), d = hsh(ix + 1, iy + 1, seed + o);
    const int32_t t = a + (((b - a) * sx) >> 8), bt = cc + (((d - cc) * sx) >> 8);
    u += (o == 0 ? 3 : 1) * (t + (((bt - t) * sy) >> 8));
  }
  return u;
}
static void glass() {
  const int32_t seed = rndi(65536);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) FX[y * W + x] = (int16_t)((uneven(seed, x, y) - uneven(seed, x + 2, y)) >> 3);
}

// a greasy spot somewhere on the glass, for a while
static void spot(int32_t k, bool first) {
  GX[k] = (4 + rndi(56)) << 8;
  GY[k] = (14 + rndi(104)) << 8;
  GR[k] = 448 + rndi(640);
  GL[k] = first ? rndi(3600) : 1200 + rndi(2400);
}
static void spotRows() {
  for (int32_t y = 0; y < H; y++) GM[y] = 0;
  for (int32_t k = 0; k < NG; k++) {
    const int32_t y0 = (GY[k] - GR[k]) >> 8, y1 = (GY[k] + GR[k]) >> 8;
    for (int32_t y = y0; y <= y1; y++)
      if (y >= 0 && y < H) GM[y] |= (uint16_t)(1 << k);
  }
}

// the spouts along the pipe, evenly spaced and each a little off
static void spouts() {
  const int32_t n = SPA[(k2 + 128) >> 8];
  const int32_t g = 16384 / n;
  nsp = n;
  for (int32_t i = 0; i < MS; i++) {
    SPX[i] = i < n ? g * i + (g >> 1) + (rndi(256) - 128) * g / 1024 : 0;
    SPF[i] = i < n ? 192 + rndi(128) : 0;
    SPT[i] = SPF[i];
    SPV[i] = 0;
  }
}

// a stream's width for its flow
static inline int32_t weq(int32_t q) { return (at3(WKA, k1) * isqrt((q > 1 ? q : 1) << 8)) >> 4; }
// the steady flow of the spouts in a mask
static int32_t qsum(int32_t k) {
  int32_t q = 0;
  while (k) {
    const int32_t i = top(k);
    k &= ~(1 << i);
    q += QN[i];
  }
  return q;
}
// the flow from the spouts in a mask that reaches row y at tick t
static int32_t qat(int32_t k, int32_t y, int32_t t) {
  int32_t q = 0;
  const int32_t h = (t - y) & (H - 1);
  while (k) {
    const int32_t i = top(k);
    k &= ~(1 << i);
    q += QH[i * H + h];
  }
  return q;
}

static inline void mv(int32_t d, int32_t e) {
  X[d] = X[e];
  V[d] = V[e];
  WD[d] = WD[e];
  K[d] = K[e];
  S[d] = S[e];
}
static inline void swp(int16_t* A, int32_t a, int32_t c) {
  const int16_t t = A[a];
  A[a] = A[c];
  A[c] = t;
}

// keep a row's streams in order and join those that touch, unless a spot stands between them
static int32_t join(int32_t b, int32_t n, int32_t y) {
  for (int32_t i = 1; i < n; i++) {
    for (int32_t j = i; j > 0 && X[b + j] < X[b + j - 1]; j--) {
      const int32_t a = b + j, c = a - 1;
      swp(X, a, c);
      swp(V, a, c);
      swp(WD, a, c);
      swp(K, a, c);
      swp(S, a, c);
    }
  }
  int32_t i = 0;
  while (i < n - 1) {
    const int32_t a = b + i, c = a + 1;
    int32_t apart = 0;
    int32_t m = GM[y];
    while (m) {
      const int32_t k = top(m);
      m &= ~(1 << k);
      if (GX[k] > X[a] && GX[k] < X[c]) apart = 1;
    }
    if (!apart && X[c] - X[a] < (WD[a] + WD[c]) >> 1) {
      const int32_t qa = (qsum(K[a]) * S[a]) >> 8, qc = (qsum(K[c]) * S[c]) >> 8;
      const int32_t q = qa + qc > 1 ? qa + qc : 1;
      const int32_t la = X[a] - (WD[a] >> 1), lc = X[c] - (WD[c] >> 1);
      const int32_t ra = X[a] + (WD[a] >> 1), rc = X[c] + (WD[c] >> 1);
      const int32_t l = la < lc ? la : lc, r = ra > rc ? ra : rc;
      X[a] = (int16_t)((l + r) >> 1);
      V[a] = (int16_t)((V[a] * qa + V[c] * qc) / q);
      WD[a] = (int16_t)(r - l < 16384 ? r - l : 16384);
      K[a] = (int16_t)(K[a] | K[c]);
      const int32_t qs = qsum(K[a]);
      const int32_t sc = qs > 0 ? q * 256 / qs : 256;
      S[a] = (int16_t)(sc > 256 ? 256 : sc);
      for (int32_t k = i + 1; k < n - 1; k++) mv(b + k, b + k + 1);
      n--;
    } else i++;
  }
  return n;
}

static void tick() {
  tc++;
  // the pump: runs, stops, and starts again with a surge
  pt--;
  if (pt <= 0) {
    pon = 1 - pon;
    if (pon) {
      pt = at3(RUA, k3) + rndi(at3(RVA, k3));
      rst = tc;
    } else pt = 300 + rndi(200);
  }
  const int32_t qt = at3(QTA, k3);
  int32_t tgt = pon ? qt : 0;
  if (pon && tc - rst < 120) tgt = qt + ((qt * (120 - (tc - rst))) >> 7);
  qf += (tgt - qf) >> 4;
  if (!pon && qf < 8) qf = 0;
  // roll waves: a pulse every half to one second
  rpt++;
  if (rpt >= rper) {
    rpt = 0;
    rper = 28 + rndi(30);
  }
  const int32_t rw = rpt < 5 ? rpt * 51 : rpt < 26 ? 256 - (rpt - 5) * 12 : 0;
  const int32_t rwk = at3(RWA, k3);
  // the spouts: their shares wander and their jets sway
  const int32_t t0 = tc & (H - 1);
  for (int32_t i = 0; i < MS; i++) {
    if (i >= nsp) {
      QN[i] = 0;
      QH[i * H + t0] = 0;
      continue;
    }
    if (rndi(400) == 0) SPT[i] = 128 + rndi(256);
    SPF[i] += (SPT[i] - SPF[i]) >> 6;
    SPV[i] += rndi(9) - 4;
    SPV[i] -= SPV[i] >> 5;
    QN[i] = qt * SPF[i] / (nsp * 256);
    const int32_t q = qf * SPF[i] / (nsp * 256);
    QH[i * H + t0] = (int16_t)(q + ((q * rw * rwk) >> 16));
  }
  l1 = (l1 + 3) & 1048575;  // the lamps breathe: once in 97 s
  l2 = (l2 + 5) & 1048575;  // 58 s
  l3 = (l3 + 4) & 1048575;  // 73 s
  d1 = (d1 + 7) & 1048575;  // a draught leans on the wall: once in 42 s
  d2 = (d2 + 11) & 1048575;  // and ripples up it
  // greasy spots come and go
  int32_t moved = 0;
  for (int32_t k = 0; k < NG; k++) {
    GL[k]--;
    if (GL[k] <= 0) {
      spot(k, false);
      moved = 1;
    }
  }
  if (moved) spotRows();
  // the paths, swept from the spouts down, each row keeping most of where it ran last tick
  const int32_t A = cur, B = 1 - cur;
  cur = B;
  int32_t n = 0;
  const int32_t b0 = B * H * NS;
  for (int32_t i = 0; i < nsp; i++) {
    X[b0 + n] = (int16_t)SPX[i];
    V[b0 + n] = (int16_t)SPV[i];
    WD[b0 + n] = (int16_t)weq(QN[i]);
    K[b0 + n] = (int16_t)(1 << i);
    S[b0 + n] = 256;
    n++;
  }
  RN[B * H] = join(b0, n, 0);
  const int32_t dr = (SIN[(d1 >> 8) & 4095] * 30) >> 14;
  for (int32_t y = 1; y < H; y++) {
    const int32_t bp = (B * H + y - 1) * NS, bc = (B * H + y) * NS, bo = (A * H + y) * NS;
    int32_t pn = RN[B * H + y - 1];
    const int32_t on = RN[A * H + y];
    memset(US, 0, sizeof(US));
    const int32_t dy = dr + ((SIN[(y * 24 - (d2 >> 6)) & 4095] * 20) >> 14);
    for (int32_t i = 0; i < pn; i++) {
      const int32_t a = bc + i;
      mv(a, bp + i);
      int32_t x = X[a], v = V[a], w = WD[a];
      const int32_t q = (qsum(K[a]) * S[a]) >> 8;
      const int32_t cx = x >> 8;
      const int32_t ci = y * W + (cx < 0 ? 0 : cx > 63 ? 63 : cx);
      // the glass, the draught, and the film the stream left before
      int32_t f = FX[ci] + dy;
      const int32_t ml = cx - 2 >= 0 ? M[ci - 2] : 0, mr = cx + 2 < W ? M[ci + 2] : 0;
      f += (mr - ml) >> 2;
      // a greasy spot pushes water off it, by how far the water lies over it
      int32_t sm = GM[y];
      while (sm) {
        const int32_t k = top(sm);
        sm &= ~(1 << k);
        const int32_t dyy = (y << 8) + 128 - GY[k], r = GR[k];
        const int32_t hc = isqrt(r * r - dyy * dyy > 0 ? r * r - dyy * dyy : 0);
        const int32_t gx = GX[k];
        const int32_t ov = x < gx ? x + (w >> 1) - (gx - hc) : gx + hc - (x - (w >> 1));
        if (ov > 0) f += x < gx ? -(ov >> 4) : ov >> 4;
      }
      // and the frame's gasket
      const int32_t el = x - (w >> 1), er = 16384 - x - (w >> 1);
      if (el < 768) f += (768 - el) >> 5;
      if (er < 768) f -= (768 - er) >> 5;
      // a heavy stream turns less
      v += (f * 300 * 16 / (q + 300)) >> 4;
      v -= v >> 3;
      v = v > 320 ? 320 : v < -320 ? -320 : v;
      x += v;
      // where this row ran last tick: the nearest stream from the same spouts, of about this width
      int32_t best = -1, bd = 512;
      for (int32_t j = 0; j < on; j++) {
        if (US[j] || (K[bo + j] & K[a]) == 0 || iabs(WD[bo + j] - w) > (w >> 2) + 256) continue;
        const int32_t d = iabs(X[bo + j] - x);
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      if (best >= 0) {
        US[best] = 1;
        x += ((X[bo + best] - x) * HYS) >> 8;
        v += ((V[bo + best] - v) * HYS) >> 8;
      }
      // the width spreads or draws in toward what its flow holds, a little a row
      int32_t dw = (weq(q) - w) >> 3;
      dw = dw > 72 ? 72 : dw < -72 ? -72 : dw;
      w += dw;
      w = w < 160 ? 160 : w > 16384 ? 16384 : w;
      if (x - (w >> 1) < 0) {
        x = w >> 1;
        if (v < 0) v = 0;
      }
      if (x + (w >> 1) > 16384) {
        x = 16384 - (w >> 1);
        if (v > 0) v = 0;
      }
      X[a] = (int16_t)x;
      V[a] = (int16_t)v;
      WD[a] = (int16_t)w;
    }
    // a broad stream that runs square onto a spot splits round it
    int32_t m = GM[y];
    while (m) {
      const int32_t k = top(m);
      m &= ~(1 << k);
      const int32_t gx = GX[k];
      for (int32_t i = 0; i < pn && pn < NS; i++) {
        const int32_t a = bc + i;
        const int32_t x = X[a], w = WD[a];
        const int32_t l = x - (w >> 1), r = x + (w >> 1);
        if (gx - l < 512 || r - gx < 512) continue;
        const int32_t sl = S[a] * (gx - l) / w;
        for (int32_t j = pn; j > i + 1; j--) mv(bc + j, bc + j - 1);
        pn++;
        mv(a + 1, a);
        X[a] = (int16_t)((l + gx) >> 1);
        WD[a] = (int16_t)(gx - l);
        S[a] = (int16_t)(sl > 1 ? sl : 1);
        V[a] = (int16_t)(V[a] - 24);
        X[a + 1] = (int16_t)((gx + r) >> 1);
        WD[a + 1] = (int16_t)(r - gx);
        S[a + 1] = (int16_t)(S[a + 1] - sl > 1 ? S[a + 1] - sl : 1);
        V[a + 1] = (int16_t)(V[a + 1] + 24);
        i++;
      }
    }
    RN[B * H + y] = join(bc, pn, y);
  }
  // beads dry up, or are taken up by water running over them
  for (int32_t i = 0; i < nb;) {
    int32_t gone = 0;
    if ((tc + i) % 7 == 0) BR[i]--;
    if (BR[i] < 200) gone = 1;
    else if (tc - BT[i] > 40) {
      const int32_t y = BY[i] >> 8, bc = (B * H + y) * NS, rn = RN[B * H + y];
      for (int32_t j = 0; j < rn; j++)
        if (iabs(X[bc + j] - BX[i]) < WD[bc + j] >> 1 && (qat(K[bc + j], y, tc) * S[bc + j]) >> 8 >= QMIN) {
          gone = 1;
          break;
        }
    }
    if (gone) {
      nb--;
      BX[i] = BX[nb];
      BY[i] = BY[nb];
      BR[i] = BR[nb];
      BT[i] = BT[nb];
    } else i++;
  }
  // the film the water leaves dries, and the last water past a row leaves beads
  if ((tc & 3) == 0)
    for (int32_t i = 0; i < N; i++) M[i] = (uint8_t)(M[i] - ((M[i] >> 5) + (M[i] > 0 ? 1 : 0)));
  for (int32_t y = 0; y < H; y++) {
    const int32_t bc = (B * H + y) * NS, rn = RN[B * H + y];
    for (int32_t i = 0; i < rn; i++) {
      const int32_t a = bc + i, k = K[a];
      if ((qat(k, y, tc) * S[a]) >> 8 < QMIN) continue;
      const int32_t x = X[a], w = WD[a];
      int32_t l = (x - (w >> 1) + 128) >> 8, r = (x + (w >> 1) - 128) >> 8;
      l = l < 0 ? 0 : l;
      r = r > 63 ? 63 : r;
      for (int32_t c = l; c <= r; c++) M[y * W + c] = 255;
      if (y > 3 && y < H - 3 && (qat(k, y, tc + 1) * S[a]) >> 8 < QMIN && nb < NB && rndi(4) == 0) {
        BX[nb] = x + (((rndi(129) - 64) * w) >> 8);
        BY[nb] = (y << 8) + 128;
        BR[nb] = 300 + rndi(140) + (w > 900 ? 60 : 0);
        BT[nb] = tc;
        nb++;
      }
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wettingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &spoutsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &pumpK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &clarityK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !QH) return;
  k1 = knob256(wettingK, -256, 256);
  k2 = knob256(spoutsK, 0, 1024);
  k3 = knob256(pumpK, -256, 256);
  k4 = knob256(clarityK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs = rs ^ (rnd32() & 0xffff0000u);
    if (rs == 0) rs = 1;
    glass();
    for (int32_t k = 0; k < NG; k++) spot(k, true);
    spotRows();
    spouts();
    pt = 2400 + rndi(1200);  // the first stop comes half a minute to a minute in
    qf = at3(QTA, k3);
    l1 = rndi(4096) << 8;
    l2 = rndi(4096) << 8;
    l3 = rndi(4096) << 8;
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  if (SPA[(k2 + 128) >> 8] != nsp) spouts();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// one lamp's light scanned in along n lines of len LEDs, losing to the water what it gives out
static void scan(int32_t o0, int32_t step, int32_t len, int32_t lines, int32_t lstep, int32_t ii, int32_t cr, int32_t cg,
                 int32_t cb, int32_t ar, int32_t ag, int32_t ab, int32_t sc) {
  for (int32_t li = 0; li < lines; li++) {
    int32_t r = (ii * cr) >> 8, g = (ii * cg) >> 8, b = (ii * cb) >> 8;
    int32_t o = o0 + li * lstep;
    for (int32_t k = 0; k < len; k++, o += step) {
      const int32_t f = ((C[o] * T[o] * 421) >> 16) + ((M[o] * 61) >> 8);
      E[o * 3] = (uint16_t)(E[o * 3] + ((r * (f + sc)) >> 16));
      E[o * 3 + 1] = (uint16_t)(E[o * 3 + 1] + ((g * (f + sc)) >> 16));
      E[o * 3 + 2] = (uint16_t)(E[o * 3 + 2] + ((b * (f + sc)) >> 16));
      r -= (r * (f + ar)) >> 12;
      g -= (g * (f + ag)) >> 12;
      b -= (b * (f + ab)) >> 12;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !QH) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(C, 0, (size_t)N * 2);
  memset(T, 0, (size_t)N * 2);
  memset(E, 0, (size_t)N * 3 * 2);
  const int32_t pd = at3(PLA, k1);
  const int32_t B = cur;
  // the water on the glass, as wide as the flow reaching each row holds
  for (int32_t y = 0; y < H; y++) {
    const int32_t bc = (B * H + y) * NS, rn = RN[B * H + y];
    for (int32_t i = 0; i < rn; i++) {
      const int32_t a = bc + i, x = X[a], k = K[a];
      const int32_t qa = (qat(k, y, tc) * S[a]) >> 8;
      if (qa < QMIN) continue;
      const int32_t qn = (qsum(k) * S[a]) >> 8;
      int32_t w = WD[a];
      if (qn > 0) w = (w * (192 + isqrt((qa << 12) / qn))) >> 8;
      // a roll wave is a thicker band, and grows as it runs down
      const int32_t rb = 256 + (qa - qn > 0 ? qa - qn : 0) * y * 2 / ((qn > 0 ? qn : 1) + 1);
      if (pd > 0) {
        // on greasy glass the water runs as beads on a thread
        const int32_t ph = (y * 455 - tc * 20 + top(k) * 1300) & 4095;
        int32_t pf = 256 - pd + ((pd * (SIN[ph] + 4096)) >> 13);
        pf = pf < 0 ? 0 : pf;
        w = (w * pf) >> 8;
      }
      if (w < 96) continue;
      const int32_t l = x - (w >> 1), r = x + (w >> 1);
      int32_t c0 = l >> 8, c1 = (r - 1) >> 8;
      c0 = c0 < 0 ? 0 : c0;
      c1 = c1 > 63 ? 63 : c1;
      for (int32_t c = c0; c <= c1; c++) {
        const int32_t lo = c << 8, hi = lo + 256;
        const int32_t cov = (r < hi ? r : hi) - (l > lo ? l : lo);
        if (cov <= 0) continue;
        const int32_t o = y * W + c;
        C[o] = (uint16_t)(C[o] + cov > 256 ? 256 : C[o] + cov);
        if (rb > T[o]) T[o] = (uint16_t)rb;
      }
    }
  }
  // the beads
  for (int32_t i = 0; i < nb; i++) {
    const int32_t bx = BX[i], by = BY[i], br = BR[i];
    const int32_t x0 = (bx - br) >> 8, x1 = (bx + br) >> 8, y0 = (by - br) >> 8, y1 = (by + br) >> 8;
    for (int32_t y = y0; y <= y1; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = x0; x <= x1; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = (x << 8) + 128 - bx, dy = (y << 8) + 128 - by;
        int32_t cov = br + 128 - isqrt(dx * dx + dy * dy);
        if (cov <= 0) continue;
        cov = cov > 256 ? 256 : cov;
        const int32_t o = y * W + x;
        C[o] = (uint16_t)(C[o] + cov > 256 ? 256 : C[o] + cov);
        if (T[o] < 256) T[o] = 256;
      }
    }
  }
  // how far each wet LED is from dry glass: the water's face curves near its edge, all the way round
  for (int32_t o = 0; o < N; o++) D[o] = (uint8_t)(C[o] >= 256 ? 255 : (C[o] * 3) >> 8);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      int32_t d = D[o];
      if (d < 3) continue;
      if (x > 0 && D[o - 1] + 3 < d) d = D[o - 1] + 3;
      if (y > 0) {
        if (D[o - W] + 3 < d) d = D[o - W] + 3;
        if (x > 0 && D[o - W - 1] + 4 < d) d = D[o - W - 1] + 4;
        if (x < W - 1 && D[o - W + 1] + 4 < d) d = D[o - W + 1] + 4;
      }
      D[o] = (uint8_t)d;
    }
  for (int32_t y = H - 1; y >= 0; y--)
    for (int32_t x = W - 1; x >= 0; x--) {
      const int32_t o = y * W + x;
      int32_t d = D[o];
      if (d < 3) continue;
      if (x < W - 1 && D[o + 1] + 3 < d) d = D[o + 1] + 3;
      if (y < H - 1) {
        if (D[o + W] + 3 < d) d = D[o + W] + 3;
        if (x < W - 1 && D[o + W + 1] + 4 < d) d = D[o + W + 1] + 4;
        if (x > 0 && D[o + W - 1] + 4 < d) d = D[o + W - 1] + 4;
      }
      D[o] = (uint8_t)d;
    }
  for (int32_t o = 0; o < N; o++) {
    if (C[o] == 0) continue;
    const int32_t d = D[o];
    const int32_t cu = d <= 4 ? 448 : d < 13 ? 448 - (d - 4) * 35 : 128;
    T[o] = (uint16_t)((cu * T[o]) >> 8);
  }
  // the lamps' light, in from the left, the right and the bottom
  const int32_t ar = at3(ABR, k4), ag = at3(ABG, k4), ab = at3(ABB, k4), sc = at3(SCA, k4);
  const int32_t iL = 20000 + ((SIN[(l1 >> 8) & 4095] * 5000) >> 14);
  const int32_t iR = 20000 + ((SIN[(l2 >> 8) & 4095] * 5000) >> 14);
  const int32_t iB = 20000 + ((SIN[(l3 >> 8) & 4095] * 5000) >> 14);
  scan(0, 1, W, H, W, iL, LR[0], LG[0], LB[0], ar, ag, ab, sc);
  scan(W - 1, -1, W, H, W, iR, LR[1], LG[1], LB[1], ar, ag, ab, sc);
  scan((H - 1) * W, -W, H, W, 1, iB, LR[2], LG[2], LB[2], ar, ag, ab, sc);
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    const int32_t r = E[o], g = E[o + 1], b = E[o + 2];
    PFCanvas::setPixel(p & 63, p >> 6, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
  }
  PFCanvas::present();
}
}  // namespace CriticalAngle
