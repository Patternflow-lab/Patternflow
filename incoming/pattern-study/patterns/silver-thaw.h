// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Silver Thaw
// Author:  patternflow-lab
// Lineage: original, pattern round 578
// Twin:    incoming/pattern-study/patterns/silver-thaw.js (the JavaScript is the source of truth)
//
// The device's copy of Silver Thaw, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() takes 213 KB from PFMem in one piece: the stand's 320 limb
// segments, a square-root table, the sky and the colour of full ice for
// every LED, and three 16-bit layers that hold each LED's ice and wood
// cover. The standing limbs go into two layers by odd and even index, one
// layer redrawn each frame, and the limbs falling or lying go into the third
// every frame; a limb is a capsule tested two additions an LED along its
// length. Four rows of the sky are drawn a frame, so all of it in about a
// second. Each row keeps a mask of the 4-LED columns any limb reached, and
// the composite copies the sky straight through outside them. A frame at the
// opening is about 7.2 ms on the board by the twin's estimate and 10.7 ms at
// all knobs high. Every number is an integer and the tables are built from
// integers, so the JavaScript builds the same ones and the two agree LED for
// LED. No libm call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SilverThaw {
const char* NAME = "Silver Thaw";
const char* const KNOB_LABELS[4] = {"Habit", "Trees", "Glaze", "Twigs"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t GY = 120;
constexpr int32_t TICK_US = 33333;
constexpr int MAXS = 320;
constexpr int MAXB = 6;
constexpr int MAXP = 192;
constexpr int32_t NTS[5] = {1, 2, 3, 4, 6};
constexpr int32_t HT[5] = {112, 106, 100, 94, 86};
constexpr int32_t ICE_REF = 169;
constexpr int PREWARM = 120;
constexpr int32_t GRAV = 18;

// knobs, opening where the Lab opens them
float habitK = 0.0f;
float treesK = 2.0f;
float glazeK = 0.0f;
float twigsK = 0.06f;

static int16_t SIN[1024];
static int32_t GLW[1024];
static int32_t SM[256];
static int32_t SKC[H * 3];
static int32_t SKD[H * 3];
static int32_t SKS[H * 3];

// everything the size of the stand or the frame, from PFMem
struct Big {
  uint8_t SQ[16384];
  int16_t par[MAXS];
  uint8_t tre[MAXS], dep[MAXS], st[MAXS], bod[MAXS];
  int32_t rest[MAXS], len[MAXS], wr[MAXS], w2[MAXS];
  int32_t frc[MAXS], b[MAXS], bv[MAXS], grow[MAXS];
  int32_t ax[MAXS], x0[MAXS], y0[MAXS], x1[MAXS], y1[MAXS], rwE[MAXS];
  int32_t rx0[MAXS], ry0[MAXS], rx1[MAXS], ry1[MAXS];
  int64_t kk[MAXS], SS[MAXS], M[MAXS], MX[MAXS], MY[MAXS], F[MAXS], FY[MAXS], tq[MAXS];
  uint16_t L0[W * H], L1[W * H], LB[W * H], CT[128];
  uint8_t BG[W * H * 3], IC[W * H * 3];
  int16_t out[W * H * 3];
  uint16_t rm0[H], rm1[H], rmB[H];
  uint8_t ST[W * H];
};
static Big* g = nullptr;

static int ready = 0;
static uint32_t rs = 1, bs = 1, seed = 1;
static int32_t T = 0, acc = 0, fc = 0;
static int bgOk = 0;
static int both = 1;
static uint8_t fs = 0;
static int32_t woodR = 0, woodG = 0, woodB = 0;
// knobs
static int32_t hb = 0, ntI = 2, nt = 3, iceMax = 160, tw = 0;
static int32_t hbQ = 99, twQ = 99, ntQ = 99;
// weather
static int32_t phase = 0, left = 0, wet = 0, sun = 256, am = 0, sx = 32 << 8, sy = 104 << 8, lvl = 0, calm = 0;
static int32_t dk = 0, cth = 116, el = 0, dh = 256, dA0 = 26, dA1 = 26, dw0 = 128, dw1 = 128, wm = 128, dp = 0, dr = 256;
static uint32_t cl1 = 0, cl2 = 0;
static int32_t NZ[W];
static int32_t wbuf[64];
// the stand
static int32_t n = 0;
static int32_t tbx[6], tby[6], cool[6], tE[6];
// broken limbs
static int32_t bph[MAXB], bt[MAXB], bpx[MAXB], bpy[MAXB], bvx[MAXB], bvy[MAXB], brot[MAXB], brv[MAXB];
// bits of ice
static int32_t np = 0;
static int32_t px[MAXP], py[MAXP], pvx[MAXP], pvy[MAXP], pl[MAXP], pg[MAXP];
static int32_t gl[W];
static int32_t HZ[W];
static int32_t HF[W];

static inline uint32_t rnd32() { return esp_random(); }

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int k = 0; k < 1024; k++) GLW[k] = (256 * 48) / (48 + k);
  for (int i = 0; i < 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int y = 0; y < H; y++) {
    const int32_t yy = y < GY ? y : GY - 1;
    const int32_t t = (yy * 256) / (GY - 1);
    const int32_t t2 = (t * t) >> 8;
    const int32_t t4 = (t2 * t2) >> 8;
    SKC[y * 3] = 20 + ((30 * t2) >> 8) + ((96 * t4) >> 8);
    SKC[y * 3 + 1] = 24 + ((22 * t2) >> 8) + ((44 * t4) >> 8);
    SKC[y * 3 + 2] = 56 + ((34 * t2) >> 8) + ((4 * t4) >> 8);
    SKD[y * 3] = 40 + ((40 * t) >> 8) + ((60 * t4) >> 8);
    SKD[y * 3 + 1] = 58 + ((40 * t) >> 8) + ((55 * t4) >> 8);
    SKD[y * 3 + 2] = 96 + ((30 * t) >> 8) + ((40 * t4) >> 8);
    SKS[y * 3] = 34 + ((26 * t) >> 8);
    SKS[y * 3 + 1] = 35 + ((26 * t) >> 8);
    SKS[y * 3 + 2] = 46 + ((24 * t) >> 8);
  }
  if (g)
    for (int r = 0; r < 128; r++)
      for (int d = r * r; d < (r + 1) * (r + 1) && d < 16384; d++) g->SQ[d] = (uint8_t)r;
}

static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

static inline uint32_t hash(uint32_t a, uint32_t b) {
  uint32_t h = (a * 0x9e3779b1u) ^ (b * 0x85ebca77u);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return h;
}

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rn(int32_t m) { return (int32_t)((rnd() >> 8) % (uint32_t)m); }
static inline uint32_t rndB() {
  uint32_t x = bs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  bs = x;
  return x;
}
static inline int32_t rnB(int32_t m) { return (int32_t)((rndB() >> 8) % (uint32_t)m); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static void setKnobs() {
  hb = knob256(habitK, -256, 256);
  const int32_t k = (knob256(treesK, 0, 1024) + 128) >> 8;
  ntI = k > 4 ? 4 : k;
  const int32_t gz = knob256(glazeK, -256, 256) + 256;
  iceMax = 31 + ((gz * 276) >> 9);
  tw = knob256(twigsK, -256, 256);
}

static int32_t addSeg(int32_t p, int32_t t, int32_t d, int32_t rest, int32_t len, int32_t wr) {
  const int32_t i = n++;
  g->par[i] = (int16_t)p;
  g->tre[i] = (uint8_t)t;
  g->dep[i] = (uint8_t)d;
  g->rest[i] = rest;
  g->len[i] = len;
  g->wr[i] = wr;
  g->w2[i] = d == 0 ? 5 : d == 1 ? 8 : 10 + 2 * d;
  g->b[i] = 0;
  g->bv[i] = 0;
  g->grow[i] = 256;
  g->st[i] = 0;
  g->bod[i] = 0;
  return i;
}

static inline int32_t iceMass(int32_t L4, int32_t rw4, int32_t ro4) {
  return L4 * ((9 * (ro4 * ro4 - rw4 * rw4)) >> 3);
}

static void temper(int32_t first, int32_t b01) {
  for (int32_t i = n - 1; i >= first; i--) {
    const int32_t rw4 = g->wr[i] >> 4;
    const int32_t ro4 = (g->wr[i] + ICE_REF) >> 4;
    g->M[i] += iceMass(g->len[i] >> 4, rw4, ro4);
    const int32_t p = g->par[i];
    if (p >= 0) g->M[p] += g->M[i];
  }
  for (int32_t i = first; i < n; i++) {
    const int32_t d = g->dep[i];
    const int64_t tc = g->M[i] * g->len[i];
    const int32_t bend = d == 0 ? 300 + ((b01 * 1100) >> 9) : d == 1 ? 700 + ((b01 * 1500) >> 9)
      : 1100 + 150 * (d - 2) + ((b01 * (1900 + 250 * (d - 2))) >> 9);
    const int64_t k = tc / bend;
    g->kk[i] = k < 1 ? 1 : k;
    const int32_t safe = ((345 + ((b01 * 138) >> 8) + ((b01 * b01 * 345) >> 18)) * (d == 1 ? 333 : d < 4 ? 256 : 256 + 96 * (d - 3))) >> 8;
    const int32_t jit = 150 + rnB(153);
    g->SS[i] = ((tc * safe) / 256) * jit / 256;
  }
}

static void buildStand() {
  nt = NTS[ntI];
  const int32_t budget = MAXS / nt;
  const int32_t tw01 = tw + 256;
  const int32_t D = 2 + ((tw01 * 3 + 256) >> 9);
  const int32_t p3 = 40 + ((tw01 * 100) >> 9);
  n = 0;
  const int32_t span = (W << 8) / nt;
  for (int32_t t = 0; t < nt; t++) {
    bs = hash(seed, (uint32_t)(101 + t)) | 1u;
    int32_t x = span * t + (span >> 1) + (((rnB(257) - 128) * span) >> 10);
    if (x < (5 << 8)) x = 5 << 8;
    if (x > (59 << 8)) x = 59 << 8;
    tbx[t] = x;
    tby[t] = (GY + 2) << 8;
    cool[t] = 0;
    int32_t hbT = hb + rnB(161) - 80;
    hbT = hbT < -256 ? -256 : hbT > 256 ? 256 : hbT;
    const int32_t b01 = 256 - hbT;
    const int32_t ht = (HT[ntI] * (184 + rnB(96))) >> 8;
    const int32_t lr = 184 + ((b01 * 10) >> 9) + ((tw * 32) >> 8);
    const int32_t lead = 208 + ((b01 * 16) >> 9);
    const int32_t leadP = 64 + ((b01 * 384) >> 9);
    int32_t sum = 0;
    int32_t term = 256;
    for (int32_t k = 0; k <= D; k++) {
      sum += term;
      term = (term * ((lead * leadP + lr * (512 - leadP)) >> 9)) >> 8;
    }
    const int32_t L0 = (int32_t)(((int64_t)ht * 65536 * (200 + rnB(72))) / ((int64_t)sum * 256));
    const int32_t R0 = ((450 - ((b01 * 210) >> 9)) * ht) / 100;
    const int32_t spread = 6400 - ((b01 * 2400) >> 9);
    const int32_t lat = 9000 - ((b01 * 1600) >> 9);
    const int32_t first = n;
    g->ax[first] = -16384 + rnB(1601) - 800;
    addSeg(-1, t, 0, g->ax[first] + 16384, L0, R0);
    for (int32_t q = first; q < n; q++) {
      const int32_t d = g->dep[q];
      if (d >= D || g->len[q] < 400) continue;
      if (n - first >= budget) break;
      const int32_t nk = rnB(256) < p3 ? 3 : 2;
      const int32_t leader = rnB(512) < leadP ? 1 : 0;
      int32_t side = rnB(2) ? 1 : -1;
      for (int32_t k = 0; k < nk; k++) {
        if (n - first >= budget) break;
        int32_t a, lk, rk;
        const int32_t jit = 192 + rnB(128);
        const int32_t wob = rnB(801) - 400;
        if (leader) {
          if (k == 0) {
            a = wob;
            lk = lead + rnB(21) - 10;
            rk = 210;
          } else {
            a = side * ((lat * jit) >> 8) + wob;
            side = -side;
            lk = 150 + rnB(41);
            rk = 150;
          }
        } else {
          const int32_t sp = (spread * jit) >> 8;
          const int32_t nar = (sp * (64 + rnB(128))) >> 8;
          a = (nk == 2 ? (k == 0 ? -side * nar : side * sp) : k == 0 ? -sp : k == 2 ? sp : 0) + wob;
          lk = lr + rnB(41) - 20;
          rk = nk == 2 ? 189 : 159;
        }
        const int32_t off = g->ax[q] + a + 16384;
        const int32_t lim = 13000;
        if (off > lim) a -= (off - lim) >> 1;
        if (off < -lim) a -= (off + lim) >> 1;
        int32_t wr = (g->wr[q] * rk) >> 8;
        if (wr < 72) wr = 72;
        const int32_t c = addSeg(q, t, d + 1, a, (g->len[q] * lk) >> 8, wr);
        g->ax[c] = g->ax[q] + a;
      }
    }
    for (int32_t i = first; i < n; i++) g->M[i] = 0;
    temper(first, b01);
  }
}

static void physics() {
  for (int32_t i = 0; i < n; i++) {
    if (g->st[i]) continue;
    const int32_t p = g->par[i];
    int32_t a, x0, y0;
    if (p < 0) {
      a = -16384 + g->rest[i] + g->b[i];
      x0 = tbx[g->tre[i]];
      y0 = tby[g->tre[i]];
    } else {
      a = g->ax[p] + g->rest[i] + g->b[i];
      x0 = g->x1[p];
      y0 = g->y1[p];
    }
    const int32_t gr = g->grow[i];
    const int32_t L = (g->len[i] * gr) >> 8;
    g->ax[i] = a;
    g->x0[i] = x0;
    g->y0[i] = y0;
    g->x1[i] = x0 + ((L * cosA(a)) >> 14);
    g->y1[i] = y0 + ((L * sinA(a)) >> 14);
    g->rwE[i] = (g->wr[i] * (128 + (gr >> 1))) >> 8;
    g->M[i] = 0;
    g->MX[i] = 0;
    g->MY[i] = 0;
    g->F[i] = 0;
    g->FY[i] = 0;
  }
  const int32_t dmp = calm > 0 ? 64 : 10;
  for (int32_t i = n - 1; i >= 0; i--) {
    if (g->st[i]) continue;
    const int32_t t = g->tre[i];
    const int32_t L4 = ((g->len[i] * g->grow[i]) >> 8) >> 4;
    const int32_t rw4 = g->rwE[i] >> 4;
    const int32_t ro4 = (g->rwE[i] + ((iceMax * (g->frc[i] >> 4)) >> 12)) >> 4;
    const int32_t m = iceMass(L4, rw4, ro4);
    const int32_t cx = (g->x0[i] + g->x1[i]) >> 1;
    const int32_t cy = (g->y0[i] + g->y1[i]) >> 1;
    const int32_t f = (L4 * ro4 * tE[t]) >> 6;
    g->M[i] += m;
    g->MX[i] += (int64_t)m * cx;
    g->MY[i] += (int64_t)m * cy;
    g->F[i] += f;
    g->FY[i] += (int64_t)f * cy;
    const int64_t tq = g->MX[i] - g->M[i] * g->x0[i] - (g->FY[i] - g->F[i] * g->y0[i]);
    g->tq[i] = tq;
    const int32_t p = g->par[i];
    if (p >= 0) {
      g->M[p] += g->M[i];
      g->MX[p] += g->MX[i];
      g->MY[p] += g->MY[i];
      g->F[p] += g->F[i];
      g->FY[p] += g->FY[i];
    }
    int64_t tg64 = tq / g->kk[i];
    const int32_t tg = tg64 < -12000 ? -12000 : tg64 > 12000 ? 12000 : (int32_t)tg64;
    int32_t v = g->bv[i] + (((tg - g->b[i]) * g->w2[i]) >> 8);
    v -= (v * dmp) / 256;
    g->bv[i] = v;
    int32_t b = g->b[i] + v;
    b = b < -14000 ? -14000 : b > 14000 ? 14000 : b;
    g->b[i] = b;
  }
}

static void addBit(int32_t x, int32_t y, int32_t vx, int32_t vy, int32_t life) {
  if (np >= MAXP) return;
  const int32_t k = np++;
  px[k] = x;
  py[k] = y;
  pvx[k] = vx;
  pvy[k] = vy;
  pl[k] = life;
  pg[k] = ((GY + 1) << 8) + rn(1280);
}

static void snap(int32_t i) {
  int32_t k = -1;
  for (int32_t j = 0; j < MAXB; j++)
    if (bph[j] == 0) {
      k = j;
      break;
    }
  if (k < 0) return;
  const int64_t Mi = g->M[i];
  const int32_t cx = Mi > 0 ? (int32_t)(g->MX[i] / Mi) : (g->x0[i] + g->x1[i]) >> 1;
  const int32_t cy = Mi > 0 ? (int32_t)(g->MY[i] / Mi) : (g->y0[i] + g->y1[i]) >> 1;
  g->st[i] = 1;
  g->bod[i] = (uint8_t)k;
  for (int32_t j = i + 1; j < n; j++) {
    const int32_t p = g->par[j];
    if (p >= i && g->st[p] == 1 && g->bod[p] == k && g->st[j] == 0) {
      g->st[j] = 1;
      g->bod[j] = (uint8_t)k;
    }
  }
  for (int32_t j = i; j < n; j++) {
    if (g->st[j] != 1 || g->bod[j] != k) continue;
    g->rx0[j] = g->x0[j] - cx;
    g->ry0[j] = g->y0[j] - cy;
    g->rx1[j] = g->x1[j] - cx;
    g->ry1[j] = g->y1[j] - cy;
  }
  bph[k] = 1;
  bt[k] = 0;
  bpx[k] = cx;
  bpy[k] = cy;
  bvx[k] = rn(61) - 30;
  bvy[k] = 0;
  brot[k] = 0;
  brv[k] = (g->tq[i] > 0 ? 1 : -1) * (180 + rn(160));
  for (int q = 0; q < 4; q++) {
    const int32_t vx = rn(161) - 80;
    const int32_t vy = -rn(120);
    const int32_t life = 40 + rn(30);
    addBit(g->x0[i], g->y0[i], vx, vy, life);
  }
  cool[g->tre[i]] = 45;
}

static void bodies() {
  for (int32_t k = 0; k < MAXB; k++) {
    const int32_t ph = bph[k];
    if (ph == 0) continue;
    bt[k]++;
    if (ph == 1) {
      bvy[k] += GRAV;
      bpx[k] += bvx[k];
      bpy[k] += bvy[k];
      brot[k] += brv[k];
      const int32_t c = cosA(brot[k]);
      const int32_t sn = sinA(brot[k]);
      int32_t ymax = -(1 << 30);
      int32_t ymin = 1 << 30;
      for (int32_t j = 0; j < n; j++) {
        if (g->st[j] != 1 || g->bod[j] != k) continue;
        g->x0[j] = bpx[k] + ((g->rx0[j] * c - g->ry0[j] * sn) >> 14);
        g->y0[j] = bpy[k] + ((g->rx0[j] * sn + g->ry0[j] * c) >> 14);
        g->x1[j] = bpx[k] + ((g->rx1[j] * c - g->ry1[j] * sn) >> 14);
        g->y1[j] = bpy[k] + ((g->rx1[j] * sn + g->ry1[j] * c) >> 14);
        const int32_t a = g->y0[j] > g->y1[j] ? g->y0[j] : g->y1[j];
        const int32_t b = g->y0[j] < g->y1[j] ? g->y0[j] : g->y1[j];
        if (a > ymax) ymax = a;
        if (b < ymin) ymin = b;
      }
      if (ymax >= ((GY + 2) << 8)) {
        bph[k] = 2;
        bt[k] = 0;
        const int32_t span = ymax - ymin + 256;
        for (int32_t j = 0; j < n; j++) {
          if (g->st[j] != 1 || g->bod[j] != k) continue;
          const int32_t ice = (iceMax * (g->frc[j] >> 4)) >> 12;
          if (ice > 40 && np < MAXP) {
            const int32_t mx = (g->x0[j] + g->x1[j]) >> 1;
            const int32_t my = (g->y0[j] + g->y1[j]) >> 1;
            const int32_t nb = ice > 160 ? 2 : 1;
            for (int32_t q = 0; q < nb; q++) {
              const int32_t vx = rn(241) - 120;
              const int32_t vy = -60 - rn(160);
              const int32_t life = 30 + rn(40);
              addBit(mx, my < (GY << 8) ? my : (GY << 8), vx, vy, life);
            }
          }
          g->frc[j] = g->frc[j] / 3;
          g->rx0[j] = g->y0[j];
          g->ry0[j] = ((GY + 1) << 8) + ((g->y0[j] - ymin) * 1024) / span;
          g->rx1[j] = g->y1[j];
          g->ry1[j] = ((GY + 1) << 8) + ((g->y1[j] - ymin) * 1024) / span;
        }
      }
    } else if (ph == 2) {
      const int32_t t = bt[k] > 8 ? 8 : bt[k];
      for (int32_t j = 0; j < n; j++) {
        if (g->st[j] != 1 || g->bod[j] != k) continue;
        g->y0[j] = g->rx0[j] + (((g->ry0[j] - g->rx0[j]) * t) >> 3);
        g->y1[j] = g->rx1[j] + (((g->ry1[j] - g->rx1[j]) * t) >> 3);
      }
      if (bt[k] >= 8) {
        bph[k] = 3;
        bt[k] = 0;
      }
    } else if (bt[k] >= 330) {
      for (int32_t j = 0; j < n; j++) {
        if (g->st[j] != 1 || g->bod[j] != k) continue;
        g->st[j] = 0;
        g->grow[j] = 0;
        g->frc[j] = 0;
        g->b[j] = 0;
        g->bv[j] = 0;
      }
      bph[k] = 0;
    }
  }
}

static void bits() {
  int32_t w = 0;
  for (int32_t k = 0; k < np; k++) {
    int32_t vy = pvy[k] + GRAV;
    int32_t vx = pvx[k];
    const int32_t x = px[k] + vx;
    int32_t y = py[k] + vy;
    int32_t l = pl[k] - 1;
    if (y >= pg[k] && vy > 0) {
      y = pg[k];
      if (vy > 90) {
        vy = -(vy / 3);
        vx = vx / 2;
      } else {
        const int32_t gx = x >> 8;
        if (gx >= 0 && gx < W) gl[gx] = gl[gx] + 40 > 255 ? 255 : gl[gx] + 40;
        l = 0;
      }
    }
    if (l <= 0 || x < -256 || x >= (W << 8)) continue;
    px[w] = x;
    py[w] = y;
    pvx[w] = vx;
    pvy[w] = vy;
    pl[w] = l;
    pg[w] = pg[k];
    w++;
  }
  np = w;
}

static void weather() {
  left--;
  if (left <= 0) {
    phase ^= 1;
    left = phase ? (50 + rn(40)) * 30 : (40 + rn(30)) * 30;
    if (phase) dk = (dk + 32 + rn(33)) % 97;
    else cth = 80 + rn(91);
  }
  const int32_t tg = phase ? 256 : 0;
  if (wet < tg) wet++;
  else if (wet > tg) wet--;
  sun = 256 - wet;
  const int32_t was = dp >> 8;
  dp += dr;
  if (dp >= 6750 << 8) dp -= 6750 << 8;
  const int32_t ts = dp >> 8;
  if (was < 5850 && ts >= 5850) {
    dh = 190 + rn(67);
    dA0 = dA1;
    dA1 = 16 + rn(13);
    dw0 = dw1;
    dw1 = rn(257);
    dr = 192 + rn(44);
  }
  const int32_t pn = ts < 5850 ? 256 : ((ts - 5850) * 256) / 900;
  const int32_t A = dA0 + (((dA1 - dA0) * pn) >> 8);
  wm = dw0 + (((dw1 - dw0) * pn) >> 8);
  const int32_t di = ts < 5850 ? (ts * 512) / 5850 : 512 + ((ts - 5850) * 512) / 900;
  const int32_t se = SIN[di];
  el = se > 0 ? (se * dh) >> 14 : 0;
  am = se > 0 ? SIN[(di + 256) & 1023] >> 6 : 0;
  sx = (32 << 8) - ((SIN[(di + 256) & 1023] * A) >> 6);
  sy = (108 << 8) - (se > 0 ? (se * 80 * dh) >> 14 : (se * 24) >> 6);
  int32_t wd = (SIN[((T & 1023) * 7) & 1023] + (SIN[((T & 1023) * 3 + 300) & 1023] >> 1)) >> 6;
  wd = (wd * (48 + wet)) >> 8;
  wbuf[T & 63] = wd;
  const int32_t cv = 14 + ((wd < 0 ? -wd : wd) >> 4);
  cl1 += (uint32_t)cv;
  cl2 += (uint32_t)(cv + (cv >> 1));
  for (int32_t t = 0; t < nt; t++) tE[t] = wbuf[(T - (tbx[t] >> 10)) & 63];
}

static void glaze() {
  int32_t sum = 0;
  int32_t cnt = 0;
  for (int32_t i = 0; i < n; i++) {
    if (g->st[i]) continue;
    int32_t f = g->frc[i];
    if (wet > 0) {
      const int32_t c = cosA(g->ax[i]);
      const int32_t cf = 160 + (((c < 0 ? -c : c) * 96) >> 14);
      f += (wet * cf) >> 11;
    }
    if (sun > 0) {
      f -= (sun * (16 + el)) >> 12;
      if (g->grow[i] == 256 && f > 8192) {
        const int32_t pr = (sun * (f >> 8)) >> 11;
        if ((int32_t)(hash((uint32_t)(i * 977 + 13), (uint32_t)T) & 65535) < pr) {
          const int32_t ice = (iceMax * (f >> 4)) >> 12;
          const int32_t nb = 1 + (((g->len[i] >> 8) * ice) >> 9);
          for (int32_t q = 0; q < nb && q < 4; q++) {
            const int32_t u = rn(257);
            const int32_t vx = rn(61) - 30;
            const int32_t vy = rn(40);
            addBit(g->x0[i] + (((g->x1[i] - g->x0[i]) * u) >> 8), g->y0[i] + (((g->y1[i] - g->y0[i]) * u) >> 8), vx, vy, 90);
          }
          f >>= 2;
        }
      }
    }
    f = f < 0 ? 0 : f > 65535 ? 65535 : f;
    g->frc[i] = f;
    sum += f;
    cnt++;
  }
  lvl = cnt ? sum / cnt : 0;
  for (int32_t i = 0; i < n; i++) {
    if (g->st[i] || g->dep[i] == 0 || g->grow[i] != 256) continue;
    const int32_t t = g->tre[i];
    if (cool[t] > 0) continue;
    const int64_t tq = g->tq[i];
    if ((tq < 0 ? -tq : tq) > g->SS[i]) {
      snap(i);
      break;
    }
  }
  for (int32_t t = 0; t < nt; t++)
    if (cool[t] > 0) cool[t]--;
  if ((T & 1) == 0) {
    for (int32_t i = 0; i < n; i++) {
      if (g->st[i] || g->grow[i] >= 256) continue;
      const int32_t p = g->par[i];
      if (p < 0 || (g->st[p] == 0 && g->grow[p] == 256)) g->grow[i]++;
    }
  }
  for (int32_t x = 0; x < W; x++) gl[x] -= (gl[x] + 127) >> 7;
}

static void step() {
  T++;
  weather();
  physics();
  glaze();
  bodies();
  bits();
  if (calm > 0) calm--;
}

static void rebuild() {
  const int32_t keep = ready ? lvl : 52000;
  for (int32_t k = 0; k < MAXB; k++) bph[k] = 0;
  buildStand();
  for (int32_t i = 0; i < n; i++) g->frc[i] = keep;
  calm = 30;
  both = 1;
}

static void first() {
  rs = rnd32() ^ 0x5bd1e995u;
  if (!rs) rs = 1;
  seed = rnd32() | 1u;
  phase = 0;
  left = (38 + rn(14)) * 30;
  wet = 0;
  sun = 256;
  int32_t h = 0;
  for (int32_t x = 0; x < W; x++) {
    h += rn(5) - 2;
    h = h < -3 ? -3 : h > 3 ? 3 : h;
    HZ[x] = GY - 6 + h - (int32_t)(hash(seed, (uint32_t)x) & 1);
  }
  // a farther ridge, slow hills drawn from the seed alone
  int32_t f = 0, fv = 0;
  for (int32_t x = 0; x < W; x++) {
    fv += (int32_t)(hash(seed, 4096u + (uint32_t)x) % 3u) - 1;
    fv = fv < -1 ? -1 : fv > 1 ? 1 : fv;
    f += fv;
    f = f < -5 ? -5 : f > 5 ? 5 : f;
    HF[x] = GY - 14 + f;
  }
  dk = rn(97);
  cth = 80 + rn(91);
  dh = 190 + rn(67);
  dA1 = 16 + rn(13);
  dA0 = dA1;
  dw1 = rn(257);
  dw0 = dw1;
  dr = 192 + rn(44);
  dp = (int32_t)(hash(seed, 17) % 6750u) << 8;
  cl1 = (hash(seed, 11) & 0xfffffu) << 8;
  cl2 = (hash(seed, 13) & 0xfffffu) << 8;
}

void setup() {
  if (!g) g = (Big*)PFMem::alloc(sizeof(Big));
  if (!g) return;
  memset(g->ST, 0, sizeof(g->ST));
  memset(g->L0, 0, sizeof(g->L0));
  memset(g->L1, 0, sizeof(g->L1));
  memset(g->LB, 0, sizeof(g->LB));
  memset(g->rm0, 0, sizeof(g->rm0));
  memset(g->rm1, 0, sizeof(g->rm1));
  memset(g->rmB, 0, sizeof(g->rmB));
  fs = 0;
  both = 1;
  consts();
  ready = 0;
  hbQ = twQ = ntQ = 99;
  T = 0;
  acc = 0;
  fc = 0;
  bgOk = 0;
  np = 0;
  n = 0;
  calm = 0;
  for (int k = 0; k < MAXB; k++) bph[k] = 0;
  for (int x = 0; x < W; x++) gl[x] = 0;
  for (int k = 0; k < 64; k++) wbuf[k] = 0;
  for (int t = 0; t < 6; t++) tE[t] = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &habitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &treesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &glazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &twigsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!g) return;
  setKnobs();
  const int32_t hq = (hb + 32) >> 6;
  const int32_t wq = (tw + 32) >> 6;
  if (!ready) first();
  if (hq != hbQ || wq != twQ || ntI != ntQ) {
    hbQ = hq;
    twQ = wq;
    ntQ = ntI;
    hb = hq << 6;
    tw = wq << 6;
    rebuild();
    if (!ready)
      for (int t = 0; t < PREWARM; t++) step();
    ready = 1;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK_US) {
    acc -= TICK_US;
    step();
  }
}

static void capsule(uint16_t* LA, uint16_t* rm, int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t len4, int32_t rw, int32_t ro, int32_t fade, int32_t ia) {
  const int32_t rw4 = rw >> 4;
  const int32_t ro4 = ro >> 4;
  int32_t RR = ro4 + 8;
  if (RR > 127) RR = 127;
  const int32_t R = RR << 4;
  int32_t by0 = ((y0 < y1 ? y0 : y1) - R) >> 8;
  int32_t by1 = ((y0 > y1 ? y0 : y1) + R) >> 8;
  if (by0 < 0) by0 = 0;
  if (by1 > H - 1) by1 = H - 1;
  int32_t gx0 = ((x0 < x1 ? x0 : x1) - R) >> 8;
  int32_t gx1 = ((x0 > x1 ? x0 : x1) + R) >> 8;
  if (gx0 < 0) gx0 = 0;
  if (gx1 > W - 1) gx1 = W - 1;
  if (gx0 > gx1 || by0 > by1) return;
  uint16_t* CT = g->CT;
  const int32_t cW = rw4 * 32 > 255 ? 255 : rw4 * 32;
  const int32_t cO = ro4 * 32 > 255 ? 255 : ro4 * 32;
  const int32_t fa = (fade * ia) >> 8;
  for (int32_t d = 0; d <= RR; d++) {
    int32_t cw = (rw4 + 8 - d) * 16;
    cw &= ~(cw >> 31);
    int32_t t = cw - cW;
    cw -= t & ~(t >> 31);
    int32_t co = (ro4 + 8 - d) * 16;
    co &= ~(co >> 31);
    t = co - cO;
    co -= t & ~(t >> 31);
    CT[d] = (uint16_t)((((co * fa) >> 8) << 8) | ((cw * fade) >> 8));
  }
  const int32_t ex = x1 - x0;
  const int32_t ey = y1 - y0;
  const int32_t dx = ex >> 4;
  const int32_t dy = ey >> 4;
  const int32_t L = len4;
  const int32_t ux = L > 0 ? (dx * 4096) / L : 4096;
  const int32_t uy = L > 0 ? (dy * 4096) / L : 0;
  const int32_t Lu = L << 12;
  const bool steep = ey > 256 || ey < -256;
  const int32_t sl = steep ? (int32_t)(((int64_t)ex * 65536) / ey) : 0;
  const int32_t lo = ey < 0 ? ey : 0;
  const int32_t hi = ey < 0 ? 0 : ey;
  const int32_t HW = steep ? (R * L) / (dy < 0 ? -dy : dy) + 64 : 0;
  const uint8_t* SQ = g->SQ;
  for (int32_t y = by0; y <= by1; y++) {
    const int32_t yc = (y << 8) + 128;
    int32_t xa = gx0, xb = gx1;
    if (steep) {
      int32_t oa = yc - R - y0;
      int32_t ob = yc + R - y0;
      oa = oa < lo ? lo : oa > hi ? hi : oa;
      ob = ob < lo ? lo : ob > hi ? hi : ob;
      const int32_t xq = x0 + (int32_t)(((int64_t)oa * sl) >> 16);
      const int32_t xr = x0 + (int32_t)(((int64_t)ob * sl) >> 16);
      const int32_t u = ((xq < xr ? xq : xr) - R - 128) >> 8;
      const int32_t v = ((xq > xr ? xq : xr) + R - 128) >> 8;
      const int32_t xm = x0 + (int32_t)(((int64_t)(yc - y0) * sl) >> 16);
      const int32_t um = (xm - HW - 128) >> 8;
      const int32_t vm = (xm + HW - 128) >> 8;
      xa = u > xa ? u : xa;
      xa = um > xa ? um : xa;
      xb = v < xb ? v : xb;
      xb = vm < xb ? vm : xb;
    }
    if (xa > xb) continue;
    rm[y] |= (uint16_t)((2u << (xb >> 2)) - (1u << (xa >> 2)));
    const int32_t cy = (yc - y0) >> 4;
    const int32_t cx = ((xa << 8) + 128 - x0) >> 4;
    int32_t al = cx * ux + cy * uy;
    int32_t ac = cy * ux - cx * uy;
    const int32_t al1 = al + (xb - xa) * (ux << 4);
    uint16_t* row = LA + y * W;
    const int32_t sa = uy << 4;
    if (al >= 0 && al <= Lu && al1 >= 0 && al1 <= Lu) {
      for (int32_t x = xa; x <= xb; x++, ac -= sa) {
        const int32_t m = ac >> 31;
        int32_t a4 = ((ac ^ m) - m) >> 12;
        a4 = a4 < RR ? a4 : RR;
        const uint16_t v = CT[a4];
        const uint16_t o = row[x];
        row[x] = v > o ? v : o;
      }
      continue;
    }
    const int32_t sb = ux << 4;
    for (int32_t x = xa; x <= xb; x++, al += sb, ac -= sa) {
      int32_t e = al - Lu;
      int32_t t = -al - e;
      e += t & ~(t >> 31);
      e &= ~(e >> 31);
      const int32_t e4 = e >> 12;
      const int32_t m = ac >> 31;
      const int32_t a4 = ((ac ^ m) - m) >> 12;
      int32_t d2 = e4 * e4 + a4 * a4;
      d2 = d2 > 16383 ? 16383 : d2;
      int32_t d = SQ[d2];
      d = d < RR ? d : RR;
      const uint16_t v = CT[d];
      const uint16_t o = row[x];
      row[x] = v > o ? v : o;
    }
  }
}

// The cloud deck along one row, 0..255: a wide layer of cells 32 LED by 16 and a finer one
// of 16 by 8, each a smooth blend of hashed corners, drifting at their own pace.
static void cloudRow(int32_t y) {
  const int32_t iy = y >> 4;
  const int32_t ty = SM[(y & 15) << 4];
  const uint32_t ky = seed ^ ((uint32_t)iy * 0x632be5u);
  const uint32_t ky1 = seed ^ ((uint32_t)(iy + 1) * 0x632be5u);
  const int32_t iz = y >> 3;
  const int32_t tz = SM[(y & 7) << 5];
  const uint32_t kz = seed ^ ((uint32_t)iz * 0x2545f49u) ^ 0x5bd1e995u;
  const uint32_t kz1 = seed ^ ((uint32_t)(iz + 1) * 0x2545f49u) ^ 0x5bd1e995u;
  uint32_t ca = 0xffffffffu, cb = 0xffffffffu;
  int32_t a0 = 0, a1 = 0, b0 = 0, b1 = 0;
  int32_t c0 = 0, c1 = 0, d0 = 0, d1 = 0;
  for (int32_t x = 0; x < W; x++) {
    const uint32_t X = ((uint32_t)x << 8) + 128u + cl1;
    const uint32_t ix = X >> 13;
    if (ix != ca) {
      ca = ix;
      a0 = (int32_t)(hash(ix, ky) & 255);
      a1 = (int32_t)(hash(ix + 1, ky) & 255);
      b0 = (int32_t)(hash(ix, ky1) & 255);
      b1 = (int32_t)(hash(ix + 1, ky1) & 255);
    }
    const int32_t fx = SM[(X >> 5) & 255];
    const int32_t top = a0 + (((a1 - a0) * fx) >> 8);
    const int32_t bot = b0 + (((b1 - b0) * fx) >> 8);
    const int32_t n1 = top + (((bot - top) * ty) >> 8);
    const uint32_t Z = ((uint32_t)x << 8) + 128u + cl2;
    const uint32_t iw = Z >> 12;
    if (iw != cb) {
      cb = iw;
      c0 = (int32_t)(hash(iw, kz) & 255);
      c1 = (int32_t)(hash(iw + 1, kz) & 255);
      d0 = (int32_t)(hash(iw, kz1) & 255);
      d1 = (int32_t)(hash(iw + 1, kz1) & 255);
    }
    const int32_t fz = SM[(Z >> 4) & 255];
    const int32_t tp = c0 + (((c1 - c0) * fz) >> 8);
    const int32_t bt2 = d0 + (((d1 - d0) * fz) >> 8);
    const int32_t n2 = tp + (((bt2 - tp) * tz) >> 8);
    int32_t v = (n1 * 170 + n2 * 86) >> 8;
    v = 128 + (v - 128) * 2;
    NZ[x] = SM[v < 0 ? 0 : v > 255 ? 255 : v];
  }
}

static void background(int32_t y) {
  uint8_t* BG = g->BG;
  uint8_t* IC = g->IC;
  const int32_t eh = 256 - el;
  const int32_t sx4 = sx >> 4;
  const int32_t sy4 = sy >> 4;
  const int32_t yy = y < GY ? y : GY - 1;
  const int32_t mo = am > 0 ? am : 0;
  const int32_t pm = am < 0 ? -am : 0;
  int32_t kr = (((SKC[yy * 3] * eh + SKD[yy * 3] * el) >> 8) * (208 + ((wm * 96) >> 8))) >> 8;
  int32_t kg = (SKC[yy * 3 + 1] * eh + SKD[yy * 3 + 1] * el) >> 8;
  int32_t kb = (((SKC[yy * 3 + 2] * eh + SKD[yy * 3 + 2] * el) >> 8) * (304 - ((wm * 96) >> 8))) >> 8;
  const int32_t ht = (yy * 256) / (GY - 1);
  kr += ((pm * 28 - mo * 6) * ht) >> 16;
  kg += ((pm * 14 + mo * 10) * ht) >> 16;
  kb += ((mo * 30 - pm * 24) * ht) >> 16;
  kb = kb < 0 ? 0 : kb;
  const int32_t sl = 240 + ((el * 300) >> 8);
  const int32_t tq = (yy * yy * yy) >> 13;   // close over the woods, faint above
  const int32_t ng = (eh * eh * 3) >> 10;
  const int32_t tr = ((SKS[yy * 3] * sl) >> 8) + ((ng * (24 + tq)) >> 8);
  const int32_t tg = ((SKS[yy * 3 + 1] * sl) >> 8) + ((ng * (10 + (tq >> 1))) >> 8);
  const int32_t tb = ((SKS[yy * 3 + 2] * sl) >> 8) + ((ng * (4 + (tq >> 3))) >> 8);
  const int32_t gR = 250 - ((el * 20) >> 8);
  const int32_t gG = 130 + ((el * 80) >> 8) + ((wm * 40) >> 8);
  const int32_t gB = 90 + ((el * 130) >> 8) - ((wm * 40) >> 8);
  const int32_t dy = (y << 4) + 8 - sy4;
  const int32_t fr = y < 72 ? 256 : y >= GY ? 96 : 96 + ((GY - y) * 160) / 48;
  cloudRow(y);
  const int32_t dkk = 180 - dk;
  const int32_t lk = 150 - (dk >> 1);
  const int32_t ct = cth + ((am * 40) >> 8);
  const int32_t gs = 256 - (mo >> 1);
  // the glaze's own colour, the same along the row but for the sun's pull
  const int32_t lr0 = 72 + ((el * 80) >> 8), lg0 = 84 + ((el * 78) >> 8), lb0 = 112 + ((el * 66) >> 8);
  const int32_t pR = 200 - ((el * 40) >> 8), pG = 170 - ((el * 10) >> 8), pB = 40 + ((el * 90) >> 8);
  // a cloud's colour, the same along the row but for the sun's glow
  const int32_t lr1 = 16 + ((el * 90) >> 8) + ((eh * 60) >> 8);
  const int32_t lg1 = 16 + ((el * 98) >> 8) + ((eh * 26) >> 8);
  const int32_t lb1 = 28 + ((el * 100) >> 8) + ((eh * 40) >> 8);
  // the snow's light from the sky, the same along the row
  const int32_t hr = ((((kr * sun + tr * wet) >> 8) * 180) >> 8) + 14;
  const int32_t hg = ((((kg * sun + tg * wet) >> 8) * 180) >> 8) + 16;
  const int32_t hbb = ((((kb * sun + tb * wet) >> 8) * 180) >> 8) + 24;
  // Most frames are all clear or all storm: the other half of the sky would be weighed by
  // zero, so it is left out; where both are in, the two are mixed exactly as the JS does.
  for (int32_t x = 0; x < W; x++) {
    const int32_t q = (y * W + x) * 3;
    int32_t r, gc, b;
    const int32_t dx = (x << 4) + 8 - sx4;
    const int32_t d2 = dx * dx + dy * dy;
    const int32_t nz = NZ[x];
    int32_t cs = (nz - ct) * 3;
    cs = cs < 0 ? 0 : cs > 255 ? 255 : cs;
    int32_t lit;
    if (wet == 0) {
      lit = 256 - ((cs * 200) >> 8);
    } else {
      int32_t mL = lk + 105 + (nz - 128) * 2;
      mL = mL < 30 ? 30 : mL;
      lit = (sun * (256 - ((cs * 200) >> 8)) + wet * mL) >> 8;
    }
    int32_t gw = 0;
    if (sun > 0) {
      int32_t k = ((d2 >> 10) * gs) >> 8;
      if (k > 1023) k = 1023;
      gw = GLW[k];
      if (k < 2) gw = -gw - 1;   // marks the sun's own disc
    }
    if (y < GY) {
      int32_t cr = 0, cg = 0, cb = 0, sr = 0, sg = 0, sb = 0;
      if (wet > 0) {
        int32_t m = dkk + ((nz * 200) >> 8);
        m = 256 + (((m - 256) * fr) >> 8);
        sr = (tr * m) >> 8;
        sg = (tg * m) >> 8;
        sb = (tb * m) >> 8;
      }
      if (sun > 0) {
        const bool disc = gw < 0;
        const int32_t gv = disc ? -gw - 1 : gw;
        cr = kr + ((gv * gR) >> 8);
        cg = kg + ((gv * gG) >> 8);
        cb = kb + ((gv * gB) >> 8);
        if (disc) {
          cr += 120;
          cg += 110;
          cb += 90;
        }
        const int32_t cov = (cs * fr) >> 8;
        const int32_t lr = lr1 + ((gv * (gR - 20)) >> 8);
        const int32_t lg = lg1 + ((gv * (gG - 20)) >> 8);
        const int32_t lb = lb1 + ((gv * gB) >> 8);
        cr += ((lr - cr) * cov) >> 8;
        cg += ((lg - cg) * cov) >> 8;
        cb += ((lb - cb) * cov) >> 8;
      }
      if (wet == 0) {
        r = cr;
        gc = cg;
        b = cb;
      } else if (sun == 0) {
        r = sr;
        gc = sg;
        b = sb;
      } else {
        r = (cr * sun + sr * wet) >> 8;
        gc = (cg * sun + sg * wet) >> 8;
        b = (cb * sun + sb * wet) >> 8;
      }
      if (y >= HZ[x]) {
        const int32_t a = 120 + ((sun * 70) >> 8) + ((wet * ng) >> 9);
        r = r - ((r * a) >> 8) + ((14 * a) >> 8);
        gc = gc - ((gc * a) >> 8) + ((14 * a) >> 8);
        b = b - ((b * a) >> 8) + ((24 * a) >> 8);
      } else if (y >= HF[x]) {
        const int32_t a = 44 + ((sun * 28) >> 8) + ((wet * ng) >> 10);
        r = r - ((r * a) >> 8) + ((8 * a) >> 8);
        gc = gc - ((gc * a) >> 8) + ((10 * a) >> 8);
        b = b - ((b * a) >> 8) + ((20 * a) >> 8);
      }
    } else {
      r = (hr * lit) >> 8;
      gc = (hg * lit) >> 8;
      b = (hbb * lit) >> 8;
      if (sun > 0) {
        int32_t ax = dx < 0 ? -dx : dx;
        ax >>= 3;
        const int32_t sp = ax < 40 ? ((((40 - ax) * (40 - ax)) >> 4) * sun) >> 8 : 0;
        const int32_t fy = 8 - (y - GY);
        r += (sp * fy * 2) >> 4;
        gc += (sp * fy * 3) >> 5;
        b += (sp * fy) >> 5;
      }
    }
    r = r > 255 ? 255 : r;
    gc = gc > 255 ? 255 : gc;
    b = b > 255 ? 255 : b;
    BG[q] = (uint8_t)r;
    BG[q + 1] = (uint8_t)gc;
    BG[q + 2] = (uint8_t)b;
    int32_t lr = 136, lg = 142, lb = 158;
    if (sun > 0) {
      int32_t kp = d2 >> 13;
      if (kp > 1023) kp = 1023;
      const int32_t pr = GLW[kp];
      const int32_t cr = lr0 + ((pr * pR) >> 8);
      const int32_t cg = lg0 + ((pr * pG) >> 8);
      const int32_t cb = lb0 + ((pr * pB) >> 8);
      if (wet == 0) {
        lr = cr;
        lg = cg;
        lb = cb;
      } else {
        lr = (lr * wet + cr * sun) >> 8;
        lg = (lg * wet + cg * sun) >> 8;
        lb = (lb * wet + cb * sun) >> 8;
      }
    }
    const int32_t il = lit < 170 ? 170 : lit;
    lr = (lr * il) >> 8;
    lg = (lg * il) >> 8;
    lb = (lb * il) >> 8;
    lr = ((r * 455) >> 8) + (((lr > 255 ? 255 : lr) * 255) >> 8);
    lg = ((gc * 455) >> 8) + (((lg > 255 ? 255 : lg) * 255) >> 8);
    lb = ((b * 455) >> 8) + (((lb > 255 ? 255 : lb) * 255) >> 8);
    IC[q] = (uint8_t)(lr > 255 ? 255 : lr);
    IC[q + 1] = (uint8_t)(lg > 255 ? 255 : lg);
    IC[q + 2] = (uint8_t)(lb > 255 ? 255 : lb);
  }
}

static void lift(int32_t x, int32_t y, int32_t r, int32_t gc, int32_t b) {
  int16_t* out = g->out;
  const int32_t p = y * W + x;
  const int32_t q = p * 3;
  if (g->ST[p] != fs) {
    // the first lift here this frame starts from what the composite put down
    g->ST[p] = fs;
    uint16_t v = g->L0[p] > g->L1[p] ? g->L0[p] : g->L1[p];
    v = g->LB[p] > v ? g->LB[p] : v;
    const int32_t ia = v >> 8;
    const int32_t wa = v & 255;
    int32_t r0 = g->BG[q], g0 = g->BG[q + 1], b0 = g->BG[q + 2];
    r0 += ((g->IC[q] - r0) * ia) >> 8;
    g0 += ((g->IC[q + 1] - g0) * ia) >> 8;
    b0 += ((g->IC[q + 2] - b0) * ia) >> 8;
    r0 += ((woodR - r0) * wa) >> 8;
    g0 += ((woodG - g0) * wa) >> 8;
    b0 += ((woodB - b0) * wa) >> 8;
    out[q] = (int16_t)r0;
    out[q + 1] = (int16_t)g0;
    out[q + 2] = (int16_t)b0;
  }
  out[q] = (int16_t)(out[q] + r);
  out[q + 1] = (int16_t)(out[q + 1] + gc);
  out[q + 2] = (int16_t)(out[q + 2] + b);
  const int32_t R = out[q] > 255 ? 255 : out[q];
  const int32_t G = out[q + 1] > 255 ? 255 : out[q + 1];
  const int32_t B = out[q + 2] > 255 ? 255 : out[q + 2];
  PFCanvas::setPixel(x, y, (uint8_t)R, (uint8_t)G, (uint8_t)B);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!g || !ready) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t par = fc & 1;
  const int all = both;
  both = 0;
  // clear a layer only on the rows something was drawn into
  for (int32_t y = 0; y < H; y++) {
    if ((all || !par) && g->rm0[y]) {
      memset(g->L0 + y * W, 0, W * 2);
      g->rm0[y] = 0;
    }
    if ((all || par) && g->rm1[y]) {
      memset(g->L1 + y * W, 0, W * 2);
      g->rm1[y] = 0;
    }
    if (g->rmB[y]) {
      memset(g->LB + y * W, 0, W * 2);
      g->rmB[y] = 0;
    }
  }
  if (++fs == 0) {
    memset(g->ST, 0, sizeof(g->ST));
    fs = 1;
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t st = g->st[i];
    if (st == 0 && g->grow[i] == 0) continue;
    if (st == 0 && !all && (i & 1) != par) continue;
    uint16_t* LA = st ? g->LB : (i & 1) ? g->L1 : g->L0;
    uint16_t* rm = st ? g->rmB : (i & 1) ? g->rm1 : g->rm0;
    int32_t fade = 256;
    if (st == 1) {
      const int32_t k = g->bod[i];
      if (bph[k] == 3 && bt[k] > 240) fade = ((330 - bt[k]) * 256) / 90;
    }
    const int32_t rw = st ? g->wr[i] : g->rwE[i];
    const int32_t ice = (iceMax * (g->frc[i] >> 4)) >> 12;
    const int32_t ia = 96 + (((g->frc[i] >> 8) * 160) >> 8);
    capsule(LA, rm, g->x0[i], g->y0[i], g->x1[i], g->y1[i], ((g->len[i] * g->grow[i]) >> 8) >> 4, rw, rw + ice, fade, ia);
  }
  for (int32_t i = 0; i < n; i++) {
    if (g->st[i] || g->grow[i] != 256 || g->dep[i] == 0) continue;
    if (!all && (i & 1) != par) continue;
    uint16_t* LA = (i & 1) ? g->L1 : g->L0;
    uint16_t* rm = (i & 1) ? g->rm1 : g->rm0;
    const int32_t ice = (iceMax * (g->frc[i] >> 4)) >> 12;
    if (ice < 90) continue;
    const int32_t c = cosA(g->ax[i]);
    if (c > -9000 && c < 9000) continue;
    const int32_t nI = g->len[i] >> 8;
    if (nI <= 0) continue;
    // one to an LED along the limb, a step at a time
    const int32_t du = 65536 / nI;
    int32_t uq = du >> 1;
    for (int32_t j = 0; j < nI; j++, uq += du) {
      const uint32_t h = ((uint32_t)(i * 977 + j) * 0x9e3779b1u) ^ seed;
      const int32_t u = uq >> 8;
      const int32_t ix = (g->x0[i] + (((g->x1[i] - g->x0[i]) * u) >> 8)) >> 8;
      const int32_t iy = (g->y0[i] + (((g->y1[i] - g->y0[i]) * u) >> 8) + g->rwE[i] + ice) >> 8;
      const int32_t ln = ((ice - 90) * (2 + (int32_t)((h >> 27) & 3))) >> 7;
      if (ix < 0 || ix >= W) continue;
      for (int32_t k = 0; k <= ln; k++) {
        const int32_t y = iy + k;
        if (y < 0 || y >= GY) break;
        const int32_t p = y * W + ix;
        const int32_t a = 180 - k * 30;
        if (a <= 0) break;
        if (a > (LA[p] >> 8)) LA[p] = (uint16_t)((a << 8) | (LA[p] & 255));
        rm[y] |= (uint16_t)(1u << (ix >> 2));
      }
    }
  }
  fc++;
  if (!bgOk) {
    for (int32_t y = 0; y < H; y++) background(y);
    bgOk = 1;
  } else {
    for (int32_t y = fc & 31; y < H; y += 32) background(y);
  }
  const uint8_t* BG = g->BG;
  const uint8_t* IC = g->IC;
  const int32_t wl = (el * 14) >> 8;
  woodR = ((10 + wl) * sun + 10 * wet) >> 8;
  woodG = ((8 + wl) * sun + 9 * wet) >> 8;
  woodB = ((10 + wl) * sun + 12 * wet) >> 8;
  for (int32_t y = 0; y < H; y++) {
    // the row in runs: sky where no limb row reached, the blend where one did
    uint32_t m = (uint32_t)g->rm0[y] | g->rm1[y] | g->rmB[y];
    const uint8_t* bg = BG + y * W * 3;
    const uint8_t* ic = IC + y * W * 3;
    const uint16_t* l0 = g->L0 + y * W;
    const uint16_t* l1 = g->L1 + y * W;
    const uint16_t* lb = g->LB + y * W;
    int32_t x = 0;
    while (m) {
      const int32_t k0 = __builtin_ctz(m);
      const uint32_t rest = ~(m >> k0);
      const int32_t k1 = k0 + (rest ? __builtin_ctz(rest) : 32 - k0);
      m = k1 >= 32 ? 0 : m & ~((1u << k1) - 1u);
      for (const int32_t xe = k0 * 4; x < xe; x++)
        PFCanvas::setPixel(x, y, bg[x * 3], bg[x * 3 + 1], bg[x * 3 + 2]);
      for (const int32_t xe = k1 * 4; x < xe; x++) {
        int32_t r = bg[x * 3], gc = bg[x * 3 + 1], b = bg[x * 3 + 2];
        uint16_t v = l0[x] > l1[x] ? l0[x] : l1[x];
        v = lb[x] > v ? lb[x] : v;
        const int32_t ia = v >> 8;
        const int32_t wa = v & 255;
        r += ((ic[x * 3] - r) * ia) >> 8;
        gc += ((ic[x * 3 + 1] - gc) * ia) >> 8;
        b += ((ic[x * 3 + 2] - b) * ia) >> 8;
        r += ((woodR - r) * wa) >> 8;
        gc += ((woodG - gc) * wa) >> 8;
        b += ((woodB - b) * wa) >> 8;
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)gc, (uint8_t)b);
      }
    }
    for (; x < W; x++) PFCanvas::setPixel(x, y, bg[x * 3], bg[x * 3 + 1], bg[x * 3 + 2]);
  }
  if (sun > 0) {
    const int32_t env = (T & 3) == 1 ? 255 : (T & 3) == 2 ? 150 : (T & 3) == 0 ? 70 : 110;
    for (int32_t i = 0; i < n; i++) {
      if (g->st[i] || g->grow[i] != 256) continue;
      const int32_t f = g->frc[i];
      if (f < 16384) continue;
      const uint32_t h = hash((uint32_t)(i * 131 + 7), (uint32_t)(T >> 2) ^ seed);
      if ((int32_t)(h & 4095) >= ((sun * (f >> 8)) >> 9)) continue;
      const int32_t u = (int32_t)((h >> 12) & 255);
      const int32_t ice = (iceMax * (f >> 4)) >> 12;
      const int32_t gx = (g->x0[i] + (((g->x1[i] - g->x0[i]) * u) >> 8)) >> 8;
      const int32_t gy = (g->y0[i] + (((g->y1[i] - g->y0[i]) * u) >> 8) - g->rwE[i] - ice + 128) >> 8;
      if (gx < 0 || gx >= W || gy < 0 || gy >= H) continue;
      const int32_t e = (env * sun) >> 8;
      lift(gx, gy, e, (e * 235) >> 8, (e * 190) >> 8);
    }
  }
  for (int32_t k = 0; k < np; k++) {
    const int32_t x = px[k] >> 8;
    const int32_t y = py[k] >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int32_t e = pl[k] > 20 ? 200 : pl[k] * 10;
    lift(x, y, e, (e * 230) >> 8, (e * 210) >> 8);
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t gv = gl[x];
    if (gv < 8) continue;
    for (int32_t y = GY + 1; y < H; y++) {
      const uint32_t h = hash((uint32_t)(x * 131 + y), (uint32_t)(T >> 1) ^ seed);
      if ((int32_t)(h & 255) >= (gv >> 2)) continue;
      const int32_t e = 90 + (int32_t)((h >> 8) & 127);
      lift(x, y, e, e, e);
    }
  }
  if (wet > 0) {
    const int32_t nr = (wet * 40) >> 8;
    const int32_t lean = tE[0];
    for (int32_t k = 0; k < nr; k++) {
      const uint32_t h = hash((uint32_t)(k * 7 + 3), seed);
      const int32_t y = (((T % 150) * 5 + (int32_t)(h & 1023)) % 150) - 12;
      const int32_t x = (int32_t)((h >> 10) % 84) - 10 + ((y * lean) >> 10);
      for (int32_t j = 0; j < 3; j++) {
        const int32_t yy = y - j * 2;
        const int32_t xx = x - ((j * 2 * lean) >> 10);
        if (yy < 0 || yy >= H || xx < 0 || xx >= W) continue;
        const int32_t e = ((22 - j * 6) * wet) >> 8;
        lift(xx, yy, e, e, e + 4);
      }
    }
  }
  PFCanvas::present();
}

}  // namespace SilverThaw
