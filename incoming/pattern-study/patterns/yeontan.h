// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Yeontan
// Author:  patternflow-lab
// Lineage: the Korean yeontan, the holed anthracite briquette of the home stoves, from the nine-hole gugongtan to the 22-hole block, stacked so the holes line up and changed from below when the bottom one is spent, from memory; original, pattern round 522; the stove is drawn cut through its middle, each block's holes are placed in rings and cut by that plane, and each column of a block carries its own burning front that climbs fastest where a hole gives it air
// Twin:    incoming/pattern-study/patterns/yeontan.js (the JavaScript is the source of truth)
//
// The device's copy of Yeontan, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. A step moves the burning front of each of the
// 44 columns of three blocks, ages the cells the front has passed and works
// out how far the flame in each flue reaches. Where the holes cross the cut
// is worked out with an integer square root only when a block is made or
// Flues or Align turn. How much of each seam's holes meet is a sum over the
// rings with one multiply per ring, once a step for each seam. A frame
// builds the 256-step burning colour for the draw, then writes each cell of
// each block once, mixing in its flue and the flame up it from a smooth
// flicker table, warms the liner from the edge of the blocks through a slow
// per-row memory, adds the blue flame over the top and the sparks, and reads
// the eye's curve from a table. No libm call runs after setup(); setup()
// takes 64 KB from PFMem (three light buffers and the cells of five blocks).

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Yeontan {
const char* NAME = "Yeontan";
const char* const KNOB_LABELS[4] = {"Vent", "Flues", "Align", "Clay"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP = 20;
constexpr int BW = 44;
constexpr int BH = 36;
constexpr int NC = BW * BH;
constexpr int NB = 5;
constexpr int BX = 10;
constexpr int GRATE = 120;
constexpr int RB = 22 << 8;
constexpr int Q = 4096;
constexpr int LAG = 6144;
constexpr int BURN = 16384;
constexpr int ASHV = 24576;
constexpr int CMAX = 32767;
constexpr int NP = 40;
constexpr int PREFILL = 9000;
constexpr int SEAMQ = 2048;  // how far a column has burnt before the seam lights the next one
constexpr int CHG = 140;    // how far up the top block the fire is, of 256, when the bottom one is changed
constexpr int LWT = 40000;  // ms the liner takes to warm to the fire beside it, or cool
constexpr int DRW0 = 46;  // how well a stack draws, of 256, with no hole open into the next
constexpr int DRWS = 292;  // and how much more a straight one draws

// knobs, opening where the Lab opens them
float vent = 0.0f;
float flues = 2.0f;
float align = 0.0f;
float clay = 0.06f;

int16_t SIN[1024];
uint8_t NZ[256];
uint8_t TEX[256];
uint8_t TM[1024];
int16_t HN[5], HA[5], HS[5];
static const int LDR[5] = {180, 236, 256, 268, 280};  // how well each layout draws, of 256: as the wall the holes give the fire
int16_t HR[160], HT[160];
int16_t RN[15], RR[15];  // each layout's rings: holes and radius
static const int ANCH[5][4] = {
    {0, 1150, 360, 105}, {6, 937, 163, 35}, {32, 395, 93, 14}, {80, 163, 46, 7}, {127, 93, 21, 5}};

uint16_t* R = nullptr;  // the light, 64 x 128 each, from PFMem
uint16_t* G = nullptr;
uint16_t* B = nullptr;
int16_t* CV = nullptr;  // the cells of five blocks, from PFMem

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int acc = 0;
int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
int phiB = 0, wp1 = 0, wp2 = 0, wp3 = 0, fp1 = 0, fp2 = 0;
int lms = 0;
bool lwi = false;
int32_t lw[H];
int gustT = 0, gustP = -1, gustL = 0, gustA = 0, flare = 0, vfNow = 256, drw = 256 << 8;
int swaps = 0, since = 0, delayMs = 0, tend = -1, nst = 0, ent = -1, lev = -1;
int ord[NB], bon[NB], by[NB], bvy[NB], bmis[NB], bq[NB], bacc[NB], cacc[NB];
int bseed[NB], bcare[NB], bfl[NB], bash[NB], bgl[NB], btl[NB], blay[NB], bphi[NB], bmax[NB];
int32_t hf[NB * BW], ft[NB * BW], fb[NB * BW], cout[NB * BW], gt[NB * BW], gout[NB * BW];
int16_t hr[NB * BW], cov[NB * BW], ox[NB * BW], jit[NB * BW], ash[NB * BW];
int16_t hg[NB * BW]; // how hot the coal of a column glows: by its distance along the cut from an open flue
int32_t px[NP], py[NP], pvx[NP], pvy[NP], page[NP], plife[NP];
uint8_t pk[NP];
int16_t LR[256], LG[256], LB[256];
int32_t hrow[H];

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static inline int rmod(int n) { return (int)(rnd() % (uint32_t)n); }

static inline int sinq(int a) { return SIN[(a >> 4) & 1023]; }
static inline int cosq(int a) { return SIN[((a >> 4) + 256) & 1023]; }

static int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    uint32_t s = 2463534242u;
    int raw[256];
    for (int i = 0; i < 256; i++) {
      s ^= s << 13;
      s ^= s >> 17;
      s ^= s << 5;
      raw[i] = (int)(s & 255u);
    }
    for (int k = 0; k < 3; k++) {
      int t[256];
      for (int i = 0; i < 256; i++) t[i] = (raw[(i + 255) & 255] + 2 * raw[i] + raw[(i + 1) & 255]) >> 2;
      for (int i = 0; i < 256; i++) raw[i] = t[i];
    }
    int lo = 255, hi = 0;
    for (int i = 0; i < 256; i++) {
      if (raw[i] < lo) lo = raw[i];
      if (raw[i] > hi) hi = raw[i];
    }
    for (int i = 0; i < 256; i++) NZ[i] = (uint8_t)(((raw[i] - lo) * 255) / (hi - lo));
  }
  for (int i = 0; i < 256; i++) TEX[i] = (uint8_t)((((uint32_t)i * 2654435761u) >> 24) & 15u);
  for (int i = 0; i < 1024; i++) {
    const int v = i < 140 ? i : 140 + ((i - 140) * 130) / (i - 140 + 200);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  // the five ways Flues holes a block: hole radius, then rings of holes, radius, turn
  static const int RINGS[5][3][3] = {
      {{1, 0, 0}, {8, 3072, 0}, {0, 0, 0}},
      {{1, 0, 0}, {6, 2100, 0}, {12, 3940, 683}},
      {{1, 0, 0}, {7, 2150, 0}, {14, 4100, 585}},
      {{1, 0, 0}, {8, 2150, 0}, {16, 4150, 512}},
      {{1, 0, 0}, {10, 1900, 0}, {20, 4000, 410}}};
  static const int RAD[5] = {870, 540, 500, 460, 372};
  int n = 0;
  for (int l = 0; l < 5; l++) {
    HA[l] = (int16_t)RAD[l];
    HS[l] = (int16_t)n;
    for (int k = 0; k < 3; k++) {
      const int c = RINGS[l][k][0];
      RN[l * 3 + k] = (int16_t)c;
      RR[l * 3 + k] = (int16_t)RINGS[l][k][1];
      for (int j = 0; j < c; j++) {
        HR[n] = (int16_t)RINGS[l][k][1];
        HT[n] = (int16_t)((((j * 16384) / c) + RINGS[l][k][2]) & 16383);
        n++;
      }
    }
    HN[l] = (int16_t)(n - HS[l]);
  }
}

// how much of a block's holes open into those of a block turned dphi from it, 0..256:
// each ring's holes are off their neighbours by an arc, and two holes of radius a
// a distance d apart are taken to share (1 - d/2a)^2 of their opening, near the lens they make
static int seam(int lay, int dphi) {
  const int a = HA[lay];
  int sum = 0;
  for (int k = 0; k < 3; k++) {
    const int n = RN[lay * 3 + k];
    if (n == 0) continue;
    if (n == 1) {
      sum += 256;
      continue;
    }
    const int sp = 16384 / n;
    int d = ((dphi % sp) + sp) % sp;
    if (d > (sp >> 1)) d = sp - d;
    const int dist = (((RR[lay * 3 + k] * d) >> 8) * 804) >> 13;
    int o = 256 - (dist * 128) / a;
    if (o < 0) o = 0;
    sum += n * ((o * o) >> 8);
  }
  return sum / HN[lay];
}

// where the holes of block b fall in the cut, and how much air each column gets
static void holes(int b, int lay, int phi) {
  blay[b] = lay;
  bphi[b] = phi;
  const int a = HA[lay];
  const int h0 = HS[lay];
  const int hn = HN[lay];
  const int o = b * BW;
  int oxd[BW];
  for (int x = 0; x < BW; x++) {
    cov[o + x] = 0;
    oxd[x] = 9999;
  }
  for (int i = h0; i < h0 + hn; i++) {
    const int rel = (HT[i] - phi) & 16383;
    const int d = (HR[i] * sinq(rel)) >> 14;
    const int u = ((HR[i] * cosq(rel)) >> 14) + RB;
    const int ad = d < 0 ? -d : d;
    if (ad < a) {
      const int hc = isqrt(a * a - d * d);
      const int lo = u - hc;
      const int hi = u + hc;
      int x0 = lo >> 8;
      int x1 = hi >> 8;
      if (x0 < 0) x0 = 0;
      if (x1 > BW - 1) x1 = BW - 1;
      for (int x = x0; x <= x1; x++) {
        const int c0 = x << 8;
        const int s0 = lo > c0 ? lo : c0;
        const int s1 = hi < c0 + 256 ? hi : c0 + 256;
        if (s1 > s0) cov[o + x] = (int16_t)(cov[o + x] + (s1 - s0));
      }
    }
    for (int x = 0; x < BW; x++) {
      const int dx = (x << 8) + 128 - u;
      const int dist = isqrt(dx * dx + d * d) - a;
      const int dd = dist < 0 ? 0 : dist;
      if (dd < oxd[x]) oxd[x] = dd;
    }
  }
  for (int x = 0; x < BW; x++) {
    if (cov[o + x] > 256) cov[o + x] = 256;
    int v = 256 - ((oxd[x] * 40) >> 8);
    if (v < 40) v = 40;
    ox[o + x] = (int16_t)v;
  }
  // the coal glows hottest along the flues the cut opens and dulls away from them
  int dl = 8;
  for (int x = 0; x < BW; x++) {
    dl = cov[o + x] >= 128 ? 0 : dl < 8 ? dl + 1 : 8;
    hg[o + x] = (int16_t)dl;
  }
  dl = 8;
  for (int x = BW - 1; x >= 0; x--) {
    dl = cov[o + x] >= 128 ? 0 : dl < 8 ? dl + 1 : 8;
    const int dm = dl < hg[o + x] ? dl : hg[o + x];
    const int g = 290 - dm * 32;
    hg[o + x] = (int16_t)(g < 130 ? 130 : g);
  }
}

static void newBlock(int b, int y, int state) {
  bon[b] = state;
  by[b] = y;
  bvy[b] = 0;
  bmis[b] = rmod(8193) - 4096;
  bq[b] = 190 + rmod(141);
  bacc[b] = 0;
  cacc[b] = 0;
  bseed[b] = rmod(256);
  bcare[b] = rmod(256);
  bfl[b] = 128 + rmod(257);  // how much this block's coal flames, of 256
  bash[b] = rmod(141) - 70;  // and how pink, or grey, its ash comes out
  bgl[b] = 154 + rmod(205);  // and how hot it glows
  btl[b] = rmod(321) - 160;  // and which side of it burns ahead
  blay[b] = -1;
  bphi[b] = 0;
  bmax[b] = BH << 8;
  for (int i = 0; i < NC; i++) CV[b * NC + i] = 0;
  for (int x = 0; x < BW; x++) {
    const int i = b * BW + x;
    hf[i] = 0;
    hr[i] = 0;
    jit[i] = (int16_t)(190 + rmod(131));
    ash[i] = 0;
    fb[i] = 0;
    ft[i] = 0;
    cout[i] = 0;
    gt[i] = 0;
    gout[i] = 0;
  }
}

void setup() {
  if (!R) R = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!G) G = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!B) B = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!CV) CV = (int16_t*)PFMem::alloc((size_t)NB * NC * 2);
  buildTables();
  tr = 0u;
  acc = 0;
  k1s = k2s = k3s = k4s = 0;
  fp1 = fp2 = 0;
  lms = 0;
  lwi = false;
  for (int y = 0; y < H; y++) lw[y] = 0;
  gustP = -1;
  gustL = gustA = flare = 0;
  drw = 256 << 8;
  vfNow = 256;
  swaps = since = delayMs = 0;
  tend = -1;
  ent = lev = -1;
  for (int b = 0; b < NB; b++) {
    bon[b] = by[b] = bvy[b] = bmis[b] = bq[b] = bacc[b] = cacc[b] = 0;
    bseed[b] = bcare[b] = bfl[b] = bash[b] = bgl[b] = btl[b] = blay[b] = bphi[b] = bmax[b] = 0;
    ord[b] = 0;
  }
  for (int i = 0; i < NB * BW; i++) {
    hf[i] = ft[i] = fb[i] = cout[i] = gt[i] = gout[i] = 0;
    hr[i] = cov[i] = ox[i] = jit[i] = ash[i] = hg[i] = 0;
  }
  for (int i = 0; i < NB * NC; i++) CV[i] = 0;
  for (int k = 0; k < NP; k++) {
    px[k] = py[k] = pvx[k] = pvy[k] = page[k] = plife[k] = 0;
    pk[k] = 0;
  }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  phiB = rmod(16384);
  wp1 = rmod(16384 << 10);
  wp2 = rmod(16384 << 10);
  wp3 = rmod(16384 << 10);
  gustT = 6000 + rmod(12000);
  for (int k = 0; k < 3; k++) {
    newBlock(k, (GRATE - k * BH) << 8, 1);
    ord[k] = k;
  }
  nst = 3;
  for (int x = 0; x < BW; x++) hf[x] = 1;
  built = true;
  first = true;
  filled = false;
}

static void spawn(int kind, int x, int y, int vx, int vy, int life) {
  for (int k = 0; k < NP; k++) {
    if (plife[k] > 0) continue;
    pk[k] = (uint8_t)kind;
    px[k] = x;
    py[k] = y;
    pvx[k] = vx;
    pvy[k] = vy;
    page[k] = 0;
    plife[k] = life;
    return;
  }
}

static void step(int ms) {
  // the air the stove draws: the vent, a slow wander, gusts, and a stir after a fall
  const int k1 = k1s;
  const int vb = k1 < 0 ? 256 + ((k1 * 216) >> 12) : 256 + ((k1 * 384) >> 12);
  wp1 = (wp1 + ms * 336) % (16384 << 10);  // 50 s
  wp2 = (wp2 + ms * 207) % (16384 << 10);  // 81 s
  wp3 = (wp3 + ms * 126) % (16384 << 10);  // 133 s
  const int wander = (sinq(wp1 >> 10) * 40 + sinq(wp2 >> 10) * 30 + sinq(wp3 >> 10) * 38) >> 14;
  int g = 0;
  if (gustP < 0) {
    gustT -= ms;
    if (gustT <= 0) {
      gustP = 0;
      gustL = 1500 + rmod(4000);
      gustA = 50 + rmod(110);
    }
  } else {
    gustP += ms;
    if (gustP < 500) g = (gustA * gustP) / 500;
    else if (gustP < 500 + gustL) g = (gustA * (500 + gustL - gustP)) / gustL;
    else {
      gustP = -1;
      gustT = 9000 + rmod(20000);
    }
  }
  if (flare > 0) {
    int dfl = (flare * ms) / 900;
    if (dfl == 0) dfl = 1;
    flare -= dfl;
  }
  int lay = (k2s + 2048) >> 12;
  if (lay < 0) lay = 0;
  if (lay > 4) lay = 4;
  const int vf = (((((vb * (256 + wander + g + flare)) >> 8) * (drw >> 8)) >> 8) * LDR[lay]) >> 8;
  vfNow = vf;
  const int k3 = k3s;
  const int k4 = k4s;
  const int u = 4096 - k3;  // 0 .. 8192, 8192 at Align -1
  const int u2 = (u * u) >> 13;
  const int spr = (((u2 * u2) >> 13) * u) >> 13;  // a careful hand: a sixty-fourth of a turn either way at the opening, none at 1
  const int pc = k3 < 0 ? 64 - ((k3 * 192) >> 12) : 64 - ((k3 * 64) >> 12);  // and how often, of 256, a block goes on carelessly
  const int cr = k4 < 0 ? 256 - ((k4 * 84) >> 12) : 256 - ((k4 * 76) >> 12);
  const int sl = k4 < 0 ? 45 - ((k4 * 60) >> 12) : 45 - ((k4 * 45) >> 12);
  const int fl = ((vf * 9 * Q) >> 8) > 26 * Q ? 26 * Q : (vf * 9 * Q) >> 8;
  const int gl = ((vf * 48 * Q) >> 8) > 96 * Q ? 96 * Q : (vf * 48 * Q) >> 8;
  fp1 = (fp1 + ms * 47) & ((256 << 8) - 1);
  fp2 = (fp2 + ms * 29) & ((256 << 8) - 1);

  // where the holes are: each block set on the one under it, off by its own miss
  {
    int pp = phiB;
    for (int o = 0; o <= nst; o++) {
      const int b = o < nst ? ord[o] : ent;
      if (b < 0) break;
      const int mis = bcare[b] < pc ? (bmis[b] * 8192) >> 12 : (bmis[b] * spr) >> 12;
      const int phi = o == 0 ? pp : (pp + mis) & 16383;
      pp = phi;
      int dphi = phi - bphi[b];
      if (dphi < 0) dphi = -dphi;
      if (blay[b] != lay || dphi >= 4) holes(b, lay, phi);
    }
  }

  // how well the stack draws: how much of each block's holes open into the holes of the one above
  {
    int ovs = 0;
    int nse = 0;
    for (int o = 1; o < nst; o++) {
      ovs += seam(lay, bphi[ord[o]] - bphi[ord[o - 1]]);
      nse++;
    }
    const int ov = nse > 0 ? ovs / nse : 256;
    const int dtg = (DRW0 + ((ov * DRWS) >> 8)) << 8;
    drw += ((dtg - drw) * ms) / 2000;
  }

  // the blocks fall onto what is under them
  int rest = GRATE << 8;
  int vbl = 0;
  for (int o = 0; o < nst; o++) {
    const int b = ord[o];
    if (by[b] < rest) {
      if (vbl > 0 && rest - by[b] < 64 + (vbl * ms) / STEP) {
        // carried down on the block under it
        by[b] = rest;
        bvy[b] = vbl;
      } else if (rest - by[b] < 64 && bvy[b] == 0) by[b] = rest;
      else {
        bvy[b] += (12 * ms) / STEP;
        by[b] += (bvy[b] * ms) / STEP;
        if (by[b] >= rest) {
          by[b] = rest;
          if (bvy[b] > 150) {
            flare = 90;
            for (int k = 0; k < 6; k++) {
              const int sx = (BX + rmod(BW)) << 8;
              const int sy = ((rest >> 8) - BH + rmod(3)) << 8;
              const int svx = rmod(129) - 64;
              const int svy = -rmod(90);
              const int sli = 900 + rmod(900);
              spawn(1, sx, sy, svx, svy, sli);
            }
          }
          bvy[b] = 0;
        }
      }
    } else {
      by[b] = rest;
      bvy[b] = 0;
    }
    vbl = bvy[b];
    rest = by[b] - bmax[b];
  }
  if (ent >= 0) {
    const int b = ent;
    by[b] += (90 * ms) / STEP;
    if (by[b] >= rest) {
      by[b] = rest;
      bon[b] = 1;
      ord[nst] = b;
      nst++;
      ent = -1;
      for (int k = 0; k < 3; k++) {
        const int sx = (BX + rmod(BW)) << 8;
        const int sy = ((rest >> 8) - 1) << 8;
        const int svx = rmod(97) - 48;
        const int svy = -rmod(60);
        const int sli = 700 + rmod(700);
        spawn(1, sx, sy, svx, svy, sli);
      }
    }
  }
  if (lev >= 0) {
    const int b = lev;
    bvy[b] += (12 * ms) / STEP;
    by[b] += (bvy[b] * ms) / STEP;
    if ((by[b] >> 8) - BH > H + 2) {
      bon[b] = 0;
      lev = -1;
    }
  }

  // the fire, block by block from the bottom
  const int bft = (vf * cr) >> 8;
  for (int o = 0; o < nst; o++) {
    const int b = ord[o];
    const int ob = b * BW;
    const bool landed = bvy[b] == 0;
    const int below = o > 0 ? ord[o - 1] : -1;
    const bool touch = below >= 0 && landed && bvy[below] == 0;
    if (touch) {
      const int lb = below * BW;
      for (int x = 0; x < BW; x++) {
        if (hf[ob + x] > 0) continue;
        if (hf[lb + x] >= (BH - 1) * Q || cout[lb + x] >= 2 * Q) hf[ob + x] = 1;
        // the hot gas runs along the seam and lights the face beside where the block has caught
        else if ((x > 0 && hf[ob + x - 1] >= SEAMQ) || (x < BW - 1 && hf[ob + x + 1] >= SEAMQ)) hf[ob + x] = 1;
      }
    }
    const int sp0 = (64 * ((vf * bq[b]) >> 8)) >> 8;
    for (int x = 0; x < BW; x++) {
      const int i = ob + x;
      int h = hf[i];
      if (h <= 0 || h >= BH * Q) continue;
      int s = (sp0 * (48 + ((ox[i] * 208) >> 8))) >> 8;
      s = (s * jit[i]) >> 8;
      s = (s * (256 + (btl[b] * (2 * x - 43)) / 43)) >> 8;
      // flame come up the flue from the block below heats the wall ahead of the front
      const int fx = ft[i] - h - ((((fl * cov[i]) >> 8) * bfl[b]) >> 8);
      if (fx > 0) s += fx >> 11;
      h += (s * ms) / STEP;
      hf[i] = h > BH * Q ? BH * Q : h;
    }
    for (int x = 1; x < BW; x++) {
      const int v = hf[ob + x - 1] - LAG;
      if (v > hf[ob + x]) hf[ob + x] = v;
    }
    for (int x = BW - 2; x >= 0; x--) {
      const int v = hf[ob + x + 1] - LAG;
      if (v > hf[ob + x]) hf[ob + x] = v;
    }
    // one column's pace wanders
    {
      const int i = ob + rmod(BW);
      int j = jit[i] + rmod(41) - 20;
      if (j < 170) j = 170;
      if (j > 340) j = 340;
      jit[i] = (int16_t)j;
    }
    // the cells burn and cool
    bacc[b] += ((((1884 * bft) >> 8) * bq[b] >> 8) * ms) / STEP;
    const int ib = bacc[b] >> 8;
    bacc[b] &= 255;
    cacc[b] += ((((2575 * (128 + (vf >> 1))) >> 8)) * ms) / STEP;
    const int ic = cacc[b] >> 8;
    cacc[b] &= 255;
    int as = 0;
    for (int x = 0; x < BW; x++) {
      const int i = ob + x;
      int r = hr[i];
      while (r < BH && hf[i] > r * Q) {
        const int c = b * NC + r * BW + x;
        if (CV[c] == 0) CV[c] = 1;
        r++;
      }
      hr[i] = (int16_t)r;
      for (int y = ash[i]; y < r; y++) {
        const int c = b * NC + y * BW + x;
        int v = CV[c];
        v += v < BURN ? ib : ic;
        CV[c] = (int16_t)(v > CMAX ? CMAX : v);
      }
      int a = ash[i];
      while (a < r && CV[b * NC + a * BW + x] >= ASHV) a++;
      ash[i] = (int16_t)a;
      as += a;
    }
    // the ash gives under the weight above it, the whole block together
    bmax[b] = (BH << 8) - (as * sl) / BW;
    // the flames up the flues, and the hot gas on past them
    for (int x = 0; x < BW; x++) {
      const int i = ob + x;
      const int cin = touch ? cout[below * BW + x] : 0;
      const int gin = touch ? gout[below * BW + x] : 0;
      fb[i] = 0;
      ft[i] = 0;
      cout[i] = 0;
      gt[i] = 0;
      gout[i] = 0;
      if (cov[i] < 24) continue;
      const int h = hf[i];
      if (h <= 0 && cin <= 0 && gin <= 0) continue;
      const int lf = (((fl * cov[i]) >> 8) * bfl[b]) >> 8;
      const int lg = (((gl * cov[i]) >> 8) * bfl[b]) >> 8;
      int top = 0;
      int gtop = 0;
      if (h > 0) {
        if (h < BH * Q) {
          top = h + lf;
          gtop = h + lg;
        } else {
          const int tc = CV[b * NC + (BH - 1) * BW + x];
          const int f = tc > 0 && tc < BURN ? (BURN - tc) >> 6 : 0;
          top = BH * Q + ((lf * f) >> 8);
          gtop = BH * Q + ((lg * f) >> 8);
        }
      }
      if (cin > top) top = cin;
      if (gin > gtop) gtop = gin;
      if (top > gtop) gtop = top;
      fb[i] = h > 0 ? (h < BH * Q ? h : BH * Q) : 0;
      ft[i] = top;
      cout[i] = top > BH * Q ? top - BH * Q : 0;
      gt[i] = gtop;
      gout[i] = gtop > BH * Q ? gtop - BH * Q : 0;
    }
  }

  // once the top block has caught well the bottom one is spent: someone comes, pulls it
  // out, and a new one is lowered on top
  if (delayMs > 0) delayMs -= ms;
  since += ms;
  if (lev < 0 && ent < 0 && nst >= 3) {
    const int b0 = ord[0];
    const int tb = ord[nst - 1] * BW;
    int hs = 0;
    for (int x = 0; x < BW; x++) hs += hf[tb + x];
    const bool done = hs >= ((BW * BH * Q) >> 8) * CHG;
    if (done && tend < 0) tend = 1500 + rmod(7000);
    else if (done) tend -= ms;
    if (done && tend <= 0) {
      tend = -1;
      lev = b0;
      bon[b0] = 2;
      bvy[b0] = 0;
      for (int o = 1; o < nst; o++) ord[o - 1] = ord[o];
      nst--;
      // the blocks left are lifted out and set back on the grate, each turned anew on the one under it
      phiB = rmod(16384);
      for (int o = 0; o < nst; o++) {
        const int k = ord[o];
        bmis[k] = rmod(8193) - 4096;
        bcare[k] = rmod(256);
      }
      delayMs = 900 + rmod(5000);
      swaps++;
      since = 0;
      for (int k = 0; k < 5; k++) {
        const int sx = (BX + rmod(BW)) << 8;
        const int sy = (GRATE - 2) << 8;
        const int svx = rmod(161) - 80;
        const int svy = -rmod(120);
        const int sli = 1000 + rmod(800);
        spawn(1, sx, sy, svx, svy, sli);
      }
    }
  }
  if (ent < 0 && nst < 3 && delayMs <= 0) {
    int b = -1;
    for (int k = 0; k < NB; k++)
      if (bon[k] == 0) {
        b = k;
        break;
      }
    if (b >= 0) {
      newBlock(b, rest - (44 << 8), 3);
      ent = b;
      const int mis = bcare[b] < pc ? (bmis[b] * 8192) >> 12 : (bmis[b] * spr) >> 12;
      const int phi = (bphi[ord[nst - 1]] + mis) & 16383;
      holes(b, lay, phi);
    }
  }

  // sparks off the blue flame over the top, and the ash in the air
  if (nst > 0) {
    const int t = ord[nst - 1];
    const int x = rmod(BW);
    const int c = cout[t * BW + x];
    if (c > Q && (int)(rnd() & 1023u) < (vf >> 2)) {
      const int sx = (BX + x) << 8;
      const int sy = (((by[t] - bmax[t]) >> 8) - rmod((c >> 12) + 1)) << 8;
      const int svx = rmod(65) - 32;
      const int svy = -(50 + rmod(110));
      const int sli = 500 + rmod(800);
      spawn(0, sx, sy, svx, svy, sli);
    }
  }
  for (int k = 0; k < NP; k++) {
    if (plife[k] <= 0) continue;
    page[k] += ms;
    if (page[k] >= plife[k]) {
      plife[k] = 0;
      continue;
    }
    if (pk[k] == 0) {
      pvx[k] += rmod(17) - 8;
      pvy[k] -= 1;
    } else {
      pvx[k] -= pvx[k] >> 4;
      pvy[k] += 2;
      if (pvy[k] > 40) pvy[k] = 40;
    }
    px[k] += (pvx[k] * ms) / STEP;
    py[k] += (pvy[k] * ms) / STEP;
  }
}

// the stove as it stood when the panel came on: a while after the last change of block
static void prefill() {
  for (int k = 0; k < PREFILL; k++) {
    step(STEP);
    if (swaps > 0 && since >= 12000 && nst == 3 && ent < 0 && lev < 0) break;
  }
  filled = true;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = vent < -1.0f ? -1.0f : vent > 1.0f ? 1.0f : vent;
  const float k2 = flues < 0.0f ? 0.0f : flues > 4.0f ? 4.0f : flues;
  const float k3 = align < -1.0f ? -1.0f : align > 1.0f ? 1.0f : align;
  const float k4 = clay < -1.0f ? -1.0f : clay > 1.0f ? 1.0f : clay;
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
  lms += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step(STEP);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &vent, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flues, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &align, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &clay, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// the burning's colours for this frame: brighter and yellower as the stove draws harder
static int buildLut() {
  const int vf = vfNow;
  const int k4 = k4s;
  int vb = 80 + ((vf * 140) >> 8);
  if (vb > 420) vb = 420;
  vb = (vb * (256 - ((k4 * 36) >> 12))) >> 8;
  // ash: rose-grey with clay, paler grey without
  const int t = (4096 - k4) >> 5;
  const int ar = 84 + ((17 * t) >> 8);
  const int ag = 62 + ((36 * t) >> 8);
  const int ab = 56 + ((36 * t) >> 8);
  for (int i = 0; i < 128; i++) {
    int k = 0;
    while (k < 3 && ANCH[k + 1][0] < i) k++;
    const int* a0 = ANCH[k];
    const int* a1 = ANCH[k + 1];
    const int f = ((i - a0[0]) << 8) / (a1[0] - a0[0]);
    const int r = a0[1] + (((a1[1] - a0[1]) * f) >> 8);
    const int g = a0[2] + (((a1[2] - a0[2]) * f) >> 8);
    const int b = a0[3] + (((a1[3] - a0[3]) * f) >> 8);
    LR[i] = (int16_t)((r * vb) >> 8);
    LG[i] = (int16_t)((g * vb) >> 8);
    LB[i] = (int16_t)((b * vb) >> 8);
  }
  for (int i = 128; i < 256; i++) {
    const int q = i - 128;
    const int e = ((127 - q) * (127 - q)) >> 6;
    const int s = q > 90 ? 256 : (q * 256) / 90;
    LR[i] = (int16_t)(((((93 * e) >> 8) * vb) >> 8) + ((ar * s) >> 8));
    LG[i] = (int16_t)(((((21 * e) >> 8) * vb) >> 8) + ((ag * s) >> 8));
    LB[i] = (int16_t)(((((5 * e) >> 8) * vb) >> 8) + ((ab * s) >> 8));
  }
  return vb;
}

static inline void addp(int x, int y, int a, int r, int g, int b) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const int p = y * W + x;
  int v = R[p] + ((r * a) >> 8);
  R[p] = (uint16_t)(v > 1023 ? 1023 : v);
  v = G[p] + ((g * a) >> 8);
  G[p] = (uint16_t)(v > 1023 ? 1023 : v);
  v = B[p] + ((b * a) >> 8);
  B[p] = (uint16_t)(v > 1023 ? 1023 : v);
}

static void splat(int x, int y, int a, int r, int g, int b) {
  const int xi = x >> 8;
  const int yi = y >> 8;
  const int fx = x & 255;
  const int fy = y & 255;
  addp(xi, yi, ((256 - fx) * (256 - fy) * a) >> 16, r, g, b);
  addp(xi + 1, yi, (fx * (256 - fy) * a) >> 16, r, g, b);
  addp(xi, yi + 1, ((256 - fx) * fy * a) >> 16, r, g, b);
  addp(xi + 1, yi + 1, (fx * fy * a) >> 16, r, g, b);
}

static void drawBlock(int b, int vb) {
  const int ob = b * BW;
  const int yb = (by[b] + 128) >> 8;  // the row under the block
  const int hb = yb - ((by[b] - bmax[b] + 128) >> 8);
  if (hb <= 0) return;
  const int rsc = (BH << 16) / hb;
  const int seed = bseed[b];
  const int bt = bash[b];
  const int gw = bgl[b];
  const int f1 = fp1 >> 8;
  const int f2 = fp2 >> 8;
  for (int x = 0; x < BW; x++) {
    const int i = ob + x;
    const int sx = BX + x;
    const int cv = cov[i];
    const int hfx = hf[i];
    const int fbx = fb[i];
    const int ftx = ft[i];
    const int fspan = ftx - fbx;
    const int gtx = gt[i];
    const int gspan = gtx - ftx;
    const bool edge = x == 0 || x == BW - 1;
    const int gwx = (gw * hg[i]) >> 8;
    for (int d = 0; d < hb; d++) {
      const int y = yb - 1 - d;
      if (y < 0) break;
      if (y >= H) continue;
      int sr = (d * rsc) >> 16;
      if (sr > BH - 1) sr = BH - 1;
      const int v = CV[b * NC + sr * BW + x];
      const int tx = TEX[(x * 37 + sr * 11 + seed) & 255];
      int r, g, bl;
      if (v == 0) {
        r = 26 + (tx >> 1);
        g = 26 + (tx >> 1);
        bl = 31 + (tx >> 1);
        if (hfx > 0) {
          const int dist = sr * Q - hfx;
          if (dist < 3 * Q) {
            const int pre = (((3 * Q - dist) >> 6) * vb) >> 8;
            r += (pre * 3) >> 2;
            g += pre >> 4;
          }
        }
      } else {
        const int li = v >> 7;
        r = LR[li];
        g = LG[li];
        bl = LB[li];
        if (v < BURN) {
          r = (r * gwx) >> 8;
          g = (g * gwx) >> 8;
          bl = (bl * gwx) >> 8;
        }
        if (v >= BURN) {
          const int k = 248 + (tx >> 1);
          r = (r * ((k * (256 + bt)) >> 8)) >> 8;
          g = (g * ((k * (256 - (bt >> 1))) >> 8)) >> 8;
          bl = (bl * ((k * (256 - (bt >> 1))) >> 8)) >> 8;
        }
      }
      if (cv > 0) {
        // into the flue: its far wall, hotter than the cut face, and the flame in it
        int hr2, hg, hb2;
        if (v > 0 && v < BURN) {
          const int lj = v >> 9;
          hr2 = (LR[lj] * 9) >> 3;
          hg = (LG[lj] * 9) >> 3;
          hb2 = LB[lj];
        } else {
          hr2 = (r * 5) >> 3;
          hg = (g * 5) >> 3;
          hb2 = (bl * 5) >> 3;
        }
        const int yq = sr * Q + 2048;
        if (fspan >= 16 && yq >= fbx && yq < ftx) {
          const int t = (((yq - fbx) >> 4) * 256) / (fspan >> 4);
          const int n1 = NZ[(sr * 9 + x * 37 - f1 * 3) & 255];
          const int n2 = NZ[(sr * 5 + x * 71 - f2 * 2) & 255];
          int a = ((256 - t) * (90 + (((n1 + n2) * 166) >> 9))) >> 8;
          a = (a * vb) >> 8;
          hr2 += (900 * a) >> 8;
          hg += ((520 - ((t * 300) >> 8)) * a) >> 8;
          hb2 += ((150 - ((t * 140) >> 8)) * a) >> 8;
        } else if (gspan >= 16 && yq >= ftx && yq < gtx) {
          // the hot gas on up the flue warms its wall a dull red
          const int t = (((yq - ftx) >> 4) * 256) / (gspan >> 4);
          const int n3 = NZ[(sr * 3 + x * 53 - f1) & 255];
          int a = ((256 - t) * (40 + ((n3 * 90) >> 8))) >> 8;
          a = (a * vb) >> 8;
          hr2 += (420 * a) >> 8;
          hg += (70 * a) >> 8;
          hb2 += (12 * a) >> 8;
        }
        r = (r * (256 - cv) + hr2 * cv) >> 8;
        g = (g * (256 - cv) + hg * cv) >> 8;
        bl = (bl * (256 - cv) + hb2 * cv) >> 8;
      }
      if (d == hb - 1) {
        // the rounded top edge of a block: the seam on it shows dark
        r >>= 1;
        g >>= 1;
        bl >>= 1;
      } else if (edge || d == 0) {
        r = (r * 3) >> 2;
        g = (g * 3) >> 2;
        bl = (bl * 3) >> 2;
      }
      const int p = y * W + sx;
      R[p] = (uint16_t)(r > 1023 ? 1023 : r);
      G[p] = (uint16_t)(g > 1023 ? 1023 : g);
      B[p] = (uint16_t)(bl > 1023 ? 1023 : bl);
      if (edge) {
        const int hv = v > 0 && v < BURN ? LR[v >> 7] : 0;
        if (hv > hrow[y]) hrow[y] = hv;
      }
    }
  }
}

// blue flame out of the holes of a block with nothing on it
static void drawOpen(int b, int vb) {
  const int ob = b * BW;
  const int top = (by[b] - bmax[b] + 128) >> 8;
  const int f1 = fp1 >> 8;
  for (int x = 0; x < BW; x++) {
    const int c = cout[ob + x];
    if (c <= 0) continue;
    int h = c >> 12;
    if (h > 16) h = 16;
    const int sx = BX + x;
    const int cc = c > 16 * Q ? 16 * Q : c;
    for (int dy = 0; dy <= h; dy++) {
      const int y = top - 1 - dy;
      if (y < 0) break;
      const int t = (dy << 20) / cc;
      if (t >= 256) break;
      const int n = NZ[(dy * 13 + x * 29 - f1 * 4) & 255];
      int a = ((256 - t) * (110 + ((n * 146) >> 8))) >> 8;
      a = (a * vb) >> 8;
      addp(sx, y, a, 70 + ((t * 120) >> 8), 110 - ((t * 60) >> 8), 330 - ((t * 120) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !R || !G || !B || !CV) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const int vb = buildLut();
  for (int p = 0; p < W * H; p++) {
    R[p] = 0;
    G[p] = 0;
    B[p] = 0;
  }
  for (int y = 0; y < H; y++) hrow[y] = 0;
  // the grate and the ash pan under it
  for (int x = BX - 1; x <= BX + BW; x++) {
    const bool bar = x % 3 != 0;
    int p = GRATE * W + x;
    R[p] = bar ? 26 : 4;
    G[p] = bar ? 24 : 3;
    B[p] = bar ? 26 : 3;
    for (int y = GRATE + 1; y < H; y++) {
      p = y * W + x;
      const int ah = (y - GRATE) * 4;
      R[p] = (uint16_t)(6 + ah);
      G[p] = (uint16_t)(4 + ((ah * 3) >> 2));
      B[p] = (uint16_t)(4 + ((ah * 3) >> 2));
    }
  }
  for (int b = 0; b < NB; b++)
    if (bon[b] != 0) drawBlock(b, vb);
  // the liner, warm where the fire stands next to it
  for (int k = 0; k < 3; k++) {
    int a = hrow[0];
    for (int y = 1; y < H - 1; y++) {
      const int c = hrow[y];
      hrow[y] = (a + 2 * c + hrow[y + 1]) >> 2;
      a = c;
    }
  }
  // the clay takes up the heat slowly and gives it back slowly
  const int lm = lms > 1000 ? 1000 : lms;
  lms = 0;
  for (int y = 0; y < H; y++) {
    if (!lwi) lw[y] = hrow[y] << 8;
    else lw[y] += (((hrow[y] << 8) - lw[y]) * lm) / LWT;
    const int hv = lw[y] >> 9;
    for (int s = 0; s < 2; s++) {
      for (int k = 0; k < 6; k++) {
        const int x = s == 0 ? BX - 1 - k : BX + BW + k;
        const int p = y * W + x;
        if (k == 0) {
          R[p] = (uint16_t)(R[p] + ((hv * 3) >> 1));
          G[p] = (uint16_t)(G[p] + ((hv * 3) >> 3));
          continue;
        }
        const int heat = (hv * (7 - k)) >> 3;
        R[p] = (uint16_t)(22 + heat);
        G[p] = (uint16_t)(16 + (heat >> 2));
        B[p] = (uint16_t)(14 + (heat >> 3));
        if (k == 5) {
          R[p] = 12;
          G[p] = 12;
          B[p] = 14;
        }
      }
    }
  }
  if (nst > 0) drawOpen(ord[nst - 1], vb);
  for (int k = 0; k < NP; k++) {
    if (plife[k] <= 0) continue;
    const int f = 256 - (page[k] << 8) / plife[k];
    if (pk[k] == 0) splat(px[k], py[k], f, 700, 300 + f, 60);
    else splat(px[k], py[k], (f * 160) >> 8, 70, 62, 58);
  }
  lwi = true;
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
  PFCanvas::present();
}
}  // namespace Yeontan
