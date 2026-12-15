// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Light Sticks
// Author:  patternflow-lab
// Lineage: peroxyoxalate chemiluminescence, the light of the light stick (American Cyanamid, 1960s, from memory); original, pattern round 511; every stick is a tube that lights where the vial's liquid has spread from its cracks, the spread a front that grows with the square root of time, and its light falls as two exponentials, a quick one and a slow tail, whose time the catalyst sets
// Twin:    incoming/pattern-study/patterns/light-sticks.js (the JavaScript is the source of truth)
//
// The device's copy of Light Sticks, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The table is integer and per stick: forty at most, each a middle,
// an angle, a length and up to six cracks. A frame adds every lit stick's
// light into three 16-bit buffers only inside its own box, a stick by its
// distance to the segment and a bracelet by its distance to the circle, the
// glow's reach along the tube from the nearest crack, then one pass mixes a
// little of each colour into the others and reads the eye's curve from a
// table. A stick lit end to end skips its cracks, and a slanted stick scans
// only the columns its halo reaches. The board estimate is 6.1 ms at the
// opening and 10.4 ms with thirty-two sticks on the table. No libm call runs
// after setup(); setup() takes 48 KB from PFMem (the three buffers) and the
// statics come to about 8 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LightSticks {
const char* NAME = "Light Sticks";
const char* const KNOB_LABELS[4] = {"Bend", "Sticks", "Cracks", "Catalyst"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NI = 40;
constexpr int HALO = 80;
constexpr int HALO2 = HALO * HALO;
constexpr int NF = 401;
constexpr int BODY = 40;

static const uint8_t COL[24] = {60, 255, 40, 220, 255, 40, 255, 130, 16, 255, 50, 150,
                                160, 60, 255, 40, 110, 255, 255, 36, 30, 50, 255, 190};
static const int EFF[8] = {256, 240, 210, 190, 150, 150, 150, 220};
static const uint8_t PICK[16] = {0, 0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 0, 3, 2, 1, 5};
static const int NTAB[6] = {3, 6, 12, 20, 32, 32};
static const int TAU[9] = {900000, 524600, 305700, 178200, 103900, 60540, 35290, 20570, 12000};
static const int IB[3] = {150, 190, 256};

// knobs, opening where the Lab opens them
float bend = 0.0f;
float sticks = 2.0f;
float cracks = 0.0f;
float catalyst = 0.06f;

int16_t SIN[1024];
int16_t FALL[NF];
int16_t DEC[257];
int16_t ARC[257];
uint8_t TM[1024];

uint16_t* R = nullptr;  // the light on the table, 64 x 128 each, from PFMem
uint16_t* G = nullptr;
uint16_t* B = nullptr;

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
uint8_t on[NI], kind[NI], col[NI], nc[NI];
int32_t cx[NI], cy[NI], ang[NI], len[NI], age[NI], outv[NI], ib[NI], tau[NI];
int32_t cr[NI * 6];
int32_t nextv = 2000;
int32_t hand = 120000;

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrtv(int n) {
  if (n <= 0) return 0;
  uint32_t x = (uint32_t)n;
  uint32_t y = (x + 1u) >> 1;
  while (y < x) {
    x = y;
    y = (x + (uint32_t)n / x) >> 1;
  }
  return (int)x;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < NF; i++) {
    int f;
    if (i <= 12) f = 256;
    else if (i <= 24) f = 256 - ((i - 12) * 136) / 12;
    else {
      f = (120 * 64) / (40 + i) - (17 * (i - 24)) / 376;
      if (f < 0) f = 0;
    }
    FALL[i] = (int16_t)f;
  }
  {
    int64_t a = 10066330;
    int64_t b = 6710886;
    for (int j = 0; j <= 256; j++) {
      DEC[j] = (int16_t)((a + b) >> 12);
      a = (a * 57471) / 65536;
      b = (b * 64018) / 65536;
    }
  }
  {
    int q0 = 0;
    for (int k = 0; k <= 512; k += 2) {
      const int q = ((16384 - SIN[(k + 256) & 1023]) * 256) >> 15;
      for (int q1 = q0; q1 <= q && q1 <= 256; q1++) ARC[q1] = (int16_t)(k >> 1);
      q0 = q + 1;
    }
    for (int q1 = q0; q1 <= 256; q1++) ARC[q1] = 256;
  }
  for (int i = 0; i < 1024; i++) {
    const int x = i * 8;
    const int v = (280 * x) / (x + 1200);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
}

void setup() {
  if (!R) R = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!G) G = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!B) B = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  buildTables();
  for (int i = 0; i < NI; i++) {
    on[i] = 0;
    kind[i] = 0;
    col[i] = 0;
    nc[i] = 0;
    cx[i] = cy[i] = ang[i] = len[i] = age[i] = outv[i] = ib[i] = tau[i] = 0;
  }
  for (int i = 0; i < NI * 6; i++) cr[i] = 0;
  nextv = 2000;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  hand = 90000 + (int)(rnd() % 110000u);
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  first = true;
  filled = false;
  built = true;
}

static int interp(const int* tab, int q, int segs) {
  int seg = q >> 12;
  if (seg > segs - 1) seg = segs - 1;
  const int f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

static void crack(int x, int y, int a) {
  int i = -1;
  for (int k = 0; k < NI; k++)
    if (!on[k]) {
      i = k;
      break;
    }
  if (i < 0) return;
  const int u = (k1s + 4096) >> 1;
  const int p = (u * u) >> 12;
  const int ring = (int)(rnd() & 4095u) < p ? 1 : 0;
  on[i] = 1;
  kind[i] = (uint8_t)ring;
  col[i] = PICK[rnd() & 15u];
  cx[i] = x;
  cy[i] = y;
  ang[i] = a & 1023;
  len[i] = ring ? 104 + (int)(rnd() % 49u) : 320 + (int)(rnd() % 161u);
  age[i] = 0;
  outv[i] = 0;
  const int k4 = k4s;
  ib[i] = k4 < 0 ? IB[1] + (((IB[1] - IB[0]) * k4) >> 12) : IB[1] + (((IB[2] - IB[1]) * k4) >> 12);
  tau[i] = interp(TAU, (k4 + 4096) * 4, 8);
  const int v = k3s + 4096;
  int n = 1 + ((((v * v) >> 12) * 5) >> 14);
  if (n > 6) n = 6;
  nc[i] = (uint8_t)n;
  if (ring) {
    const int base = (int)(rnd() & 1023u);
    for (int k = 0; k < n; k++) cr[i * 6 + k] = (base + (k * 1024) / n + (int)(rnd() % 97u) - 48) & 1023;
  } else if (n == 1) {
    cr[i * 6] = (rnd() & 1u) ? 8 : 248;
  } else {
    for (int k = 0; k < n; k++) cr[i * 6 + k] = ((2 * k + 1) * 256) / (2 * n) + (int)(rnd() % 41u) - 20;
  }
}

static void place(int mx, int my, int* ox, int* oy) {
  int bx = 0;
  int by = 0;
  int bd = -1;
  for (int t = 0; t < 4; t++) {
    int x = (mx + (int)(rnd() % (uint32_t)(W - 2 * mx))) * 16;
    x += (int)(rnd() & 15u);
    int y = (my + (int)(rnd() % (uint32_t)(H - 2 * my))) * 16;
    y += (int)(rnd() & 15u);
    int d = 1 << 30;
    for (int i = 0; i < NI; i++) {
      if (!on[i] || outv[i] > 0) continue;
      const int dx = cx[i] - x;
      const int dy = cy[i] - y;
      const int e = dx * dx + dy * dy;
      if (e < d) d = e;
    }
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  *ox = bx;
  *oy = by;
}

static void toss() {
  int x, y;
  place(6, 6, &x, &y);
  const int a = (int)(rnd() & 1023u);
  crack(x, y, a);
}

static void handful() {
  const int n = 3 + (int)(rnd() % 3u);
  int x, y;
  place(14, 16, &x, &y);
  const int a = (int)(rnd() & 1023u);
  for (int k = 0; k < n; k++) {
    const int o = (k - (n >> 1)) * 40;
    const int jx = (int)(rnd() % 17u) - 8;
    const int jy = (int)(rnd() % 17u) - 8;
    const int ja = (int)(rnd() % 41u) - 20;
    crack(x + ((o * SIN[(a + 512) & 1023]) >> 14) + jx, y + ((o * SIN[(a + 256) & 1023]) >> 14) + jy, a + ja);
  }
}

static void step(int ms) {
  const int nk = interp(NTAB, k2s, 5);
  int count = 0;
  for (int i = 0; i < NI; i++) {
    if (!on[i]) continue;
    if (age[i] < 4000000) age[i] += ms;
    if (outv[i] > 0) {
      outv[i] -= ms;
      if (outv[i] <= 0) on[i] = 0;
      continue;
    }
    count++;
  }
  while (count > nk) {
    int o = -1;
    int oa = -1;
    for (int i = 0; i < NI; i++)
      if (on[i] && outv[i] == 0 && age[i] > oa) {
        oa = age[i];
        o = i;
      }
    if (o < 0) break;
    outv[o] = 600;
    count--;
  }
  nextv -= ms;
  if (nextv <= 0) {
    nextv = 2500 + (int)(rnd() % 3000u);
    toss();
  }
  hand -= ms;
  if (hand <= 0) {
    hand = 90000 + (int)(rnd() % 110000u);
    handful();
  }
}

static void prefill() {
  for (int k = 0; k < 3000; k++) step(100);
  nextv = 1200;
  filled = true;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = bend < -1.0f ? -1.0f : bend > 1.0f ? 1.0f : bend;
  const float k2 = sticks < 0.0f ? 0.0f : sticks > 4.0f ? 4.0f : sticks;
  const float k3 = cracks < -1.0f ? -1.0f : cracks > 1.0f ? 1.0f : cracks;
  const float k4 = catalyst < -1.0f ? -1.0f : catalyst > 1.0f ? 1.0f : catalyst;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 100u) msu = 100u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  if (ms > 0) step(ms);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bend, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sticks, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cracks, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &catalyst, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static int bright(int i) {
  const int a = age[i];
  int j = (a * 256) / (6 * tau[i]);
  if (j > 256) j = 256;
  int v = (((ib[i] * EFF[col[i]]) >> 8) * DEC[j]) >> 8;
  if (a < 300) v = (v * (77 + (a * 179) / 300)) >> 8;
  if (outv[i] > 0) v = (v * outv[i]) / 600;
  return v;
}

static int front(int a) {
  const int f = (1036 * isqrtv(a)) >> 10;
  return f > 8000 ? 8000 : f;
}

static inline void addLight(int p, int a, int c) {
  int v = R[p] + ((COL[c * 3] * a) >> 8);
  R[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = G[p] + ((COL[c * 3 + 1] * a) >> 8);
  G[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = B[p] + ((COL[c * 3 + 2] * a) >> 8);
  B[p] = (uint16_t)(v > 65535 ? 65535 : v);
}

static void drawStick(int i, int I, int F) {
  const int half = len[i] >> 1;
  const int a = ang[i];
  const int ux = SIN[(a + 256) & 1023];
  const int uy = SIN[a];
  const int ax = cx[i] - ((ux * half) >> 14);
  const int ay = cy[i] - ((uy * half) >> 14);
  const int bx = cx[i] + ((ux * half) >> 14);
  const int by = cy[i] + ((uy * half) >> 14);
  const int L = half * 2;
  const int c = col[i];
  const int n = nc[i];
  const int o = i * 6;
  int gap = (cr[o] * L) >> 8;
  for (int k = 1; k < n; k++) {
    const int g = ((((cr[o + k] - cr[o + k - 1]) * L) >> 8) + 1) >> 1;
    if (g > gap) gap = g;
  }
  {
    const int g = L - ((cr[o + n - 1] * L) >> 8);
    if (g > gap) gap = g;
  }
  const bool full = F - gap >= 24;
  int x0 = ((ax < bx ? ax : bx) - HALO) >> 4;
  int x1 = ((ax > bx ? ax : bx) + HALO) >> 4;
  int y0 = ((ay < by ? ay : by) - HALO) >> 4;
  int y1 = ((ay > by ? ay : by) + HALO) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (int y = y0; y <= y1; y++) {
    const int py = (y << 4) + 8 - ay;
    int xa = x0;
    int xb = x1;
    if (uy > 2048 || uy < -2048) {
      const int c0 = py * ux;
      int pa = (c0 - HALO * 16384) / uy;
      int pb = (c0 + HALO * 16384) / uy;
      if (pa > pb) {
        const int t = pa;
        pa = pb;
        pb = t;
      }
      const int xa1 = ((pa + ax - 8) >> 4) - 1;
      const int xb1 = ((pb + ax - 8) >> 4) + 1;
      if (xa1 > xa) xa = xa1;
      if (xb1 < xb) xb = xb1;
    }
    for (int x = xa; x <= xb; x++) {
      const int px = (x << 4) + 8 - ax;
      const int perp = (py * ux - px * uy) >> 14;
      if (perp >= HALO || perp <= -HALO) continue;
      const int along = (px * ux + py * uy) >> 14;
      const int e = along < 0 ? along : along > L ? along - L : 0;
      const int d2 = e * e + perp * perp;
      if (d2 >= HALO2) continue;
      int m = 256;
      if (!full) {
        const int ac = along < 0 ? 0 : along > L ? L : along;
        int dm = 1 << 20;
        for (int k = 0; k < n; k++) {
          int d = ac - ((cr[o + k] * L) >> 8);
          if (d < 0) d = -d;
          if (d < dm) dm = d;
        }
        m = (F - dm) * 8 + 128;
        if (m < BODY) m = BODY;
        if (m > 256) m = 256;
      }
      const int l = (((I * FALL[d2 >> 4]) >> 8) * m) >> 8;
      addLight(y * W + x, l, c);
    }
  }
}

static void drawRing(int i, int I, int F) {
  const int Rr = len[i];
  const int R2 = Rr * Rr;
  const int inv2R = 65536 / (2 * Rr);
  const int inv4R2 = 16777216 / (4 * R2);
  const int halfTurn = (Rr * 804) >> 8;
  const int ccx = cx[i];
  const int ccy = cy[i];
  const int c = col[i];
  const int n = nc[i];
  const int o = i * 6;
  const bool full = F - (((1024 / n + 96) * halfTurn) >> 10) >= 24;
  int kx[6] = {0, 0, 0, 0, 0, 0};
  int ky[6] = {0, 0, 0, 0, 0, 0};
  for (int k = 0; k < n; k++) {
    const int t = cr[o + k];
    kx[k] = (Rr * SIN[(t + 256) & 1023]) >> 14;
    ky[k] = (Rr * SIN[t]) >> 14;
  }
  int x0 = (ccx - Rr - HALO) >> 4;
  int x1 = (ccx + Rr + HALO) >> 4;
  int y0 = (ccy - Rr - HALO) >> 4;
  int y1 = (ccy + Rr + HALO) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (int y = y0; y <= y1; y++) {
    const int py = (y << 4) + 8 - ccy;
    for (int x = x0; x <= x1; x++) {
      const int px = (x << 4) + 8 - ccx;
      const int r2 = px * px + py * py;
      const int e = ((r2 - R2) * inv2R) >> 16;
      if (e >= HALO || e <= -HALO) continue;
      const int d2 = e * e;
      int m = 256;
      if (!full) {
        int dm = 1 << 20;
        for (int k = 0; k < n; k++) {
          const int qx = px - kx[k];
          const int qy = py - ky[k];
          int q = ((qx * qx + qy * qy) * inv4R2) >> 16;
          if (q > 256) q = 256;
          const int d = (ARC[q] * halfTurn) >> 8;
          if (d < dm) dm = d;
        }
        m = (F - dm) * 8 + 128;
        if (m < BODY) m = BODY;
        if (m > 256) m = 256;
      }
      const int l = (((I * FALL[d2 >> 4]) >> 8) * m) >> 8;
      addLight(y * W + x, l, c);
    }
  }
}

static void flash(int i) {
  const int a = age[i];
  const int f = ((330 - a) * 3000) / 330;
  const int n = nc[i];
  const int o = i * 6;
  const int c = col[i];
  for (int k = 0; k < n; k++) {
    int x, y;
    if (kind[i]) {
      const int t = cr[o + k];
      x = cx[i] + ((len[i] * SIN[(t + 256) & 1023]) >> 14);
      y = cy[i] + ((len[i] * SIN[t]) >> 14);
    } else {
      const int half = len[i] >> 1;
      const int s = ((cr[o + k] * half * 2) >> 8) - half;
      x = cx[i] + ((SIN[(ang[i] + 256) & 1023] * s) >> 14);
      y = cy[i] + ((SIN[ang[i]] * s) >> 14);
    }
    const int x0 = (x - 48) >> 4;
    const int y0 = (y - 48) >> 4;
    for (int py = y0 < 0 ? 0 : y0; py <= (y + 48) >> 4 && py < H; py++) {
      const int dy = (py << 4) + 8 - y;
      for (int px = x0 < 0 ? 0 : x0; px <= (x + 48) >> 4 && px < W; px++) {
        const int dx = (px << 4) + 8 - x;
        const int j = ((dx * dx + dy * dy) >> 4) * 3;
        if (j >= NF) continue;
        addLight(py * W + px, (f * FALL[j]) >> 8, c);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !R || !G || !B) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  memset(R, 0, (size_t)W * H * 2);
  memset(G, 0, (size_t)W * H * 2);
  memset(B, 0, (size_t)W * H * 2);
  for (int i = 0; i < NI; i++) {
    if (!on[i]) continue;
    const int I = bright(i);
    if (I < 80) continue;
    const int F = front(age[i]);
    if (kind[i]) drawRing(i, I, F);
    else drawStick(i, I, F);
    if (age[i] < 330) flash(i);
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      const int r = R[p];
      const int g = G[p];
      const int b = B[p];
      if ((r | g | b) == 0) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      int ri = (r + ((g + b) >> 4)) >> 3;
      int gi = (g + ((r + b) >> 4)) >> 3;
      int bi = (b + ((r + g) >> 4)) >> 3;
      if (ri > 1023) ri = 1023;
      if (gi > 1023) gi = 1023;
      if (bi > 1023) bi = 1023;
      PFCanvas::setPixel(x, y, TM[ri], TM[gi], TM[bi]);
    }
  }
  PFCanvas::present();
}
}  // namespace LightSticks
