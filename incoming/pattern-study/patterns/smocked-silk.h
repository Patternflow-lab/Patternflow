// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Smocked Silk
// Author:  patternflow-lab
// Lineage: original, pattern round 567; honeycomb and lattice smocking, where rows of stitches join neighbouring pleats of gathered cloth, and the changeant sheen of shot silk woven from a warp and a weft of different colours
// Twin:    incoming/pattern-study/patterns/smocked-silk.js (the JavaScript is the source of truth)
//
// The device's copy of Smocked Silk, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The threads run 30 ticks a second on at
// most 14 rows. A frame works out each row's take-up and pull across the 64
// columns, then one height for each LED, then two slopes for each LED read
// through a square-root table into 63 x 63 shading entries built once, and
// rebuilt only while the silk changes colour.
// No libm call runs after setup(), nothing is allocated after it, and the
// height field and the shading tables come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SmockedSilk {
const char* NAME = "Smocked Silk";
const char* const KNOB_LABELS[4] = {"Stagger", "Tucks", "Cinch", "Hang"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 90;
constexpr int NR = 14;
static const int32_t QS[5] = {20, 17, 14, 12, 10};
constexpr int32_t FW = 10;
constexpr int NPAIR = 6;
static const int32_t PA[NPAIR][3] = {{20, 206, 180}, {250, 190, 30}, {236, 44, 176}, {170, 230, 30}, {156, 66, 246}, {36, 236, 140}};
static const int32_t PB[NPAIR][3] = {{110, 60, 250}, {220, 30, 90}, {252, 140, 20}, {30, 110, 250}, {234, 36, 76}, {236, 70, 226}};
constexpr int32_t GMAX = 96;
constexpr int NS = 31;
constexpr int NG = 2 * NS + 1;
constexpr int NT = NG * 64;
constexpr int32_t GO = 2048;

float staggerK = 0.0f;
float tucksK = 2.0f;
float cinchK = 0.0f;
float hangK = 0.06f;

static int32_t SIN[1024];
static int32_t PL[256];
static int32_t SM[257];
static int32_t GA[257];
static int32_t POW[257];
static int32_t QI[256];
static int32_t SL[NG];
static uint8_t GI[2 * GO];
static bool tabled = false;

static int16_t* DIF = nullptr;
static int16_t* MIX = nullptr;
static int16_t* SPC = nullptr;
static uint32_t* COL = nullptr;
static int16_t* Hf = nullptr;
static int32_t* G = nullptr;
static int32_t* D = nullptr;
static int32_t* P = nullptr;

static int32_t init = 0, acc = 0, now = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t q = 14, r = 21, nr = 0, yc = 0;
static int32_t PS[NR];
static int32_t ph[NR], om[NR], ph2[NR], om2[NR], dep[NR], vel[NR], tgt[NR], hold[NR], off[NR];
static int32_t side = 1, snapT = 0, shakeT = 0, shake = 0, shakeRow = 0;
static int32_t lph1 = 0, lph2 = 0, dph1 = 0, dph2 = 0, dph3 = 0;
static int32_t sw1 = 0, sw2 = 0, sl = 0;
static int32_t SX[H];
static int32_t pair = 0, next = 1, cf = 256, cfT = 0;
static uint8_t M[NR * W];
static int32_t JA[H], FY[H], WDA[H], WDB[H], WPA[H], WPB[H], MK[H];
static int32_t lq = -1, ck = -1;
static int32_t OX[W], OY[H];
static int16_t DA[1024], DB[1024];
static int32_t lh = -1;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t isqrt(int32_t v) {
  int32_t rr = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= rr + b) { v -= rr + b; rr = (rr >> 1) + b; } else rr >>= 1;
    b >>= 2;
  }
  return rr;
}
static inline int32_t bump(int32_t uq) {
  if (uq >= 256 || uq <= -256) return 0;
  const int32_t t = 256 - ((uq * uq) >> 8);
  return (t * t) >> 8;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t qq = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = qq;
    SIN[i + 512] = -qq;
  }
  for (int p = 0; p < 256; p++) PL[p] = cosq(p * 4) >> 6;
  for (int t = 0; t <= 256; t++) { const int32_t v = 256 - t; GA[t] = 256 - ((v * v * v) >> 16); }
  for (int u = 0; u <= 256; u++) SM[u] = (u * u * (768 - 2 * u)) >> 16;
  for (int s = 0; s <= 256; s++) {
    int32_t v = s;
    for (int k = 0; k < 3; k++) v = (v * v) >> 8;
    POW[s] = v;
  }
  for (int g = 0; g < 256; g++) {
    const int32_t gg = g > GMAX ? GMAX : g;
    const int32_t i = isqrt((gg * NS * NS * 256) / GMAX);
    QI[g] = (i + 8) >> 4;
  }
  for (int i = -NS; i <= NS; i++) SL[i + NS] = (i < 0 ? -1 : 1) * ((GMAX * i * i * 8) / (NS * NS));
  for (int g = -GO; g < GO; g++) GI[g + GO] = (uint8_t)(g < 0 ? NS - QI[g < -255 ? 255 : -g] : NS + QI[g > 255 ? 255 : g]);
  for (int k = 0; k < NT; k++) { DIF[k] = 0; MIX[k] = 0; SPC[k] = 0; }
  for (int j = 0; j < NG; j++) {
    for (int i = 0; i < NG; i++) {
      const int32_t a = SL[i], b = SL[j];
      const int32_t len = isqrt(a * a + b * b + 65536);
      const int k = (j << 6) + i;
      const int32_t nx = (-a * 256) / len, ny = (-b * 256) / len, nz = 65536 / len;
      DIF[k] = (int16_t)(44 + ((nz * nz * 212) >> 16));
      const int32_t ax = nx < 0 ? -nx : nx, ay = ny < 0 ? -ny : ny;
      const int32_t m = 128 + (((ay - ax) * 3) >> 1);
      MIX[k] = (int16_t)(m < 0 ? 0 : m > 256 ? 256 : m);
      SPC[k] = (int16_t)POW[nz > 256 ? 256 : nz];
    }
  }
  tabled = true;
}

static void rows() {
  const int32_t ti = k2 >> 8 > 4 ? 4 : k2 >> 8;
  q = QS[ti];
  r = q + (q >> 1);
  nr = (H + 2 * r) / r + 1;
  if (nr > NR) nr = NR;
  yc = (H - (H / r) * r) >> 1;
  const int32_t sd = (r * 115) >> 8;
  const int32_t sp = (r * 77) >> 8;
  for (int y = 0; y < H; y++) {
    const int32_t j = (y + r - yc) / r;
    const int32_t ya = j * r - r + yc;
    const int32_t d = y - ya;
    JA[y] = j;
    FY[y] = (d * 256) / r;
    WDA[y] = bump((d * 256) / sd);
    WDB[y] = bump(((r - d) * 256) / sd);
    WPA[y] = bump((d * 256) / sp);
    WPB[y] = bump(((r - d) * 256) / sp);
    MK[y] = d == 0 ? 1 : 0;
  }
}

static void snapRow() {
  int32_t best = -1, bd = 96;
  const int32_t start = rndi(nr);
  for (int i = 0; i < nr; i++) {
    const int32_t j = (start + i) % nr;
    const int32_t y = j * r - r + yc;
    if (y < 8 || y > H - 8) continue;
    if (hold[j] > 0) continue;
    if (dep[j] > bd) { bd = dep[j]; best = j; }
  }
  if (best < 0) return;
  tgt[best] = 0;
  vel[best] = -40;
  hold[best] = 100 + rndi(90);
  if (best > 0) vel[best - 1] -= 30;
  if (best + 1 < nr) vel[best + 1] -= 30;
}

static void tick() {
  now++;
  const int32_t cin = k3 + 256;
  const int32_t full = 150 + ((cin * 106) >> 9);
  for (int j = 0; j < nr; j++) {
    ph[j] = (ph[j] + om[j]) & 65535;
    ph2[j] = (ph2[j] + om2[j]) & 65535;
    if (hold[j] > 0) {
      hold[j]--;
      if (hold[j] == 0) tgt[j] = full;
    } else if (!shake) tgt[j] = full;
    const bool snapping = tgt[j] == 0 && hold[j] > 0;
    const int32_t ks = snapping ? 22 : 3, kd = snapping ? 34 : 26;
    vel[j] += (((tgt[j] - dep[j]) * ks) >> 8) - ((vel[j] * kd) >> 8);
    dep[j] += vel[j];
    if (dep[j] < 0) { dep[j] = 0; vel[j] = 0; }
  }
  if (--snapT <= 0) {
    snapRow();
    snapT = 900 + rndi(1500);
  }
  if (--shakeT <= 0) {
    if (!shake) {
      shake = 1;
      for (int j = 0; j < nr; j++) { tgt[j] = 0; hold[j] = 0; }
      shakeT = 150;
    } else if (shake == 1) {
      shake = 2;
      side = -side;
      next = (pair + 1 + rndi(NPAIR - 1)) % NPAIR;
      cfT = 1; cf = 0;
      shakeRow = 0;
      shakeT = 12;
    } else {
      if (shakeRow < nr) { tgt[shakeRow] = full; shakeRow++; shakeT = 14; }
      else { shake = 0; shakeT = 5400 + rndi(3600); }
    }
  }
  if (cfT) {
    cf += 2;
    if (cf >= 256) { cf = 256; cfT = 0; pair = next; }
  }
  lph1 = (lph1 + 19) & 65535;
  lph2 = (lph2 + 13) & 65535;
  const int32_t hang = k4 + 256;
  dph1 = (dph1 + 40 + ((hang * 60) >> 9)) & 65535;
  dph2 = (dph2 + 23 + ((hang * 37) >> 9)) & 65535;
  dph3 = (dph3 + 13) & 65535;
  sw1 = (sw1 + 197) & 65535;
  sw2 = (sw2 + 127) & 65535;
  sl = (sl + 31) & 65535;
}

static bool ready() { return DIF && MIX && SPC && COL && Hf && G && D && P; }

static void reset() {
  for (int j = 0; j < NR; j++) { PS[j] = 0; ph[j] = 0; om[j] = 0; ph2[j] = 0; om2[j] = 0; dep[j] = 0; vel[j] = 0; tgt[j] = 0; hold[j] = 0; off[j] = 0; }
  init = 0; acc = 0; now = 0;
  q = 14; r = 21; nr = 0; yc = 0;
  side = 1; snapT = 0; shakeT = 0; shake = 0; shakeRow = 0;
  lph1 = 0; lph2 = 0; dph1 = 0; dph2 = 0; dph3 = 0;
  sw1 = 0; sw2 = 0; sl = 0;
  pair = 0; next = 1; cf = 256; cfT = 0;
  lq = -1; ck = -1; lh = -1;
}

void setup() {
  if (!DIF) DIF = (int16_t*)PFMem::alloc(NT * 2);
  if (!MIX) MIX = (int16_t*)PFMem::alloc(NT * 2);
  if (!SPC) SPC = (int16_t*)PFMem::alloc(NT * 2);
  if (!COL) COL = (uint32_t*)PFMem::alloc(NT * 4);
  if (!Hf) Hf = (int16_t*)PFMem::alloc(NPX * 2);
  if (!G) G = (int32_t*)PFMem::alloc(NR * W * 4);
  if (!D) D = (int32_t*)PFMem::alloc(NR * W * 4);
  if (!P) P = (int32_t*)PFMem::alloc(NR * W * 4);
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t qq = PFMath::ifloor(v * 256.0f);
  return qq < lo ? lo : qq > hi ? hi : qq;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &staggerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tucksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cinchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hangK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(staggerK, -256, 256);
  k2 = knob256(tucksK, 0, 1024);
  k3 = knob256(cinchK, -256, 256);
  k4 = knob256(hangK, -256, 256);
  if (!init) {
    init = 1;
    rows();
    lq = k2 >> 8;
    const int32_t base = (int32_t)(rnd32() & 65535);
    for (int j = 0; j < NR; j++) {
      om[j] = 34 + rndi(60);
      ph[j] = (base + j * 3100 + rndi(1400)) & 65535;
      om2[j] = 7 + rndi(14);
      ph2[j] = (int32_t)(rnd32() & 65535);
      dep[j] = 0;
      tgt[j] = 0;
    }
    side = (rnd32() & 1) ? 1 : -1;
    pair = rndi(NPAIR);
    next = pair;
    lph1 = (int32_t)(rnd32() & 65535);
    lph2 = (int32_t)(rnd32() & 65535);
    dph1 = (int32_t)(rnd32() & 65535);
    dph2 = (int32_t)(rnd32() & 65535);
    dph3 = (int32_t)(rnd32() & 65535);
    sw1 = (int32_t)(rnd32() & 65535);
    sw2 = (int32_t)(rnd32() & 65535);
    sl = (int32_t)(rnd32() & 65535);
    snapT = 400 + rndi(900);
    shakeT = 4800 + rndi(3600);
    const int32_t cin = k3 + 256;
    const int32_t full = 150 + ((cin * 106) >> 9);
    for (int j = 0; j < NR; j++) { dep[j] = full; tgt[j] = full; }
    for (int t = 0; t < WARM; t++) tick();
  }
  if (k2 >> 8 != lq) { lq = k2 >> 8; rows(); }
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
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t q8 = q << 8, p2 = q << 9;
  const int32_t cin = k3 + 256, hang = k4 + 256;
  const int32_t swa = (hang * 64) >> 8;
  const int32_t slide = (sinq(sl >> 6) * q) >> 6;
  for (int y = 0; y < H; y++) {
    const int32_t sv = (sinq((sw1 >> 6) - y * 3) * 170 + sinq((sw2 >> 6) - y * 2) * 86) >> 8;
    SX[y] = ((((swa * y) >> 7) * sv) >> 10) + slide;
  }
  for (int j = 0; j < nr; j++) {
    const int32_t alt = (j & 1) << 8;
    const int32_t step = (j * 128) & 511;
    int32_t o;
    if (k1 <= 0) o = (alt * (256 + k1)) >> 8;
    else o = (alt * (256 - k1) + step * k1) >> 8;
    off[j] = o * q;
    int32_t fr = off[j] % q8;
    if (fr >= (q8 >> 1)) fr -= q8;
    PS[j] = fr;
  }
  const int32_t fc = (38 << 4) + ((k3 * 40) >> 4);
  const int32_t fa = 34 << 4;
  const int32_t fb = 24 << 4;
  const int32_t pull = 160 + ((cin * 96) >> 9);
  const int32_t Aq = (q * (56 + ((cin * 51) >> 9))) >> 4;
  const int32_t Bq = (Aq * 3) >> 1;
  const int32_t invq = 65536 / q;
  const int32_t invp = (1 << 24) / ((q8 * 77) >> 8);
  for (int j = 0; j < nr; j++) {
    const int32_t f = fc + ((fa * sinq(ph[j] >> 6)) >> 14) + ((fb * sinq(ph2[j] >> 6)) >> 14);
    const int32_t dp = dep[j];
    int32_t yj = j * r - r + yc;
    yj = yj < 0 ? 0 : yj > H - 1 ? H - 1 : yj;
    const int32_t sx = SX[yj];
    const int32_t o = off[j] + sx;
    const int32_t fs = f + (sx >> 4);
    const int b = j * W;
    int32_t m = (-o) % p2;
    if (m < 0) m += p2;
    for (int x = 0; x < W; x++) {
      const int32_t xx = side > 0 ? x : W - 1 - x;
      int32_t u = ((fs - (xx << 4)) * 16) / FW + 128;
      u = u < 0 ? 0 : u > 256 ? 256 : u;
      const int32_t g = (dp * SM[u]) >> 8;
      G[b + x] = (g * Aq) >> 8;
      const int32_t dx = q8 - m;
      const int32_t adx = dx < 0 ? -dx : dx;
      const int32_t t = (adx * invq) >> 16;
      const int32_t sh = (((((GA[t > 256 ? 256 : t] - t) * q * pull) >> 8) * g) >> 8);
      D[b + x] = dx > 0 ? -sh : sh;
      P[b + x] = (((bump((adx * invp) >> 16) * g) >> 8) * Bq) >> 8;
      M[b + x] = adx < 400 && g > 120 ? 1 : 0;
      m += 256;
      if (m >= p2) m -= p2;
    }
  }
  if (hang != lh) {
    lh = hang;
    const int32_t da = 6 + ((hang * 84) >> 9);
    const int32_t db = 4 + ((hang * 30) >> 9);
    for (int i = 0; i < 1024; i++) { DA[i] = (int16_t)((da * SIN[i]) >> 14); DB[i] = (int16_t)((db * SIN[i]) >> 14); }
  }
  const int32_t dk = 3 + ((hang * 11) >> 9);
  const int32_t p1 = dph1 >> 6, p2d = dph2 >> 6, p3 = dph3 >> 6;
  for (int y = 0; y < H; y++) {
    const int32_t ja = JA[y], jb = ja + 1;
    const int32_t fy = SM[FY[y]];
    const int32_t ps = PS[ja] + (((PS[jb] - PS[ja]) * fy) >> 8);
    const int32_t wda = WDA[y], wdb = WDB[y], wpa = WPA[y], wpb = WPB[y];
    const int ba = ja * W, bb = jb * W;
    const int32_t dyb = sinq(y * 5 + p3) >> 6;
    const int32_t sxy = SX[y];
    const int32_t pa = y * dk + p1 + (dyb >> 2) - ((sxy * 22) >> 8), pb = p2d - y * 4 - ((sxy * 9) >> 8);
    for (int x = 0; x < W; x++) {
      const int32_t ga = G[ba + x], gb = G[bb + x];
      const int32_t g = ga + (((gb - ga) * fy) >> 8);
      const int32_t Dv = (D[ba + x] * wda + D[bb + x] * wdb) >> 8;
      const int32_t Pv = (P[ba + x] * wpa + P[bb + x] * wpb) >> 8;
      const int32_t u = (x << 8) + Dv - (q << 7) - sxy - ps;
      const int32_t phs = ((u * invq) >> 16) & 255;
      const int32_t dr = DA[(x * 22 + pa) & 1023] + DB[(x * 9 + pb) & 1023];
      Hf[y * W + x] = (int16_t)(((PL[phs] * g) >> 8) + Pv + dr);
    }
  }
  const int32_t lx = (32 << 4) + ((sinq(lph1 >> 6) * (24 << 4)) >> 14);
  const int32_t ly = (64 << 4) + ((sinq(lph2 >> 6) * (50 << 4)) >> 14);
  const int32_t hl = 74 + ((sinq((lph1 >> 5) + 300) * 18) >> 14);
  const int32_t kp = (32 << 8) / hl;
  for (int x = 0; x < W; x++) OX[x] = (((x << 4) - lx) * kp) >> 12;
  for (int y = 0; y < H; y++) OY[y] = (((y << 4) - ly) * kp) >> 12;
  const int32_t ckn = pair * 4096 + next * 512 + cf;
  if (ckn != ck) {
    ck = ckn;
    const int32_t icf = 256 - cf;
    const int32_t Ar = (PA[pair][0] * icf + PA[next][0] * cf) >> 8, Ag = (PA[pair][1] * icf + PA[next][1] * cf) >> 8, Ab = (PA[pair][2] * icf + PA[next][2] * cf) >> 8;
    const int32_t Br = (PB[pair][0] * icf + PB[next][0] * cf) >> 8, Bg = (PB[pair][1] * icf + PB[next][1] * cf) >> 8, Bb = (PB[pair][2] * icf + PB[next][2] * cf) >> 8;
    for (int k = 0; k < NT; k++) {
      const int32_t m = MIX[k], im = 256 - m;
      const int32_t cr = (Ar * im + Br * m) >> 8, cg = (Ag * im + Bg * m) >> 8, cb = (Ab * im + Bb * m) >> 8;
      const int32_t v = DIF[k], sp = SPC[k];
      int32_t R = ((cr * v) >> 8) + ((((128 + (cr >> 1)) >> 1) * sp) >> 8);
      int32_t Gc = ((cg * v) >> 8) + ((((128 + (cg >> 1)) >> 1) * sp) >> 8);
      int32_t B = ((cb * v) >> 8) + ((((128 + (cb >> 1)) >> 1) * sp) >> 8);
      R = R > 240 ? 240 : R; Gc = Gc > 240 ? 240 : Gc; B = B > 240 ? 240 : B;
      COL[k] = ((uint32_t)R << 16) | ((uint32_t)Gc << 8) | (uint32_t)B;
    }
  }
  const int32_t tl = 220;
  const int32_t TR = (250 * tl) >> 8, TG = (206 * tl) >> 8, TB = (120 * tl) >> 8;
  for (int y = 0; y < H; y++) {
    const int yu = y > 0 ? y - 1 : 0, yd = y < H - 1 ? y + 1 : H - 1;
    const int32_t mk = MK[y], mb = JA[y] * W, oy = OY[y];
    for (int x = 0; x < W; x++) {
      const int32_t ox = OX[x];
      const int xl = x > 0 ? x - 1 : 0, xr = x < W - 1 ? x + 1 : W - 1;
      if (mk && M[mb + x]) { PFCanvas::setPixel(x, y, TR, TG, TB); continue; }
      const int32_t gx = Hf[y * W + xr] - Hf[y * W + xl];
      const int32_t gy = Hf[yd * W + x] - Hf[yu * W + x];
      const uint32_t c = COL[(GI[gy + oy + GO] << 6) + GI[gx + ox + GO]];
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}

}  // namespace SmockedSilk
