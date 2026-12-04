// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Caprock Hoodoos
// Author:  patternflow-lab
// Lineage: Hoodoo (tent rock) erosion, caprock-protected pillars of Bryce Canyon and Goblin Valley (geomorphology, long known); the pillar profiles, shadows and sky original, pattern round 340
// Twin:    incoming/pattern-study/patterns/caprock-hoodoos.js (the JavaScript is the source of truth)
//
// The device's copy of Caprock Hoodoos, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds the tables: a 1024-step sine from an integer polynomial, the
// slab's cross-section with its cube roots counted out, the light across a
// shaft, the sun's halo with a square root counted out, six quasi-periodic
// tables for cloud shadow, dust rays and high cirrus, and the sky, ground and
// cloud-light tables by row and by density. It takes from PFMem the shadow
// mask (52 x 64 bytes) and the half widths of 16 pillar slots (96 rows each).
// The simulation runs in steps of 1/60 s, two a frame: sixteen slots step
// through one state each and forty rocks through a hop and a roll, and every
// 90th step the standing pillars are counted. A pillar's profile (up to 79
// rows, a few table reads each) is rebuilt only when its neck has worn by a
// LED sixteenth or a mound has grown a row, or when Caprock or Strata moves,
// which rebuilds all of them in one frame. A frame rebuilds the sky by row for
// this sun (77 rows), the three mesa ranks (111 rows) and the ground (52
// rows), three bytes each, the 64 steps of light across a shaft, and the dust
// tables once the dust's strength has moved by a step. A shadow is the
// pillar's outline mapped along the sun's line. The JavaScript finds it row by
// row; this scans up the slices of the pillar and keeps, for each ground row,
// where its run began, so a slice costs the rows it opens or closes and not
// every row it might touch, and the mask comes out the same. Then every LED
// reads its row's colour, its cloud (three table reads) or its mesa shade
// (one) and its dust (two, and three more where a ray falls), the pillars
// and rocks drawn over it, far to
// near, take one read for the light across the shaft per LED. What depends on
// the column alone, for the dust and the cirrus, is made once a frame. The
// clocks are 32-bit integer microseconds that wrap by themselves. Statics come
// to about 12.5 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CaprockHoodoos {
const char* NAME = "Caprock Hoodoos";
const char* const KNOB_LABELS[4] = {"Caprock", "Strata", "Sun", "Gullies"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int HZN = 76;    // the horizon: ground below, mesas and sky above
constexpr int NS = 16;     // pillar slots: the standing ones and those on their way out
constexpr int NR = 40;     // rocks
constexpr int MAXH = 96;   // rows a pillar can have
constexpr int32_t STEP_US = 16666;
constexpr int CRIT = 3 << 16;  // the neck's half width, Q16 LED, at which the cap lets go
constexpr int GRAV = 9;        // gravity, Q8 LED a step a step
constexpr int TILT_STEPS = 150;
constexpr int FALL_MAX = 300;
constexpr int GROW_NEW = 5;    // rows a new mound starts with
constexpr int ROOT_H = 7;
constexpr int CMAX = 160;      // how much light a cloud's densest shade takes off the ground, 256ths

constexpr int P_EMPTY = 0, P_GROW = 1, P_STAND = 2, P_TILT = 3, P_FALL = 4, P_STUMP = 5, P_ROOT = 6;

// knobs, opening where the Lab opens them
float kCap = 0.0f;
float kStr = 2.0f;
float kSun = 0.0f;
float kGul = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint16_t SUP[33];   // a flat-topped slab's cross-section, 256ths
int16_t RAMP[64];   // light across a shaft's width
int32_t INVW[40];
uint8_t GLOW[64];
uint8_t CLT1[256], CLT2[256], RAYT[256], FLOWT[256], CIRA[256], CIRB[256];
uint8_t SKYA[(HZN + 1) * 3], SKYB[(HZN + 1) * 3];
uint8_t CIRAMP[HZN + 1];
uint8_t CLB[256];   // CLT2 through 96 + b * 160 / 256, how much of the second lattice the first one meets
uint16_t CLX[256];  // 256 - v * cmax / 256, the light left under a cloud of density v
uint16_t MCL[256];  // the light left on a mesa by the second lattice alone
uint8_t GRD[(FRAME_H - HZN) * 3];

const uint8_t ROUNDTOP[6] = {150, 190, 215, 232, 244, 252};
const uint8_t SKY_Y[5] = {0, 22, 42, 60, 76};
const uint8_t SKY_A[15] = {58, 36, 112, 112, 62, 146, 206, 104, 140, 255, 150, 108, 255, 196, 126};
const uint8_t SKY_B[15] = {86, 92, 176, 140, 128, 200, 214, 156, 188, 255, 190, 150, 255, 224, 176};
const int MES[9] = {120, 108, 170, 108, 84, 150, 112, 64, 112};  // far, middle, near
const int AIR[3] = {140, 140, 208};
const int HAZE[3] = {150, 96, 40};  // how much of the air each rank takes, 256ths
const int BM[16] = {0, 60, -40, 80, -64, 26, -16, 54, -52, 38, 72, -30, 16, -66, 44, -34};
const uint8_t BANDS[24] = {252, 234, 186, 244, 178, 128, 236, 120, 48, 156, 52, 38, 120, 52, 48, 238, 148, 116, 224, 160, 60, 96, 40, 54};
// the stack alternates a pale bed with a dark one: the pale ones, then the dark ones, 16 draws each
const uint8_t WL[16] = {0, 0, 0, 1, 1, 1, 2, 2, 5, 5, 6, 6, 6, 2, 1, 0};
const uint8_t WD[16] = {3, 3, 3, 3, 4, 4, 4, 7, 7, 3, 3, 4, 4, 7, 3, 4};
// how far each rock protrudes, Q4 LED: the soft ones are cut back, the hard ones stand out
const int HARD[8] = {-10, -4, 0, 6, 10, -5, 0, 12};
const int CAPC[3] = {118, 80, 92};
const int ROCKC[3] = {150, 106, 98};
// the ground and sky under a shadow, and in its edge
const int SMR[3] = {256, 196, 132}, SMG[3] = {256, 186, 112}, SMB[3] = {256, 236, 196};

struct State {
  int ready, inited;
  int u, uBuilt, sqBuilt, sq, qi, cnt, gd;
  uint32_t pS1, pS2, pS3, pC1, pC2, pD1, pD2;
  int32_t acc;
  int sim, rnext;
  uint8_t top[3 * FRAME_W];
  uint8_t stack[32 * 3];
  int8_t hard[32];
  // pillar slots
  uint8_t ph[NS];
  int16_t px[NS], pyr[NS], psc[NS], pH[NS], pHe[NS], pHF[NS], pwn0[NS];
  int32_t pwn[NS], prate[NS];
  uint8_t pcap[NS];
  int32_t pt[NS], pgd[NS], pseed[NS];
  int16_t poff[NS], pzt[NS], pct[NS], pcw[NS];
  int8_t pts[NS];
  uint8_t dirty[NS];
  int16_t pwb[NS], plean[NS], pgx[NS], pgf[NS], pgp[NS], pga[NS];
  uint8_t* hw;  // NS x MAXH, from PFMem
  // the falling cap of each slot
  int32_t scx[NS], scy[NS], svx[NS], svy[NS], sang[NS], som[NS];
  uint8_t simp[NS];
  int16_t scw[NS], sct[NS];
  int32_t sx0[NS], sy0[NS];
  // rocks
  uint8_t rk[NR];
  int32_t rx[NR], ry[NR], rvx[NR], rvy[NR];
  uint8_t rrx[NR], rry[NR];
  int32_t rgy[NR], rt[NR];
  uint8_t order[NS], drawn[NR];
  // this frame's sun and tables
  int sunX, sunY, kfull, kx, dsg, litLeft, mix, glowAmp, dustAmp;
  int lc[3];
  int16_t fr[64], fg[64], fb[64];
  uint8_t skyR[(HZN + 1) * 3], mesR[3 * (HZN + 1) * 3], grdR[(FRAME_H - HZN) * 3];
  uint8_t* shade;  // (FRAME_H - HZN) x FRAME_W, from PFMem
  int16_t rowMod[FRAME_W];
  uint8_t rd[MAXH];
  int cmax;
  int dustBuilt;                  // the dustAmp the three tables below were made for
  uint8_t dustR[256], dustG[256], dustB[256];
};
State st;

inline int cl(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
inline int iabs(int v) { return v < 0 ? -v : v; }
inline int sat(int v) { return v > 255 ? 255 : v; }

// integer square root, for the tables
int isqrt(int n) {
  int r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

// ---- the world ----

void buildMesas() {
  const int bases[3] = {HZN - 16, HZN - 24, HZN - 19};
  for (int L = 0; L < 3; L++) {
    int x = 0;
    int prev = bases[L] + 4;
    while (x < FRAME_W) {
      const int wd = 8 + (int)(esp_random() >> 28);
      const int k = (int)(esp_random() >> 30);
      const int ht = k == 0 ? bases[L] - 8 : k == 1 ? bases[L] - 3 : k == 2 ? bases[L] + 1 : bases[L] + 5;
      for (int j = 0; j < wd && x < FRAME_W; j++, x++) st.top[L * FRAME_W + x] = (uint8_t)(j == 0 ? (prev + ht) >> 1 : ht);
      prev = ht;
    }
  }
}

void buildStack() {
  int a = -1, b = -1;
  for (int k = 0; k < 32; k++) {
    int p = (k & 1) ? WD[esp_random() >> 28] : WL[esp_random() >> 28];
    while (p == a || p == b) p = (k & 1) ? (p == 3 ? 4 : p == 4 ? 7 : 3) : (p == 0 ? 1 : p == 1 ? 2 : p == 2 ? 5 : p == 5 ? 6 : 0);
    b = a;
    a = p;
    for (int c = 0; c < 3; c++) st.stack[k * 3 + c] = BANDS[p * 3 + c];
    st.hard[k] = (int8_t)HARD[p];
  }
}

// The pillar's profile: half width in Q4 LED for each row from its foot up, the cap's rows and size.
void buildHW(int i) {
  const int Hh = (st.pH[i] * (294 - ((st.u * 74) >> 8))) >> 8;  // the spire stands taller than the mushroom
  st.pHe[i] = (int16_t)Hh;
  const int sc = st.psc[i];
  const int u = st.u;
  const int wn = st.pwn[i] >> 12;
  const int base = i * MAXH;
  uint8_t* hw = st.hw;
  const int grow = st.pH[i] >= st.pHF[i] ? 256 : (st.pH[i] * 256) / st.pHF[i];
  int tc = 0, wcap = 0;
  if (st.pcap[i]) {
    tc = ((4 + ((u * 5) >> 8)) * sc) >> 8;
    tc = (tc * (128 + (grow >> 1))) >> 8;
    if (tc < 2) tc = 2;
    if (tc > Hh - 2) tc = Hh - 2;
    const int ov = (((u * 150) >> 8) * sc) >> 8;
    wcap = st.pwn0[i] + ov;
    wcap = wn + (((wcap - wn) * (128 + (grow >> 1))) >> 8);
  }
  const int zt = Hh - tc;
  st.pzt[i] = (int16_t)zt;
  st.pct[i] = (int16_t)tc;
  st.pcw[i] = (int16_t)wcap;
  const int sp = 256 - u;
  const int tb = (wn * ((sp * 180) >> 8)) >> 8;
  const int FL = ((14 * sc) >> 8) + 1;
  const int FA = (44 * sc) >> 8;
  const int seed = st.pseed[i];
  const int sqi = (st.sq * 256) / sc;
  const int ha = sqi > 1200 ? 1 : 2;  // thin bands protrude half as far
  const int zw = (zt * (35 + (seed & 31))) / 100;
  const int wd = 8 + ((seed >> 5) & 7);
  const int yr = st.pyr[i], poff = st.poff[i];
  int neck = wn;
  for (int z = 0; z < zt; z++) {
    // the shaft swells and pinches: six widths up its length, 256ths of the neck
    const int f = zt > 1 ? (z * 1279) / (zt - 1) : 0;
    const int j = f >> 8;
    const int c0 = 210 + ((int)(((uint32_t)seed >> (j * 4 + 9)) & 15u) * 6);
    const int c1 = j == 4 ? 236 : 210 + ((int)(((uint32_t)seed >> (j * 4 + 13)) & 15u) * 6);
    int v = (wn * (c0 + (((c1 - c0) * (f & 255)) >> 8))) >> 8;
    v += zt > 0 ? (tb * (zt - z)) / zt : 0;
    if (z < FL) v += (FA * (FL - z) * (FL - z)) / (FL * FL);
    const uint32_t hh = ((uint32_t)seed + (uint32_t)(z >> 2) * 0x3c6ef372u) * 0x9e3779b1u;
    v += (int)(hh >> 28) - 8;
    v += (st.hard[(((130 - yr + z) * sqi + poff) >> 12) & 31] * ha) >> 1;
    const int dw = z > zw ? z - zw : zw - z;
    if (dw < 9) v -= (wd * (9 - dw)) / 9;
    if (!st.pcap[i] && Hh - 1 - z < 6) v = (v * ROUNDTOP[Hh - 1 - z]) >> 8;
    v = v < 48 ? 48 : v > 255 ? 255 : v;
    hw[base + z] = (uint8_t)v;
    neck = v;
  }
  for (int zc = 0; zc < tc; zc++) {
    const int d = 2 * zc + 1 - tc;
    const int idx = (iabs(d) * 32) / tc;
    int v = (wcap * SUP[idx]) >> 8;
    if (d <= 0 && v < neck) v = neck;
    hw[base + zt + zc] = (uint8_t)(v < 48 ? 48 : v > 255 ? 255 : v);
  }
  st.pwb[i] = (int16_t)wn;
}

// the next pillar: where, how tall, how thick, how long it will last
void spawn(int i, int grow) {
  int nf = 0, nb = 0;
  for (int j = 0; j < NS; j++)
    if (j != i && (st.ph[j] == P_GROW || st.ph[j] == P_STAND)) {
      if (st.pyr[j] >= 100) nf++;
      else nb++;
    }
  (void)nb;
  const int tf = (st.cnt * 11 + 10) / 20;
  const bool front = nf < tf;
  int bestX = 32, bestS = -1;
  for (int k = 0; k < 6; k++) {
    const int x = 10 + (int)(esp_random() % 45u);
    int s = 99;
    for (int j = 0; j < NS; j++)
      if (j != i && (st.ph[j] == P_GROW || st.ph[j] == P_STAND)) {
        const bool same = (st.pyr[j] >= 100) == front;
        const int d = (x > st.px[j] ? x - st.px[j] : st.px[j] - x) * (same ? 2 : 1);
        if (d < s) s = d;
      }
    if (s > bestS) {
      bestS = s;
      bestX = x;
    }
  }
  int yr;
  if (front) yr = 106 + (int)(esp_random() % 10u);
  else yr = 86 + (int)(esp_random() % 9u);
  const int sc = 150 + (((yr - 86) * 106) / 30);
  const int hf = ((56 + (int)(esp_random() % 14u)) * sc) >> 8;
  const int wn0 = 48 + (((28 + (int)(esp_random() % 16u)) * sc) >> 8);
  const int life = 2700 + (int)(esp_random() % 4500u);
  st.px[i] = (int16_t)bestX;
  st.pyr[i] = (int16_t)yr;
  st.psc[i] = (int16_t)sc;
  st.pHF[i] = (int16_t)hf;
  st.pwn0[i] = (int16_t)wn0;
  st.pwn[i] = wn0 << 12;
  st.prate[i] = ((wn0 << 12) - CRIT) / life;
  st.pcap[i] = 1;
  st.pseed[i] = (int32_t)esp_random();
  st.poff[i] = (int16_t)(esp_random() % 1400u);
  st.plean[i] = (int16_t)((int)(esp_random() % 41u) - 20);
  st.pgx[i] = (int16_t)((int)(esp_random() % 9u) - 4);
  st.pgf[i] = (int16_t)(5 + (int)(esp_random() % 6u));
  st.pgp[i] = (int16_t)(esp_random() & 1023u);
  st.pga[i] = (int16_t)(40 + (int)(esp_random() % 70u));
  st.pt[i] = 0;
  if (grow) {
    st.ph[i] = P_GROW;
    st.pH[i] = GROW_NEW;
    st.pgd[i] = 1800 + (int)(esp_random() % 1200u);
  } else {
    st.ph[i] = P_STAND;
    st.pH[i] = (int16_t)hf;
    const int wear = 20 + (int)(esp_random() % 170u);
    st.pwn[i] = (wn0 << 12) - ((((wn0 << 12) - CRIT) * wear) >> 8);
  }
  st.dirty[i] = 1;
}

void startTilt(int i) {
  st.scw[i] = st.pcw[i];
  st.sct[i] = st.pct[i];
  st.sx0[i] = (st.px[i] + (((st.pzt[i] + (st.pct[i] >> 1)) * st.plean[i]) >> 8)) * 256;
  st.sy0[i] = ((st.pyr[i] - st.pzt[i]) * 256) - ((st.pct[i] - 1) * 128);
  st.scx[i] = st.sx0[i];
  st.scy[i] = st.sy0[i];
  st.sang[i] = 0;
  st.som[i] = 0;
  st.simp[i] = 0;
  st.pts[i] = (esp_random() >> 31) ? 1 : -1;
  st.ph[i] = P_TILT;
  st.pt[i] = 0;
  st.pcap[i] = 0;
  st.pH[i] = (int16_t)((((int)st.pzt[i] << 8) + 293 - ((st.u * 74) >> 8)) / (294 - ((st.u * 74) >> 8)));
  st.dirty[i] = 1;
}

void breakCap(int i) {
  const int a = st.scw[i] >> 4;
  const int big = st.psc[i] >= 220 ? 1 : 0;
  for (int k = 0; k < 4; k++) {
    const int r = st.rnext;
    st.rnext = (r + 1) % NR;
    const int vx = (int)(esp_random() % 200u) - 100;
    const int vy = -(int)(esp_random() % 260u);
    const int go = (int)(esp_random() % 6u) - 1;
    st.rk[r] = 1;
    st.rx[r] = st.scx[i] + ((((k * 2 - 3) * a) * 128) / 3);
    st.ry[r] = st.scy[i];
    st.rvx[r] = (st.svx[i] >> 1) + vx;
    st.rvy[r] = vy;
    st.rrx[r] = (uint8_t)(3 + big + (k & 1));
    st.rry[r] = (uint8_t)(2 + big);
    st.rgy[r] = (st.pyr[i] + 2 + go) * 256;
    st.rt[r] = 3000 + (int)(esp_random() % 2400u);
  }
  st.ph[i] = P_STUMP;
  st.pt[i] = 0;
}

void stepSim() {
  st.sim++;
  for (int i = 0; i < NS; i++) {
    const int ph = st.ph[i];
    if (ph == P_EMPTY) continue;
    if (ph == P_GROW) {
      st.pt[i]++;
      const int s = (st.pt[i] * 256) / st.pgd[i];
      if (s >= 256) {
        st.ph[i] = P_STAND;
        st.pH[i] = st.pHF[i];
      } else {
        const int e = (s * s * (768 - 2 * s)) >> 16;
        const int h = GROW_NEW + (((st.pHF[i] - GROW_NEW) * e) >> 8);
        if (h != st.pH[i]) {
          st.pH[i] = (int16_t)h;
          st.dirty[i] = 1;
        }
      }
    } else if (ph == P_STAND) {
      st.pwn[i] -= st.prate[i];
      if (st.pwn[i] <= CRIT) {
        st.pwn[i] = CRIT;
        startTilt(i);
      } else if ((st.pwn[i] >> 12) != st.pwb[i]) st.dirty[i] = 1;
    } else if (ph == P_TILT) {
      const int t = ++st.pt[i];
      const int s = (t * 256) / TILT_STEPS;
      const int e = (s * s * (768 - 2 * s)) >> 16;
      const int ts = st.pts[i];
      st.sang[i] = ts * ((e * 76) >> 8);
      st.scx[i] = st.sx0[i] + ts * ((e * 768) >> 8);
      st.scy[i] = st.sy0[i] + ((e * 512) >> 8);
      if (t >= TILT_STEPS) {
        st.svx[i] = ts * (60 + (int)(esp_random() % 70u));
        st.svy[i] = 0;
        st.som[i] = ts * (2 + (int)(esp_random() >> 30));
        st.ph[i] = P_FALL;
        st.pt[i] = 0;
      }
    } else if (ph == P_FALL) {
      st.pt[i]++;
      st.svy[i] += GRAV;
      st.scx[i] += st.svx[i];
      st.scy[i] += st.svy[i];
      st.sang[i] += st.som[i];
      if (st.scx[i] < 1280 && st.svx[i] < 0) st.svx[i] = -st.svx[i];
      if (st.scx[i] > 14848 && st.svx[i] > 0) st.svx[i] = -st.svx[i];
      const int sn = SIN[st.sang[i] & 1023], cs = SIN[(st.sang[i] + 256) & 1023];
      const int aL = st.scw[i] >> 4;
      const int rc = (((aL * iabs(sn)) + ((st.sct[i] >> 1) + 1) * iabs(cs)) >> 14) + 1;
      const int gy = (st.pyr[i] + 2) * 256;
      if (st.scy[i] + rc * 256 >= gy) {
        st.scy[i] = gy - rc * 256;
        st.simp[i]++;
        if (st.simp[i] >= 2 || st.svy[i] < 500 || st.pt[i] > FALL_MAX) breakCap(i);
        else {
          st.svy[i] = -((st.svy[i] * 3) >> 3);
          st.svx[i] = (st.svx[i] * 3) >> 2;
          st.som[i] = st.som[i] >> 1;
        }
      } else if (st.pt[i] > FALL_MAX) breakCap(i);
    } else if (ph == P_STUMP) {
      st.pt[i]++;
      if (st.pt[i] % 10 == 0) {
        if (st.pH[i] > ROOT_H) {
          st.pH[i]--;
          st.dirty[i] = 1;
        } else {
          st.ph[i] = P_ROOT;
          st.pt[i] = 1200 + (int)(esp_random() % 1200u);
        }
      }
    } else if (ph == P_ROOT) {
      if (--st.pt[i] <= 0) {
        if (st.pt[i] % 10 == 0 && st.pH[i] > 0) {
          st.pH[i]--;
          st.dirty[i] = 1;
        }
        if (st.pH[i] <= 0) st.ph[i] = P_EMPTY;
      }
    }
  }
  // rocks: hop, roll, rest, then sink
  for (int r = 0; r < NR; r++) {
    const int k = st.rk[r];
    if (!k) continue;
    if (k == 1 || k == 2) {
      st.rvy[r] += GRAV;
      st.rx[r] += st.rvx[r];
      st.ry[r] += st.rvy[r];
      if (st.rx[r] < 1280 && st.rvx[r] < 0) st.rvx[r] = -st.rvx[r];
      if (st.rx[r] > 14848 && st.rvx[r] > 0) st.rvx[r] = -st.rvx[r];
      if (st.ry[r] + st.rry[r] * 256 >= st.rgy[r]) {
        st.ry[r] = st.rgy[r] - st.rry[r] * 256;
        st.rvx[r] = (st.rvx[r] * 7) >> 3;
        const int vy = -(st.rvy[r] >> 2);
        if (vy > -90) {
          st.rvy[r] = 0;
          st.rk[r] = 2;
          st.rvx[r] = (st.rvx[r] * 15) >> 4;
          if (iabs(st.rvx[r]) < 8) st.rk[r] = 3;
        } else st.rvy[r] = vy;
      }
    } else if (--st.rt[r] <= 0) {
      if (st.rt[r] % 40 == 0) {
        if (st.rry[r] > 1) {
          st.rry[r]--;
          st.rrx[r]--;
        } else st.rk[r] = 0;
      }
    }
  }
  // every 1.5 s: keep as many pillars standing as the knob says
  if (st.sim % 90 == 0) {
    int live = 0;
    for (int j = 0; j < NS; j++)
      if (st.ph[j] == P_GROW || st.ph[j] == P_STAND) live++;
    if (live < st.cnt) {
      for (int j = 0; j < NS; j++)
        if (st.ph[j] == P_EMPTY) {
          spawn(j, 1);
          break;
        }
    } else if (live > st.cnt) {
      int best = -1, bw = 0x7fffffff;
      for (int j = 0; j < NS; j++)
        if (st.ph[j] == P_STAND && st.pwn[j] < bw) {
          bw = st.pwn[j];
          best = j;
        }
      if (best >= 0) st.pwn[best] = CRIT;
    }
  }
}

void init() {
  st.inited = 1;
  buildMesas();
  buildStack();
  for (int k = 0; k < st.cnt; k++) spawn(k, 0);
}

// ---- one frame ----

inline int cloudAt(int x, int y) {
  const int a = CLT1[(x * 4 + y * 3 + (int)(st.pC1 >> 24)) & 255];
  const int b = CLB[(x * 3 - y * 2 + (int)(st.pC2 >> 24)) & 255];
  return CLX[(a * b) >> 8];
}

void frame() {
  const int qi = st.qi;
  const int aq = qi < 0 ? -qi : qi;
  int e = 3584 + (256 - aq) * 12 + ((SIN[st.pS1 >> 22] * 1024) >> 14) + ((SIN[st.pS2 >> 22] * 768) >> 14) + ((SIN[st.pS3 >> 22] * 512) >> 14);
  e = e < 1280 ? 1280 : e > 8960 ? 8960 : e;
  st.kfull = 110 + (((8960 - e) * 190) / 7680);
  st.kx = (st.kfull * (64 + ((aq * 192) >> 8))) >> 8;
  const int m = ((8960 - e) * 256) / 7680;
  st.mix = m;
  const int mm = 102 + ((m * 154) >> 8);
  st.dsg = qi < 0 ? 1 : -1;
  st.litLeft = cl(-qi * 3, -256, 256);
  st.sunX = 32 + ((qi * 27) >> 8);
  st.sunY = HZN - 8 - (((e - 1280) * 44) / 7680);
  st.glowAmp = 110 + ((m * 130) >> 8);
  st.dustAmp = 40 + ((m * 60) >> 8);
  if (st.dustAmp != st.dustBuilt) {
    st.dustBuilt = st.dustAmp;
    for (int d = 0; d < 256; d++) {
      const int dd = (d * st.dustAmp) >> 8;
      st.dustR[d] = (uint8_t)((dd * 255) >> 8);
      st.dustG[d] = (uint8_t)((dd * 190) >> 8);
      st.dustB[d] = (uint8_t)((dd * 110) >> 8);
    }
  }
  // the light's colour: white-ish high, apricot low
  st.lc[0] = 256;
  st.lc[1] = 246 - ((m * 26) >> 8);
  st.lc[2] = 232 - ((m * 48) >> 8);
  // shading across a shaft
  for (int p = 0; p < 64; p++) {
    const int s = (RAMP[p] * st.litLeft) >> 8;
    st.fr[p] = (int16_t)(((200 + ((70 * s) >> 8)) * st.lc[0]) >> 8);
    st.fg[p] = (int16_t)(((190 + ((80 * s) >> 8)) * st.lc[1]) >> 8);
    st.fb[p] = (int16_t)(((204 + ((50 * s) >> 8)) * st.lc[2]) >> 8);
  }
  // rows of sky, mesas and ground for this sun
  for (int y = 0; y <= HZN; y++)
    for (int c = 0; c < 3; c++) st.skyR[y * 3 + c] = (uint8_t)(SKYB[y * 3 + c] + (((SKYA[y * 3 + c] - SKYB[y * 3 + c]) * mm) >> 8));
  for (int L = 0; L < 3; L++)
    for (int y = 40; y <= HZN; y++) {
      const int bm = 256 + ((BM[((y * st.sq) >> 12) & 15] * 24) >> 4);
      for (int c = 0; c < 3; c++) {
        int v = (MES[L * 3 + c] * bm) >> 8;
        v += ((AIR[c] - v) * HAZE[L]) >> 8;
        st.mesR[(L * (HZN + 1) + y) * 3 + c] = (uint8_t)(v > 255 ? 255 : v);
      }
    }
  // the same beds show as benches on the ground, thicker toward the viewer
  const int ga = 14 - ((st.sq * 3) >> 8) < 2 ? 2 : 14 - ((st.sq * 3) >> 8);  // thick beds stand out on the ground, fine ones would only shimmer
  for (int y = HZN; y < FRAME_H; y++) {
    const int gb = 256 + ((BM[(((st.sq * (((y - HZN) * 300) / (30 + y - HZN))) >> 12) + 5) & 15] * ga) >> 4);
    for (int c = 0; c < 3; c++) {
      const int v = (((GRD[(y - HZN) * 3 + c] * st.lc[c]) >> 8) * gb) >> 8;
      st.grdR[(y - HZN) * 3 + c] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
  // painter's order: far rows first
  for (int i = 0; i < NS; i++) st.order[i] = (uint8_t)i;
  for (int a = 1; a < NS; a++) {
    const int v = st.order[a];
    int b = a - 1;
    while (b >= 0 && st.pyr[st.order[b]] > st.pyr[v]) {
      st.order[b + 1] = st.order[b];
      b--;
    }
    st.order[b + 1] = (uint8_t)v;
  }
}

void advance(int32_t us) {
  const float k1 = kCap < -1.0f ? -1.0f : kCap > 1.0f ? 1.0f : kCap;
  const float k2 = kStr < 1.0f ? 1.0f : kStr > 8.0f ? 8.0f : kStr;
  const float k3 = kSun < 0.0f ? 0.0f : kSun > 2.0f ? 2.0f : kSun;
  const float k4 = kGul < -1.0f ? -1.0f : kGul > 1.0f ? 1.0f : kGul;
  st.u = PFMath::ifloor((k1 + 1.0f) * 128.0f + 0.5f);
  st.sq = PFMath::ifloor(k2 * 227.5f);
  st.qi = PFMath::ifloor((k3 - 1.0f) * 256.0f + 0.5f);
  st.cnt = k4 < -0.62f ? 3 : k4 < -0.2f ? 4 : k4 < 0.22f ? 5 : k4 < 0.46f ? 6 : k4 < 0.66f ? 7 : k4 < 0.84f ? 8 : 9;
  st.gd = PFMath::ifloor((k4 + 1.0f) * 128.0f);
  if (!st.inited) init();

  st.pS1 += (uint32_t)us * 20u;
  st.pS2 += (uint32_t)us * 13u;
  st.pS3 += (uint32_t)us * 7u;
  st.pC1 += (uint32_t)us * 200u;
  st.pC2 += (uint32_t)us * 124u;
  st.pD1 += (uint32_t)us * 90u;
  st.pD2 += (uint32_t)us * 55u;
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    stepSim();
  }
  const bool rebuildAll = st.u != st.uBuilt || st.sq != st.sqBuilt;
  st.uBuilt = st.u;
  st.sqBuilt = st.sq;
  for (int i = 0; i < NS; i++)
    if (st.ph[i] != P_EMPTY && (st.dirty[i] || rebuildAll)) {
      buildHW(i);
      st.dirty[i] = 0;
    }
  frame();
  st.ready = 1;
}

void setup() {
  // sine in Q14 from an integer Taylor polynomial on the first quarter
  for (int i = 0; i <= 256; i++) {
    const int x = (i * 25736) >> 8;
    const int x2 = (x * x) >> 14;
    int t = x, s = x;
    for (int k = 2; k <= 8; k += 2) {
      t = -(((t * x2) >> 14) / (k * (k + 1)));
      s += t;
    }
    s = s > 16384 ? 16384 : s < 0 ? 0 : s;
    SIN[i] = (int16_t)s;
    SIN[512 - i] = (int16_t)s;
    SIN[(512 + i) & 1023] = (int16_t)-s;
    SIN[(1024 - i) & 1023] = (int16_t)-s;
  }
  // a flat-topped slab's cross-section: (1 - t^3)^(1/3) in 256ths, t = i / 32
  for (int i = 0; i <= 32; i++) {
    const int x = (32768 - i * i * i) * 512;
    int r = 0;
    while ((r + 1) * (r + 1) * (r + 1) <= x) r++;
    SUP[i] = (uint16_t)r;
  }
  // light across a shaft's width, 64 steps from its left edge to its right: +256 facing a sun on the left
  for (int p = 0; p < 64; p++) RAMP[p] = (int16_t)cl((SIN[((((p << 9) / 63) + 256) & 1023)] * 3) >> 7, -256, 256);
  // 65536 / width, for the 64 steps across a row of pillar
  INVW[0] = 0;
  for (int i = 1; i < 40; i++) INVW[i] = 65536 / i;
  // the sun's halo by squared distance in eighths
  for (int i = 0; i < 64; i++) {
    const int rq = isqrt(i * 8 * 64);
    GLOW[i] = (uint8_t)(rq >= 176 ? 0 : ((176 - rq) * (176 - rq) * 255) / 30976);
  }
  // cloud shadows, dust rays and the drift of dust along them
  for (int i = 0; i < 256; i++) {
    CLT1[i] = (uint8_t)cl((SIN[(i * 4) & 1023] + ((SIN[(i * 5 + 300) & 1023] * 3) >> 2) + (SIN[(i * 7) & 1023] >> 1) - 5000) >> 5, 0, 255);
    CLT2[i] = (uint8_t)cl((SIN[(i * 3 + 300) & 1023] + ((SIN[(i * 5 + 90) & 1023] * 3) >> 2) + (SIN[(i * 8) & 1023] >> 1) - 4000) >> 5, 0, 255);
    CIRA[i] = (uint8_t)cl((SIN[(i * 4 + 50) & 1023] + ((SIN[(i * 7 + 200) & 1023] * 3) >> 2) + (SIN[(i * 9) & 1023] >> 1) - 1000) >> 6, 0, 255);
    CIRB[i] = (uint8_t)cl((SIN[(i * 3 + 400) & 1023] + ((SIN[(i * 5 + 100) & 1023] * 3) >> 2) + (SIN[(i * 8) & 1023] >> 1) + 2000) >> 6, 0, 255);
    RAYT[i] = (uint8_t)cl((SIN[(i * 7) & 1023] + (SIN[(i * 11 + 301) & 1023] >> 1) + (SIN[(i * 17 + 40) & 1023] >> 2) - 3000) >> 6, 0, 255);
    FLOWT[i] = (uint8_t)cl((SIN[(i * 5 + 90) & 1023] + (SIN[(i * 9 + 500) & 1023] >> 1) + (SIN[(i * 13) & 1023] >> 2) - 1500) >> 5, 0, 255);
  }
  for (int i = 0; i < 256; i++) {
    CLB[i] = (uint8_t)(96 + ((CLT2[i] * 160) >> 8));
    CLX[i] = (uint16_t)(256 - ((i * CMAX) >> 8));
    MCL[i] = (uint16_t)(256 - ((CLT2[i] * 110) >> 8));
  }
  // sky stops by row for a low sun (A) and a higher one (B)
  for (int y = 0; y <= HZN; y++) {
    int s = 0;
    while (s < 3 && y > SKY_Y[s + 1]) s++;
    const int t = ((y - SKY_Y[s]) * 256) / (SKY_Y[s + 1] - SKY_Y[s]);
    for (int c = 0; c < 3; c++) {
      SKYA[y * 3 + c] = (uint8_t)(SKY_A[s * 3 + c] + (((SKY_A[s * 3 + 3 + c] - SKY_A[s * 3 + c]) * t) >> 8));
      SKYB[y * 3 + c] = (uint8_t)(SKY_B[s * 3 + c] + (((SKY_B[s * 3 + 3 + c] - SKY_B[s * 3 + c]) * t) >> 8));
    }
    CIRAMP[y] = (uint8_t)(70 + ((y * 90) / HZN));
  }
  {
    static const int gy[3] = {HZN, 96, 127};
    static const int gc[9] = {214, 170, 156, 204, 150, 126, 184, 124, 104};
    for (int y = HZN; y < FRAME_H; y++) {
      const int s = y < 96 ? 0 : 1;
      const int t = ((y - gy[s]) * 256) / (gy[s + 1] - gy[s]);
      for (int c = 0; c < 3; c++) GRD[(y - HZN) * 3 + c] = (uint8_t)(gc[s * 3 + c] + (((gc[s * 3 + 3 + c] - gc[s * 3 + c]) * t) >> 8));
    }
  }
  st.hw = (uint8_t*)PFMem::alloc(NS * MAXH);
  st.shade = (uint8_t*)PFMem::alloc((FRAME_H - HZN) * FRAME_W);
  // the state, as the JavaScript's newState() opens it
  if (st.hw) memset(st.hw, 0, NS * MAXH);
  {
    uint8_t* hwk = st.hw;
    uint8_t* shk = st.shade;
    memset(&st, 0, sizeof(st));
    st.hw = hwk;
    st.shade = shk;
  }
  st.u = 128;
  st.uBuilt = -1;
  st.sqBuilt = -1;
  st.sq = 455;
  st.qi = -256;
  st.cnt = 6;
  st.gd = 128;
  st.pS1 = 0x2468ace1u;
  st.pS2 = 0x13579bdfu;
  st.pS3 = 0x7f4a7c15u;
  st.dsg = 1;
  st.cmax = CMAX;
  st.dustBuilt = -1;
  kCap = 0.0f;
  kStr = 2.0f;
  kSun = 0.0f;
  kGul = 0.06f;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kCap, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kStr, 1.0f, 8.0f, 7.0f / 48.0f);
  PFParams::apply(input, 2, &kSun, 0.0f, 2.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &kGul, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!st.hw || !st.shade) return;
  advance((int32_t)(dt * 1000000.0f + 0.5f));
}

// the shadow of pillar i on the ground: its outline mapped along the sun's line, which runs a little toward the viewer.
// Slice z lies on the rows yr + z * ky / 256 give or take its half width in rows; on one row the slices it
// reaches form runs, and each run is shaded from its first slice's left end to its last slice's right end. The
// scan goes up the slices and keeps, for each ground row, where its run began, so a slice costs the rows it
// opens or closes and not every row it might touch.
void shadowOf(int i) {
  const int Hh = st.pHe[i];
  if (Hh <= 0) return;
  const int yr = st.pyr[i], x0 = st.px[i], base = i * MAXH, kx = st.kx, dsg = st.dsg;
  const uint8_t* hw = st.hw;
  uint8_t* shade = st.shade;
  uint8_t* rd = st.rd;
  const int ky = (kx * 40) >> 8;
  const int lean = st.plean[i];
  for (int z = 0; z < Hh; z++) rd[z] = (uint8_t)((hw[base + z] * 7 + 128) >> 8);
  // the foot sits in its own dark
  const int fh = ((hw[base] + 8) >> 4) + 2;
  for (int y = yr - 1; y <= yr + 2; y++) {
    if (y < HZN || y >= FRAME_H) continue;
    for (int x = x0 - fh; x <= x0 + fh; x++)
      if (x >= 0 && x < FRAME_W && shade[(y - HZN) * FRAME_W + x] < 1) shade[(y - HZN) * FRAME_W + x] = 1;
  }
  int16_t began[FRAME_H - HZN];
  for (int r = 0; r < FRAME_H - HZN; r++) began[r] = -1;
  // the run that began on ground row y at slice began[y] ends at slice zb: shade it
  auto endRun = [&](int y, int zb) {
    const int za = began[y - HZN];
    began[y - HZN] = -1;
    const int row = (y - HZN) * FRAME_W;
    const int ha = (hw[base + za] + 8) >> 4, hb = (hw[base + zb] + 8) >> 4;
    const int offA = (za * kx) >> 8, offB = (zb * kx) >> 8;
    const int xa = x0 + ((za * lean) >> 8), xb = x0 + ((zb * lean) >> 8);
    int lo, hi;
    if (dsg > 0) {
      lo = xa + offA - ha;
      hi = xb + offB + hb;
    } else {
      lo = xb - offB - hb;
      hi = xa - offA + ha;
    }
    const int a = lo < 0 ? 0 : lo, b = hi > FRAME_W - 1 ? FRAME_W - 1 : hi;
    if (b >= a) memset(shade + row + a, 2, (size_t)(b - a + 1));
    if (lo - 1 >= 0 && shade[row + lo - 1] < 1) shade[row + lo - 1] = 1;
    if (hi + 1 < FRAME_W && shade[row + hi + 1] < 1) shade[row + hi + 1] = 1;
  };
  int p0 = 1, p1 = 0;  // the rows the slice before reached, none yet
  for (int z = 0; z <= Hh; z++) {
    int c0 = 1, c1 = 0;
    if (z < Hh) {
      const int yc = yr + ((z * ky) >> 8);
      c0 = yc - rd[z];
      c1 = yc + rd[z];
      if (c0 < HZN) c0 = HZN;
      if (c1 > FRAME_H - 1) c1 = FRAME_H - 1;
    }
    // the rows the slice before reached and this one does not end their runs
    if (p0 <= p1) {
      if (c0 > c1) {
        for (int y = p0; y <= p1; y++) endRun(y, z - 1);
      } else {
        for (int y = p0; y <= p1 && y < c0; y++) endRun(y, z - 1);
        for (int y = (c1 + 1 > p0 ? c1 + 1 : p0); y <= p1; y++) endRun(y, z - 1);
      }
    }
    // the rows this one reaches and the one before did not begin one
    if (c0 <= c1) {
      if (p0 > p1) {
        for (int y = c0; y <= c1; y++) began[y - HZN] = (int16_t)z;
      } else {
        for (int y = c0; y <= c1 && y < p0; y++) began[y - HZN] = (int16_t)z;
        for (int y = (p1 + 1 > c0 ? p1 + 1 : c0); y <= c1; y++) began[y - HZN] = (int16_t)z;
      }
    }
    p0 = c0;
    p1 = c1;
  }
}

void drawRock(int r) {
  const int cx = (st.rx[r] + 128) >> 8, cy = (st.ry[r] + 128) >> 8;
  const int rx = st.rrx[r], ry = st.rry[r];
  for (int dy = -ry; dy <= ry; dy++) {
    const int y = cy + dy;
    if (y < 0 || y >= FRAME_H) continue;
    for (int dx = -rx; dx <= rx; dx++) {
      const int x = cx + dx;
      if (x < 0 || x >= FRAME_W) continue;
      if (dx * dx * ry * ry + dy * dy * rx * rx > rx * rx * ry * ry + ((rx * ry) >> 1)) continue;
      const int boost = dy == -ry ? 300 : 256;
      const int p = cl(32 + ((dx * 32) / (rx + 1)), 0, 63);
      PFCanvas::setPixel(x, y, (uint8_t)sat((((ROCKC[0] * boost) >> 8) * st.fr[p]) >> 8), (uint8_t)sat((((ROCKC[1] * boost) >> 8) * st.fg[p]) >> 8), (uint8_t)sat((((ROCKC[2] * boost) >> 8) * st.fb[p]) >> 8));
    }
  }
}

void drawCap(int i) {
  const int a = st.scw[i];
  const int tc = st.sct[i];
  const int cx = (st.scx[i] + 128) >> 8, cy = (st.scy[i] + 128) >> 8;
  const int ang = st.sang[i] & 1023;
  const int sn = SIN[ang], cs = SIN[(ang + 256) & 1023];
  const int ext = (a >> 4) + 2 + tc;
  for (int y = cy - ext; y <= cy + ext; y++) {
    if (y < 0 || y >= FRAME_H) continue;
    for (int x = cx - ext; x <= cx + ext; x++) {
      if (x < 0 || x >= FRAME_W) continue;
      const int dx = x - cx, dy = y - cy;
      const int uu = (dx * cs + dy * sn) >> 14;
      const int vv = (dy * cs - dx * sn) >> 14;
      const int av = iabs(vv);
      if (2 * av >= tc) continue;
      const int idx = (2 * av * 32) / tc;
      const int au = iabs(uu);
      if ((au << 12) > a * SUP[idx] + 2048) continue;
      const int ti = vv + ((tc - 1) >> 1);
      const int boost = ti == 0 ? 380 : ti == 1 ? 300 : ti == tc - 1 ? 200 : 256;
      const int p = cl(32 + ((uu * 32) / ((a >> 4) + 1)), 0, 63);
      PFCanvas::setPixel(x, y, (uint8_t)sat((((CAPC[0] * boost) >> 8) * st.fr[p]) >> 8), (uint8_t)sat((((CAPC[1] * boost) >> 8) * st.fg[p]) >> 8), (uint8_t)sat((((CAPC[2] * boost) >> 8) * st.fb[p]) >> 8));
    }
  }
}

void drawPillar(int i) {
  const int yr = st.pyr[i], x0 = st.px[i], Hh = st.pHe[i], base = i * MAXH;
  const uint8_t* hw = st.hw;
  const int zt = st.pzt[i], tc = st.pct[i];
  const bool capped = st.pcap[i] != 0;
  const int sc = st.psc[i];
  const int sqi = (st.sq * 256) / sc;
  const int poff = st.poff[i];
  // the far rank is seen through more air
  const int hz = sc >= 185 ? 0 : ((185 - sc) * 3) + 14;
  // how far under the cap the overhang shades the neck
  int sb = 0;
  if (capped) sb = (((st.pcw[i] - (st.pwn[i] >> 12)) * 16) / st.kfull) + 1;
  for (int z = 0; z < Hh; z++) {
    const int y = yr - z;
    if (y < 0) break;
    if (y >= FRAME_H) continue;
    const int hh = (hw[base + z] + 8) >> 4;
    const int xc = x0 + ((z * st.plean[i]) >> 8);
    const int xl = xc - hh;
    int r, g, b;
    if (capped && z >= zt) {
      const int zc = z - zt;
      const int boost = zc == tc - 1 ? 380 : zc == tc - 2 ? 300 : zc == 0 ? 200 : 256;
      r = (CAPC[0] * boost) >> 8;
      g = (CAPC[1] * boost) >> 8;
      b = (CAPC[2] * boost) >> 8;
    } else {
      const int bc = (130 - y) * sqi + poff;
      const int k = ((bc >> 12) & 31) * 3;
      int f = 256;
      if (sqi < 1024 && z > 2) {
        const int fr = bc & 4095;
        if (fr >= 4096 - sqi) f = 316;
        else if (fr < sqi) f = 196;
      }
      if (capped && zt - z <= sb) f = (f * 150) >> 8;
      if (z < 2) f = (f * 200) >> 8;
      r = (st.stack[k] * f) >> 8;
      g = (st.stack[k + 1] * f) >> 8;
      b = (st.stack[k + 2] * f) >> 8;
    }
    const int cm = 256 - (((256 - cloudAt(x0, y)) * 160) >> 8);  // a shaft takes a cloud's shade more lightly than the ground does
    r = (r * cm) >> 8;
    g = (g * cm) >> 8;
    b = (b * cm) >> 8;
    const int inv = INVW[2 * hh + 1];
    for (int x = xl; x <= xc + hh; x++) {
      if (x < 0 || x >= FRAME_W) continue;
      const int p = ((x - xl) * inv) >> 10;
      int R = sat((r * st.fr[p]) >> 8), G2 = sat((g * st.fg[p]) >> 8), B = sat((b * st.fb[p]) >> 8);
      if (hz) {
        R += ((AIR[0] - R) * hz) >> 8;
        G2 += ((AIR[1] - G2) * hz) >> 8;
        B += ((AIR[2] - B) * hz) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)R, (uint8_t)G2, (uint8_t)B);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!st.hw || !st.shade) {
    PFCanvas::present();
    return;
  }
  if (!st.ready) advance(0);
  uint8_t* shade = st.shade;
  memset(shade, 0, (FRAME_H - HZN) * FRAME_W);
  for (int i = 0; i < NS; i++)
    if (st.ph[i] != P_EMPTY) shadowOf(i);

  const int sunX = st.sunX, sunY = st.sunY, dsg = st.dsg;
  const int gAmp = st.glowAmp;
  const int dA = (int)(st.pD1 >> 24), dB = (int)(st.pD2 >> 24);
  const int tm = 1 + ((st.u * 5) >> 8);  // the mesas' own caprock, 1 to 6 rows
  // what depends on the column alone, for this frame's clocks
  int cirW[FRAME_W], cirB[FRAME_W], dust3[FRAME_W], dust5[FRAME_W];
  for (int x = 0; x < FRAME_W; x++) {
    cirW[x] = (SIN[(x * 11 + (dA << 2)) & 1023] * 14) >> 14;
    cirB[x] = CIRB[(x * 3 + (dA << 1)) & 255];
    dust3[x] = -dsg * x * 3;
    dust5[x] = dsg * x * 5 - (dA << 1);
  }
  for (int y = 0; y < FRAME_H; y++) {
    const bool ground = y >= HZN;
    // gullies modify the ground's light along their path
    if (ground) {
      int16_t* rm = st.rowMod;
      for (int x = 0; x < FRAME_W; x++) rm[x] = 256;
      const int core = 212 - ((st.gd * 100) >> 8);
      const int edge = 256 - ((256 - core) >> 1);
      for (int i = 0; i < NS; i++) {
        if (st.ph[i] == P_EMPTY || st.pyr[i] > y) continue;
        const int dy = y - st.pyr[i];
        const int cx = st.px[i] + st.pgx[i] + ((SIN[(dy * st.pgf[i] + st.pgp[i]) & 1023] * st.pga[i]) >> 17) + ((SIN[(dy * 11 + st.pgp[i] * 3) & 1023] * 3) >> 14);
        const int gw = 2 + ((dy * 24) >> 8);
        for (int dx = -gw; dx <= gw; dx++) {
          const int x = cx + dx;
          if (x >= 0 && x < FRAME_W) rm[x] = (int16_t)(dx == -gw || dx == gw ? edge : core);
        }
      }
    }
    const int y5 = y * 5, y3 = y * 3;
    if (ground) {
      const int k = (y - HZN) * 3;
      const int g0 = st.grdR[k], g1 = st.grdR[k + 1], g2 = st.grdR[k + 2];
      const uint8_t* sh = shade + (y - HZN) * FRAME_W;
      for (int x = 0; x < FRAME_W; x++) {
        const int sv = sh[x];
        const int m = (cloudAt(x, y) * st.rowMod[x]) >> 8;
        int r, g, b;
        if (sv == 0) {  // out of every shadow SMR[0] and its kin are 256, which changes nothing
          r = (g0 * m) >> 8;
          g = (g1 * m) >> 8;
          b = (g2 * m) >> 8;
        } else {
          r = (((g0 * m) >> 8) * SMR[sv]) >> 8;
          g = (((g1 * m) >> 8) * SMG[sv]) >> 8;
          b = (((g2 * m) >> 8) * SMB[sv]) >> 8;
        }
        const int ray = RAYT[((y5 + dust3[x]) >> 2) & 255];
        if (ray) {
          const int d = (ray * FLOWT[((dust5[x] + y3) >> 2) & 255]) >> 8;
          r += st.dustR[d]; g += st.dustG[d]; b += st.dustB[d];
        }
        PFCanvas::setPixel(x, y, (uint8_t)sat(r), (uint8_t)sat(g), (uint8_t)sat(b));
      }
    } else {
      const int k0 = y * 3, k1 = ((HZN + 1) + y) * 3, k2 = (2 * (HZN + 1) + y) * 3;
      const int s0 = st.skyR[k0], s1 = st.skyR[k0 + 1], s2 = st.skyR[k0 + 2];
      const int a0 = st.mesR[k0], a1 = st.mesR[k0 + 1], a2 = st.mesR[k0 + 2];
      const int b0 = st.mesR[k1], b1 = st.mesR[k1 + 1], b2 = st.mesR[k1 + 2];
      const int c0 = st.mesR[k2], c1 = st.mesR[k2 + 1], c2 = st.mesR[k2 + 2];
      const int ciy = y5 - (dB << 1), ca = CIRAMP[y], dy = y - sunY, dy2 = dy * dy;
      const int mcy = y * 4 + (int)(st.pC2 >> 24);
      for (int x = 0; x < FRAME_W; x++) {
        const int t2 = st.top[2 * FRAME_W + x], t1 = st.top[FRAME_W + x], t0 = st.top[x];
        int r, g, b;
        if (y >= t2) {
          const int f = ((y - t2 < tm ? 150 : 256) * MCL[((x & 62) * 3 + mcy) & 255]) >> 8;
          r = (c0 * f) >> 8; g = (c1 * f) >> 8; b = (c2 * f) >> 8;
        } else if (y >= t1) {
          const int f = ((y - t1 < tm ? 150 : 256) * MCL[((x & 62) * 3 + mcy) & 255]) >> 8;
          r = (b0 * f) >> 8; g = (b1 * f) >> 8; b = (b2 * f) >> 8;
        } else if (y >= t0) {
          const int f = ((y - t0 < tm ? 150 : 256) * MCL[((x & 62) * 3 + mcy) & 255]) >> 8;
          r = (a0 * f) >> 8; g = (a1 * f) >> 8; b = (a2 * f) >> 8;
        } else {
          r = s0; g = s1; b = s2;
          // high cloud lit from below, drifting
          const int ci = (CIRA[(ciy + cirW[x]) & 255] * cirB[x]) >> 8;
          if (ci) {
            const int cc = (ci * ca * 5) >> 10;
            r += (cc * 255) >> 8; g += (cc * 170) >> 8; b += (cc * 140) >> 8;
          }
          if (dy2 < 512) {
            const int dx = x - sunX;
            const int r2 = dx * dx + dy2;
            if (r2 <= 20) {
              r = 255; g = 244; b = 200;
            } else if (r2 < 512) {
              const int gl = (GLOW[r2 >> 3] * gAmp) >> 8;
              r += (gl * 255) >> 8; g += (gl * 180) >> 8; b += (gl * 100) >> 8;
            }
          }
        }
        // dust in the light, drifting along the rays
        const int ray = RAYT[((y5 + dust3[x]) >> 2) & 255];
        if (ray) {
          const int d = (ray * FLOWT[((dust5[x] + y3) >> 2) & 255]) >> 8;
          r += st.dustR[d]; g += st.dustG[d]; b += st.dustB[d];
        }
        PFCanvas::setPixel(x, y, (uint8_t)sat(r), (uint8_t)sat(g), (uint8_t)sat(b));
      }
    }
  }
  // pillars, far to near, with the rocks lying at their feet
  memset(st.drawn, 0, sizeof(st.drawn));
  for (int n = 0; n < NS; n++) {
    const int i = st.order[n];
    if (st.ph[i] == P_EMPTY) continue;
    for (int r = 0; r < NR; r++)
      if (st.rk[r] && !st.drawn[r] && st.rgy[r] <= (st.pyr[i] * 256)) {
        drawRock(r);
        st.drawn[r] = 1;
      }
    drawPillar(i);
  }
  for (int r = 0; r < NR; r++)
    if (st.rk[r] && !st.drawn[r]) drawRock(r);
  for (int i = 0; i < NS; i++)
    if (st.ph[i] == P_TILT || st.ph[i] == P_FALL) drawCap(i);
  PFCanvas::present();
}
}  // namespace CaprockHoodoos
