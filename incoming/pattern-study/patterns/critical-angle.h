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
// Cost. Everything is integer. setup() builds a Bhaskara sine and three small
// tables and takes 83 KB from the heap in one piece: two sweeps of the
// streams' paths, each spout's flow over the last 128 ticks, the glass's
// pull, the film the water leaves, and one frame of what the water on each
// LED lets out. A tick sweeps every stream down the pane two rows at a time,
// pushing it on each row, then draws the streams and beads into that frame
// row by row, each wet LED taking its distance to dry glass from the stream
// or bead it belongs to. A frame only scans the three
// lamps' light in along every row and column, two rows side by side, so at 60
// frames a second the frames between ticks cost the light alone. The first
// update() works out the glass and runs 300 ticks before the panel opens. No
// libm call runs after setup().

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
constexpr int32_t TICK = 33333;  // 30 ticks a second: the water falls a row a tick
constexpr int32_t PRE = 300;     // ticks the pump has run before the panel opens: ten seconds
constexpr int32_t NS = 20;       // streams in a row at most
constexpr int32_t MS = 12;       // spouts at most
constexpr int32_t NB = 120;      // beads at most
constexpr int32_t NG = 10;       // greasy spots on the glass
constexpr int32_t QMIN = 6;      // the least flow that wets the glass
constexpr int32_t HYS = 200;     // how much of where a row ran last tick it keeps, Q8
constexpr int32_t HS = H >> 1;  // rows the paths are swept in: every other row of LEDs
constexpr int32_t RS = 2 * HS * NS;

// the knobs' anchors at -1, 0 and 1
static const int32_t SPA[5] = {1, 3, 5, 8, 12};  // spouts
static const int32_t WKA[3] = {20, 70, 260};     // a stream's width to the root of its flow, Q8 LED
static const int32_t QTA[3] = {300, 1400, 4000};  // the pump's flow
static const int32_t RWA[3] = {10, 64, 150};     // how thick a roll wave is, Q8 of the flow
static const int32_t RUA[3] = {300, 2100, 6000}, RVA[3] = {200, 1200, 2000};  // ticks the pump runs between stops
static const int32_t PLA[3] = {256, 0, 0};       // how far a stream beads, Q8
static const int32_t SCA[3] = {160, 45, 15};    // what the glass scatters out of a beam a LED, of 65536
static const int32_t TNR[3] = {160, 35, 5}, TNB[3] = {110, 25, 3};  // what it drinks of the red and the blue beyond that, Q12
// the lamps, left, right and bottom: amber, teal and violet
static const int32_t LR[3] = {255, 0, 150}, LG[3] = {120, 190, 0}, LB[3] = {0, 230, 255};
constexpr int32_t FMAX = 3600;  // the most a LED of water lets out, of 65536

float wettingK = 0.0f, spoutsK = 2.0f, pumpK = 0.0f, clarityK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t RC[128];  // 65536 over 128..255: a division by a flow done as a multiply
static int16_t WQ[256];  // how wide water runs for the flow reaching it over its steady flow, Q6
static int16_t CU[256];  // how much of the light reaching it a wet LED lets out, by how far it is from dry glass
static bool tablesBuilt = false;

static int16_t* QH = nullptr;  // each spout's flow over the last 128 ticks
static int16_t* X = nullptr;   // a stream's middle, Q8 LED
static int16_t* V = nullptr;   // its slope, Q8 LED a row
static int16_t* WD = nullptr;  // its width when the pump runs steady, Q8 LED
static int16_t* K = nullptr;   // the spouts that feed it
static int16_t* S = nullptr;   // its share of their flow, Q8
static int16_t* Q = nullptr;   // its flow while the pump runs steady
static int16_t* QA = nullptr;  // the flow in it now, on each row of LEDs
static int16_t* WE = nullptr;  // and the width that flow holds, Q8 LED
static int16_t* FX = nullptr;  // the glass's pull sideways
static uint16_t* F = nullptr;  // how much of the light reaching it the water on each LED lets out, of 65536
static uint8_t* M = nullptr;   // the film the water leaves
static int32_t WL[NS], WR[NS];  // the water's edges on a row, Q8 LED
static int32_t RB[W];           // how much thicker a roll wave makes the water in each column, Q8
static int32_t IB[W];           // the bottom lamp's light left in each column
static int32_t FR[2 * W], EL[2 * W], EB[2 * W];  // what two rows let out, and what they show of the left and bottom lamps
static int32_t TT[3 * H];       // what is left of each colour after so many LEDs of glass, beyond the green, Q12
static int32_t KL[3 * W], KR[3 * W], KB[3 * H];  // each lamp's colour where it has come to, Q8

static int32_t init = 0, acc = 0, tc = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t cur = 0, nsp = 0;
static int32_t SPX[MS], SPV[MS], SPF[MS], SPT[MS], QN[MS];
static int32_t RN[2 * HS];
static uint8_t US[NS];
static int32_t GX[NG], GY[NG], GR[NG], GL[NG];
static uint16_t GM[H];
static int32_t G0[NG], GC[NG * 12];  // each spot's first row, and its half width on each of its rows, Q8 LED
static int32_t nb = 0;
static int32_t BX[NB], BY[NB], BR[NB], BT[NB];
static int32_t pon = 1, pt = 0, qf = 0, rst = 0, rpt = 0, rper = 40;
static int32_t l1 = 0, l2 = 0, l3 = 0, d2 = 0;  // the lamps' and the draught's slow clocks
static int32_t ln = 0, lg = 0, lt = 0;  // the draught's lean now, Q8, the lean it turns to, and ticks until it turns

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
    const size_t s16 = (size_t)MS * H + (size_t)RS * 7 + (size_t)H * NS + (size_t)N * 2;
    const size_t sz = s16 * 2 + (size_t)N;
    uint8_t* m = (uint8_t*)PFMem::alloc(sz);
    if (!m) return;
    QH = (int16_t*)m;
    X = QH + MS * H;
    V = X + RS;
    WD = V + RS;
    K = WD + RS;
    S = K + RS;
    Q = S + RS;
    WE = Q + RS;
    QA = WE + RS;
    FX = QA + H * NS;
    F = (uint16_t*)(FX + N);
    M = (uint8_t*)(F + N);
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t i = 0; i < 128; i++) RC[i] = (int16_t)(65536 / (128 + i));
  for (int32_t r = 0; r < 256; r++) WQ[r] = (int16_t)(192 + isqrt(r << 6));
  for (int32_t d = 0; d < 256; d++) CU[d] = (int16_t)(((d <= 4 ? 448 : d < 13 ? 448 - (d - 4) * 35 : 128) * 421) >> 8);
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
  GL[k] = first ? rndi(1800) : 600 + rndi(1200);
}
static void spotRows() {
  for (int32_t y = 0; y < H; y++) GM[y] = 0;
  for (int32_t k = 0; k < NG; k++) {
    const int32_t y0 = (GY[k] - GR[k]) >> 8, y1 = (GY[k] + GR[k]) >> 8, r = GR[k];
    G0[k] = y0;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = (y << 8) + 128 - GY[k];
      GC[k * 12 + y - y0] = isqrt(r * r - dy * dy > 0 ? r * r - dy * dy : 0);
      if (y >= 0 && y < H) GM[y] |= (uint16_t)(1 << k);
    }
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
static inline void mv(int32_t d, int32_t e) {
  X[d] = X[e];
  V[d] = V[e];
  WD[d] = WD[e];
  K[d] = K[e];
  S[d] = S[e];
  Q[d] = Q[e];
  WE[d] = WE[e];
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
      swp(Q, a, c);
      swp(WE, a, c);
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
      const int32_t qa = Q[a], qc = Q[c];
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
      Q[a] = (int16_t)q;
      WE[a] = (int16_t)weq(q);
      for (int32_t k = i + 1; k < n - 1; k++) mv(b + k, b + k + 1);
      n--;
    } else i++;
  }
  return n;
}

// the push sideways on a stream on row y: the glass, the draught, the film the stream left before, a
// greasy spot pushing the water off it by how far the water lies over it, and the frame's gasket
static inline int32_t push(int32_t x, int32_t w, int32_t y, int32_t dy) {
  const int32_t cx = x >> 8;
  const int32_t ci = y * W + (cx < 0 ? 0 : cx > 63 ? 63 : cx);
  int32_t f = FX[ci] + dy;
  const int32_t ml = cx - 2 >= 0 ? M[ci - 2] : 0, mr = cx + 2 < W ? M[ci + 2] : 0;
  f += (mr - ml) >> 2;
  int32_t sm = GM[y];
  while (sm) {
    const int32_t k = top(sm);
    sm &= ~(1 << k);
    const int32_t hc = GC[k * 12 + y - G0[k]], gx = GX[k];
    const int32_t ov = x < gx ? x + (w >> 1) - (gx - hc) : gx + hc - (x - (w >> 1));
    if (ov > 0) f += x < gx ? -(ov >> 4) : ov >> 4;
  }
  const int32_t el = x - (w >> 1), er = 16384 - x - (w >> 1);
  if (el < 768) f += (768 - el) >> 5;
  if (er < 768) f -= (768 - er) >> 5;
  return f;
}

static void tick() {
  tc++;
  // the pump: it stops now and then, and starts again with a surge
  pt--;
  if (pt <= 0) {
    pon = 1 - pon;
    if (pon) {
      pt = at3(RUA, k3) + rndi(at3(RVA, k3));
      rst = tc;
    } else pt = 150 + rndi(100);
  }
  const int32_t qt = at3(QTA, k3);
  int32_t tgt = pon ? qt : 0;
  if (pon && tc - rst < 60) tgt = qt + ((qt * (60 - (tc - rst))) >> 6);
  qf += (tgt - qf) >> 3;
  if (!pon && qf < 8) qf = 0;
  // roll waves: a pulse every half to one second
  rpt++;
  if (rpt >= rper) {
    rpt = 0;
    rper = 14 + rndi(15);
  }
  const int32_t rw = rpt < 3 ? rpt * 85 : rpt < 13 ? 256 - (rpt - 3) * 25 : 0;
  const int32_t rwk = at3(RWA, k3);
  // the spouts: their shares wander and their jets sway
  const int32_t t0 = tc & (H - 1);
  for (int32_t i = 0; i < MS; i++) {
    if (i >= nsp) {
      QN[i] = 0;
      QH[i * H + t0] = 0;
      continue;
    }
    if (rndi(200) == 0) SPT[i] = 128 + rndi(256);
    SPF[i] += (SPT[i] - SPF[i]) >> 5;
    SPV[i] += rndi(13) - 6;
    SPV[i] -= SPV[i] >> 4;
    QN[i] = qt * SPF[i] / (nsp * 256);
    const int32_t q = qf * SPF[i] / (nsp * 256);
    QH[i * H + t0] = (int16_t)(q + ((q * rw * rwk) >> 16));
  }
  l1 = (l1 + 360) & 1048575;  // the lamps breathe: once in 97 s
  l2 = (l2 + 603) & 1048575;  // 58 s
  l3 = (l3 + 479) & 1048575;  // 73 s
  // a draught leans on the wall and turns to a new lean every 10 to 30 s
  if (--lt <= 0) {
    lt = 300 + rndi(600);
    lg = rndi(25) - 12;
  }
  ln += ((lg << 8) - ln) >> 7;
  d2 = (d2 + 971) & 1048575;  // and ripples run up it, one every 9 s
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
  // the paths, swept from the spouts down two rows of LEDs at a time, each keeping most of where it ran
  // last tick
  const int32_t A = cur, B = 1 - cur;
  cur = B;
  int32_t n = 0;
  const int32_t b0 = B * HS * NS;
  for (int32_t i = 0; i < nsp; i++) {
    X[b0 + n] = (int16_t)SPX[i];
    V[b0 + n] = (int16_t)SPV[i];
    Q[b0 + n] = (int16_t)QN[i];
    WE[b0 + n] = (int16_t)weq(QN[i]);
    WD[b0 + n] = WE[b0 + n];
    K[b0 + n] = (int16_t)(1 << i);
    S[b0 + n] = 256;
    n++;
  }
  RN[B * HS] = join(b0, n, 0);
  const int32_t dr = ln >> 8;
  for (int32_t sr = 1; sr < HS; sr++) {
    const int32_t y = sr << 1;
    const int32_t bp = (B * HS + sr - 1) * NS, bc = (B * HS + sr) * NS, bo = (A * HS + sr) * NS;
    int32_t pn = RN[B * HS + sr - 1];
    const int32_t on = RN[A * HS + sr];
    memset(US, 0, sizeof(US));
    // the draught on the two rows of LEDs this row covers, and the ripples running up it
    const int32_t dy1 = dr + ((SIN[((y - 1) * 96 + (d2 >> 6)) & 4095] * 8) >> 14);
    const int32_t dy0 = dr + ((SIN[(y * 96 + (d2 >> 6)) & 4095] * 8) >> 14);
    for (int32_t i = 0; i < pn; i++) {
      const int32_t a = bc + i;
      mv(a, bp + i);
      int32_t x = X[a], v = V[a], w = WD[a];
      // a heavy stream turns less: the push over its flow, the division done by the reciprocal table and
      // rounded toward nought both ways, so no stream leans either way of its own
      const int32_t qe = Q[a] + 300, qt = top(qe), rq = 300 * RC[(qe >> (qt - 7)) - 128], sh = qt + 9;
      // down the two rows of LEDs, each pushing where the stream is on it
      for (int32_t h = 1; h >= 0; h--) {
        const int32_t f = push(x, w, y - h, h ? dy1 : dy0);
        const int32_t af = f < 0 ? (f < -8191 ? 8191 : -f) : f > 8191 ? 8191 : f, tv = (af * rq) >> sh;
        v += f < 0 ? -tv : tv;
        v -= v >> 3;
        v = v > 320 ? 320 : v < -320 ? -320 : v;
        x += v;
      }
      // where this row ran last tick: the nearest stream from the same spouts, of about this width
      int32_t best = -1, bd = 512;
      for (int32_t j = 0; j < on; j++) {
        const int32_t xo = X[bo + j];
        if (xo - x >= bd) break;
        if (x - xo >= bd || US[j] || (K[bo + j] & K[a]) == 0 || iabs(WD[bo + j] - w) > (w >> 2) + 256) continue;
        const int32_t d = iabs(xo - x);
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
      for (int32_t h = 0; h < 2; h++) {
        int32_t dw = (WE[a] - w) >> 3;
        dw = dw > 72 ? 72 : dw < -72 ? -72 : dw;
        w += dw;
      }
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
        const int32_t sl = S[a] * (gx - l) / w, ql = Q[a] * (gx - l) / w;
        for (int32_t j = pn; j > i + 1; j--) mv(bc + j, bc + j - 1);
        pn++;
        mv(a + 1, a);
        X[a] = (int16_t)((l + gx) >> 1);
        WD[a] = (int16_t)(gx - l);
        S[a] = (int16_t)(sl > 1 ? sl : 1);
        Q[a] = (int16_t)ql;
        WE[a] = (int16_t)weq(ql);
        V[a] = (int16_t)(V[a] - 24);
        X[a + 1] = (int16_t)((gx + r) >> 1);
        WD[a + 1] = (int16_t)(r - gx);
        S[a + 1] = (int16_t)(S[a + 1] - sl > 1 ? S[a + 1] - sl : 1);
        Q[a + 1] = (int16_t)(Q[a + 1] - ql);
        WE[a + 1] = (int16_t)weq(Q[a + 1]);
        V[a + 1] = (int16_t)(V[a + 1] + 24);
        i++;
      }
    }
    RN[B * HS + sr] = join(bc, pn, y);
  }
  // the film the water leaves dries
  if ((tc & 1) == 0)
    for (int32_t i = 0; i < N; i++) M[i] = (uint8_t)(M[i] - ((M[i] >> 5) + (M[i] > 0 ? 1 : 0)));
  // then row by row: the flow in each stream now and a tick on, the film it leaves, a bead where the last
  // of the water passes, and what the water on each LED lets out of the light. Only a tick changes that,
  // so draw() only lights it. The water is as wide as the flow reaching the row holds, and a wet LED lets
  // out more the nearer it is to dry glass, where the water's face curves; the pane's own edges are not
  // the water's.
  memset(F, 0, (size_t)N * 2);
  const int32_t pd = at3(PLA, k1);
  int32_t wn = 0, rbs = 0;
  for (int32_t y = 0; y < H; y++) {
    // an odd row lies a step down the slope from the swept row above it
    const int32_t bc = (B * HS + (y >> 1)) * NS, rn = RN[B * HS + (y >> 1)], qc = y * NS, odd = y & 1;
    const int32_t h0 = (tc - y) & (H - 1), h1 = (h0 + 1) & (H - 1);
    for (int32_t i = 0; i < rn; i++) {
      const int32_t a = bc + i, k = K[a], sa = S[a];
      int32_t q0 = 0, q1 = 0;
      for (int32_t m = k; m;) {
        const int32_t j = top(m);
        m &= ~(1 << j);
        q0 += QH[j * H + h0];
        q1 += QH[j * H + h1];
      }
      QA[qc + i] = (int16_t)((q0 * sa) >> 8);
      const int32_t qa = QA[qc + i];
      if (qa < QMIN) continue;
      const int32_t x = odd ? X[a] + V[a] : X[a], wd = WD[a];
      int32_t fl = (x - (wd >> 1) + 128) >> 8, fr = (x + (wd >> 1) - 128) >> 8;
      fl = fl < 0 ? 0 : fl;
      fr = fr > 63 ? 63 : fr;
      for (int32_t c = fl; c <= fr; c++) M[y * W + c] = 255;
      if (y > 3 && y < H - 3 && (q1 * sa) >> 8 < QMIN && nb < NB && rndi(4) == 0) {
        BX[nb] = x + (((rndi(129) - 64) * wd) >> 8);
        BY[nb] = (y << 8) + 128;
        BR[nb] = 300 + rndi(140) + (wd > 900 ? 60 : 0);
        BT[nb] = tc;
        nb++;
      }
      const int32_t qn = Q[a];
      int32_t w = wd, rb = 256;
      if (qn > 0) {
        // the flow reaching the row over the flow it runs at steady, Q6, up to four times
        const int32_t e = top(qn), m = e >= 7 ? qn >> (e - 7) : qn << (7 - e);
        int32_t r6 = (qa * RC[m - 128]) >> (e + 3);
        r6 = r6 > 255 ? 255 : r6;
        w = (w * WQ[r6]) >> 8;
        // a roll wave is a thicker band, and grows as it runs down
        if (r6 > 64) rb += ((r6 - 64) * y) >> 5;
      }
      if (pd > 0) {
        // on greasy glass the water runs as beads on a thread, each spout's beads at their own spacing and
        // speed, bunched and spread by a slow wave along the thread, and each bead keeping its own size
        const int32_t jb = top(k);
        const int32_t P = y * (380 + ((jb * 53) & 127)) - tc * (30 + ((jb * 29) & 31)) + jb * 1300 +
                          (SIN[(y * 97 + jb * 911 + tc * 6) & 4095] >> 4);
        int32_t pf = 256 - pd + ((pd * (SIN[P & 4095] + 4096)) >> 13);
        pf = pf < 0 ? 0 : pf;
        const int32_t hz = (int32_t)(((uint32_t)(((P + 1024) >> 12) + jb * 7919) * 0x9e3779b1u) >> 24);
        pf = (pf * (256 + (((hz - 128) * pd) >> 9))) >> 8;
        w = (w * pf) >> 8;
      }
      if (w < 96) continue;
      // the water on this row, kept in order of its left edge
      const int32_t l = x - (w >> 1), r = x + (w >> 1);
      int32_t j = wn++;
      while (j > 0 && WL[j - 1] > l) {
        WL[j] = WL[j - 1];
        WR[j] = WR[j - 1];
        j--;
      }
      WL[j] = l;
      WR[j] = r;
      if (rb > 256) {
        // a roll wave thickens the water it runs in
        int32_t c0 = l >> 8, c1 = (r - 1) >> 8;
        c0 = c0 < 0 ? 0 : c0;
        c1 = c1 > 63 ? 63 : c1;
        for (int32_t c = c0; c <= c1; c++)
          if (RB[c] < rb) RB[c] = rb;
        rbs = 1;
      }
    }
    // streams that overlap, or lie less than a LED apart, are one water, and a LED lets out more the
    // nearer it is to dry glass
    const int32_t o = y * W;
    for (int32_t i = 0; i < wn;) {
      const int32_t l = WL[i];
      int32_t r = WR[i++];
      while (i < wn && WL[i] < r + 256) {
        if (WR[i] > r) r = WR[i];
        i++;
      }
      const int32_t lx = l <= 0 ? -65536 : l, rx = r >= W << 8 ? 81920 : r;
      int32_t c0 = l >> 8, c1 = (r - 1) >> 8;
      c0 = c0 < 0 ? 0 : c0;
      c1 = c1 > 63 ? 63 : c1;
      for (int32_t c = c0; c <= c1; c++) {
        const int32_t lo = c << 8, hi = lo + 256;
        const int32_t cov = (r < hi ? r : hi) - (l > lo ? l : lo);
        // thirds of a LED to the nearer edge
        const int32_t e = lo + 128 - lx < rx - lo - 128 ? lo + 128 - lx : rx - lo - 128;
        int32_t d = ((e * 3) >> 8) + 2;
        d = d < 0 ? 0 : d > 255 ? 255 : d;
        F[o + c] = (uint16_t)(F[o + c] + ((cov * CU[d] * RB[c]) >> 16));
      }
    }
    if (rbs) {
      for (int32_t c = 0; c < W; c++) RB[c] = 256;
      rbs = 0;
    }
    wn = 0;
  }
  // beads dry up, or are taken up by water running over them
  for (int32_t i = 0; i < nb;) {
    int32_t gone = 0;
    if ((tc + i) % 7 == 0) BR[i] -= 2;
    if (BR[i] < 200) gone = 1;
    else if (tc - BT[i] > 20) {
      const int32_t y = BY[i] >> 8, bc = (B * HS + (y >> 1)) * NS, rn = RN[B * HS + (y >> 1)], odd = y & 1;
      for (int32_t j = 0; j < rn; j++)
        if (iabs(X[bc + j] + (odd ? V[bc + j] : 0) - BX[i]) < WD[bc + j] >> 1 && QA[y * NS + j] >= QMIN) {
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
  // the beads
  for (int32_t i = 0; i < nb; i++) {
    const int32_t bx = BX[i], by = BY[i], br = BR[i];
    const int32_t x0 = (bx - br) >> 8, x1 = (bx + br) >> 8, y0 = (by - br) >> 8, y1 = (by + br) >> 8;
    for (int32_t y = y0; y <= y1; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = x0; x <= x1; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = (x << 8) + 128 - bx, dy = (y << 8) + 128 - by;
        const int32_t cv = br + 128 - isqrt(dx * dx + dy * dy);
        if (cv <= 0) continue;
        int32_t d = (((cv - 128) * 3) >> 8) + 2;
        d = d < 0 ? 0 : d > 255 ? 255 : d;
        const int32_t o = y * W + x;
        const int32_t v = F[o] + (((cv > 256 ? 256 : cv) * CU[d]) >> 8);
        F[o] = (uint16_t)(v > FMAX ? FMAX : v);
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
    for (int32_t c = 0; c < W; c++) RB[c] = 256;
    rs = rnd32() | 1u;
    rs = rs ^ (rnd32() & 0xffff0000u);
    if (rs == 0) rs = 1;
    glass();
    for (int32_t k = 0; k < NG; k++) spot(k, true);
    spotRows();
    spouts();
    pt = 1200 + rndi(600);  // the first stop comes half a minute to a minute in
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !QH) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the lamps' light: violet scanned up each column, amber along each row from the left, teal from the
  // right. What a LED lets out the beam loses, the water most and the glass's own haze a little, and a
  // sixteenth of it is what the LED shows. The glass drinks the red and blue a little faster than the
  // green, so a lamp's colour shifts with the distance it has come.
  const int32_t sc = at3(SCA, k4);
  const int32_t AC[3] = {at3(TNR, k4), 0, at3(TNB, k4)};
  for (int32_t c = 0; c < 3; c++) {
    TT[c * H] = 4096;
    for (int32_t d = 1; d < H; d++) TT[c * H + d] = (TT[c * H + d - 1] * (4096 - AC[c])) >> 12;
  }
  // each lamp's colour by how far it has come, Q8
  for (int32_t c = 0; c < 3; c++) {
    const int32_t* A = c == 0 ? LR : c == 1 ? LG : LB;
    const int32_t t = c * H;
    for (int32_t x = 0; x < W; x++) {
      KL[c * W + x] = (A[0] * TT[t + x]) >> 12;
      KR[c * W + x] = (A[1] * TT[t + W - 1 - x]) >> 12;
    }
    for (int32_t y = 0; y < H; y++) KB[c * H + y] = (A[2] * TT[t + H - 1 - y]) >> 12;
  }
  const int32_t iL = 26000 + ((SIN[(l1 >> 8) & 4095] * 9000) >> 14);
  const int32_t iR = 26000 + ((SIN[(l2 >> 8) & 4095] * 9000) >> 14);
  const int32_t iB = 26000 + ((SIN[(l3 >> 8) & 4095] * 9000) >> 14);
  // the glass takes nothing more of the green, so the two greens stay as the lamps make them
  const int32_t gl = LG[0], gr = LG[1];
  for (int32_t x = 0; x < W; x++) IB[x] = iB;
  for (int32_t y = H - 1; y > 0; y -= 2) {
    const int32_t o = y * W, u = o - W;
    // the amber along the two rows side by side, the violet meeting the lower first
    int32_t I0 = iL, I1 = iL;
    for (int32_t x = 0; x < W; x++) {
      const int32_t f0 = ((M[o + x] * 61) >> 8) + F[o + x] + sc;
      const int32_t f1 = ((M[u + x] * 61) >> 8) + F[u + x] + sc;
      FR[x] = f0;
      FR[W + x] = f1;
      const int32_t eb0 = (IB[x] * f0) >> 16;
      const int32_t ib = IB[x] - (eb0 << 4);
      const int32_t eb1 = (ib * f1) >> 16;
      IB[x] = ib - (eb1 << 4);
      EB[x] = eb0;
      EB[W + x] = eb1;
      const int32_t el0 = (I0 * f0) >> 16, el1 = (I1 * f1) >> 16;
      EL[x] = el0;
      EL[W + x] = el1;
      I0 -= el0 << 4;
      I1 -= el1 << 4;
    }
    for (int32_t h = 0; h < 2; h++) {
      const int32_t yy = y - h, hw = h * W, kr = KB[yy], kb = KB[2 * H + yy];
      int32_t I = iR;
      // the amber lamp has no blue in it, the teal no red and the violet no green
      for (int32_t x = W - 1; x >= 0; x--) {
        const int32_t er = (I * FR[hw + x]) >> 16;
        I -= er << 4;
        const int32_t el = EL[hw + x], eb = EB[hw + x];
        const int32_t r = (el * KL[x] + eb * kr) >> 8;
        const int32_t g = (el * gl + er * gr) >> 8;
        const int32_t b = (er * KR[2 * W + x] + eb * kb) >> 8;
        PFCanvas::setPixel(x, yy, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace CriticalAngle
