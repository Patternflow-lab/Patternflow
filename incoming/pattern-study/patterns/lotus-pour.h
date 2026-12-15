// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lotus Pour
// Author:  patternflow-lab
// Lineage: original, pattern round 508; the lotus effect (Barthlott and Neinhuis, 1997) beads the water and a stalk that gives way past a load empties the leaf, so the stand behaves like a pile of tipping buckets
// Twin:    incoming/pattern-study/patterns/lotus-pour.js (the JavaScript is the source of truth)
//
// The device's copy of Lotus Pour, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The frame is drawn into a 24 KB buffer from PFMem so the pond can
// mirror what stands above it: the sky is two sine reads a LED, each leaf
// is a rotated box where a LED finds its place on a 64 by 32 face table
// with two multiplies and a pool test, the drops and beads are a few
// pixels each, and the pond reads the buffer back one row per row. The
// leaves' springs step a millisecond at a time, up to twelve of them. No
// libm call runs after setup(); the statics come to about 24 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LotusPour {
const char* NAME = "Lotus Pour";
const char* const KNOB_LABELS[4] = {"Wax", "Leaves", "Brim", "Breeze"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int POND = 112;
constexpr int NS = 12;
constexpr int MD = 384;
constexpr int MB = 72;
constexpr int MR = 40;
constexpr int TIP = 2300;
constexpr int RQ = 256;
constexpr int PQ = 640;
constexpr int GR = 14;
constexpr int VR = 5600;
static const int NLV[5] = {1, 3, 5, 8, 12};
static const int TX[NS] = {30, 46, 17, 13, 50, 37, 41, 7, 57, 18, 9, 60};
static const int TY[NS] = {63, 35, 89, 44, 85, 18, 103, 69, 59, 22, 106, 18};
static const int TR[NS] = {17, 14, 16, 12, 15, 11, 13, 10, 10, 11, 10, 10};

// knobs, opening where the Lab opens them
float wax = 0.0f;
float leaves = 2.0f;
float brim = 0.0f;
float breeze = 0.06f;

int32_t SIN[1024];
int32_t SQ[769];
uint8_t LK[64 * 32];
uint8_t LS[64 * 32];
int32_t RN[13];
int8_t ROX[13 * 72];
int8_t ROY[13 * 72];

uint8_t* FB = nullptr;

static uint32_t rs = 1;
static bool built = false;
static bool first = true;
static bool filled = false;
static uint32_t tr = 0;
static uint32_t tms = 0;
static int k1s = 0, k3s = 0, k4s = 0;
static int nlv = 5;

static int32_t lx[NS], lt[NS], lu[NS], lr[NS], lh[NS], th[NS], om[NS], V[NS], pa[NS], md[NS], tt[NS], pr[NS], ph[NS];
static int32_t wl[NS], wi[NS], ag[NS], ns[NS];
static int32_t cxL[NS], cyL[NS], CL[NS], SL[NS], pu[NS], pl[NS], pv[NS], ord[NS], kU[NS], kV[NS];
static int32_t dx[MD], dy[MD], vx[MD], vy[MD], dk[MD];
static int nd = 0;
static int32_t bl[MB], bu[MB], bv[MB];
static int nb = 0;
static int32_t rx[MR], ry[MR], ra[MR], rk[MR];
static int nr = 0;
static int32_t rain = 2400, rainT = 2400, rainMs = 8000, racc = 0;
static int32_t tov = 0;
static int32_t wind = 0, gust = 0, gustT = 0, gustMs = 6000, mx = 0;

static inline int sn(int32_t a) { return SIN[(a >> 4) & 1023]; }
static inline int cs(int32_t a) { return SIN[((a >> 4) + 256) & 1023]; }

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i <= 768; i++) {
    int r = 0;
    while ((r + 1) * (r + 1) <= i * 256) r++;
    SQ[i] = r;
  }
  const int NV = 13;
  for (int j = 0; j < 32; j++)
    for (int i = 0; i < 64; i++) {
      const int ui = 2 * i + 1 - 64;
      const int vj = 2 * j + 1 - 32;
      const int e = ui * ui + 4 * vj * vj;
      const int k = j * 64 + i;
      LK[k] = 0;
      LS[k] = 0;
      if (e > 4096) continue;
      int s = 150 - vj * 3;
      int kind = 1;
      if (e > 3300) {
        if (vj < 0) {
          kind = 2;
          s += 60;
        } else {
          kind = 3;
          s -= 70;
        }
      }
      if (e < 150) {
        kind = 4;
        s = 200;
      } else if (kind == 1) {
        int best = 1 << 30;
        for (int r = 0; r < NV; r++) {
          const int a = (r * 1024) / NV + 37;
          const int c = SIN[(a + 256) & 1023];
          const int sv = SIN[a & 1023];
          const int dot = ui * c + 2 * vj * sv;
          if (dot <= 0) continue;
          int d = ui * sv - 2 * vj * c;
          if (d < 0) d = -d;
          if (d < best) best = d;
        }
        const int d = best >> 14;
        if (d < 2 && e > 400) s += d == 0 ? 40 : 18;
      }
      LK[k] = (uint8_t)kind;
      LS[k] = (uint8_t)(s < 0 ? 0 : s > 255 ? 255 : s);
    }
  for (int r = 1; r <= 12; r++) {
    const int n = 6 * r;
    RN[r] = n;
    for (int k = 0; k < n; k++) {
      const int a = (k * 1024) / n;
      ROX[r * 72 + k] = (int8_t)((r * SIN[(a + 256) & 1023] + 8192) >> 14);
      ROY[r * 72 + k] = (int8_t)((((r * SIN[a & 1023] * 5461) >> 14) + 8192) >> 14);
    }
  }
}

static int cap(int i) {
  const int r = lr[i] >> 4;
  const int g = k3s;
  const int f = g < 0 ? 1800 + ((g * 1500) >> 12) : 1800 + ((g * 3600) >> 12);
  return (r * r * f) >> 2;
}

// a new place for leaf i: clear of the leaves standing, and under or over one of their rims
static void spot(int i) {
  int best = -(1 << 30);
  int bx = 0, by = 0, br = 0;
  for (int tr2 = 0; tr2 < 16; tr2++) {
    const int R = 10 + (int)(rnd() % 8u);
    const int x = R - 3 + (int)(rnd() % (uint32_t)(70 - 2 * R));
    const int y = 30 + (int)(rnd() % 72u);
    int sc = 0;
    for (int j = 0; j < NS; j++) {
      if (j == i || !pr[j] || j >= nlv) continue;
      const int jx = lt[j] >> 4;
      const int jy = lu[j] >> 4;
      const int jr = lr[j] >> 4;
      const int ax = x > jx ? x - jx : jx - x;
      const int ay = y > jy ? y - jy : jy - y;
      if (ay < 12 && ax < R + jr - 3) sc -= 1000;
      else if (ay >= 12) {
        const bool up = y < jy;
        const int ux = up ? x : jx;
        const int ur = up ? R : jr;
        const int lxx = up ? jx : x;
        const int lrr = up ? jr : R;
        const int a = ux + ur - lxx;
        const int b = ux - ur - lxx;
        if ((a < lrr && a > -lrr) || (b < lrr && b > -lrr)) sc += 10;
        if (ay < 18 && ax < R + jr - 6) sc -= 30;
      }
    }
    if (sc > best) {
      best = sc;
      bx = x;
      by = y;
      br = R;
    }
  }
  const int lean = (int)(rnd() % 5u) - 2;
  const int rr = (int)(rnd() % 24u) - 12;
  lr[i] = br * 16 + rr;
  lh[i] = (lr[i] * 80) >> 8;
  lt[i] = bx * 16 + 8;
  lu[i] = by * 16 + 8;
  lx[i] = bx + lean;
}

static void addDrop(int32_t x, int32_t y, int32_t vxx, int32_t vyy, int k) {
  if (nd >= MD) return;
  const int j = nd++;
  dx[j] = x;
  dy[j] = y;
  vx[j] = vxx;
  vy[j] = vyy;
  dk[j] = k;
}

static void addRing(int x, int y, int k) {
  if (nr >= MR) return;
  const int j = nr++;
  rx[j] = x;
  ry[j] = y;
  ra[j] = 0;
  rk[j] = k;
}

static void place() {
  for (int i = 0; i < NS; i++) {
    const int p = pr[i];
    const int hgt = POND - (lu[i] >> 4);
    const int lean = (wind * hgt) >> 11;
    cxL[i] = lt[i] + lean;
    cyL[i] = POND * 16 + (((lu[i] - POND * 16) * p) >> 8);
    const int a = th[i];
    CL[i] = cs(a);
    SL[i] = sn(a);
    const int R = lr[i];
    // a deep cup stands taller in the view and its pool is as big as the water in it
    lh[i] = (R * (80 + ((k3s * (k3s < 0 ? 44 : 60)) >> 12))) >> 8;
    const int r4 = R >> 4;
    int f = (V[i] * 256) / ((r4 * r4 * 1800) >> 2);
    if (f > 768) f = 768;
    const int wx = k1s;
    const int wide = wx < 0 ? 160 - ((wx * 60) >> 12) : 160 - ((wx * 30) >> 12);
    pl[i] = (R * SQ[f] * wide) >> 16;
    if (pl[i] > (R * 200) >> 8) pl[i] = (R * 200) >> 8;
    const int tall = 150 + ((wx * 50) >> 12);
    pv[i] = (((lh[i] * SQ[f]) >> 8) * tall) >> 8;
    if (pv[i] > (lh[i] * 200) >> 8) pv[i] = (lh[i] * 200) >> 8;
    kU[i] = (1 << 21) / R;
    kV[i] = (1 << 20) / lh[i];
    int at = a < 0 ? -a : a;
    if (at > TIP) at = TIP;
    const int off = (((R * at) / TIP) * 190) >> 8;
    pu[i] = a < 0 ? -off : off;
    if (i >= nlv && p == 0) pl[i] = 0;
  }
}

static void sortLeaves() {
  for (int i = 0; i < NS; i++) ord[i] = i;
  for (int i = 1; i < NS; i++) {
    const int v = ord[i];
    int j = i - 1;
    while (j >= 0 && cyL[ord[j]] > cyL[v]) {
      ord[j + 1] = ord[j];
      j--;
    }
    ord[j + 1] = v;
  }
}

static void weather(int ms) {
  rainMs -= ms;
  if (rainMs <= 0) {
    const int r = (int)(rnd() % 100u);
    if (r < 14) {
      rainT = 700;
      rainMs = 5000 + (int)(rnd() % 9000u);
    } else if (r < 58) {
      rainT = 2400;
      rainMs = 8000 + (int)(rnd() % 14000u);
    } else if (r < 90) {
      rainT = 3600;
      rainMs = 7000 + (int)(rnd() % 10000u);
    } else {
      rainT = 7000;
      rainMs = 7000 + (int)(rnd() % 8000u);
    }
  }
  rain += ((rainT - rain) * ms) / 2000;
  const int g4 = k4s + 4096;
  const int bm = (g4 * g4) >> 14;
  gustMs -= ms;
  if (gustMs <= 0) {
    gustT = gustT ? 0 : 1500 + (int)(rnd() % 2600u);
    gustMs = gustT ? 1200 + (int)(rnd() % 2500u) : 4000 + (int)(rnd() % 12000u);
  }
  gust += ((gustT - gust) * ms) / 600;
  const int d = (sn(((int32_t)(tms * 7u)) >> 6) * 3 + sn((((int32_t)(tms * 3u)) >> 5) + 5000) * 2) >> 2;
  const int blow = ((((d * 5) >> 5) + (d > 0 ? 1 : -1) * (600 + ((gust * 3) >> 2))) * bm) >> 12;
  wind = blow > 4096 ? 4096 : blow < -4096 ? -4096 : blow;
  const int ex = bm > 1024 ? bm - 1024 : 0;
  mx = (mx + ((wind * ex) >> 12) * ms) & 0xffffff;
}

static void step(int ms) {
  weather(ms);
  const int n = nlv;
  const int g4 = k4s + 4096;
  const int bm = (g4 * g4) >> 14;
  // now and then the oldest leaf wilts, droops and sinks, and rises again somewhere new
  tov -= ms;
  if (tov <= 0) {
    int pick = -1, old = -1;
    for (int i = 0; i < n; i++)
      if (pr[i] == 256 && !wl[i] && !md[i] && ag[i] > old) {
        old = ag[i];
        pick = i;
      }
    if (pick >= 0) {
      wl[pick] = (rnd() & 1u) ? 1 : -1;
      wi[pick] = 0;
      tov = 15000 + (int)(rnd() % 14000u);
    } else tov = 1500;
  }
  for (int i = 0; i < NS; i++) {
    const int dp = (ms * 11) >> 6;
    if (wl[i]) {
      wi[i] = wi[i] + ms > 4000 ? 4000 : wi[i] + ms;
      if (wi[i] >= 4000) {
        pr[i] = pr[i] - dp < 0 ? 0 : pr[i] - dp;
        if (pr[i] < 200) V[i] = 0;
        if (!pr[i]) {
          wl[i] = wi[i] = V[i] = pa[i] = th[i] = om[i] = md[i] = 0;
          ns[i] = 1;
        }
      }
    } else if (i < n) {
      if (!pr[i] && ns[i]) {
        spot(i);
        ns[i] = 0;
        ag[i] = 0;
      }
      pr[i] = pr[i] + dp > 256 ? 256 : pr[i] + dp;
    } else {
      pr[i] = pr[i] - dp < 0 ? 0 : pr[i] - dp;
      if (pr[i] < 200) V[i] = 0;
      if (!pr[i]) ns[i] = 1;
    }
    if (pr[i] == 256) {
      // a standing leaf keeps rising on its lengthening stalk and opens wider as it ages
      const int a0 = ag[i];
      ag[i] += ms;
      if (a0 < 120000 && (lu[i] >> 4) > 12 + (lr[i] >> 5)) {
        const int a1 = ag[i];
        lu[i] -= ((a1 * 13) >> 12) - ((a0 * 13) >> 12);
        lr[i] += ((a1 * 2) >> 12) - ((a0 * 2) >> 12);
      }
    }
  }
  for (int i = 0; i < NS; i++) {
    if (!pr[i]) continue;
    const int c = cap(i);
    if (md[i] == 0 && !wl[i] && V[i] > c) {
      const int a = th[i];
      if (a > 60) md[i] = 1;
      else if (a < -60) md[i] = -1;
      else if (wind > 300) md[i] = 1;
      else if (wind < -300) md[i] = -1;
      else md[i] = (rnd() & 1u) ? 1 : -1;
      tt[i] = 0;
    }
    if (md[i] != 0) {
      tt[i] += ms;
      if (V[i] < (c >> 2) || tt[i] > 2200) md[i] = 0;
    }
    const int ang = (int32_t)(tms * 41u + (uint32_t)ph[i]);
    const int flut = (((bm * (200 + (gust >> 4))) >> 12) * sn(ang)) >> 14;
    const int rest = ((wind * 900) >> 12) + flut;
    int target = md[i] ? rest + md[i] * TIP : rest;
    if (wl[i]) target = rest + wl[i] * ((wi[i] * 41) >> 6);
    const int ks = md[i] ? 46 : 24;
    const int kd = md[i] ? 9 : 5;
    for (int m = 0; m < ms; m++) {
      om[i] += (((target - th[i]) * ks) >> 10) - ((om[i] * kd) >> 10);
      th[i] += om[i] >> 8;
    }
  }
  place();
  const int wx = k1s;
  for (int i = 0; i < NS; i++) {
    if (!pr[i] || V[i] <= 0) continue;
    const int R = lr[i];
    const int reach = (pu[i] < 0 ? -pu[i] : pu[i]) + pl[i];
    const int rim = (R * 236) >> 8;
    int out = 0;
    if (reach > rim) {
      int per = ((V[i] >> 4) * (reach - rim)) / (R * 24);
      if (per < 1) per = 1;
      out = per * ms;
    }
    if (wx < 0) out += ((((V[i] >> 6) * ((wx * wx) >> 12)) >> 12) * ms) >> 8;
    if (out > V[i]) out = V[i];
    if (out <= 0) continue;
    V[i] -= out;
    pa[i] += out;
    const int side = pu[i] < 0 ? -1 : pu[i] > 0 ? 1 : (((tms >> 7) & 1u) ? 1 : -1);
    while (pa[i] >= PQ) {
      pa[i] -= PQ;
      // three quarters of a LED past the end of the low rim, so it falls clear of the leaf
      const int u = side * (R + 12);
      const int v = 0;
      const int sx = cxL[i] + ((u * CL[i] - v * SL[i]) >> 14);
      const int sy = cyL[i] + ((u * SL[i] + v * CL[i]) >> 14);
      const int jit = (int)(rnd() % 1200u) - 600;
      const int vy0 = 300 + (int)(rnd() % 600u);
      addDrop(sx * 4096, sy * 4096, side * 900 + jit + ((wind * 600) >> 12), vy0, 2);
    }
  }
  racc += rain * ms;
  while (racc >= 43115) {
    racc -= 43115;
    const int vxx = (wind * 4200) >> 12;
    const int x0 = ((int)(rnd() % 112u) - 24) * 65536;
    const int x = x0 + (int)(rnd() & 65535u);
    const int y = -3 * 65536 - (int)(rnd() & 0x3ffffu);
    const int vyy = VR + (int)(rnd() % 1400u);
    addDrop(x, y, vxx, vyy, 1);
  }
  for (int b = 0; b < nb;) {
    const int i = bl[b];
    bool gone = !pr[i];
    if (!gone) {
      const int du = (pu[i] << 4) - bu[b];
      const int sp = (wx < 0 ? 3 : 3 + ((wx * 5) >> 12)) * ms;
      int mv = du > 0 ? sp : -sp;
      if ((du < 0 ? -du : du) <= sp) mv = du;
      bu[b] += mv + ((SL[i] * ms) >> 12) + ((wind * ms) >> 11);
      const int tv = -(lh[i] >> 3);
      const int dvv = tv - bv[b];
      const int lim = ms >> 4;
      bv[b] += dvv > lim ? lim : dvv < -lim ? -lim : dvv;
      const int dd = pu[i] - (bu[b] >> 4);
      if ((dd < 0 ? -dd : dd) <= pl[i] + 8) {
        V[i] += RQ;
        gone = true;
      } else if (bu[b] > (lr[i] << 4) || bu[b] < -(lr[i] << 4)) {
        const int u = bu[b] >> 4;
        const int sx = cxL[i] + ((u * CL[i]) >> 14);
        const int sy = cyL[i] + ((u * SL[i]) >> 14);
        addDrop(sx * 4096, sy * 4096, u > 0 ? 500 : -500, 200, 2);
        gone = true;
      }
    }
    if (gone) {
      nb--;
      bl[b] = bl[nb];
      bu[b] = bu[nb];
      bv[b] = bv[nb];
    } else b++;
  }
  sortLeaves();
  const int bead = wx < -1600 ? 0 : 1300 + ((wx * 1100) >> 12);
  const int bounce = wx > 0 ? (wx * 1500) >> 12 : 0;
  for (int j = 0; j < nd;) {
    const int k = dk[j];
    if (k != 1) {
      vy[j] += GR * ms;
      vx[j] -= ((vx[j] - ((wind * 2000) >> 12)) * ms) >> 9;
    }
    dx[j] += vx[j] * ms;
    dy[j] += vy[j] * ms;
    const int X16 = dx[j] >> 12;
    const int Y16 = dy[j] >> 12;
    int hit = -1, hu = 0, hv = 0;
    if (vy[j] > 0)
      for (int q = 0; q < NS; q++) {
        const int i = ord[q];
        if (pr[i] < 200) continue;
        const int R = lr[i];
        const int ddx = X16 - cxL[i];
        const int ddy = Y16 - cyL[i];
        if (ddx > R || ddx < -R || ddy > R || ddy < -R) continue;
        const int u = (ddx * CL[i] + ddy * SL[i]) >> 14;
        const int v = (ddy * CL[i] - ddx * SL[i]) >> 14;
        const int hh = lh[i];
        if (u >= R || u <= -R || v >= hh || v <= -hh) continue;
        const int idx = (((v * kV[i]) >> 16) + 16) * 64 + ((u * kU[i]) >> 16) + 32;
        if (!LK[idx]) continue;
        hit = i;
        hu = u;
        hv = v;
        break;
      }
    bool gone = false;
    if (hit >= 0) {
      gone = true;
      if (k == 1) {
        const int r = (int)(rnd() & 4095u);
        if (r < bounce) {
          const int a = (int)(rnd() % 3000u) - 1500;
          const int b2 = -2600 - (int)(rnd() % 2000u);
          addDrop(dx[j], dy[j] - 2 * 65536, a, b2, 3);
        } else if (r < bounce + bead && nb < MB) {
          const int b = nb++;
          bl[b] = hit;
          bu[b] = hu << 4;
          bv[b] = hv;
        } else V[hit] += RQ;
      } else if (k == 2) {
        V[hit] += PQ;
        if ((rnd() & 3u) == 0) {
          const int a = (int)(rnd() % 4000u) - 2000;
          const int b2 = -1800 - (int)(rnd() % 1500u);
          addDrop(dx[j], dy[j] - 2 * 65536, a, b2, 3);
        }
      } else V[hit] += RQ >> 1;
    } else if (dy[j] >= POND * 65536) {
      gone = true;
      const int x = dx[j] >> 16;
      if (k == 1) {
        if ((rnd() & 3u) == 0) {
          const int y = POND + 1 + (int)(rnd() % 14u);
          addRing(x, y, 1);
        }
      } else if (k == 2) {
        // a pour into the water: a ring for three drops in eight and a splash for one
        const int r = (int)(rnd() & 7u);
        if (r < 3) {
          const int y = POND + 1 + (int)(rnd() % 6u);
          addRing(x, y, 3);
        }
        if (r == 0) {
          const int a = (int)(rnd() % 3000u) - 1500;
          const int b2 = -1500 - (int)(rnd() % 1500u);
          addDrop(dx[j], (POND - 1) * 65536, a, b2, 3);
        }
      }
    } else if (dx[j] < -26 * 65536 || dx[j] > 90 * 65536)
      gone = true;
    if (gone) {
      nd--;
      dx[j] = dx[nd];
      dy[j] = dy[nd];
      vx[j] = vx[nd];
      vy[j] = vy[nd];
      dk[j] = dk[nd];
    } else j++;
  }
  for (int r = 0; r < nr;) {
    ra[r] += ms;
    if (ra[r] >= 1300) {
      nr--;
      rx[r] = rx[nr];
      ry[r] = ry[nr];
      ra[r] = ra[nr];
      rk[r] = rk[nr];
    } else r++;
  }
}

static void prefill() {
  for (int i = 0; i < NS; i++) {
    pr[i] = i < nlv ? 256 : 0;
    V[i] = (cap(i) * (10 + (int)(rnd() % 55u))) / 100;
  }
  for (int k = 0; k < 180; k++) step(33);
  // the second leaf is about to go, over the rim that has a leaf under it
  V[1] = (cap(1) * 97) / 100;
  md[1] = 0;
  const int rl = (lt[1] - lr[1]) >> 4;
  const int rr = (lt[1] + lr[1]) >> 4;
  for (int j = 0; j < nlv; j++) {
    if (j == 1 || (lu[j] >> 4) <= (lu[1] >> 4) + 6) continue;
    const int jx = lt[j] >> 4;
    const int jr = lr[j] >> 4;
    const int side = (rl > jx - jr && rl < jx + jr) ? -1 : (rr > jx - jr && rr < jx + jr) ? 1 : 0;
    if (side) {
      th[1] = side * 200;
      V[1] = cap(1) + RQ;
      break;
    }
  }
  filled = true;
}

void setup() {
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  tables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = rnd() & 0xffffu;
  const int flip = (int)(rnd() & 1u);
  for (int i = 0; i < NS; i++) {
    const int jx = (int)(rnd() % 7u) - 3;
    const int jy = (int)(rnd() % 9u) - 4;
    const int x = flip ? 63 - TX[i] : TX[i];
    lr[i] = TR[i] * 16 + (int)(rnd() % 24u) - 12;
    lh[i] = (lr[i] * 80) >> 8;
    lt[i] = (x + jx) * 16 + 8;
    lu[i] = (TY[i] + jy) * 16 + 8;
    lx[i] = x + jx + (int)(rnd() % 5u) - 2;
    ph[i] = (int)(rnd() & 16383u);
    pr[i] = 0;
    th[i] = om[i] = V[i] = pa[i] = md[i] = tt[i] = 0;
    wl[i] = wi[i] = ns[i] = 0;
  }
  for (int i = 0; i < NS; i++) ag[i] = (int)(rnd() % 20000u);
  tov = 9000 + (int)(rnd() % 8000u);
  nd = nb = nr = 0;
  rain = rainT = 2400;
  rainMs = 8000;
  racc = 0;
  wind = gust = gustT = mx = 0;
  gustMs = 6000;
  tr = 0;
  first = true;
  filled = false;
  built = true;
}

static void advance(float dt) {
  if (!built || !FB) return;
  const float k1 = wax < -1.0f ? -1.0f : wax > 1.0f ? 1.0f : wax;
  const float k2 = leaves < 0.0f ? 0.0f : leaves > 4.0f ? 4.0f : leaves;
  const float k3 = brim < -1.0f ? -1.0f : brim > 1.0f ? 1.0f : brim;
  const float k4 = breeze < -1.0f ? -1.0f : breeze > 1.0f ? 1.0f : breeze;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  nlv = NLV[PFMath::ifloor(k2 + 0.5f)];
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  if (ms > 0) step(ms);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wax, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &leaves, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &brim, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &breeze, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static inline void addPx(int x, int y, int r, int g, int b) {
  if (x < 0 || x >= W || y < 0 || y >= POND) return;
  uint8_t* p = FB + (y * W + x) * 3;
  const int R = p[0] + r;
  const int G = p[1] + g;
  const int B = p[2] + b;
  p[0] = (uint8_t)(R > 255 ? 255 : R);
  p[1] = (uint8_t)(G > 255 ? 255 : G);
  p[2] = (uint8_t)(B > 255 ? 255 : B);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !FB) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const uint32_t t = tms;
  const int wx = k1s;
  const int mo = ((int32_t)(t * 3u)) >> 7;
  // the mist: the wind tears it into streaks and drives it
  const int sg4 = k4s + 4096;
  const int sbm = (sg4 * sg4) >> 14;
  const int fx = 23 - (sbm >> 8);
  const int m1 = mo + (mx >> 14);
  const int m2 = (mx >> 15) - (mo >> 1);
  for (int y = 0; y < POND; y++) {
    const int m = y > 70 ? (y - 70) * 3 : 0;
    const int mb = m > 70 ? 70 - ((m - 70) >> 1) : m;
    const int r0 = 16 + (y >> 3) + (mb >> 1);
    const int g0 = 22 + (y >> 3) + (mb >> 1) + (mb >> 3);
    const int b0 = 36 + (y >> 4) + (mb >> 1);
    uint8_t* p = FB + y * W * 3;
    const int amp = 5 + (mb >> 3) + ((sbm * 3) >> 10);
    for (int x = 0; x < W; x++) {
      const int nz = (SIN[(x * fx + y * 7 + m1) & 1023] + SIN[(x * 9 - y * 31 + m2) & 1023]) >> 12;
      const int a = (nz * amp) >> 3;
      const int r = r0 + a;
      const int g = g0 + a;
      const int b = b0 + a;
      p[0] = (uint8_t)(r < 0 ? 0 : r);
      p[1] = (uint8_t)(g < 0 ? 0 : g);
      p[2] = (uint8_t)(b < 0 ? 0 : b);
      p += 3;
    }
  }
  sortLeaves();
  // stalks, with the same wax as the leaves
  const int sr = wx > 0 ? (wx * 20) >> 12 : (wx * 10) >> 12;
  const int sg = wx > 0 ? (wx * 20) >> 12 : (wx * 16) >> 12;
  const int sb = wx > 0 ? (wx * 28) >> 12 : (wx * 10) >> 12;
  for (int q = 0; q < NS; q++) {
    const int i = ord[q];
    if (!pr[i]) continue;
    const int top = (cyL[i] >> 4) + 1;
    if (top >= POND) continue;
    const int x0 = lx[i] * 16 + 8;
    const int sl = ((cxL[i] - x0) * 65536) / (POND * 16 - cyL[i] + 1);
    const int haze = (POND - top) >> 1;
    for (int y = top < 0 ? 0 : top; y < POND; y++) {
      const int xs = (x0 + (((POND * 16 - y * 16 - 8) * sl) >> 16)) >> 4;
      for (int w = 0; w < 2; w++) {
        const int x = xs + w;
        if (x < 0 || x >= W) continue;
        uint8_t* p = FB + (y * W + x) * 3;
        p[0] = (uint8_t)(30 + w * 12 + (haze >> 2) + sr);
        p[1] = (uint8_t)(64 + w * 24 + (haze >> 3) + sg);
        p[2] = (uint8_t)(44 + w * 8 + (haze >> 2) + sb);
      }
    }
  }
  const int film = wx < 0 ? (-wx) >> 4 : 0;
  const int lip3 = (k3s * 90) >> 12;
  // the wax: a pale blue bloom when it is whole, a dark wet green when it is worn
  const int cra = wx > 0 ? 20 + ((wx * 24) >> 12) : 20 + ((wx * 12) >> 12);
  const int crc = wx > 0 ? 58 + ((wx * 32) >> 12) : 58 + ((wx * 28) >> 12);
  const int cga = wx > 0 ? 44 + ((wx * 32) >> 12) : 44 + ((wx * 20) >> 12);
  const int cgc = wx > 0 ? 122 + ((wx * 18) >> 12) : 122 + ((wx * 42) >> 12);
  const int cba = wx > 0 ? 40 + ((wx * 44) >> 12) : 40 + ((wx * 20) >> 12);
  const int cbc = wx > 0 ? 74 + ((wx * 50) >> 12) : 74 + ((wx * 34) >> 12);
  const int lip2 = (k3s * 40) >> 12;
  for (int q = 0; q < NS; q++) {
    const int i = ord[q];
    if (!pr[i]) continue;
    // a leaf comes up rolled and opens, and folds as it goes under
    const int sc = pr[i] >= 200 ? 256 : 70 + (pr[i] * 186) / 200;
    const int R = (lr[i] * sc) >> 8;
    const int hh = (lh[i] * sc) >> 8;
    const int cx = cxL[i];
    const int cy = cyL[i];
    const int C = CL[i];
    const int S = SL[i];
    const int ku = sc == 256 ? kU[i] : (1 << 21) / R;
    const int kv = sc == 256 ? kV[i] : (1 << 20) / hh;
    const int wf = (wi[i] * 65) >> 10;
    const int pll = pl[i];
    const int pvv = pv[i];
    const int puu = pu[i];
    const int kpa = (pll > 6 && pvv > 3) ? (1 << 28) / (pll * pll) : 0;
    const int kpb = kpa ? (1 << 28) / (pvv * pvv) : 0;
    const int top = (cy >> 4) - (R >> 4) - 1;
    const int bot = (cy >> 4) + (R >> 4) + 1;
    const int lft = (cx >> 4) - (R >> 4) - 1;
    const int rgt = (cx >> 4) + (R >> 4) + 1;
    const int hz = 96 - (((cy >> 4) * 3) >> 2);
    const int haze = hz < 0 ? 0 : hz;
    const int x0 = lft < 0 ? 0 : lft;
    for (int y = top < 0 ? 0 : top; y <= bot && y < POND; y++) {
      const int ddy = y * 16 + 8 - cy;
      uint8_t* p = FB + (y * W + x0) * 3;
      for (int x = x0; x <= rgt && x < W; x++, p += 3) {
        const int ddx = x * 16 + 8 - cx;
        const int u = (ddx * C + ddy * S) >> 14;
        const int v = (ddy * C - ddx * S) >> 14;
        if (u >= R || u <= -R || v >= hh || v <= -hh) continue;
        const int k = (((v * kv) >> 16) + 16) * 64 + ((u * ku) >> 16) + 32;
        const int kind = LK[k];
        if (!kind) continue;
        int s = LS[k];
        int r, g, b;
        if (kind == 4) {
          r = 150;
          g = 168;
          b = 96;
        } else {
          s -= (film * (kind == 3 ? 40 : 60)) >> 8;
          if (kind == 3) s += lip3;
          else if (kind == 2) s += lip2;
          r = cra + ((s * crc) >> 8);
          g = cga + ((s * cgc) >> 8);
          b = cba + ((s * cbc) >> 8);
          if (film && v < 0) {
            const int sh = (-v * film) / hh;
            r += sh >> 3;
            g += sh >> 3;
            b += sh >> 2;
          }
        }
        if (wf) {
          r += (wf * (60 + ((s * 110) >> 8) - r)) >> 8;
          g += (wf * (46 + ((s * 84) >> 8) - g)) >> 8;
          b += (wf * (12 + ((s * 20) >> 8) - b)) >> 8;
        }
        r += (haze * (40 - r)) >> 8;
        g += (haze * (52 - g)) >> 8;
        b += (haze * (66 - b)) >> 8;
        if (kpa) {
          const int du = u - puu;
          const int dv = v + (hh >> 3);
          if (du < pll && du > -pll && dv < pvv && dv > -pvv) {
            const int e = ((du * du * kpa) >> 16) + ((dv * dv * kpb) >> 16);
            if (e < 4096) {
              const int up = (-dv * 256) / pvv;
              int L = 172 + (up >> 2) - (e >> 6);
              if (e > 3000) L -= (e - 3000) >> 3;
              const int gx = du + (pll >> 2);
              const int gy = dv + ((pvv * 9) >> 4);
              if (gx * gx + gy * gy * 4 < 400) L += 70;
              const int bulge = wx > 0 ? (wx * 40) >> 12 : (wx * 50) >> 12;
              L += bulge;
              if (L < 40) L = 40;
              r = (L * 205) >> 8;
              g = (L * 222) >> 8;
              b = (L * 240) >> 8;
            }
          }
        }
        p[0] = (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r);
        p[1] = (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g);
        p[2] = (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b);
      }
    }
    for (int b = 0; b < nb; b++) {
      if (bl[b] != i) continue;
      const int u = bu[b];
      const int v = bv[b];
      const int bx = (cx + ((u * C - v * S) >> 14)) >> 4;
      const int by = (cy + ((u * S + v * C) >> 14)) >> 4;
      addPx(bx, by, 150, 160, 170);
      addPx(bx - 1, by, 24, 28, 32);
      addPx(bx + 1, by, 24, 28, 32);
      addPx(bx, by - 1, 30, 34, 40);
    }
  }
  for (int j = 0; j < nd; j++) {
    const int x = dx[j] >> 16;
    const int y = dy[j] >> 16;
    const int k = dk[j];
    if (k == 1) {
      // a streak three LEDs long, one to a row, slanted the way the drop falls
      const int q = (vx[j] * 256) / vy[j];
      const int x8 = dx[j] >> 8;
      addPx(x, y, 56, 64, 80);
      addPx((x8 - q) >> 8, y - 1, 36, 42, 54);
      addPx((x8 - 2 * q) >> 8, y - 2, 22, 26, 34);
    } else if (k == 2) {
      const int fx = (dx[j] >> 12) & 15;
      addPx(x, y, 150, 168, 186);
      addPx(fx < 8 ? x - 1 : x + 1, y, 70, 80, 92);
      const int ty = (dy[j] - vy[j] * 20) >> 16;
      if (ty != y) addPx((dx[j] - vx[j] * 20) >> 16, ty, 80, 92, 106);
    } else
      addPx(x, y, 90, 100, 112);
  }
  const int g4 = k4s + 4096;
  const int bm = (g4 * g4) >> 14;
  const int wob = (bm >> 8) + 1;
  for (int y = POND; y < H; y++) {
    const int sy = 2 * POND - 1 - y;
    const int dpth = y - POND;
    const int phs = (int32_t)(t * 5u + (uint32_t)(y * 1900));
    const int f = 120 - dpth * 3;
    uint8_t* p = FB + y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      int sx = x + ((SIN[((phs >> 4) + x * 37) & 1023] * wob) >> 15);
      sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
      const uint8_t* s = FB + (sy * W + sx) * 3;
      p[0] = (uint8_t)(6 + ((s[0] * f) >> 8));
      p[1] = (uint8_t)(14 + ((s[1] * f) >> 8));
      p[2] = (uint8_t)(22 + ((s[2] * f) >> 8));
    }
  }
  for (int r = 0; r < nr; r++) {
    const int a = ra[r];
    const bool big = rk[r] > 1;
    int rad = (a * (big ? 12 : 7)) / 1300 + 1;
    if (rad > 12) rad = 12;
    const int L = ((1300 - a) * (big ? 54 : 40)) / 1300;
    for (int k = 0; k < RN[rad]; k++) {
      const int x = rx[r] + ROX[rad * 72 + k];
      const int y = ry[r] + ROY[rad * 72 + k];
      if (x < 0 || x >= W || y < POND || y >= H) continue;
      uint8_t* p = FB + (y * W + x) * 3;
      const int R2 = p[0] + ((L * 3) >> 2);
      const int G2 = p[1] + L;
      const int B2 = p[2] + L + (L >> 2);
      p[0] = (uint8_t)(R2 > 255 ? 255 : R2);
      p[1] = (uint8_t)(G2 > 255 ? 255 : G2);
      p[2] = (uint8_t)(B2 > 255 ? 255 : B2);
    }
  }
  {
    uint8_t* p = FB + POND * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      p[0] = (uint8_t)(p[0] > 245 ? 255 : p[0] + 10);
      p[1] = (uint8_t)(p[1] > 241 ? 255 : p[1] + 14);
      p[2] = (uint8_t)(p[2] > 239 ? 255 : p[2] + 16);
    }
  }
  const uint8_t* p = FB;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}
}  // namespace LotusPour
