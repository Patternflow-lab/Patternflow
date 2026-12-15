// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sundew
// Author:  patternflow-lab
// Lineage: Drosera capensis and Charles Darwin's Insectivorous Plants (1875), from memory; original, pattern round 520; each leaf is a chain of 24 segments whose angles add up from the base, a catch sends a signal out along the leaf that bends each tentacle it reaches toward the gnat, and the segments above the catch fold toward it
// Twin:    incoming/pattern-study/patterns/sundew.js (the JavaScript is the source of truth)
//
// The device's copy of Sundew, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. A step walks fourteen leaves of 24 segments
// and 72 tentacles each, and the gnats test only the spine points of leaves
// that have nothing yet. A frame works out the sun on a grid of 17 x 33
// nodes, copies the background into three 16-bit buffers, adds each leaf as
// one line of points and each edge tentacle as two points and a bead, then
// reads the eye's curve from a table. A point of light away from the edges
// takes the fast path without bounds checks. The arctangent a bending
// tentacle needs comes from a table built from the sine table. The board
// estimate is 7.2 ms at the opening and 10.9 ms with fourteen leaves and
// fourteen gnats. No libm call runs after setup(); setup() takes 72 KB from
// PFMem (three light buffers and three bytes of background) and the statics
// come to about 28 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Sundew {
const char* NAME = "Sundew";
const char* const KNOB_LABELS[4] = {"Clasp", "Leaves", "Gnats", "Dew"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NL = 14;
constexpr int NS = 24;
constexpr int NS1 = NS + 1;
constexpr int PET = 7;
constexpr int TPS = 3;
constexpr int NT = NS * TPS;
constexpr int NG = 24;
constexpr int NF = 3;
constexpr int SHADE = 80;
constexpr int LGW = 17;
constexpr int LGH = 33;
constexpr int STEP = 20;
constexpr int UP = 12288;
constexpr int UF = 40000;
constexpr int DIG = 45000;
constexpr int REL = 75000;
static const int NTAB[6] = {2, 4, 7, 10, 14, 14};
static const int GTAB[6] = {1, 2, 3, 7, 14, 14};

// knobs, opening where the Lab opens them
float clasp = 0.0f;
float leaves = 2.0f;
float gnats = 0.0f;
float dew = 0.06f;

int16_t SIN[1024];
int16_t ATN[257];
int16_t TW[256];
uint8_t TM[1024];

uint16_t* R = nullptr;  // the light, 64 x 128 each, from PFMem
uint16_t* G = nullptr;
uint16_t* B = nullptr;
uint8_t* BG = nullptr;  // the garden behind, three bytes an LED, from PFMem

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int acc = 0, tm = 0;
int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
int wp1 = 0, wp2 = 0, wp3 = 0;
int gust = 0, gustT = 50000, gustA = 0;
int gspawn = 0;
// sunflecks, and the light they make on a grid with a node every 4 LEDs
int32_t fx[NF], fy[NF], fvx[NF], fvy[NF], fr[NF], fage[NF], flife[NF];
int32_t LG[LGW * LGH];
// leaves
uint8_t lon[NL];
int32_t lbx[NL], la0[NL], lcv[NL], lsl[NL], lhw[NL], lage[NL], llife[NL], ldie[NL];
int32_t lph[NL], ldep[NL], lfade[NL], lprey[NL], lps[NL], lpd[NL], lpt[NL], ord[NL];
int32_t lsw[NL], lsv[NL];
int32_t lw[NL * NS];
int32_t spx[NL * NS1], spy[NL * NS1];
int32_t sth[NL * NS];
// tentacles
int16_t tlen[NL * NT], toff[NL * NT];
int32_t tbend[NL * NT], tdew[NL * NT];  // 0 .. 256 in 1/256
uint8_t tph[NL * NT], trate[NL * NT];
// gnats
uint8_t gs[NG];
int32_t gx[NG], gy[NG], gvx[NG], gvy[NG], gtx[NG], gty[NG], gtt[NG];
int32_t gl[NG], gseg[NG], goff[NG], gt[NG], gjx[NG], gjy[NG], gwp[NG];

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static inline int rmod(int n) { return (int)(rnd() % (uint32_t)n); }

static inline int sinq(int a) { return SIN[(a >> 4) & 1023]; }
static inline int cosq(int a) { return SIN[((a >> 4) + 256) & 1023]; }

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    int q0 = 0;
    for (int k = 0; k <= 128; k++) {
      const int q = (SIN[k] * 256) / SIN[256 - k];
      for (int q1 = q0; q1 <= q && q1 <= 256; q1++) ATN[q1] = (int16_t)(k * 16);
      q0 = q + 1;
    }
    for (int q1 = q0; q1 <= 256; q1++) ATN[q1] = 2048;
  }
  for (int i = 0; i < 256; i++) {
    int v = SIN[(i * 4) & 1023];
    if (v < 0) v = 0;
    const int v2 = (v * v) >> 14;
    const int v4 = (v2 * v2) >> 14;
    TW[i] = (int16_t)(140 + ((v4 * 116) >> 14));
  }
  for (int i = 0; i < 1024; i++) {
    const int v = i < 160 ? i : 160 + ((i - 160) * 100) / (i - 160 + 160);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
}

static int atan2q(int dy, int dx) {
  const int ax = dx < 0 ? -dx : dx;
  const int ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = ATN[(ay * 256) / ax];
  else a = 4096 - ATN[(ax * 256) / ay];
  if (dx < 0) a = 8192 - a;
  if (dy < 0) a = (16384 - a) & 16383;
  return a;
}

// the dark garden behind the plant: out-of-focus light in a few soft discs
static void buildBack() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      const int top = y < 64 ? 64 - y : 0;
      BG[p] = (uint8_t)(6 + ((top * 10) >> 6));
      BG[p + 1] = (uint8_t)(9 + ((top * 6) >> 6));
      BG[p + 2] = (uint8_t)(6 + ((top * 2) >> 6));
    }
  for (int k = 0; k < 5; k++) {
    const int cx = 4 + rmod(56);
    const int cy = 6 + rmod(80);
    const int r = 5 + rmod(8);
    const bool warm = (rnd() & 3u) == 0u;
    const int lv = 10 + rmod(10);
    for (int y = cy - r; y <= cy + r; y++) {
      if (y < 0 || y >= H) continue;
      for (int x = cx - r; x <= cx + r; x++) {
        if (x < 0 || x >= W) continue;
        const int d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 > r * r) continue;
        const int f = 160 + (d2 * 96) / (r * r);
        const int v = (lv * f) >> 8;
        const int p = (y * W + x) * 3;
        if (warm) {
          BG[p] = (uint8_t)(BG[p] + v);
          BG[p + 1] = (uint8_t)(BG[p + 1] + ((v * 3) >> 2));
          BG[p + 2] = (uint8_t)(BG[p + 2] + (v >> 3));
        } else {
          BG[p] = (uint8_t)(BG[p] + (v >> 2));
          BG[p + 1] = (uint8_t)(BG[p + 1] + v);
          BG[p + 2] = (uint8_t)(BG[p + 2] + ((v * 3) >> 2));
        }
      }
    }
  }
}

// a patch of sun somewhere over the plant, drifting as the canopy moves
static void newFleck(int k) {
  fx[k] = (6 << 8) + rmod(52 << 8);
  fy[k] = (30 << 8) + rmod(84 << 8);
  fr[k] = (12 << 8) + rmod(10 << 8);
  const int v = 64 + rmod(256);
  fvx[k] = (rnd() & 1u) ? v : -v;
  fvy[k] = rmod(129) - 64;
  flife[k] = 10000 + rmod(16000);
  fage[k] = 0;
}

void setup() {
  if (!R) R = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!G) G = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!B) B = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!BG) BG = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  buildTables();
  tr = 0u;
  acc = 0;
  tm = 0;
  k1s = k2s = k3s = k4s = 0;
  wp1 = wp2 = wp3 = 0;
  gust = 0;
  gustT = 50000;
  gustA = 0;
  gspawn = 0;
  for (int i = 0; i < NL; i++) {
    lon[i] = 0;
    lbx[i] = la0[i] = lcv[i] = lsl[i] = lhw[i] = lage[i] = llife[i] = ldie[i] = 0;
    lph[i] = ldep[i] = lfade[i] = lps[i] = lpd[i] = lpt[i] = ord[i] = 0;
    lprey[i] = -1;
    lsw[i] = lsv[i] = 0;
  }
  for (int i = 0; i < NL * NS; i++) lw[i] = sth[i] = 0;
  for (int i = 0; i < NL * NS1; i++) spx[i] = spy[i] = 0;
  for (int i = 0; i < NL * NT; i++) {
    tlen[i] = toff[i] = tbend[i] = tdew[i] = 0;
    tph[i] = trate[i] = 0;
  }
  for (int g = 0; g < NG; g++) {
    gs[g] = 0;
    gx[g] = gy[g] = gvx[g] = gvy[g] = gtx[g] = gty[g] = gtt[g] = 0;
    gl[g] = gseg[g] = goff[g] = gt[g] = gjx[g] = gjy[g] = gwp[g] = 0;
  }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  if (BG) buildBack();
  for (int k = 0; k < NF; k++) {
    newFleck(k);
    fage[k] = rmod(flife[k]);
  }
  first = true;
  filled = false;
  built = true;
}

static int interp(const int* tab, int q, int segs) {
  int seg = q >> 12;
  if (seg > segs - 1) seg = segs - 1;
  if (seg < 0) seg = 0;
  const int f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

static void sortLeaves() {
  int n = 0;
  for (int i = 0; i < NL; i++)
    if (lon[i]) ord[n++] = i;
  for (int a = 1; a < n; a++) {
    const int v = ord[a];
    int b = a - 1;
    while (b >= 0 && ldep[ord[b]] > ldep[v]) {
      ord[b + 1] = ord[b];
      b--;
    }
    ord[b + 1] = v;
  }
  for (int a = n; a < NL; a++) ord[a] = -1;
}

// a new leaf at a free place along the pot, rolled up if it is growing
static void spawnLeaf(bool grown) {
  int i = -1;
  for (int k = 0; k < NL; k++)
    if (!lon[k]) {
      i = k;
      break;
    }
  if (i < 0) return;
  int bx = 0;
  int bd = -1;
  for (int t = 0; t < 3; t++) {
    const int x = (10 << 8) + rmod(44 << 8);
    int d = 1 << 30;
    for (int k = 0; k < NL; k++) {
      if (!lon[k]) continue;
      const int e = lbx[k] - x;
      const int e2 = e < 0 ? -e : e;
      if (e2 < d) d = e2;
    }
    if (d > bd) {
      bd = d;
      bx = x;
    }
  }
  lon[i] = 1;
  lbx[i] = bx;
  const int off = (bx - (32 << 8)) >> 8;
  const int lean = off * 26 + rmod(801) - 400;
  la0[i] = UP + lean;
  lcv[i] = (lean >> 6) + rmod(31) - 15;
  lsl[i] = 760 + rmod(480);
  lhw[i] = 200 + rmod(90);
  llife[i] = 240000 + rmod(300000);
  ldie[i] = 30000;
  lage[i] = grown ? UF + rmod(60000) : 0;
  lph[i] = (int)(rnd() & 1023u);
  ldep[i] = 140 + rmod(117);
  lfade[i] = grown ? 1500 : 0;
  lprey[i] = -1;
  lpt[i] = 0;
  lsw[i] = 0;
  lsv[i] = 0;
  for (int s = 0; s < NS; s++) lw[i * NS + s] = 0;
  for (int k = 0; k < NT; k++) {
    const int j = i * NT + k;
    const int s = k / TPS;
    const int tip = s > NS - 5 ? NS - s : 5;
    tlen[j] = (int16_t)(((k % TPS == 2 ? 260 + rmod(200) : 760 + rmod(460)) * (3 + tip)) >> 3);
    toff[j] = (int16_t)(rmod(1201) - 600);
    tbend[j] = 0;
    tdew[j] = grown ? 65536 : 0;
    tph[j] = (uint8_t)(rnd() & 255u);
    trate[j] = (uint8_t)(24 + rmod(60));
  }
  sortLeaves();
}

static void spine(int i) {
  int x = lbx[i];
  int y = (H << 8) + 512;
  const int ph = lph[i];
  const int i1 = ((wp1 >> 8) + ph) & 1023;
  const int i2 = ((wp2 >> 8) + ph * 3) & 1023;
  const int i3 = ((wp3 >> 8) + ph * 7) & 1023;
  const int w = SIN[i1] * 3 + SIN[i2] * 2 + SIN[i3] + gustA * 6;
  const int amp = 500 + (gustA >> 1);
  const int sway = (((w >> 6) * amp) >> 12) + lsw[i];
  int a = la0[i];
  const int age = lage[i];
  if (age > llife[i]) {
    const int lean = la0[i] - UP;
    int dp = ((age - llife[i]) * 256) / ldie[i];
    if (dp > 256) dp = 256;
    a += (lean * dp) >> 8;
  }
  spx[i * NS1] = x;
  spy[i * NS1] = y;
  const int sl = lsl[i];
  for (int s = 0; s < NS; s++) {
    a += lcv[i] + (lw[i * NS + s] >> 4) + (sway * (s + 1)) / (NS * 6);
    sth[i * NS + s] = a;
    x += (cosq(a) * sl) >> 14;
    y += (sinq(a) * sl) >> 14;
    spx[i * NS1 + s + 1] = x;
    spy[i * NS1 + s + 1] = y;
  }
}

static void catchGnat(int g, int i, int s, int side, int d) {
  gs[g] = 2;
  gl[g] = i;
  gseg[g] = s;
  goff[g] = d * side;
  gt[g] = 0;
  lprey[i] = g;
  lps[i] = s;
  lpd[i] = side;
  lpt[i] = 0;
}

// a gnat heads for a bead on some leaf, or for open air
static void retarget(int g) {
  gtt[g] = 1500 + rmod(3500);
  int n = 0;
  for (int i = 0; i < NL; i++)
    if (lon[i]) n++;
  if (n == 0 || (int)(rnd() & 7u) < 3) {
    gtx[g] = (4 << 8) + rmod(56 << 8);
    gty[g] = (8 << 8) + rmod(100 << 8);
    return;
  }
  int pick = rmod(n);
  int i = 0;
  for (; i < NL; i++)
    if (lon[i] && pick-- == 0) break;
  const int s = PET + 4 + rmod(NS - PET - 4);
  const int a = sth[i * NS + s] + ((rnd() & 1u) ? 4096 : -4096);
  const int r = lhw[i] + 900 + rmod(600);
  gtx[g] = spx[i * NS1 + s] + ((cosq(a) * r) >> 14);
  gty[g] = spy[i * NS1 + s] + ((sinq(a) * r) >> 14);
}

static void spawnGnat() {
  int g = -1;
  for (int k = 0; k < NG; k++)
    if (!gs[k]) {
      g = k;
      break;
    }
  if (g < 0) return;
  gs[g] = 1;
  const int e = rmod(3);
  if (e == 0) {
    gx[g] = -512;
    gy[g] = rmod(90 << 8) + (8 << 8);
  } else if (e == 1) {
    gx[g] = (W << 8) + 512;
    gy[g] = rmod(90 << 8) + (8 << 8);
  } else {
    gx[g] = rmod(W << 8);
    gy[g] = -512;
  }
  gvx[g] = 0;
  gvy[g] = 0;
  gwp[g] = (int)(rnd() & 255u);
  retarget(g);
}

static void step(int ms) {
  tm = (tm + ms) & 0xffffff;
  wp1 = (wp1 + 576) & 262143;
  wp2 = (wp2 + 383) & 262143;
  wp3 = (wp3 + 1133) & 262143;
  gustT -= ms;
  if (gustT <= 0) {
    gustT = 40000 + rmod(60000);
    gust = 2000 + rmod(2000);
  }
  if (gust > 0) {
    gustA += ((gust - gustA) * ms) / 900;
    gust -= (ms * 3) >> 1;
    if (gust < 0) gust = 0;
  } else gustA -= (gustA * ms) / 2500;
  for (int k = 0; k < NF; k++) {
    fage[k] += ms;
    if (fage[k] >= flife[k]) newFleck(k);
    fx[k] += (fvx[k] * ms) / 1000;
    fy[k] += (fvy[k] * ms) / 1000;
  }

  // the leaves
  const int nk = interp(NTAB, k2s, 5);
  int alive = 0;
  for (int i = 0; i < NL; i++) {
    if (!lon[i]) continue;
    const int was = lage[i];
    lage[i] += ms;
    if (lfade[i] > 0) lfade[i] -= ms;
    if (was <= llife[i] && lage[i] > llife[i]) {
      if (lprey[i] < 0) spawnLeaf(false);
      else llife[i] += 20000;
    }
    if (lage[i] > llife[i] + ldie[i]) {
      lon[i] = 0;
      if (lprey[i] >= 0) gs[lprey[i]] = 0;
      lprey[i] = -1;
      sortLeaves();
      continue;
    }
    if (lage[i] <= llife[i]) alive++;
  }
  if (alive > nk) {
    int o = -1;
    int oa = -1;
    for (int i = 0; i < NL; i++)
      if (lon[i] && lage[i] <= llife[i] && lage[i] > oa) {
        oa = lage[i];
        o = i;
      }
    if (o >= 0) {
      llife[o] = lage[o];
      ldie[o] = 4000;
    }
  } else if (alive < nk) spawnLeaf(true);

  const int k1 = k1s + 4096;
  const int clsp = k1 < 4096 ? (k1 * 8192) >> 12 : 8192 + (((k1 - 4096) * 12288) >> 12);
  const int reach = 3 + ((k1 * 5) >> 13);
  const int crook = (((k1 * k1) >> 13) * 700) >> 13;
  const int k4 = k4s + 4096;
  for (int i = 0; i < NL; i++) {
    if (!lon[i]) continue;
    const int age = lage[i];
    const int g = lprey[i];
    if (g >= 0) lpt[i] += ms;
    const int pt = lpt[i];
    if (g >= 0 && pt > REL) {
      lprey[i] = -1;
      gs[g] = 0;
    }
    const bool caught = lprey[i] >= 0;
    const int ps = lps[i];
    int uf = (age * 256) / UF;
    if (uf > 256) uf = 256;
    const int coil = 256 - uf;
    const int inner = la0[i] > UP ? -1 : 1;
    const bool holding = caught && pt > 4000 && pt < DIG;
    const int tau = holding ? 9000 : 16000;
    const int n = NS - ps + 2 < 8 ? NS - ps + 2 : 8;
    const int per = holding ? clsp / n : 0;
    for (int s = 0; s < NS; s++) {
      int tgt = 0;
      if (coil > 0 && s > NS / 3) tgt += (inner * coil * 1500 * (s - 8)) / (256 * 16);
      if (s >= NS - 6) tgt += inner * crook;
      if (holding && s >= ps - 2 && s < ps - 2 + n) {
        const int p = per > 2600 ? 2600 : per;
        tgt += p * lpd[i];
      }
      const int j = i * NS + s;
      lw[j] += ((tgt * 16 - lw[j]) * ms) / (coil > 0 ? 1200 : tau);
    }
    const bool dying = age > llife[i];
    for (int k = 0; k < NT; k++) {
      const int j = i * NT + k;
      const int s = k / TPS;
      int tb = 0;
      if (caught && pt < DIG) {
        const int ds = s > ps ? s - ps : ps - s;
        if (ds <= reach && pt > 400 + ds * 600) tb = 256;
      }
      tbend[j] += (((tb << 8) - tbend[j]) * ms) / (tb > 0 ? 1800 : 7000);
      int dt = dying || uf < 200 ? 0 : 256;
      if (tbend[j] > 128 << 8) dt = 70;
      const int r = dt << 8 > tdew[j] ? 30000 : 4000;
      tdew[j] += (((dt << 8) - tdew[j]) * ms) / r;
    }
  }
  // each leaf flutters on its own: a spring of about four seconds, kicked at random
  for (int i = 0; i < NL; i++) {
    if (!lon[i]) continue;
    lsv[i] += rmod(461) - 230 - (lsw[i] * ms) / 405 - (lsv[i] * ms) / 1430;
    lsw[i] += (lsv[i] * ms) / 1000;
  }
  for (int i = 0; i < NL; i++)
    if (lon[i]) spine(i);

  // the gnats
  const int ng = interp(GTAB, (k3s + 4096) * 2, 4);
  int flying = 0;
  for (int g = 0; g < NG; g++)
    if (gs[g] == 1) flying++;
  gspawn -= ms;
  if (flying < ng && gspawn <= 0) {
    spawnGnat();
    gspawn = 600 + rmod(1400);
  }
  const int q4 = (k4 * k4) >> 12;
  const int q8 = (q4 * q4) >> 14;
  const int stick = 3 + ((q8 * q8) >> 20) * 3;
  for (int g = 0; g < NG; g++) {
    const int s0 = gs[g];
    if (s0 == 2) {
      gt[g] += ms;
      const int t = gt[g];
      if (t < 10000) {
        const int a = ((10000 - t) * 300) / 10000;
        gjx[g] = rmod(2 * a + 1) - a;
        gjy[g] = rmod(2 * a + 1) - a;
      } else {
        gjx[g] = 0;
        gjy[g] = 0;
      }
      continue;
    }
    if (s0 != 1 && s0 != 3) continue;
    if (s0 == 1 && flying > ng) {
      gs[g] = 3;
      flying--;
      gtx[g] = gx[g] < (32 << 8) ? -2048 : (W + 8) << 8;
      gty[g] = gy[g] - (20 << 8);
      gtt[g] = 1 << 30;
    }
    gtt[g] -= ms;
    int dx = gtx[g] - gx[g];
    int dy = gty[g] - gy[g];
    if (gs[g] == 1 && (gtt[g] <= 0 || (dx < 400 && dx > -400 && dy < 400 && dy > -400))) {
      retarget(g);
      dx = gtx[g] - gx[g];
      dy = gty[g] - gy[g];
    }
    const int ad = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) + 1;
    const int dvx = (dx * 2560) / ad;
    const int dvy = (dy * 2560) / ad;
    gvx[g] += ((dvx - gvx[g]) * ms) / 500 + rmod(1201) - 600;
    gvy[g] += ((dvy - gvy[g]) * ms) / 500 + rmod(1201) - 600;
    gx[g] += (gvx[g] * ms) / 1000;
    gy[g] += (gvy[g] * ms) / 1000;
    if (gs[g] == 3) {
      if (gx[g] < -1536 || gx[g] > (W + 6) << 8 || gy[g] < -1536) gs[g] = 0;
      continue;
    }
    const int x = gx[g];
    const int y = gy[g];
    for (int i = 0; i < NL; i++) {
      if (!lon[i] || lprey[i] >= 0 || lage[i] < UF || lage[i] > llife[i]) continue;
      const int lim = lhw[i] + 1100;
      int best = -1;
      int bd = lim * lim;
      for (int s = PET + 1; s <= NS; s++) {
        const int ex = x - spx[i * NS1 + s];
        const int ey = y - spy[i * NS1 + s];
        if (ex > lim || ex < -lim || ey > lim || ey < -lim) continue;
        const int d2 = ex * ex + ey * ey;
        if (d2 < bd) {
          bd = d2;
          best = s;
        }
      }
      if (best < 0) continue;
      if ((int)(rnd() & 65535u) >= stick) continue;
      const int s = best > NS - 1 ? NS - 1 : best;
      const int a = sth[i * NS + s];
      const int ex = x - spx[i * NS1 + s + 1];
      const int ey = y - spy[i * NS1 + s + 1];
      const int cr = ((cosq(a) * ey) >> 14) - ((sinq(a) * ex) >> 14);
      int d = cr < 0 ? -cr : cr;
      if (d < lhw[i]) d = lhw[i];
      catchGnat(g, i, s, cr < 0 ? -1 : 1, d);
      break;
    }
  }
}

// the plant as it stood when the panel came on: two minutes of it
static void prefill() {
  for (int k = 0; k < 6000; k++) step(STEP);
  filled = true;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = clasp < -1.0f ? -1.0f : clasp > 1.0f ? 1.0f : clasp;
  const float k2 = leaves < 0.0f ? 0.0f : leaves > 4.0f ? 4.0f : leaves;
  const float k3 = gnats < -1.0f ? -1.0f : gnats > 1.0f ? 1.0f : gnats;
  const float k4 = dew < -1.0f ? -1.0f : dew > 1.0f ? 1.0f : dew;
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
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step(STEP);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &clasp, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &leaves, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gnats, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dew, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static inline void add(int x, int y, int a, int r, int g, int b) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const int p = y * W + x;
  int v = R[p] + ((r * a) >> 8);
  R[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = G[p] + ((g * a) >> 8);
  G[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = B[p] + ((b * a) >> 8);
  B[p] = (uint16_t)(v > 65535 ? 65535 : v);
}

// a point of light at x, y (1/256 LED) shared among its four LEDs
static inline void put(int p, int a, int r, int g, int b) {
  if (a <= 0) return;
  int v = R[p] + ((r * a) >> 8);
  R[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = G[p] + ((g * a) >> 8);
  G[p] = (uint16_t)(v > 65535 ? 65535 : v);
  v = B[p] + ((b * a) >> 8);
  B[p] = (uint16_t)(v > 65535 ? 65535 : v);
}

static void splat(int x, int y, int a, int r, int g, int b) {
  const int xi = x >> 8;
  const int yi = y >> 8;
  const int fx = x & 255;
  const int fy = y & 255;
  if (a > 0 && (unsigned)xi < (unsigned)(W - 1) && (unsigned)yi < (unsigned)(H - 1)) {
    const int p = yi * W + xi;
    put(p, ((256 - fx) * (256 - fy) * a) >> 16, r, g, b);
    put(p + 1, (fx * (256 - fy) * a) >> 16, r, g, b);
    put(p + W, ((256 - fx) * fy * a) >> 16, r, g, b);
    put(p + W + 1, (fx * fy * a) >> 16, r, g, b);
    return;
  }
  add(xi, yi, ((256 - fx) * (256 - fy) * a) >> 16, r, g, b);
  add(xi + 1, yi, (fx * (256 - fy) * a) >> 16, r, g, b);
  add(xi, yi + 1, ((256 - fx) * fy * a) >> 16, r, g, b);
  add(xi + 1, yi + 1, (fx * fy * a) >> 16, r, g, b);
}

// the light on the plant at every grid node: the shade and the flecks over it
static void buildLight() {
  for (int gy = 0; gy < LGH; gy++)
    for (int gx2 = 0; gx2 < LGW; gx2++) {
      int l = SHADE;
      for (int k = 0; k < NF; k++) {
        const int dx = ((gx2 << 10) - fx[k]) >> 4;
        const int dy = ((gy << 10) - fy[k]) >> 4;
        const int r = fr[k] >> 4;
        const int d2 = dx * dx + dy * dy;
        const int r2 = r * r;
        if (d2 >= r2) continue;
        const int u = 256 - (d2 * 256) / r2;
        const int a = fage[k];
        const int b = flife[k] - a;
        int e = a < b ? a : b;
        if (e > 3000) e = 3000;
        l += (((200 * e) / 3000) * ((u * u) >> 8)) >> 8;
      }
      LG[gy * LGW + gx2] = l > 300 ? 300 : l;
    }
}

// the light at x, y (1/256 LED), between the four nodes round it
static int lightAt(int x, int y) {
  int cx = x >> 10;
  int ux = (x & 1023) >> 2;
  if (x < 0) {
    cx = 0;
    ux = 0;
  } else if (cx >= LGW - 1) {
    cx = LGW - 2;
    ux = 255;
  }
  int cy = y >> 10;
  int uy = (y & 1023) >> 2;
  if (y < 0) {
    cy = 0;
    uy = 0;
  } else if (cy >= LGH - 1) {
    cy = LGH - 2;
    uy = 255;
  }
  const int p = cy * LGW + cx;
  const int a = LG[p] + (((LG[p + 1] - LG[p]) * ux) >> 8);
  const int b = LG[p + LGW] + (((LG[p + LGW + 1] - LG[p + LGW]) * ux) >> 8);
  return a + (((b - a) * uy) >> 8);
}

static void drawLeaf(int i) {
  const int age = lage[i];
  int f = ldep[i];
  if (lfade[i] > 0) f = (f * (1500 - lfade[i])) / 1500;
  int old = 0;
  if (age > llife[i]) {
    old = ((age - llife[i]) * 256) / ldie[i];
    if (old > 256) old = 256;
    f = (f * (256 - ((old * 3) >> 2))) >> 8;
  }
  const int hw = lhw[i];
  const int g = lprey[i];
  int px0 = 0;
  int py0 = 0;
  if (g >= 0) {
    px0 = gx[g];
    py0 = gy[g];
  }
  // the blade and stalk: a line of light down the middle
  for (int s = 0; s < NS; s++) {
    const int x0 = spx[i * NS1 + s];
    const int y0 = spy[i * NS1 + s];
    const int x1 = spx[i * NS1 + s + 1];
    const int y1 = spy[i * NS1 + s + 1];
    int cr, cg, cb;
    const int ll = (lightAt((x0 + x1) >> 1, (y0 + y1) >> 1) + 256) >> 1;
    int a0 = (f * 510 * ll) >> 16;
    if (s > NS - 4) a0 = (a0 * (NS - s + 1)) >> 2;
    if (s < PET) {
      cr = 36;
      cg = 90;
      cb = 26;
      a0 = (a0 * 5) >> 3;
    } else {
      const int u = ((s - PET) * 256) / (NS - PET);
      cr = 130 + ((u * 80) >> 8);
      cg = 46 - ((u * 26) >> 8);
      cb = 28;
    }
    cr = (cr * (256 - (old >> 1)) + 90 * (old >> 1)) >> 8;
    cg = (cg * (256 - (old >> 1)) + 40 * (old >> 1)) >> 8;
    for (int t = 0; t < 3; t++)
      splat(x0 + (((x1 - x0) * t * 85) >> 8), y0 + (((y1 - y0) * t * 85) >> 8), a0, cr, cg, cb);
  }
  const int dew0 = 96 + ((k4s + 4096) * 160) / 8192;
  for (int s = PET; s < NS; s++) {
    const int a = sth[i * NS + s];
    const int x0 = spx[i * NS1 + s];
    const int y0 = spy[i * NS1 + s];
    const int x1 = spx[i * NS1 + s + 1];
    const int y1 = spy[i * NS1 + s + 1];
    const int nx = -sinq(a);
    const int ny = cosq(a);
    const int lean = 900 + ((s - PET) * 700) / (NS - PET);
    for (int k = 0; k < TPS; k++) {
      const int j = i * NT + s * TPS + k;
      const bool face = k == 2;
      const int side = k == 1 ? 1 : -1;
      const int fr = k == 0 ? 80 : k == 1 ? 176 : 128;
      const int e = face ? 0 : hw * side;
      const int bx = x0 + (((x1 - x0) * fr) >> 8) + ((nx * e) >> 14);
      const int by = y0 + (((y1 - y0) * fr) >> 8) + ((ny * e) >> 14);
      int ang = face ? a + toff[j] : a + side * (4096 - lean) + toff[j];
      int len = tlen[j];
      const int tb = tbend[j] >> 8;
      if (tb > 0 && g >= 0) {
        const int ex = px0 - bx;
        const int ey = py0 - by;
        const int ta = atan2q(ey, ex);
        const int d = ((ta - ang + 8192) & 16383) - 8192;
        ang += (d * tb) >> 8;
        const int ad = (ex < 0 ? -ex : ex) + (ey < 0 ? -ey : ey);
        int dist = ad - ((ad >> 3) * 3);
        if (dist > (len * 3) >> 1) dist = (len * 3) >> 1;
        len += ((dist - len) * tb) >> 8;
      }
      const int tx = bx + ((cosq(ang) * len) >> 14);
      const int ty = by + ((sinq(ang) * len) >> 14);
      const int lt = lightAt(tx, ty);
      const int sa = (f * 120 * ((lt + 256) >> 1)) >> 16;
      if (!face) {
        splat((bx * 5 + tx * 3) >> 3, (by * 5 + ty * 3) >> 3, sa, 205, 15, 35);
        splat((bx + tx * 3) >> 2, (by + ty * 3) >> 2, sa, 220, 22, 44);
      }
      const int dw = (tdew[j] * dew0) >> 16;
      if (dw < 8) continue;
      const int tw = TW[(tph[j] + ((tm * trate[j]) >> 10)) & 255];
      const int I = ((((dw * tw) >> 8) * ((f * lt) >> 8)) * 3) >> 7;
      splat(tx, ty, I, 255, 215, 225);
      // a fat bead spills over the LEDs round it
      const int h = (I * (dw - 120)) >> 11;
      if (h > 4) {
        const int xi = (tx + 128) >> 8;
        const int yi = (ty + 128) >> 8;
        if (dw > 160) add(xi, yi - 1, ((dw - 160) * I) >> 9, 255, 200, 215);
        add(xi - 1, yi, h, 220, 40, 70);
        add(xi + 1, yi, h, 220, 40, 70);
        add(xi, yi - 1, h, 220, 40, 70);
        add(xi, yi + 1, h, 220, 40, 70);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !R || !G || !B || !BG) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  for (int p = 0; p < W * H; p++) {
    R[p] = BG[p * 3];
    G[p] = BG[p * 3 + 1];
    B[p] = BG[p * 3 + 2];
  }
  buildLight();
  // caught gnats ride their leaves, drawn in from where they stuck
  for (int g = 0; g < NG; g++) {
    if (gs[g] != 2) continue;
    const int i = gl[g];
    const int s = gseg[g];
    const int a = sth[i * NS + s];
    int off = goff[g];
    const int t = gt[g];
    if (t < 15000) {
      const int tgt = off < 0 ? -lhw[i] : lhw[i];
      off += ((tgt - off) * t) / 15000;
    } else off = off < 0 ? -lhw[i] : lhw[i];
    gx[g] = spx[i * NS1 + s + 1] + ((-sinq(a) * off) >> 14) + gjx[g];
    gy[g] = spy[i * NS1 + s + 1] + ((cosq(a) * off) >> 14) + gjy[g];
  }
  for (int o = 0; o < NL; o++) {
    const int i = ord[o];
    if (i < 0) break;
    drawLeaf(i);
  }
  // gnats in the air: a dim body and wings that catch the light
  for (int g = 0; g < NG; g++) {
    const int s0 = gs[g];
    if (s0 != 1 && s0 != 3) continue;
    const int x = gx[g];
    const int y = gy[g];
    splat(x, y, 200, 90, 90, 100);
    const int wf = TW[(gwp[g] + ((tm * 5) >> 4)) & 255];
    const int wa = ((wf - 140) * lightAt(x, y)) >> 7;
    splat(x - 128, y - 256, wa, 200, 210, 230);
    splat(x + 256, y - 192, wa >> 1, 200, 210, 230);
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      int r = R[p];
      int g = G[p];
      int b = B[p];
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      PFCanvas::setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
  // caught gnats are dark against the beads that hold them
  for (int g = 0; g < NG; g++) {
    if (gs[g] != 2) continue;
    const int x = (gx[g] + 128) >> 8;
    const int y = (gy[g] + 128) >> 8;
    if (x < 0 || y < 0 || x >= W - 1 || y >= H) continue;
    const bool husk = lpt[gl[g]] > DIG;
    const int v = husk ? 40 : 14;
    PFCanvas::setPixel(x, y, (uint8_t)v, (uint8_t)(v - 4), (uint8_t)(v - 6));
    if (!husk) PFCanvas::setPixel(x + 1, y, (uint8_t)(v + 10), (uint8_t)(v + 6), (uint8_t)(v + 4));
  }
  PFCanvas::present();
}
}  // namespace Sundew
