// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Flip Walk
// Author:  patternflow-lab
// Lineage: triangulations of a convex polygon counted by the Catalan numbers (Eugene Catalan, 1838, year from memory); the flip graph and its distance, rotation distance (Sleator, Tarjan and Thurston, 1988, year from memory); the biased walk, the swing of a flip and the drawing original, pattern round 333
// Twin:    incoming/pattern-study/patterns/flip-walk.js (the JavaScript is the source of truth)
//
// The device's copy of Flip Walk, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The walk and the drawing are integer arithmetic on five tables setup()
// builds: a 512-step sine, the outline (a superellipse in nine exponents) and
// where the corners sit on it, a table of exp(-i/64) for the weights of the
// walk, and the 256-step colour path. A cut is at most 14 triangles and a
// flip's two moving facets, each filled row by row between the two edges that
// bound it on that row, so a frame touches each LED of a facet once and
// the lit panel about once over. The only libm
// calls are in setup() (about 20,000, once); a frame calls none. The corners,
// their heights and the clocks are tables and 32-bit integers that wrap by
// themselves. The one 64 by 128 frame the facets add into sits in PFMem
// (24 KB, taken once in setup() and used as scratch before the first frame);
// the statics are the tables, about 16 KB. The walk's work comes in bursts: a
// new Sides re-cuts the polygon with 12 n + 60 silent flips, each one listing
// at most 13 diagonals, about 70,000 integer operations at 16 sides, once.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FlipWalk {
const char* NAME = "Flip Walk";
const char* const KNOB_LABELS[4] = {"Sides", "Lean", "Squareness", "Lead"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int MAXN = 16;
constexpr int ROWS = 9;
constexpr int PAD = 258;
constexpr int BIAS = 16;
constexpr int32_t WAIT_MIN = 600000;
constexpr int32_t WAIT_SPAN = 1900000;
constexpr int32_t DUR = 1300000;
constexpr int32_t HOT_MIN = 60000;
constexpr int32_t HOT_SPAN = 200000;
constexpr int32_t HOT_DUR = 400000;
constexpr int AMB = 116;
constexpr int DIFF = 190;
constexpr int LZ = 192;
constexpr int ZAMP = 4000;

// knobs, opening where the Lab opens them (Lead's 0.06 is pulled up to its range's 0.7)
float sides = 8.0f;
float lean = 2.0f;
float squareness = 0.0f;
float leadw = 0.7f;

int16_t SIN[512];          // Q14, 512 steps a turn
uint16_t TAB[ROWS * PAD];  // cos(w)^(2/p) in Q15, w in 256ths of a quarter turn
uint16_t CINV[ROWS * PAD]; // where along a quadrant the corners sit, Q16 of a quarter turn
uint16_t EXPT[1024];       // exp(-i/64) in Q16
uint8_t PAL[256 * 3];      // the colour path, out and back
static const int RING[6][3] = {{12, 176, 168}, {30, 118, 238}, {130, 72, 242}, {230, 62, 184}, {246, 70, 134}, {255, 104, 96}};
static const int GROUND[3] = {5, 6, 16};
static const int SHADOW[3] = {40, 10, 74};

uint8_t* FB = nullptr;

struct Flip {
  uint8_t on;
  int8_t a, b, c, d, q0, q1, q2, q3, ty;
  int32_t t, dur;
  int16_t k1, k2, n1, n2;
};

int n = 0, lean4 = -1, sq = 0, gap = 1, nt = 0;
int8_t ap[256];
int16_t dv[256];
int8_t dep[256];
uint8_t busy[256];
int8_t tx[16], ty[16], tz[16];
Flip fl[3];
int32_t waitUs = 0;
int hot = 0, veil = 256;
uint32_t t1 = 0x13198a2eu, t2 = 0x03707344u, t3 = 0xa4093822u, tp = 0x299f31d0u, tq = 0x082efa98u, tl = 0x452821e6u;
int LX = 0, LY = 0;  // the light, Q8, a unit vector with LZ

int32_t VX[16], VY[16], VZ[16];
int DEG[16], dgx[16], dgz[16];
int cX[16], cY[16], cZ[16], cW[16], cT[16], cWt[16];
int cTotal = 0;
int STK[64];
int32_t PX[4], PY[4], ECX[4], ECY[4], EOX[4], EOY[4], EV[4], EST[4];
int CR = 0, CG = 0, CB = 0;

inline uint32_t rnd32() { return esp_random(); }

inline int isqrt(int vi) {
  uint32_t v = (uint32_t)vi, r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return (int)r;
}

inline int key3(int x, int y, int z) {
  const int lo = x < y ? (x < z ? x : z) : (y < z ? y : z);
  const int hi = x > y ? (x > z ? x : z) : (y > z ? y : z);
  return lo * 16 + hi;
}

// the triangles of the cut, and each one's depth in the dual tree rooted at the bottom side
void buildTris() {
  int m = 0;
  for (int z = 2; z < n; z++)
    for (int x = 0; x < z - 1; x++) {
      const int y = ap[x * 16 + z];
      if (y >= 0) {
        tx[m] = (int8_t)x;
        ty[m] = (int8_t)y;
        tz[m] = (int8_t)z;
        m++;
      }
    }
  nt = m;
  int sp = 0;
  STK[sp++] = n - 1;
  STK[sp++] = 0;
  while (sp) {
    const int d = STK[--sp];
    const int key = STK[--sp];
    dep[key] = (int8_t)d;
    const int x = key >> 4, z = key & 15, y = ap[key];
    if (y - x >= 2) {
      STK[sp++] = x * 16 + y;
      STK[sp++] = d + 1;
    }
    if (z - y >= 2) {
      STK[sp++] = y * 16 + z;
      STK[sp++] = d + 1;
    }
  }
}

// every diagonal that can flip now, with its weight; returns how many
int listCands() {
  for (int i = 0; i < 16; i++) DEG[i] = 0;
  int m = 0;
  for (int z = 2; z < n; z++)
    for (int x = 0; x < z - 1; x++)
      if (ap[x * 16 + z] >= 0 && !(x == 0 && z == n - 1)) {
        dgx[m] = x;
        dgz[m] = z;
        m++;
        DEG[x]++;
        DEG[z]++;
      }
  const int ln = (lean4 - 8) * (hot ? 2 : 1);
  const int emax = ((ln < 0 ? -ln : ln) * 28 * BIAS) / (n - 3);
  int c = 0;
  cTotal = 0;
  for (int i = 0; i < m; i++) {
    const int x = dgx[i], z = dgz[i], y = ap[x * 16 + z];
    int w = -1, t = 0, pk = 0;
    for (int j = z + 1; j < n; j++)
      if (ap[x * 16 + j] == z) {
        w = j;
        t = 0;
        pk = x * 16 + j;
        break;
      }
    if (w < 0)
      for (int h = 0; h < x; h++)
        if (ap[h * 16 + z] == x) {
          w = h;
          t = 1;
          pk = h * 16 + z;
          break;
        }
    if (busy[x * 16 + z] || busy[pk]) continue;
    int d = 2 * (DEG[y] + DEG[w] - DEG[x] - DEG[z]) + 4;
    d = d < -28 ? -28 : d > 28 ? 28 : d;
    const int e = (ln * d * BIAS) / (n - 3);
    const int idx = emax - e > 1023 ? 1023 : emax - e;
    const int wt = EXPT[idx] < 1 ? 1 : EXPT[idx];
    cX[c] = x;
    cY[c] = y;
    cZ[c] = z;
    cW[c] = w;
    cT[c] = t;
    cWt[c] = wt;
    cTotal += wt;
    c++;
  }
  return c;
}

// the JavaScript's Math.random() draw, in the same place
inline int pick() {
  int sel = (int)(((uint64_t)(rnd32() >> 12) * (uint32_t)cTotal) >> 20);
  int k = 0;
  while (sel >= cWt[k]) {
    sel -= cWt[k];
    k++;
  }
  return k;
}

// swap a diagonal of the quad q0 < q1 < q2 < q3: type 0 turns (q0,q2) into (q1,q3), type 1 (q1,q3) into (q0,q2)
inline void applyFlip(int q0, int q1, int q2, int q3, int t) {
  if (t == 0) {
    ap[q0 * 16 + q3] = (int8_t)q1;
    ap[q0 * 16 + q2] = -1;
    ap[q1 * 16 + q3] = (int8_t)q2;
  } else {
    ap[q0 * 16 + q3] = (int8_t)q2;
    ap[q1 * 16 + q3] = -1;
    ap[q0 * 16 + q2] = (int8_t)q1;
  }
}

// the quad round candidate k, sorted
inline void quadOf(int k, int* q) {
  if (cT[k] == 0) {
    q[0] = cX[k]; q[1] = cY[k]; q[2] = cZ[k]; q[3] = cW[k];
  } else {
    q[0] = cW[k]; q[1] = cX[k]; q[2] = cY[k]; q[3] = cZ[k];
  }
}

void rebuild(int nn) {
  veil = n ? 0 : 256;
  n = nn;
  for (int i = 0; i < 256; i++) {
    ap[i] = -1;
    busy[i] = 0;
  }
  for (int z = 2; z < n; z++) ap[z] = (int8_t)(z - 1);
  for (int i = 0; i < 3; i++) fl[i].on = 0;
  const int steps = 12 * n + 60;
  int q[4];
  for (int i = 0; i < steps; i++) {
    listCands();
    const int k = pick();
    quadOf(k, q);
    applyFlip(q[0], q[1], q[2], q[3], cT[k]);
  }
  buildTris();
  for (int i = 0; i < nt; i++) {
    const int key = tx[i] * 16 + tz[i];
    dv[key] = (int16_t)(dep[key] * 256);
  }
  waitUs = 350000;
  hot = 0;
}

bool startFlip() {
  Flip* f = nullptr;
  for (int i = 0; i < 3; i++)
    if (!fl[i].on) {
      f = &fl[i];
      break;
    }
  if (!f) return false;
  if (!listCands()) return false;
  const int k = pick();
  const uint32_t dir = rnd32() >> 31;
  int q[4];
  quadOf(k, q);
  f->q0 = (int8_t)q[0]; f->q1 = (int8_t)q[1]; f->q2 = (int8_t)q[2]; f->q3 = (int8_t)q[3];
  f->ty = (int8_t)cT[k];
  int a, b, c, d;
  if (f->ty == 0) { a = q[0]; b = q[1]; c = q[2]; d = q[3]; } else { a = q[1]; b = q[2]; c = q[3]; d = q[0]; }
  if (dir) { const int t = b; b = d; d = t; }
  f->a = (int8_t)a; f->b = (int8_t)b; f->c = (int8_t)c; f->d = (int8_t)d;
  f->k1 = (int16_t)key3(a, b, c);
  f->k2 = (int16_t)key3(a, c, d);
  f->n1 = (int16_t)key3(b, c, d);
  f->n2 = (int16_t)key3(a, b, d);
  busy[f->k1] = 1;
  busy[f->k2] = 1;
  f->t = 0;
  f->dur = hot ? HOT_DUR : DUR;
  f->on = 1;
  return true;
}

void finishFlip(Flip* f) {
  const int16_t d1 = dv[f->k1], d2 = dv[f->k2];
  busy[f->k1] = 0;
  busy[f->k2] = 0;
  applyFlip(f->q0, f->q1, f->q2, f->q3, f->ty);
  buildTris();
  dv[f->n1] = d1;
  dv[f->n2] = d2;
  f->on = 0;
}

void setup() {
  for (int i = 0; i < 512; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 512.0f)) * 16384.0f + 0.5f);

  FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  // the first frame has not been drawn, so its memory is scratch for the outline tables
  static float spare[1];
  float* px = FB ? (float*)FB : spare;
  float* py = px + 257;
  float* ds = py + 257;
  float* M = ds + 256;
  const int N = 256;
  if (FB)
    for (int e = 0; e < ROWS; e++) {
      const float k = 2.0f / (2.0f + (float)e * 0.5f);
      for (int i = 0; i <= 256; i++) {
        float cc = cosf((float)i * (PI / 512.0f));
        if (cc < 0.0f) cc = 0.0f;
        TAB[e * PAD + i] = (uint16_t)PFMath::ifloor(32768.0f * powf(cc, k) + 0.5f);
      }
      TAB[e * PAD + 257] = TAB[e * PAD + 256];
      for (int i = 0; i <= N; i++) {
        const float w = (float)i * (PI / (2.0f * (float)N));
        float cc = cosf(w);
        if (cc < 0.0f) cc = 0.0f;
        px[i] = 29.0f * powf(sinf(w), k);
        py[i] = 61.0f * powf(cc, k);
      }
      for (int i = 0; i < N; i++) {
        const float dx = px[i + 1] - px[i], dy = py[i + 1] - py[i];
        ds[i] = sqrtf(dx * dx + dy * dy) + 1e-9f;
      }
      M[0] = 0.0f;
      for (int i = 0; i < N; i++) {
        const int ia = i > 0 ? i - 1 : 0, ib = i < N - 1 ? i : N - 2;
        const float ca = (px[ia + 1] - px[ia]) * (py[ia + 2] - py[ia + 1]) - (py[ia + 1] - py[ia]) * (px[ia + 2] - px[ia + 1]);
        const float cb = (px[ib + 1] - px[ib]) * (py[ib + 2] - py[ib + 1]) - (py[ib + 1] - py[ib]) * (px[ib + 2] - px[ib + 1]);
        const float ta = (ca < 0.0f ? -ca : ca) / (ds[ia] * ds[ia + 1]);
        const float tb = (cb < 0.0f ? -cb : cb) / (ds[ib] * ds[ib + 1]);
        M[i + 1] = M[i] + sqrtf(ds[i] * ((ta + tb) * 0.5f));
      }
      int kk = 0;
      for (int j = 0; j <= 256; j++) {
        const float target = (M[N] * (float)j) / 256.0f;
        while (kk < N - 1 && M[kk + 1] < target) kk++;
        float f = (target - M[kk]) / (M[kk + 1] - M[kk]);
        f = f < 0.0f ? 0.0f : f > 1.0f ? 1.0f : f;
        int v = PFMath::ifloor(((float)kk + f) / (float)N * 65536.0f + 0.5f);
        CINV[e * PAD + j] = (uint16_t)(v > 65535 ? 65535 : v);
      }
      CINV[e * PAD + 257] = CINV[e * PAD + 256];
    }

  for (int i = 0; i < 1024; i++) EXPT[i] = (uint16_t)PFMath::ifloor(65535.0f * expf(-(float)i / 64.0f) + 0.5f);

  for (int i = 0; i < 256; i++) {
    const int u = i < 128 ? i * 2 : (255 - i) * 2;
    const int t = u * 5;
    const int* a = RING[t >> 8];
    const int* b = RING[(t >> 8) + 1];
    const int f = t & 255;
    for (int c = 0; c < 3; c++) PAL[i * 3 + c] = (uint8_t)(a[c] + (((b[c] - a[c]) * f) >> 8));
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sides, 8.0f, 16.0f, 8.0f / 48.0f);
  PFParams::apply(input, 1, &lean, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &squareness, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &leadw, 0.7f, 3.4f, 2.7f / 48.0f);
  int nn = PFMath::ifloor(sides + 0.5f);
  nn = nn < 8 ? 8 : nn > MAXN ? MAXN : nn;
  int l4 = PFMath::ifloor(lean * 4.0f + 0.5f);
  l4 = l4 < 0 ? 0 : l4 > 16 ? 16 : l4;
  const float sqf = squareness < 0.0f ? 0.0f : squareness > 1.0f ? 1.0f : squareness;
  const float ld = leadw < 0.7f ? 0.7f : leadw > 3.4f ? 3.4f : leadw;
  sq = PFMath::ifloor(sqf * 2048.0f);
  gap = PFMath::ifloor(ld * 16.0f + 0.5f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);

  if (!FB) return;
  if (nn != n) {
    lean4 = l4;
    rebuild(nn);
  } else if (l4 != lean4) {
    lean4 = l4;
    hot = 2 * n + 6;
    if (waitUs > 120000) waitUs = 120000;
  }

  t1 += us * 18u;
  t2 += us * 11u;
  t3 += us * 25u;
  tp += us * 40u;
  tl += us * 57u;
  tq += us * 44u;
  if (veil < 256) {
    const int v = veil + (int)((us * 256u) / 500000u);
    veil = v > 256 ? 256 : v;
  }

  for (int i = 0; i < 3; i++) {
    Flip* f = &fl[i];
    if (!f->on) continue;
    f->t += (int32_t)us;
    if (f->t >= f->dur) finishFlip(f);
  }
  waitUs -= (int32_t)us;
  if (waitUs <= 0) {
    if (startFlip()) {
      const uint32_t r = rnd32();
      if (hot) {
        waitUs = HOT_MIN + (int32_t)(((uint64_t)r * (uint32_t)HOT_SPAN) >> 32);
        hot--;
      } else {
        waitUs = WAIT_MIN + (int32_t)(((uint64_t)r * (uint32_t)WAIT_SPAN) >> 32);
      }
    } else {
      waitUs = 100000;
    }
  }
  int a = (int)((us * 256u) / 350000u);
  a = a > 256 ? 256 : a;
  for (int i = 0; i < nt; i++) {
    const int key = tx[i] * 16 + tz[i];
    const int diff = dep[key] * 256 - dv[key];
    dv[key] = (int16_t)(diff > -4 && diff < 4 ? dep[key] * 256 : dv[key] + ((diff * a) >> 8));
  }
}

// where every corner stands: Q4 LED, the outline row for this squareness, the drift of each corner round it
void place() {
  const int la = 328 + ((64 * SIN[tl >> 23]) >> 14);
  LX = (169 * SIN[(la + 128) & 511]) >> 14;
  LY = (169 * SIN[la & 511]) >> 14;
  const int ex = (sq >> 8) >= 8 ? 7 : (sq >> 8);
  const int fe = sq >= 2048 ? 256 : (sq & 255);
  const int e0 = ex * PAD;
  const int e1 = e0 + PAD;
  const int A = 472 + ((10 * SIN[tp >> 23]) >> 14);
  const int B = 984 + ((14 * SIN[tq >> 23]) >> 14);
  const int ampg = 13107 / n;
  const int zamp = ZAMP / n;
  for (int i = 0; i < n; i++) {
    const uint32_t m1 = (uint32_t)(5 + ((i * 7 + 3) % 6));
    const uint32_t m2 = (uint32_t)(3 + ((i * 11 + 1) % 7));
    const uint32_t m3 = (uint32_t)(3 + ((i * 5 + 2) % 6));
    const uint32_t o1 = (uint32_t)i * 0x9e3779b9u;
    const uint32_t o2 = (uint32_t)(i + 5) * 0x7f4a7c15u;
    const uint32_t o3 = (uint32_t)(i + 11) * 0x85ebca6bu;
    const int dsum = 5 * SIN[(t1 * m1 + o1) >> 23] + 3 * SIN[(t2 * m2 + o2) >> 23];
    const int g = (((2 * i + 1) * 32768) / n + ((ampg * dsum) >> 17)) & 65535;
    const int q = g >> 14;
    const int r = g & 16383;
    const int rr = (q & 1) ? 16384 - r : r;
    const int j = rr >> 6;
    const int fr = rr & 63;
    const int c0 = CINV[e0 + j] + (((CINV[e0 + j + 1] - CINV[e0 + j]) * fr) >> 6);
    const int c1 = CINV[e1 + j] + (((CINV[e1 + j + 1] - CINV[e1 + j]) * fr) >> 6);
    const int w = c0 + (((c1 - c0) * fe) >> 8);
    const int pw = w >> 8, pf = w & 255;
    const int qw = 65536 - w;
    const int qp = qw >> 8, qf = qw & 255;
    const int ty0 = TAB[e0 + pw] + (((TAB[e0 + pw + 1] - TAB[e0 + pw]) * pf) >> 8);
    const int ty1 = TAB[e1 + pw] + (((TAB[e1 + pw + 1] - TAB[e1 + pw]) * pf) >> 8);
    const int tx0 = TAB[e0 + qp] + (((TAB[e0 + qp + 1] - TAB[e0 + qp]) * qf) >> 8);
    const int tx1 = TAB[e1 + qp] + (((TAB[e1 + qp + 1] - TAB[e1 + qp]) * qf) >> 8);
    const int Ty = ty0 + (((ty1 - ty0) * fe) >> 8);
    const int Tx = tx0 + (((tx1 - tx0) * fe) >> 8);
    const int X = (A * Tx) >> 15;
    const int Y = (B * Ty) >> 15;
    VX[i] = 512 + (q < 2 ? -X : X);
    VY[i] = 1024 + ((q == 0 || q == 3) ? Y : -Y);
    VZ[i] = (zamp * SIN[(t3 * m3 + o3) >> 23]) >> 14;
  }
}

// how bright the light makes the flat facet i, j, k, Q8: 116 for one turned away, about 250 square on, over 300 for one leaning into the light
int shade(int i, int j, int k) {
  const int e1x = VX[j] - VX[i], e1y = VY[j] - VY[i], e1z = VZ[j] - VZ[i];
  const int e2x = VX[k] - VX[i], e2y = VY[k] - VY[i], e2z = VZ[k] - VZ[i];
  int nx = (e1y * e2z - e1z * e2y) >> 9;
  int ny = (e1z * e2x - e1x * e2z) >> 9;
  int nz = (e1x * e2y - e1y * e2x) >> 9;
  if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const int m = isqrt(nx * nx + ny * ny + nz * nz);
  if (m < 4) return 230;
  int l = (nx * LX + ny * LY + nz * LZ) / m;
  l = l < 0 ? 0 : l > 256 ? 256 : l;
  return AMB + ((l * DIFF) >> 8);
}

// floor of a / b for b > 0
inline int floorDiv(int a, int b) {
  int q = a / b;
  if ((a % b) < 0) q--;
  return q;
}

// the span of LEDs in a row, counted from the box's left, where every edge's distance (Q18) is at least t
int SLO = 0, SHI = 0;
void span(int t, int ne, int nx) {
  int lo = 0, hi = nx - 1;
  for (int e = 0; e < ne; e++) {
    const int v = EV[e], s = EST[e];
    if (s > 0) {
      const int l = -floorDiv(v - t, s);
      if (l > lo) lo = l;
    } else if (s < 0) {
      const int h = floorDiv(v - t, -s);
      if (h < hi) hi = h;
    } else if (v < t) {
      lo = 1;
      hi = 0;
    }
  }
  SLO = lo;
  SHI = hi;
}

// the LEDs i0 to i1 (from the box's left) of a row that only part of the facet covers
void edgePixels(int y, int xa, int i0, int i1, int ne, int gp, int alpha, int dr, int dg, int db) {
  uint8_t* p = FB + (y * FRAME_W + xa + i0) * 3;
  for (int i = i0; i <= i1; i++, p += 3) {
    int dm = EV[0] + EST[0] * i;
    for (int e = 1; e < ne; e++) {
      const int d = EV[e] + EST[e] * i;
      if (d < dm) dm = d;
    }
    int c = 2 * (dm >> 14) - gp + 16;
    if (c <= 0) continue;
    c = (((c > 32 ? 32 : c) << 3) * alpha) >> 8;
    int v = p[0] + ((dr * c) >> 8);
    p[0] = (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v);
    v = p[1] + ((dg * c) >> 8);
    p[1] = (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v);
    v = p[2] + ((db * c) >> 8);
    p[2] = (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v);
  }
}

// one flat convex facet of 3 or 4 corners (Q4 LED) in colour r, g, b, its edges softened over one LED and pulled in by gap/2
void fillFacet(int cnt, int r, int g, int b, int gp) {
  int area = 0;
  for (int i = 0; i < cnt; i++) {
    const int j = i + 1 == cnt ? 0 : i + 1;
    area += PX[i] * PY[j] - PX[j] * PY[i];
  }
  if (area > -64 && area < 64) return;
  const int sg = area > 0 ? 1 : -1;
  int ne = 0, per = 0;
  int x0 = PX[0], x1 = PX[0], y0 = PY[0], y1 = PY[0];
  for (int i = 0; i < cnt; i++) {
    const int j = i + 1 == cnt ? 0 : i + 1;
    if (PX[i] < x0) x0 = PX[i];
    if (PX[i] > x1) x1 = PX[i];
    if (PY[i] < y0) y0 = PY[i];
    if (PY[i] > y1) y1 = PY[i];
    const int dx = PX[j] - PX[i];
    const int dy = PY[j] - PY[i];
    const int len = isqrt(dx * dx + dy * dy);
    if (len < 4) continue;
    per += len;
    ECX[ne] = (-dy * sg * 16384) / len;
    ECY[ne] = (dx * sg * 16384) / len;
    EOX[ne] = PX[i];
    EOY[ne] = PY[i];
    ne++;
  }
  if (ne < 3) return;
  // a facet whose inscribed circle, less the lead, is under a LED across fades out rather than show as a dim line
  const int vis = (area < 0 ? -area : area) / per - (gp >> 1);
  int alpha = (vis - 8) * 21;
  if (alpha <= 0) return;
  if (alpha > 256) alpha = 256;
  int xa = (x0 >> 4) - 1, xb = (x1 >> 4) + 1, ya = (y0 >> 4) - 1, yb = (y1 >> 4) + 1;
  xa = xa < 0 ? 0 : xa;
  ya = ya < 0 ? 0 : ya;
  xb = xb > FRAME_W - 1 ? FRAME_W - 1 : xb;
  yb = yb > FRAME_H - 1 ? FRAME_H - 1 : yb;
  const int dr = r - GROUND[0], dg = g - GROUND[1], db = b - GROUND[2];
  const int nx = xb - xa + 1;
  const int tp = (((gp - 16) >> 1) + 1) * 16384;  // a LED is touched from here
  const int tf = ((gp + 17) >> 1) * 16384;        // and wholly covered from here
  for (int y = ya; y <= yb; y++) {
    const int yc = y * 16 + 8;
    for (int e = 0; e < ne; e++) {
      EV[e] = ECY[e] * (yc - EOY[e]) + ECX[e] * (xa * 16 + 8 - EOX[e]);
      EST[e] = ECX[e] * 16;
    }
    span(tp, ne, nx);
    const int olo = SLO, ohi = SHI;
    if (olo > ohi) continue;
    span(tf, ne, nx);
    int ilo = SLO, ihi = SHI;
    if (ilo < olo) ilo = olo;
    if (ihi > ohi) ihi = ohi;
    if (ilo > ihi) {
      edgePixels(y, xa, olo, ohi, ne, gp, alpha, dr, dg, db);
    } else {
      edgePixels(y, xa, olo, ilo - 1, ne, gp, alpha, dr, dg, db);
      uint8_t* p = FB + (y * FRAME_W + xa + ilo) * 3;
      const int sr = (dr * alpha) >> 8, sg2 = (dg * alpha) >> 8, sb = (db * alpha) >> 8;
      for (int i = ilo; i <= ihi; i++, p += 3) {
        int v = p[0] + sr;
        p[0] = (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v);
        v = p[1] + sg2;
        p[1] = (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v);
        v = p[2] + sb;
        p[2] = (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v);
      }
      edgePixels(y, xa, ihi + 1, ohi, ne, gp, alpha, dr, dg, db);
    }
  }
}

// colour of a facet at depth dvq (Q8) and light s (Q8), faded by the veil
void colour(int dvq, int s, int phase, int vl, int pstep) {
  const int i = (((dvq * pstep) >> 8) + phase) & 255;
  // across a diagonal the depth always changes by one, so the odd ones are made a little darker and no two neighbours match
  const int tri = ((dvq & 511) - 256) < 0 ? 256 - (dvq & 511) : (dvq & 511) - 256;
  const int sp = (s * (216 + ((tri * 40) >> 8))) >> 8;
  const int k = sp > 256 ? 256 : sp;
  const int hi = sp > 256 ? sp - 256 : 0;
  int out[3];
  for (int c = 0; c < 3; c++) {
    const int p = PAL[i * 3 + c];
    int v = SHADOW[c] + (((p - SHADOW[c]) * k) >> 8);
    v += ((255 - v) * hi) >> 9;
    out[c] = (v * vl) >> 8;
  }
  CR = out[0];
  CG = out[1];
  CB = out[2];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!FB || !n) {
    PFCanvas::present();
    return;
  }
  place();
  const int pstep = 32 - n;
  const int phase = (int)(((tp >> 24) + (uint32_t)((20 * SIN[tq >> 23]) >> 14)) & 255u);
  for (int i = 0; i < FRAME_W * FRAME_H; i++) {
    FB[i * 3] = (uint8_t)GROUND[0];
    FB[i * 3 + 1] = (uint8_t)GROUND[1];
    FB[i * 3 + 2] = (uint8_t)GROUND[2];
  }
  for (int t = 0; t < nt; t++) {
    const int x = tx[t], y = ty[t], z = tz[t];
    const int key = x * 16 + z;
    if (busy[key]) continue;
    colour(dv[key], shade(x, y, z), phase, veil, pstep);
    PX[0] = VX[x]; PY[0] = VY[x];
    PX[1] = VX[y]; PY[1] = VY[y];
    PX[2] = VX[z]; PY[2] = VY[z];
    fillFacet(3, CR, CG, CB, gap);
  }
  for (int fi = 0; fi < 3; fi++) {
    const Flip* f = &fl[fi];
    if (!f->on) continue;
    int s = (int)(((int64_t)f->t * 256) / f->dur);
    s = s > 256 ? 256 : s;
    const int ease = (s * s * (768 - 2 * s)) >> 16;
    const int ax = VX[f->a], ay = VY[f->a], bx = VX[f->b], by = VY[f->b];
    const int cx = VX[f->c], cy = VY[f->c], dx = VX[f->d], dy = VY[f->d];
    const int apx = ax + (((bx - ax) * ease) >> 8), apy = ay + (((by - ay) * ease) >> 8);
    const int cpx = cx + (((dx - cx) * ease) >> 8), cpy = cy + (((dy - cy) * ease) >> 8);
    const int s1 = shade(f->a, f->b, f->c);
    const int s1b = shade(f->b, f->c, f->d);
    const int s2 = shade(f->a, f->c, f->d);
    const int s2b = shade(f->a, f->b, f->d);
    colour(dv[f->k1], s1 + (((s1b - s1) * ease) >> 8), phase, veil, pstep);
    PX[0] = apx; PY[0] = apy; PX[1] = bx; PY[1] = by; PX[2] = cx; PY[2] = cy; PX[3] = cpx; PY[3] = cpy;
    fillFacet(4, CR, CG, CB, gap);
    colour(dv[f->k2], s2 + (((s2b - s2) * ease) >> 8), phase, veil, pstep);
    PX[0] = ax; PY[0] = ay; PX[1] = apx; PY[1] = apy; PX[2] = cpx; PY[2] = cpy; PX[3] = dx; PY[3] = dy;
    fillFacet(4, CR, CG, CB, gap);
  }
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const uint8_t* p = FB + (y * FRAME_W + x) * 3;
      PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
    }
  PFCanvas::present();
}
}  // namespace FlipWalk
