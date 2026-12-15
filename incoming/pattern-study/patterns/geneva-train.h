// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Geneva Train
// Author:  patternflow-lab
// Lineage: Geneva drive, the Maltese cross stop work (Swiss watchmaking in the 19th century, then the film projector; years from memory); the chained stages, the stepping tables and the enamel drawing original, pattern round 340
// Twin:    incoming/pattern-study/patterns/geneva-train.js (the JavaScript is the source of truth)
//
// The device's copy of Geneva Train, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call
// runs. setup() builds a 1024-step sine, the angle and radius of every offset
// in a 64 by 64 quadrant, the folded-angle bins, the stepping table of each
// slot count and the enamel ring; it takes 26 KB for the wheels' tables, 14 KB
// for the precut row runs and 8 KB for the shadow map from PFMem, so the
// statics are the tables and come to about 29 KB. A wheel is a table of
// (radius, folded angle) classes baked when Slots, Pins, Stages or Lock moves,
// so a LED inside a wheel costs one angle read, one radius read, one fold read
// and one table read, and a LED on the ground costs a band read and a shadow
// read. Each row is cut into runs where a wheel's disc starts and ends, the
// top three wheels of each piece, so no LED asks which wheels it is in. The
// chain steps in 1 ms slices of integer angles (Q16 turns) so a pin cannot be
// stepped over, and the clocks are 32-bit microsecond integers that wrap by
// themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace GenevaTrain {
const char* NAME = "Geneva Train";
const char* const KNOB_LABELS[4] = {"Slots", "Pins", "Stages", "Lock"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int UQ = 64;
constexpr int MAXSEG = 22;
constexpr int TEXCAP = 26 * 1024;
constexpr int SUB_US = 1000;
constexpr int SHX = 2;
constexpr int SHY = 3;

// knobs, opening where the Lab opens them
float slots = 3.0f;
float pins = 2.0f;
float stages = 2.0f;
float lockk = 0.06f;

int16_t SIN[1024];       // Q14, 1024 steps a turn
uint16_t ANGQ[4096];     // angle (Q16 turns) of an offset in the first quadrant, (|dy| << 6) + |dx|
uint8_t RADQ[4096];      // its rounded radius
uint8_t FOLD[8 * 1024];  // distance of each of 1024 angle bins from the nearest axis of a c-fold symmetry, 0..63
uint16_t FTAB[6 * 257];  // how far through its step the cross is, 257 samples across the engagement
int32_t STEPQ[9];
int32_t IDXN[9];
int32_t TH0[9];
uint8_t RING[256 * 3];   // cream, mustard, coral, navy, teal, blended

const int32_t ENA[5][3] = {{240, 228, 198}, {226, 168, 36}, {236, 98, 78}, {34, 62, 136}, {24, 160, 150}};
const int32_t EDGE[3] = {30, 30, 58};
const int32_t SEQN[6] = {0, 2, 4, 1, 3, 5};
const int32_t SEQP[6] = {0, 1, 2, 0, 1, 2};
const int32_t PMAX[9] = {0, 0, 0, 2, 3, 3, 2, 2, 2};
const int32_t ATAB[7] = {0, 0, 36, 32, 28, 25, 22};
const uint32_t KCOL[7] = {14, 14, 14, 14, 14, 14, 14};
const uint32_t KSEAM[7] = {37, 43, 47, 53, 59, 61, 67};
const uint32_t KTONE[8] = {140, 118, 97, 83, 71, 61, 53, 47};
const int32_t CELLTONE[20] = {14, -6, 10, -12, 4, -10, 12, 2, -14, 8, 6, -4, -12, 12, -8, 10, 0, -10, 14, -2};
const int32_t OFFS[7] = {0, 5000, 21000, 43000, 12000, 33000, 51000};
const uint32_t KOFF[7] = {0, 20, 23, 26, 29, 32, 35};
const uint32_t INITCOL[7] = {0, 0, 0, 0, 0, 0, 0};

// the chain
int32_t key = -1, nst = 0, acc = 0;
uint32_t A0 = 0x2b3c4d5eu, w1 = 0x13579bdfu, w2 = 0x2468ace0u;
uint32_t offT[7], colA[7], colT[7], seamT[7], toneT[8];
int32_t NS[6], PS[6], stepc[6], engPin[6];
uint8_t inside[6];
int32_t gam[6], th0a[6], bb[6], off[7], po[18];
int32_t drv[6], crs[6], prevB[7], px[7], py[7];
// the wheels, a driver and the cross above it for each stage
int32_t rw[12], shr[12], cx[12], cy[12], tov[12], fb[12], mkw[12], mk0[12], mkr[12], rot[12];
uint8_t kind[12];
uint8_t* tex = nullptr;
uint8_t* shz = nullptr;
uint8_t* runs = nullptr;
uint8_t rcnt[FRAME_H];
uint8_t pal[12 * 24];
uint8_t pl[30 * 3];
uint8_t xband[FRAME_W];
uint8_t yband[FRAME_H];

inline int isqrt(int v) {
  int r = 0;
  int b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// classes: 0 none, 1 body, 2 edge, 3 hub, 4 lock arc, 5 pin, 6 marker, 7 pin rim
void texCross(int to, int rwv, int N, int a, int rho, int rc, int L, int sw) {
  const int beta = 32768 / N;
  const int idxb = 512 / N;
  const int sinb = SIN[idxb], cosb = SIN[(idxb + 256) & 1023];
  const int din = a - rho;
  const int LL = L * L, L1 = (L + 16) * (L + 16);
  for (int r = 0; r <= rwv; r++) {
    const int rq = r << 4;
    for (int uq = 0; uq < UQ; uq++) {
      const int u16 = ((2 * uq + 1) * beta) / 128;
      const int iu = u16 >> 6;
      const int su = SIN[iu], cu = SIN[(iu + 256) & 1023];
      const int lat = (rq * su) >> 14, ax = (rq * cu) >> 14;
      int cls;
      if (rq <= 40) {
        cls = 3;
      } else if (rq > rc) {
        cls = 0;
      } else if (lat < sw && ax >= din) {
        cls = 0;
      } else {
        const int cbm = (cosb * cu + sinb * su) >> 14;
        const int m = (rq * cbm) >> 14;
        const int d2 = rq * rq + a * a - 2 * m * a;
        if (d2 < LL) cls = 0;
        else if (rq > rc - 16 || (lat < sw + 16 && ax >= din - 16) || d2 < L1) cls = 2;
        else cls = 1;
      }
      tex[to + (r << 6) + uq] = (uint8_t)cls;
    }
  }
}

void texDriver(int to, int rwv, int P, int rho, int L, int pr, int ringT, int thn, int bite) {
  const int bd = 32768 / P;
  const int pp = pr * pr, pq = (pr + 16) * (pr + 16);
  const int rr = rho * rho;
  for (int r = 0; r <= rwv; r++) {
    const int rq = r << 4;
    for (int uq = 0; uq < UQ; uq++) {
      const int u16 = ((2 * uq + 1) * bd) / 128;
      const int iu = u16 >> 6;
      const int su = SIN[iu], cu = SIN[(iu + 256) & 1023];
      const int m = (rq * cu) >> 14;
      const int lat = (rq * su) >> 14;
      const int d2 = rq * rq + rr - 2 * m * rho;
      int cls = 0;
      if (rq <= 40) {
        cls = 3;
      } else if (d2 < pp) {
        cls = 5;
      } else if (d2 < pq) {
        cls = 7;
      } else if (lat < 44 && m >= 0 && m <= rho && rq > bite) {
        cls = 4;
      } else if (rq <= L) {
        if (u16 > thn) cls = rq > L - ringT ? 4 : 1;
        else cls = rq <= bite ? 1 : 0;
      }
      tex[to + (r << 6) + uq] = (uint8_t)cls;
    }
  }
}

// one slice of the mechanism. events is false only when seeding the engagement flags.
void slice(bool events) {
  const int n = nst;
  int a = (int)(A0 >> 16);
  for (int s = 0; s < n; s++) {
    drv[s] = a;
    const int N = NS[s], P = PS[s], sg = (s & 1) ? -1 : 1, th0 = th0a[s];
    int eng = -1, pp = 0;
    for (int j = 0; j < P; j++) {
      const int d = ((((a + po[s * 3 + j] - gam[s]) & 0xffff) + 32768) & 0xffff) - 32768;
      const int p = sg * d;
      if (p > -th0 && p < th0) {
        eng = j;
        pp = p;
        break;
      }
    }
    if (events) {
      if (inside[s] && eng < 0) {
        const int j = engPin[s];
        const int d = ((((a + po[s * 3 + j] - gam[s]) & 0xffff) + 32768) & 0xffff) - 32768;
        if (sg * d > 0) stepc[s] = (stepc[s] + 1) % N;
      } else if (!inside[s] && eng >= 0 && pp > 0) {
        stepc[s] = (stepc[s] + N - 1) % N;
      }
    }
    inside[s] = eng >= 0 ? 1 : 0;
    if (eng >= 0) engPin[s] = eng;
    int ang = bb[s] - sg * ((stepc[s] * 65536) / N);
    if (eng >= 0) {
      const int pos = (pp + th0) * IDXN[N];
      int i = pos >> 20, fr = (pos >> 12) & 255;
      if (i >= 256) {
        i = 255;
        fr = 255;
      }
      const int t0 = FTAB[(N - 3) * 257 + i], t1 = FTAB[(N - 3) * 257 + i + 1];
      const int f = t0 + (((t1 - t0) * fr) >> 8);
      ang -= sg * ((f * STEPQ[N]) >> 16);
    }
    const int B = ang & 0xffff;
    crs[s] = B;
    if (events) {
      const int dB = ((B - prevB[s + 1] + 32768) & 0xffff) - 32768;
      colA[s + 1] += (uint32_t)(dB < 0 ? -dB : dB) * 512u;
    }
    prevB[s + 1] = B;
    a = (B + off[s + 1]) & 0xffff;
  }
}

void build(int n0, int p0, int n, int lq, int newKey) {
  const bool keepN = nst == n;
  nst = n;
  key = newKey;
  const int an = ATAB[n];
  const int dx = (an * 5267 + 4096) >> 13;
  const int dy = (an * 6275 + 4096) >> 13;
  const int xl = 32 - (dx >> 1);
  const int y0 = 64 - ((n * dy) >> 1);
  for (int i = 0; i <= n; i++) {
    px[i] = (i & 1) ? xl + dx : xl;
    py[i] = y0 + i * dy;
  }
  const int a = isqrt((dx * dx + dy * dy) << 8);
  const int gE = ANGQ[(dy << 6) + dx];
  const int gO = 32768 - gE;
  const int coefB = (520 * lq) / 11;
  int to = 0;
  for (int s = 0; s < n; s++) {
    const int N = 3 + ((n0 - 3 + SEQN[s]) % 6);
    int P = 1 + ((p0 - 1 + SEQP[s]) % 3);
    if (P > PMAX[N]) P = PMAX[N];
    if (!keepN || NS[s] != N) stepc[s] = (2 * s + 1) % N;
    NS[s] = N;
    PS[s] = P;
    gam[s] = (s & 1) ? gO : gE;
    th0a[s] = TH0[N];
    const int beta = 32768 / N;
    bb[s] = (gam[s] + 32768 + beta) & 0xffff;
    for (int j = 0; j < P; j++) po[s * 3 + j] = (j * 65536) / P;
    const int idxb = 512 / N;
    const int sinb = SIN[idxb], cosb = SIN[(idxb + 256) & 1023];
    const int rho = (a * sinb) >> 14;
    int rc = ((a * cosb) >> 14) + 24;
    if (rc > a - 56) rc = a - 56;
    if (rc > ((a * 840) >> 10)) rc = (a * 840) >> 10;
    int pr = (a * (P == 1 ? 14 : P == 2 ? 9 : 6)) >> 7;
    if (pr < 24) pr = 24;
    const int sw = pr + 14;
    const int coef = coefB + 220 * P > 985 ? 985 : coefB + 220 * P;
    const int L = (rho * coef) >> 10;
    const int ringT = (L * 6) >> 4 > 32 ? (L * 6) >> 4 : 32;
    const int bite = 56;
    const int thn0 = TH0[N] + 900;
    const int thn1 = (32768 / P) - 700;
    const int thn = thn0 < thn1 ? thn0 : thn1;
    // wheels: driver at axis s (z = 2s), the cross above it at axis s+1 (z = 2s + 1)
    const int wd = 2 * s, wc = 2 * s + 1;
    cx[wc] = px[s + 1];
    cy[wc] = py[s + 1];
    kind[wc] = 0;
    cx[wd] = px[s];
    cy[wd] = py[s];
    kind[wd] = 1;
    int rwc = ((rc + 15) >> 4) + 1;
    int rwd = (((rho + pr + 20 > L + 24 ? rho + pr + 20 : L + 24) + 15) >> 4) + 1;
    if (rwc > 62) rwc = 62;
    if (rwd > 62) rwd = 62;
    rw[wc] = rwc;
    rw[wd] = rwd;
    shr[wc] = rwc - 1;
    shr[wd] = (L >> 4) + 1;
    tov[wc] = to;
    fb[wc] = (N - 1) * 1024;
    texCross(to, rwc, N, a, rho, rc, L, sw);
    to += (rwc + 1) << 6;
    tov[wd] = to;
    fb[wd] = (P - 1) * 1024;
    texDriver(to, rwd, P, rho, L, pr, ringT, thn, bite);
    to += (rwd + 1) << 6;
    // markers: one blade of the cross, a wedge on the driver between its first two pins
    mkw[wc] = STEPQ[N];
    mk0[wc] = 0;
    mkr[wc] = ((rc >> 4) * 8) >> 4;
    mkw[wd] = 22000;
    mk0[wd] = (32768 / P) - 11000;
    const int wr = (L * 12) >> 8;
    mkr[wd] = wr < 6 ? 6 : wr;
  }
  // states that depend on where the pins stand: mark which stages are engaged without stepping any
  slice(false);
  // shadows: every cross throws a disc, offset down and to the right, over everything below it
  memset(shz, 0, FRAME_W * FRAME_H);
  for (int w = 0; w < 2 * n; w++) {
    const int rcq = shr[w];
    const int sx = cx[w] + SHX, sy = cy[w] + SHY;
    const int rr = rcq * rcq;
    const int ya = sy - rcq > 0 ? sy - rcq : 0, yb = sy + rcq < FRAME_H - 1 ? sy + rcq : FRAME_H - 1;
    const int xa = sx - rcq > 0 ? sx - rcq : 0, xb = sx + rcq < FRAME_W - 1 ? sx + rcq : FRAME_W - 1;
    for (int y = ya; y <= yb; y++)
      for (int x = xa; x <= xb; x++) {
        const int ddx = x - sx, ddy = y - sy;
        const int ex = x - cx[w], ey = y - cy[w];
        if (ddx * ddx + ddy * ddy <= rr && ex * ex + ey * ey > rr && shz[y * FRAME_W + x] < w + 1) shz[y * FRAME_W + x] = (uint8_t)(w + 1);
      }
  }
  // runs: each row cut where a wheel's disc starts or ends, the top three wheels of every piece
  const int nw = 2 * n;
  int lo[12], hi[12];
  uint8_t on[12];
  int bp[30];
  for (int y = 0; y < FRAME_H; y++) {
    int nb = 0;
    bp[nb++] = 0;
    bp[nb++] = FRAME_W;
    for (int w = 0; w < nw; w++) {
      on[w] = 0;
      const int ddy = y - cy[w];
      const int r = rw[w];
      const int ay = ddy < 0 ? -ddy : ddy;
      if (ay > r) continue;
      const int hw = isqrt(r * r - ay * ay);
      const int x0 = cx[w] - hw < 0 ? 0 : cx[w] - hw;
      const int x1 = cx[w] + hw > FRAME_W - 1 ? FRAME_W - 1 : cx[w] + hw;
      if (x0 > x1) continue;
      on[w] = 1;
      lo[w] = x0;
      hi[w] = x1;
      bp[nb++] = x0;
      bp[nb++] = x1 + 1;
    }
    for (int i = 1; i < nb; i++) {
      const int v = bp[i];
      int j = i - 1;
      while (j >= 0 && bp[j] > v) {
        bp[j + 1] = bp[j];
        j--;
      }
      bp[j + 1] = v;
    }
    int cnt = 0;
    int ro = y * MAXSEG * 5;
    int prev1 = 255, prev2 = 255, prev3 = 255;
    for (int k = 0; k + 1 < nb; k++) {
      const int b0 = bp[k], b1 = bp[k + 1];
      if (b1 <= b0) continue;
      int t1 = 255, t2 = 255, t3 = 255, c = 0;
      for (int w = nw - 1; w >= 0 && c < 3; w--) {
        if (on[w] && lo[w] <= b0 && hi[w] >= b0) {
          if (c == 0) t1 = w;
          else if (c == 1) t2 = w;
          else t3 = w;
          c++;
        }
      }
      if (cnt > 0 && prev1 == t1 && prev2 == t2 && prev3 == t3) {
        runs[ro - 4] = (uint8_t)(b1 - 1);
        continue;
      }
      if (cnt >= MAXSEG) {
        runs[ro - 4] = (uint8_t)(b1 - 1);
        continue;
      }
      runs[ro] = (uint8_t)b0;
      runs[ro + 1] = (uint8_t)(b1 - 1);
      runs[ro + 2] = (uint8_t)t1;
      runs[ro + 3] = (uint8_t)t2;
      runs[ro + 4] = (uint8_t)t3;
      ro += 5;
      cnt++;
      prev1 = t1;
      prev2 = t2;
      prev3 = t3;
    }
    rcnt[y] = (uint8_t)cnt;
  }
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int ay = 0; ay < 64; ay++)
    for (int ax = 0; ax < 64; ax++) {
      ANGQ[(ay << 6) + ax] = (uint16_t)PFMath::ifloor(atan2f((float)ay, (float)ax) / TWO_PI * 65536.0f + 0.5f);
      RADQ[(ay << 6) + ax] = (uint8_t)PFMath::ifloor(sqrtf((float)(ax * ax + ay * ay)) + 0.5f);
    }
  for (int c = 1; c <= 8; c++)
    for (int i = 0; i < 1024; i++) {
      const int s = (((i << 6) + 32) * c) & 0xffff;
      const int d = s < 32768 ? s : 65536 - s;
      const int u = d >> 9;
      FOLD[(c - 1) * 1024 + i] = (uint8_t)(u > 63 ? 63 : u);
    }
  for (int N = 3; N <= 8; N++) {
    const float beta = PI / (float)N;
    const float lam = sinf(beta);
    const float th0 = PI / 2.0f - beta;
    for (int k = 0; k <= 256; k++) {
      const float th = -th0 + (2.0f * th0 * (float)k) / 256.0f;
      const float phi = atan2f(lam * sinf(th), 1.0f - lam * cosf(th));
      float f = (phi + beta) / (2.0f * beta);
      f = f < 0.0f ? 0.0f : f > 1.0f ? 1.0f : f;
      FTAB[(N - 3) * 257 + k] = (uint16_t)PFMath::ifloor(f * 65535.0f + 0.5f);
    }
    STEPQ[N] = 65536 / N;
    TH0[N] = 16384 - (32768 / N);
    IDXN[N] = 268435456 / (2 * TH0[N]);
  }
  for (int s = 0; s < 256; s++) {
    const int pos = s * 5;
    const int seg = pos >> 8;
    const int fr = pos & 255;
    int w = ((fr - 30) * 255) / 190;
    w = w < 0 ? 0 : w > 255 ? 255 : w;
    w = (w * w * (765 - 2 * w)) >> 16;
    const int32_t* A = ENA[seg];
    const int32_t* B = ENA[(seg + 1) % 5];
    for (int c = 0; c < 3; c++) RING[s * 3 + c] = (uint8_t)(A[c] + (((B[c] - A[c]) * w) >> 8));
  }
  if (!tex) tex = (uint8_t*)PFMem::alloc(TEXCAP);
  if (!shz) shz = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  if (!runs) runs = (uint8_t*)PFMem::alloc(FRAME_H * MAXSEG * 5);
}

// one step of the clocks, the rebuild when a knob has moved and the chain
void advance(float dt) {
  if (!tex || !shz || !runs) return;
  int n0 = PFMath::ifloor(slots + 0.5f);
  n0 = n0 < 3 ? 3 : n0 > 8 ? 8 : n0;
  int p0 = PFMath::ifloor(pins + 0.5f);
  p0 = p0 < 1 ? 1 : p0 > 3 ? 3 : p0;
  int ns = PFMath::ifloor(stages + 0.5f);
  ns = ns < 2 ? 2 : ns > 6 ? 6 : ns;
  int lq = PFMath::ifloor(lockk * 11.0f + 0.5f);
  lq = lq < 0 ? 0 : lq > 11 ? 11 : lq;
  const int nkey = n0 | (p0 << 4) | (ns << 8) | (lq << 12);
  if (nkey != key) {
    const bool first = nst == 0;
    build(n0, p0, ns, lq, nkey);
    if (first) {
      for (int j = 0; j < 7; j++) {
        offT[j] = (uint32_t)OFFS[j] * 65536u;
        colT[j] = INITCOL[j];
        seamT[j] = INITCOL[6 - j] ^ 0x5a5a5a5au;
      }
      for (int j = 0; j < 8; j++) toneT[j] = 0x10000000u * (uint32_t)j;
    }
  }

  const float fus = dt * 1000000.0f + 0.5f;
  const int32_t us = fus < 0.0f ? 0 : fus > 250000.0f ? 250000 : (int32_t)fus;
  const uint32_t uu = (uint32_t)us;
  w1 += uu * 116u;
  w2 += uu * 48u;
  for (int j = 0; j < 7; j++) {
    colT[j] += uu * KCOL[j];
    seamT[j] += uu * KSEAM[j];
    offT[j] += uu * KOFF[j];
    off[j] = (int32_t)(offT[j] >> 16);
  }
  for (int j = 0; j < 8; j++) toneT[j] += uu * KTONE[j];
  const int mult = 1024 + ((350 * SIN[w1 >> 22]) >> 14) + ((150 * SIN[w2 >> 22]) >> 14);
  const uint32_t inc = 3774u * (uint32_t)mult;
  acc += us;
  while (acc >= SUB_US) {
    acc -= SUB_US;
    A0 += inc;
    colA[0] += (inc >> 16) * 512u;
    slice(true);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &slots, 3.0f, 8.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &pins, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &stages, 2.0f, 6.0f, 4.0f / 48.0f);
  PFParams::apply(input, 3, &lockk, 0.0f, 1.0f, 1.0f / 48.0f);
  advance(dt);
}

// this frame's colours: a palette of eight classes for every wheel, the plates, the seams
void frame() {
  const int n = nst;
  for (int w = 0; w < 2 * n; w++) {
    const int s = w >> 1, dr = (w & 1) ^ 1;
    const int ax = dr ? s : s + 1;
    const int ri = ((int)((colA[ax] + colT[ax]) >> 24) + ax * 102) & 255;
    const int bi = dr ? (ri + 90) & 255 : ri;
    const int mi = dr ? (ri + 210) & 255 : (ri + 150) & 255;
    const int o = w * 24;
    for (int c = 0; c < 3; c++) {
      const int v = RING[bi * 3 + c], m = RING[mi * 3 + c];
      pal[o + 3 + c] = (uint8_t)v;
      pal[o + 6 + c] = (uint8_t)EDGE[c];
      pal[o + 9 + c] = (uint8_t)((v * 100) >> 8);
      pal[o + 12 + c] = (uint8_t)((v * 140) >> 8);
      pal[o + 18 + c] = (uint8_t)m;
    }
    pal[o + 15] = 255;
    pal[o + 16] = 246;
    pal[o + 17] = 220;
    pal[o + 21] = 52;
    pal[o + 22] = 36;
    pal[o + 23] = 30;
    rot[w] = dr ? drv[s] : crs[s];
  }
  // plates: columns cut at three seams, rows at four, a seam line one LED wide
  int xs[3] = {14, 31, 49}, ys[4] = {22, 49, 80, 106};
  for (int k = 0; k < 3; k++) xs[k] += (8 * SIN[seamT[k] >> 22]) >> 14;
  for (int k = 0; k < 4; k++) ys[k] += (11 * SIN[seamT[3 + k] >> 22]) >> 14;
  for (int x = 0; x < FRAME_W; x++) {
    int cb = x < xs[0] ? 0 : x < xs[1] ? 1 : x < xs[2] ? 2 : 3;
    if (x == xs[0] || x == xs[1] || x == xs[2]) cb = 4;
    xband[x] = (uint8_t)cb;
  }
  for (int y = 0; y < FRAME_H; y++) {
    int rb = y < ys[0] ? 0 : y < ys[1] ? 1 : y < ys[2] ? 2 : y < ys[3] ? 3 : 4;
    if (y == ys[0] || y == ys[1] || y == ys[2] || y == ys[3]) rb = 5;
    yband[y] = (uint8_t)(rb * 5);
  }
  for (int rb = 0; rb < 6; rb++)
    for (int cb = 0; cb < 5; cb++) {
      const int o = (rb * 5 + cb) * 3;
      if (rb == 5 || cb == 4) {
        pl[o] = 96;
        pl[o + 1] = 90;
        pl[o + 2] = 80;
      } else {
        const int ci = rb * 4 + cb;
        const int t = 226 + CELLTONE[ci] + ((40 * (SIN[toneT[ci & 7] >> 22] + SIN[toneT[(ci * 3 + 2) & 7] >> 22])) >> 15);
        const int tint = (22 * SIN[toneT[(ci * 5 + 1) & 7] >> 22]) >> 14;
        pl[o] = (uint8_t)(((152 + tint) * t) >> 8);
        pl[o + 1] = (uint8_t)((148 * t) >> 8);
        pl[o + 2] = (uint8_t)(((138 - tint) * t) >> 8);
      }
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tex || !shz || !runs) {
    PFCanvas::present();
    return;
  }
  if (nst == 0) advance(0.0f);
  frame();
  for (int y = 0; y < FRAME_H; y++) {
    const int yb = yband[y];
    const int nseg = rcnt[y];
    int ro = y * MAXSEG * 5;
    for (int sg = 0; sg < nseg; sg++, ro += 5) {
      const int x1 = runs[ro + 1];
      // what the run's wheels hold the same along it, read once
      int nl = 0, lw[3], lcx[3], lay[3], lup[3], lrot[3], lto[3], lfb[3], lmw[3], lm0[3], lmr[3];
      bool lcr[3];
      for (int k = 0; k < 3; k++) {
        const int w = runs[ro + 2 + k];
        if (w == 255) break;
        const int dy = y - cy[w];
        lw[k] = w;
        lcx[k] = cx[w];
        lup[k] = dy < 0 ? 1 : 0;
        lay[k] = (dy < 0 ? -dy : dy) << 6;
        lrot[k] = rot[w];
        lto[k] = tov[w];
        lfb[k] = fb[w];
        lmw[k] = mkw[w];
        lm0[k] = mk0[w];
        lmr[k] = mkr[w];
        lcr[k] = kind[w] == 0;
        nl++;
      }
      for (int x = runs[ro]; x <= x1; x++) {
        int zv = -1, pi = 0;
        for (int k = 0; k < nl; k++) {
          const int dx = x - lcx[k];
          const int idx = lay[k] + (dx < 0 ? -dx : dx);
          int ang = ANGQ[idx];
          ang = dx >= 0 ? (lup[k] ? 65536 - ang : ang) : (lup[k] ? 32768 + ang : 32768 - ang);
          const int local = (ang - lrot[k]) & 0xffff;
          const int rad = RADQ[idx];
          int c = tex[lto[k] + (rad << 6) + FOLD[lfb[k] + (local >> 6)]];
          if (c == 1) {
            if (lcr[k]) {
              if (local < lmw[k] && rad >= lmr[k]) c = 6;
            } else if (rad <= lmr[k] && rad >= 4 && ((local - lm0[k]) & 0xffff) < lmw[k]) {
              c = 6;
            }
          }
          if (c != 0) {
            zv = lw[k];
            pi = zv * 24 + c * 3;
            break;
          }
        }
        int r, g, b;
        if (zv < 0) {
          const int o = (yb + xband[x]) * 3;
          r = pl[o];
          g = pl[o + 1];
          b = pl[o + 2];
        } else {
          r = pal[pi];
          g = pal[pi + 1];
          b = pal[pi + 2];
        }
        if (shz[y * FRAME_W + x] > zv + 1) {
          r = (r * 200) >> 8;
          g = (g * 200) >> 8;
          b = (b * 200) >> 8;
        }
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace GenevaTrain
