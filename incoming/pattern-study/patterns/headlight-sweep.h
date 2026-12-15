// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Headlight Sweep
// Author:  patternflow-lab
// Lineage: original, pattern round 515; central projection of the window from point lights outside onto the ceiling: a ceiling point at depth d in the room sees the wall at the fraction d / (d + D) of the way to a lamp D outside, so a car's copy slides d / D as fast as the car with the far edge leading, and a limb between lamp and window throws a shadow magnified by the ratio of the distances
// Twin:    incoming/pattern-study/patterns/headlight-sweep.js (the JavaScript is the source of truth)
//
// The device's copy of Headlight Sweep, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every lamp that reaches the window, the street lamp, two lights
// across the road and each car's head pair, tail pair and blinkers, throws
// one copy. A copy walks the 64 columns: a column is one depth in the room,
// so the height its rays cross the wall at, the blur of the window's edges,
// the rows that see the window and the tree's row they cross are worked out
// once a column, and a row steps four sums along (the window, the tree, the
// falloff, the wind's push) and reads the window's two prefix tables and the
// tree's four light texels. The falloff table is read every eighth row, the
// wind's grid only where a row crosses one of its nodes, and the tree's light
// texels are made again only when Branches moves. The broad lights and the
// faint tail lamps and blinkers are worked out once for each 2 x 2 LEDs and
// leave the tree out, and a lamp skips the rows where it would stay under 4
// of the eye's 1023 steps. No libm call runs after setup(); setup() takes
// 80 KB for the tree, 80 KB for its light and 96 KB for the three light
// buffers from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HeadlightSweep {
const char* NAME = "Headlight Sweep";
const char* const KNOB_LABELS[4] = {"Curtain", "Traffic", "Storey", "Branches"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int P = 7;
constexpr int WY0 = 298;
constexpr int WW = 300;
constexpr int WC = WY0 + 150;
constexpr int WH = 150;
constexpr int M = 192;
constexpr int NA = WW + 2 * M + 2;
constexpr int NB = WH + 2 * M + 2;
constexpr int DT = 220;
constexpr int TS = 4;
constexpr int TW = 256;
constexpr int TH = 320;
constexpr int NC = 20;
constexpr int FAR = 4500;
constexpr int NS = 40;
constexpr int NK = 3300;
constexpr int LD = 340;
constexpr int LY = WC + 90;
constexpr int LZ = 385;
constexpr int GX = 10;
constexpr int GY = 5;
constexpr int NG = GX * GY;
constexpr int NW = NG + 4;

static const int16_t COL[30] = {255, 214, 168, 200, 222, 255, 255, 188, 112, 255, 18, 8, 255, 30, 14,
                                255, 120, 0, 255, 170, 88, 255, 196, 120, 255, 214, 160, 176, 196, 255};
static const int FLOOR[5] = {60, 170, 330, 560, 900};
static const int GAP[5] = {45000, 12000, 3600, 1600, 800};
static const int AMP[5] = {3, 15, 30, 50, 78};
static const int LEAN[5] = {0, 4, 9, 15, 24};

// knobs, opening where the Lab opens them
float curtain = 0.0f;
float traffic = 2.0f;
float storey = 0.0f;
float branches = 0.06f;

int16_t SIN[1024];
int32_t ATT[NK + 1];
int32_t INV[M];
uint8_t TM[1024];

uint8_t* tree = nullptr;  // the tree's texels, 256 x 320, from PFMem
uint8_t* TT = nullptr;    // the light each of them lets through, from PFMem
int32_t* R = nullptr;     // the light on the ceiling, 64 x 128 each, from PFMem
int32_t* G = nullptr;
int32_t* B = nullptr;

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int k1s = 0, k2s = 0, k3s = 0, k4s = 0;

// cars
uint8_t on[NC], lane[NC], hc[NC], two[NC], mode[NC], haz[NC];
int32_t yq[NC], v[NC], vt[NC], hz[NC], hi[NC], mt[NC], stopAt[NC], lit[NC], brake[NC], gp[NC], dl[NC], dd[NC],
    stay[NC], stayDark[NC];
int32_t nextCar[2];
int32_t parkIn = 0, parkAt = 0;
int32_t bon[2], bt[2];
uint8_t bgo[2];
int32_t gust = 0, gustT = 0, gustTo = 0;
int32_t nz[NW], nzTo[NW], nzT[NW];
int32_t dsp[NG];
int32_t drapeQ = 0;
int32_t EA[WW + 1];
int32_t SA[NA + 1];
int32_t SB[NB + 1];
int32_t TL[9];
int32_t TLp[9];
int32_t colD[GX];
int ns = 0;
int32_t sD[NS], sY[NS], sZ[NS], sI[NS], sL[NS];
uint8_t sC[NS];

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static inline int rn(int n) { return (int)(rnd() % (uint32_t)n); }

static inline int fdiv(int a, int b) {
  int q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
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
    const int v0 = i * (512 - i);
    const int q = (int)(((int64_t)v0 * 262144) / (1310720 - 4 * v0));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int k = 0; k <= NK; k++) {
    const int d = isqrtv(k * 16384);
    int64_t a = d < 1 ? (1 << 20) : ((884736000000LL / d) / d) / d;
    if (a > (1 << 20)) a = 1 << 20;
    ATT[k] = (int32_t)a;
  }
  for (int w = 0; w < M; w++) INV[w] = 65536 / (2 * w + 1);
  for (int i = 0; i < 1024; i++) {
    const int x = i * 4;
    const int t = (262 * x) / (x + 1400);
    TM[i] = (uint8_t)(t > 230 ? 230 : t);
  }
}

static void capsule(int ax, int ay, int bx, int by, int r, int lev) {
  const int x0 = ((ax < bx ? ax : bx) - r) >> 2;
  const int x1 = ((ax > bx ? ax : bx) + r) >> 2;
  const int y0 = ((ay < by ? ay : by) - r) >> 2;
  const int y1 = ((ay > by ? ay : by) + r) >> 2;
  const int ex = bx - ax;
  const int ey = by - ay;
  const int ll = ex * ex + ey * ey;
  const int rr = r * r;
  for (int ty = y0 < 0 ? 0 : y0; ty <= y1 && ty < TH; ty++) {
    const int py = ty * TS + 2 - ay;
    for (int tx = x0 < 0 ? 0 : x0; tx <= x1 && tx < TW; tx++) {
      const int px = tx * TS + 2 - ax;
      const int t = ll > 0 ? px * ex + py * ey : 0;
      int dx = px;
      int dy = py;
      if (t > 0) {
        if (t >= ll) {
          dx = px - ex;
          dy = py - ey;
        } else {
          dx = px - fdiv(ex * t, ll);
          dy = py - fdiv(ey * t, ll);
        }
      }
      if (dx * dx + dy * dy <= rr) {
        const int p = ty * TW + tx;
        if (tree[p] == 0 || tree[p] > lev) tree[p] = (uint8_t)lev;
      }
    }
  }
}

static void branch(int x, int y, int a, int len, int r, int lev) {
  const int bx = x + ((len * SIN[(a + 256) & 1023]) >> 14);
  const int by = y + ((len * SIN[a & 1023]) >> 14);
  capsule(x, y, bx, by, r, lev);
  if (lev >= 4 && lev < 6) {
    const int ca = (int)(rnd() & 1023u);
    const int cr = 8 + rn(8);
    const int cx = bx + ((10 * SIN[(ca + 256) & 1023]) >> 14);
    const int cy = by + ((10 * SIN[ca]) >> 14);
    capsule(cx, cy, cx, cy, cr, 8);
  }
  if (lev >= 6) {
    const int n = 4 + rn(4);
    for (int k = 0; k < n; k++) {
      const int ca = (int)(rnd() & 1023u);
      const int cd = 6 + rn(18);
      const int cr = 7 + rn(8);
      const int cx = bx + ((cd * SIN[(ca + 256) & 1023]) >> 14);
      const int cy = by + ((cd * SIN[ca]) >> 14);
      capsule(cx, cy, cx, cy, cr, 7 + (k & 1));
    }
    return;
  }
  const int n = lev < 2 ? 3 : 2 + rn(2);
  for (int k = 0; k < n; k++) {
    const int spread = 70 + rn(90);
    int na = a + (k == 0 ? -spread : spread);
    if (k >= 2) na = a + rn(60) - 30;
    na += rn(41) - 20;
    const int nl = (len * (150 + rn(60))) >> 8;
    int nr = (r * 176) >> 8;
    if (nr < 1) nr = 1;
    branch(bx, by, na, nl, nr, lev + 1);
  }
}

static void buildTree() {
  memset(tree, 0, (size_t)TW * TH);
  branch(400, 0, 256 - 10, 190, 18, 1);
}

static void buildSill() {
  SB[0] = 0;
  for (int i = 0; i < NB; i++) {
    const int b = i - M;
    int t = 0;
    if (b >= 6 && b <= WH - 6 && (b < 102 || b > 106)) t = 256;
    SB[i + 1] = SB[i] + t;
  }
}

void setup() {
  if (!tree) tree = (uint8_t*)PFMem::alloc((size_t)TW * TH);
  if (!TT) TT = (uint8_t*)PFMem::alloc((size_t)TW * TH);
  if (!R) R = (int32_t*)PFMem::alloc((size_t)W * H * 4);
  if (!G) G = (int32_t*)PFMem::alloc((size_t)W * H * 4);
  if (!B) B = (int32_t*)PFMem::alloc((size_t)W * H * 4);
  if (!tree || !TT || !R || !G || !B) return;
  buildTables();
  for (int i = 0; i < NC; i++) {
    on[i] = lane[i] = hc[i] = two[i] = mode[i] = haz[i] = 0;
    yq[i] = v[i] = vt[i] = hz[i] = hi[i] = mt[i] = stopAt[i] = lit[i] = brake[i] = gp[i] = dl[i] = dd[i] = 0;
    stay[i] = stayDark[i] = 0;
  }
  for (int k = 0; k < NW; k++) nz[k] = nzTo[k] = nzT[k] = 0;
  for (int k = 0; k < NG; k++) dsp[k] = 0;
  for (int l = 0; l < 9; l++) TLp[l] = 0;
  gust = gustT = gustTo = 0;
  drapeQ = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildTree();
  buildSill();
  nextCar[0] = 1000 + rn(4000);
  nextCar[1] = 3000 + rn(6000);
  parkIn = 8000 + rn(20000);
  parkAt = WC - 1300 + rn(2600);
  for (int i = 0; i < 2; i++) {
    bgo[i] = (uint8_t)(rnd() & 1u);
    bon[i] = bgo[i] ? 256 : 0;
    bt[i] = 20000 + rn(60000);
  }
  gustT = 4000;
  for (int k = 0; k < NW; k++) nzT[k] = rn(1000);
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  first = true;
  filled = false;
  built = true;
}

static int interp(const int* tab, int q, int segs) {
  int seg = q >> 12;
  if (seg >= segs) seg = segs - 1;
  if (seg < 0) seg = 0;
  const int f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

static void spawn(int ln) {
  int i = -1;
  for (int k = 0; k < NC; k++)
    if (!on[k]) {
      i = k;
      break;
    }
  if (i < 0) return;
  const int y0 = ln == 0 ? -FAR : FAR + H * P;
  for (int k = 0; k < NC; k++) {
    if (!on[k] || lane[k] != ln) continue;
    const int d = (yq[k] >> 8) - y0;
    if (d > -1500 && d < 1500) {
      nextCar[ln] = 800;
      return;
    }
  }
  on[i] = 1;
  lane[i] = (uint8_t)ln;
  yq[i] = y0 * 256;
  vt[i] = 520 + rn(480);
  v[i] = vt[i];
  const int kind = rn(100);
  two[i] = 1;
  hz[i] = 62 + rn(20);
  hi[i] = 256;
  if (kind < 12) {
    hz[i] = 92 + rn(16);
    hi[i] = 290;
  } else if (kind < 16) {
    two[i] = 0;
    hz[i] = 95;
    hi[i] = 200;
  } else if (kind < 18) {
    hz[i] = 115;
    hi[i] = 330;
    vt[i] = 450 + rn(200);
    v[i] = vt[i];
  }
  hi[i] = (hi[i] * (150 + rn(220))) >> 8;
  if (rn(100) < 5) hi[i] = (hi[i] * 440) >> 8;
  const int c = rn(20);
  hc[i] = (uint8_t)(c < 9 ? 0 : c < 15 ? 1 : c < 17 ? 2 : 9);
  mode[i] = 0;
  mt[i] = 0;
  lit[i] = 256;
  brake[i] = 0;
  gp[i] = 480 + rn(320);
  dl[i] = rn(71) - 35;
  dd[i] = 0;
}

static void step(int ms) {
  const int gap = interp(GAP, k2s, 4);
  for (int ln = 0; ln < 2; ln++) {
    nextCar[ln] -= ms;
    if (nextCar[ln] <= 0) {
      nextCar[ln] = (gap * (40 + rn(140))) / 100;
      spawn(ln);
    }
  }
  parkIn -= ms;
  for (int i = 0; i < NC; i++) {
    if (!on[i]) continue;
    const int dir = lane[i] == 0 ? 1 : -1;
    const int y = yq[i] >> 8;
    mt[i] += ms;
    if (mode[i] == 0 && parkIn <= 0) {
      const int ahead = (parkAt - y) * dir;
      if (ahead > 1100 && ahead < 2600) {
        mode[i] = 1;
        mt[i] = 0;
        stopAt[i] = parkAt;
        stay[i] = 5000 + rn(14000);
        stayDark[i] = (rnd() & 1u) == 0 ? 0 : 8000 + rn(30000);
        haz[i] = rn(3) == 0 ? 1 : 0;
        parkIn = 22000 + rn(50000);
        parkAt = WC - 1300 + rn(2600);
      }
    }
    int want = vt[i];
    if (mode[i] == 1) {
      const int left = (stopAt[i] - y) * dir;
      if (left <= 4) {
        want = 0;
        v[i] = 0;
        mode[i] = 2;
        mt[i] = 0;
      } else {
        const int vs = isqrtv(left * 260);
        if (vs < want) want = vs < 40 ? 40 : vs;
      }
    } else if (mode[i] == 2) {
      want = 0;
      if (mt[i] > stay[i]) {
        mode[i] = stayDark[i] > 0 ? 3 : 4;
        mt[i] = 0;
      }
    } else if (mode[i] == 3) {
      want = 0;
      if (mt[i] > stayDark[i]) {
        mode[i] = 4;
        mt[i] = 0;
      }
    } else if (mode[i] == 4) {
      want = mt[i] > 2500 ? vt[i] : 0;
      if (mt[i] > 2500) mode[i] = 0;
    }
    const int m = mode[i];
    const int kerb = m == 1 || m == 2 || m == 3 || (m == 4 && mt[i] < 2500) ? (lane[i] == 0 ? -1600 : 1900) : 0;
    dd[i] += ((kerb - dd[i]) * ms) / 900;
    for (int k = 0; k < NC; k++) {
      if (k == i || !on[k] || lane[k] != lane[i] || mode[k] >= 2) continue;
      const int ahead = ((yq[k] >> 8) - y) * dir;
      const int g = gp[i];
      if (ahead > 0 && ahead < 2 * g + 400) {
        int lim = ahead < g ? 0 : (v[k] * (ahead - g)) / g;
        const int cl = ahead > g + 60 ? isqrtv((ahead - g - 60) * 260) : 0;
        if (cl > lim) lim = cl;
        if (ahead <= g + 60 && v[k] == 0) {
          lim = 0;
          v[i] = 0;
        }
        if (v[i] == 0 && ahead < g + 60 + (g >> 1)) lim = 0;
        if (lim < want) want = lim;
      }
    }
    int btv = 0;
    if (v[i] > want) {
      v[i] -= (ms * 600) / 1000;
      if (v[i] < want) v[i] = want;
      btv = 256;
    } else if (v[i] < want) {
      v[i] += (ms * 300) / 1000;
      if (v[i] > want) v[i] = want;
    }
    if (mode[i] == 2) btv = 256;
    brake[i] += ((btv - brake[i]) * ms) / 150;
    if (brake[i] < 0) brake[i] = 0;
    const int lt = mode[i] == 3 ? 0 : 256;
    if (lt > lit[i]) lit[i] += (ms * 256) / 400;
    else if (lt < lit[i]) lit[i] -= (ms * 256) / 600;
    if (lit[i] < 0) lit[i] = 0;
    if (lit[i] > 256) lit[i] = 256;
    yq[i] += dir * ((v[i] * ms * 256) / 1000);
    const int y2 = yq[i] >> 8;
    if (y2 < -FAR - 200 || y2 > FAR + H * P + 200) on[i] = 0;
  }
  for (int k = 0; k < 2; k++) {
    bt[k] -= ms;
    if (bt[k] <= 0) {
      bgo[k] ^= 1;
      bt[k] = 20000 + rn(70000);
    }
    const int to = bgo[k] ? 256 : 0;
    if (to > bon[k]) bon[k] += (ms * 256) / 1500;
    else if (to < bon[k]) bon[k] -= (ms * 256) / 2500;
    if (bon[k] < 0) bon[k] = 0;
    if (bon[k] > 256) bon[k] = 256;
  }
  gustT -= ms;
  if (gustT <= 0) {
    gustTo = rn(4096);
    if ((rnd() & 3u) == 0) gustTo = 4096 + rn(4096);
    gustT = 2500 + rn(7000);
  }
  gust += ((gustTo - gust) * ms) / 1800;
  for (int k = 0; k < NW; k++) {
    nzT[k] -= ms;
    if (nzT[k] <= 0) {
      nzTo[k] = rn(8193) - 4096;
      nzT[k] = k < NG ? 700 + rn(1400) : k == NG ? 6000 + rn(9000) : k == NW - 1 ? 5000 + rn(5000) : 2600 + rn(2600);
    }
    const int ease = k < NG ? 460 : k == NG ? 3500 : k == NW - 1 ? 2600 : 1900;
    nz[k] += ((nzTo[k] - nz[k]) * ms) / ease;
  }
  const int g = gust + 700;
  const int lean = (g * (nz[NG] + 4096)) >> 13;
  for (int r = 0; r < GY; r++)
    for (int c = 0; c < GX; c++) {
      const int n = r * GX + c;
      dsp[n] = (((nz[n] * g) >> 12) * AMP[r] + lean * LEAN[r]) >> 9;
    }
  drapeQ = (drapeQ + ((ms * nz[NW - 1]) >> 9)) & 262143;
}

static void prefill() {
  for (int k = 0; k < 1200; k++) step(100);
  int i = -1;
  for (int k = 0; k < NC; k++)
    if (!on[k]) {
      i = k;
      break;
    }
  if (i >= 0) {
    nextCar[0] = 0;
    spawn(0);
    if (on[i]) {
      yq[i] = (WC - 1100) * 256;
      vt[i] = 700;
      v[i] = 700;
      two[i] = 1;
      hz[i] = 70;
      hi[i] = 256;
      hc[i] = 0;
      nextCar[0] = 5000;
    }
  }
  filled = true;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = curtain < -1.0f ? -1.0f : curtain > 1.0f ? 1.0f : curtain;
  const float k2 = traffic < 0.0f ? 0.0f : traffic > 4.0f ? 4.0f : traffic;
  const float k3 = storey < -1.0f ? -1.0f : storey > 1.0f ? 1.0f : storey;
  const float k4 = branches < -1.0f ? -1.0f : branches > 1.0f ? 1.0f : branches;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  tr -= msu * 1000u;
  if (msu > 100u) msu = 100u;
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
  PFParams::apply(input, 0, &curtain, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &traffic, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &storey, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &branches, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static void buildPanes() {
  const int k1 = k1s;
  int sheer = k1 <= 0 ? ((k1 + 4096) * 100) >> 12 : 100;
  if (sheer < 0) sheer = 0;
  const int heavy = k1 > 0 ? (k1 * 143) >> 12 : 0;
  int shL = 0;
  int shR = 0;
  if (sheer > 0) {
    shL = sheer + ((nz[NG + 1] * 46) >> 12);
    shR = sheer + ((nz[NG + 2] * 46) >> 12);
    if (shL < 0) shL = 0;
    if (shR < 0) shR = 0;
  }
  int hvL = heavy;
  int hvR = heavy;
  if (heavy > 0) {
    hvL = heavy + ((nz[NG + 1] * 5) >> 12);
    hvR = heavy + ((nz[NG + 2] * 5) >> 12);
  }
  const int ph = drapeQ >> 8;
  for (int a = 0; a <= WW; a++) {
    int t = 0;
    if (a >= 6 && a <= WW - 6 && (a < 97 || a > 103) && (a < 197 || a > 203)) t = 256;
    if (t > 0) {
      const int fromL = a;
      const int fromR = WW - a;
      if (fromL < hvL || fromR < hvR) t = 9;
      else if (fromL < shL || fromR < shR) {
        const bool left = fromL < shL;
        const int s = left ? fromL : fromR;
        const int fold = SIN[(((s * 1024) / 26) + (left ? ph : 400 - ph)) & 1023];
        const int ext = left ? shL : shR;
        t = 30 + (ext * 88) / (sheer + 1) + ((fold * 52) >> 14);
        if (t > 200) t = 200;
        if (ext - s < 4) t = 70;
      }
    }
    EA[a] = t;
  }
  SA[0] = 0;
  for (int i = 0; i < NA; i++) {
    const int a = i - M;
    SA[i + 1] = SA[i] + (a >= 0 && a <= WW ? EA[a] : 0);
  }
}

static void buildLevels() {
  const int k4 = k4s;
  const int reach = k4 <= 0 ? ((k4 + 4096) * 63) / 10 : 25805 + (k4 * 23) / 10;
  TL[0] = 256;
  for (int l = 1; l <= 8; l++) {
    int f = reach - l * 4096 + 4096;
    if (f < 0) f = 0;
    if (f > 4096) f = 4096;
    const int dark = l <= 2 ? 256 : l <= 4 ? 236 : l <= 6 ? 210 : 215;
    TL[l] = 256 - ((dark * f) >> 12);
  }
  bool same = true;
  for (int l = 0; l <= 8; l++)
    if (TL[l] != TLp[l]) same = false;
  if (same) return;
  for (int i = 0; i < TW * TH; i++) {
    const int v0 = TL[tree[i]];
    TT[i] = (uint8_t)(v0 > 255 ? 255 : v0);
  }
  for (int l = 0; l <= 8; l++) TLp[l] = TL[l];
}

static inline int fall(int d2) {
  int kk = d2 >> 14;
  if (kk >= NK) return 0;
  if (kk < 8) kk = 8;
  return ATT[kk] + (((ATT[kk + 1] - ATT[kk]) * (d2 & 16383)) >> 14);
}

static void addSource(int D, int y, int z, int I, int c, int L) {
  if (I < 3 || ns >= NS) return;
  const int k = ns++;
  sD[k] = D;
  sY[k] = y;
  sZ[k] = z;
  sI[k] = I;
  sC[k] = (uint8_t)c;
  sL[k] = L;
}

static void gather() {
  ns = 0;
  addSource(LD, LY, LZ, 110, 6, 8);
  if (bon[0] > 0) addSource(1320, 330, 150, (bon[0] * 120) >> 8, 7, 150);
  if (bon[1] > 0) addSource(1380, 760, 230, (bon[1] * 90) >> 8, 8, 110);
  for (int i = 0; i < NC; i++) {
    if (!on[i] || lit[i] == 0) continue;
    const int dir = lane[i] == 0 ? 1 : -1;
    const int D = (lane[i] == 0 ? 430 : 780) + dl[i] + (dd[i] >> 4);
    const int y = yq[i] >> 8;
    const int z = hz[i];
    const int ey = WC - y;
    const int ez = 480 - z;
    const int r = isqrtv(ey * ey + D * D + ez * ez);
    const int c = fdiv(dir * ey * 256, r + 1);
    const int lt = lit[i];
    if (c > -60) {
      const int cc = c > 0 ? c : 0;
      const int I = (((hi[i] * (70 + ((186 * ((cc * cc) >> 8)) >> 8))) >> 8) * lt) >> 8;
      if (two[i]) addSource(D, y, z, I * 2, hc[i], 34);
      else addSource(D, y, z, I, hc[i], 16);
    }
    if (c < 60) {
      const int cc = c < 0 ? -c : 0;
      const int I = ((((32 + ((brake[i] * 70) >> 8)) * (60 + cc)) >> 8) * lt) >> 8;
      const int tc = brake[i] > 128 ? 4 : 3;
      if (two[i]) addSource(D, y, z + 10, I * 2, tc, 30);
      else addSource(D, y, z + 10, I, tc, 12);
    }
    const bool hz4 = haz[i] && mode[i] == 2;
    if (mode[i] == 1 || (mode[i] == 2 && mt[i] < 2500) || hz4) {
      const int ph = mt[i] % 760;
      int a = ph < 60 ? (ph * 256) / 60 : ph < 340 ? 256 : ph < 400 ? ((400 - ph) * 256) / 60 : 0;
      a = (a * lt) >> 8;
      if (a > 0) {
        const int kd = lane[i] == 0 ? -85 : 85;
        addSource(D + kd, y + dir * 160, z + 5, (a * 60) >> 8, 5, 10);
        addSource(D + kd, y - dir * 250, z + 12, (a * 50) >> 8, 5, 10);
        if (hz4) {
          addSource(D - kd, y + dir * 160, z + 5, (a * 60) >> 8, 5, 10);
          addSource(D - kd, y - dir * 250, z + 12, (a * 50) >> 8, 5, 10);
        }
      }
    }
  }
}

static void project(int s, int ZB, int ZC) {
  const int D = sD[s];
  const int sy = sY[s];
  const int sz = sZ[s];
  const int I = sI[s];
  const int ci = sC[s] * 3;
  const int cr = COL[ci];
  const int cg = COL[ci + 1];
  const int cb = COL[ci + 2];
  const int L = sL[s];
  const int hzs = ZC - sz;
  if (hzs < 40) return;
  const int kind = sC[s];
  const int sr = L >= 60 || kind == 3 || kind == 4 || kind == 5 ? 2 : 1;
  const bool treeOn = D > DT + 40 && sr == 1;
  const int off = sr == 1 ? P >> 1 : P;
  const int emax = (I * (hzs >> 2)) >> 8;
  if (((ATT[8] * emax) >> 6) < 16) return;
  int lo8 = 8;
  int hi8 = NK;
  while (lo8 < hi8) {
    const int mid = (lo8 + hi8) >> 1;
    if (((ATT[mid] * emax) >> 6) < 16) hi8 = mid;
    else lo8 = mid + 1;
  }
  const int d2max = lo8 << 14;
  for (int x = 0; x < W; x += sr) {
    const int dx = x * P + off;
    const int u = (dx * 65536) / (dx + D);
    const int b = ZC - ((u * hzs) >> 16) - ZB;
    int w = (L * u) >> 16;
    if (w > (M >> 1) - 2) w = (M >> 1) - 2;
    if (b < -w - 1 || b > WH + w + 1) continue;
    const int bi = b + M;
    const int fb = ((SB[bi + w + 1] - SB[bi - w]) * INV[w]) >> 16;
    if (fb <= 0) continue;
    const int nu = 65536 - u;
    const int lo = WY0 - w - 1;
    const int hiw = WY0 + WW + w + 1;
    int ylo = fdiv(lo * 65536 - u * sy - off * nu, P * nu);
    int yhi = fdiv(hiw * 65536 - u * sy - off * nu, P * nu) + 1;
    if (ylo < 0) ylo = 0;
    if (yhi > H - 1) yhi = H - 1;
    if (sr == 2) ylo -= ylo & 1;
    if (ylo > yhi) continue;
    const int ex = dx + D;
    const int cxz = ex * ex + hzs * hzs;
    const int e = (((I * fb) >> 8) * (hzs >> 2)) >> 8;
    const int cy0 = ylo * P + off;
    const int cy1 = yhi * P + off;
    const int en = sy < cy0 ? cy0 - sy : sy > cy1 ? sy - cy1 : 0;
    if (((fall(cxz + en * en) * e) >> 6) < 16) continue;
    int tu = 0;
    int row = -1;
    int fz = 0;
    if (treeOn) {
      tu = ((dx + DT) * 65536) / (dx + D);
      const int tz = ZC - ((tu * hzs) >> 16);
      const int qz = tz * 16 - 32;
      if (qz >= 0 && qz < (TH - 1) << 6) {
        row = (qz >> 6) * TW;
        fz = qz & 63;
        const int zi = tz - 128;
        int ri = zi >> 7;
        if (ri < 0) ri = 0;
        if (ri > GY - 2) ri = GY - 2;
        int f = zi - (ri << 7);
        if (f < 0) f = 0;
        if (f > 128) f = 128;
        for (int c = 0; c < GX; c++) {
          const int a = dsp[ri * GX + c];
          colD[c] = a + (((dsp[(ri + 1) * GX + c] - a) * f) >> 7);
        }
      }
    }
    const int cy = ylo * P + off;
    int wy = cy * nu + u * sy;
    const int wstep = P * sr * nu;
    int ty = cy * (65536 - tu) + tu * sy;
    const int tstep = P * sr * (65536 - tu);
    int ey = cy - sy;
    const int ps = P * sr;
    int at = 0;
    int ats = 0;
    int k8 = 0;
    int dq = 0;
    int ddq = 0;
    int jb = INT32_MIN;
    for (int y = ylo; y <= yhi; y += sr, wy += wstep, ty += tstep, ey += ps, at += ats, k8--, dq += ddq) {
      if (k8 == 0) {
        at = fall(cxz + ey * ey);
        const int e8 = ey + 8 * ps;
        ats = (fall(cxz + e8 * e8) - at) >> 3;
        k8 = 8;
      }
      if (cxz + ey * ey > d2max) continue;
      const int a = (wy >> 16) - WY0;
      if (a < -w || a > WW + w) continue;
      const int ai = a + M;
      int t = ((SA[ai + w + 1] - SA[ai - w]) * INV[w]) >> 16;
      if (t <= 0) continue;
      if (row >= 0) {
        const int jq = ty - 12582912;
        if (jq >= jb) {
          const int jj = jq >> 22;
          if (jj < 0) {
            dq = colD[0] * 65536;
            ddq = 0;
            jb = 0;
          } else if (jj > GX - 2) {
            dq = colD[GX - 1] * 65536;
            ddq = 0;
            jb = INT32_MAX;
          } else {
            const int df = colD[jj + 1] - colD[jj];
            dq = colD[jj] * 65536 + df * ((jq - jj * 4194304) >> 6);
            ddq = df * (tstep >> 6);
            jb = (jj + 1) * 4194304;
          }
        }
        const int q = (ty >> 12) - (dq >> 16) - 32;
        if (q >= 0 && q < (TW - 1) << 6) {
          const int fx = q & 63;
          const uint8_t* tp = TT + row + (q >> 6);
          const int top = tp[0] * (64 - fx) + tp[1] * fx;
          const int bot = tp[TW] * (64 - fx) + tp[TW + 1] * fx;
          t = (t * ((top * (64 - fz) + bot * fz) >> 12)) >> 8;
          if (t <= 0) continue;
        }
      }
      const int val = (((at * e) >> 6) * t) >> 8;
      const int vr = (val * cr) >> 8;
      const int vg = (val * cg) >> 8;
      const int vb = (val * cb) >> 8;
      const int p = y * W + x;
      R[p] += vr;
      G[p] += vg;
      B[p] += vb;
      if (sr == 2) {
        R[p + 1] += vr;
        G[p + 1] += vg;
        B[p + 1] += vb;
        R[p + W] += vr;
        G[p + W] += vg;
        B[p + W] += vb;
        R[p + W + 1] += vr;
        G[p + W + 1] += vg;
        B[p + W + 1] += vb;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !tree || !TT || !R || !G || !B) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const int fh = interp(FLOOR, (k3s + 4096) * 2, 4);
  const int ZB = fh + 90;
  const int ZC = fh + 270;
  buildPanes();
  buildLevels();
  gather();
  memset(R, 0, (size_t)W * H * 4);
  memset(G, 0, (size_t)W * H * 4);
  memset(B, 0, (size_t)W * H * 4);
  for (int s = 0; s < ns; s++) project(s, ZB, ZC);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      int r = R[p] >> 2;
      int g = G[p] >> 2;
      int b = B[p] >> 2;
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      PFCanvas::setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace HeadlightSweep
