// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Spawning Night
// Author:  patternflow-lab
// Lineage: mass coral spawning on the Great Barrier Reef (first described by Harrison and others, 1984, year from memory); the buoyant-particle model and the drawing original, pattern round 349
// Twin:    incoming/pattern-study/patterns/spawning-night.js (the JavaScript is the source of truth)
//
// The device's copy of Spawning Night, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers, 60 steps a second: up to 320 particles, each
// a few adds and a table read a step, with no pairs and no grid. The picture
// is built in a 24 KB frame from PFMem, allocated once in setup(), and copied
// out. The water is one colour a row plus the moonlight, which is three bands
// added along each row's own stretch of LEDs and a sheet from a row table, so
// a LED costs three multiplies and a clamp. A particle is a soft disc read
// through a 64-step profile by squared distance, one multiply for the index
// and three screens for its colour, over the square its radius covers: a cell
// is small and a bundle is up to three lobes of it. The reef is three small
// buffers laid when the head count changes. setup() builds a sine from an
// integer series, the disc and band profiles, the water, the depth tables and
// the current profile, all from integers. No libm call runs at all, nothing
// is allocated after setup(), and the statics come to about 27 KB. The
// clocks are 32-bit integers that wrap by themselves. study.ts puts a frame
// at under 7 ms on the board.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SpawningNight {
const char* NAME = "Spawning Night";
const char* const KNOB_LABELS[4] = {"Heads", "Bundle", "Current", "Moon"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP_US = 16666;  // 60 model steps a second
constexpr int MAXSTEP = 8;
constexpr int MAXP = 320;
constexpr int MAXH = 8;
constexpr int SURFY = 4;
constexpr int REST = 34;  // the glow of a head at rest, of 255
constexpr int RY0 = 96;
constexpr int RH = 32;

// knobs, opening where the Lab opens them
float heads = 3.0f;
float bundle = 1.0f;
float current = 0.0f;
float moon = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t PROF[65];   // a soft disc by squared distance, 64 steps
int16_t PROFB[65];  // a broad bell for the moonlight bands
int16_t LINEP[16];
int16_t GLO[40];
uint8_t WATER[H * 3];
int16_t DF[H];
int16_t DFS[H];
int16_t DK[H];
int16_t UPT[H];
int16_t LOT[H];
uint8_t BCOL[24];
int16_t FK[1024];
int16_t MOON[65];
uint8_t* fb = nullptr;  // the frame being built, from PFMem

static const int8_t TYP[6][8] = {
  {0, 1, 0, 0, 0, 0, 0, 0},
  {1, 0, 0, 1, 0, 0, 0, 0},
  {0, 1, 0, 1, 0, 0, 0, 0},
  {1, 0, 1, 0, 0, 1, 0, 0},
  {0, 1, 0, 0, 1, 0, 1, 0},
  {1, 0, 0, 1, 0, 1, 0, 0},
};

// the state
bool ready = false;
int acc = 0;
int nh = 0, b256 = 256, k3q = 0, mm = 64;
int32_t hx[MAXH], hw[MAXH], hyt[MAXH], hg[MAXH], hge[MAXH];
uint8_t reef[W * RH], rid[W * RH], rim[W * RH];
uint8_t pk[MAXP];
int32_t px[MAXP], py[MAXP], pvx[MAXP], pvy[MAXP], pvt[MAXP], ps[MAXP];
uint16_t ph[MAXP], pwr[MAXP], pam[MAXP], pr[MAXP];
uint8_t pc[MAXP], pd[MAXP];
int16_t pa[MAXP];
int16_t fr[MAXP];
int nfree = 0;
int evT = 0, nextHead = 0, burstLeft = 0, burstHead = 0, relH = 0, relT = 0, gapMax = 2, strT = 0;
int32_t CU[H], TB[H], sheet[H];
int32_t bpos0[3], bsl[3], bamp[3], binv[3], bhw[3];
uint32_t tA = 0x1234abcdu, tB = 0x7a3c19e5u, tC = 0x2f6d0b71u, cT = 0x51ee8a03u;
uint32_t bM0 = 0x13579bdfu, bM1 = 0xc0ffee11u, bM2 = 0x6a09e667u, bS = 0x3c6ef372u;
uint32_t wA = 0x510e527fu, wB = 0x9b05688cu, gA = 0x1f83d9abu, fA = 0x5be0cd19u;
int32_t lt[W], ws[W];

static const int SHC[3] = {150, 185, 215};
static const int LC[3] = {205, 224, 244};
static const int RIMC[3] = {255, 125, 85};
static const int CREAM[3] = {255, 238, 208};
static const int CORE[3] = {255, 232, 204};
static const int ORD[8] = {3, 0, 5, 2, 7, 4, 1, 6};

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t mix(uint32_t v) {
  v ^= v >> 16;
  v *= 0x7feb352du;
  v ^= v >> 15;
  v *= 0x846ca68bu;
  v ^= v >> 16;
  return v;
}

static inline int allocSlot() { return nfree > 0 ? (int)fr[--nfree] : -1; }
static inline void freeSlot(int i) {
  pk[i] = 0;
  fr[nfree++] = (int16_t)i;
}

// ---- the reef ----

static inline void putReef(int x, int y, int c, int h) {
  const int i = (y - RY0) * W + x;
  if (c > reef[i]) {
    reef[i] = (uint8_t)c;
    rid[i] = (uint8_t)h;
  }
}

// half an ellipse standing on row yb, half axes a and b in LED
static void ellipse(int h, int xc, int yb, int a, int b) {
  const int A2 = 4 * a * a, B2 = 4 * b * b;
  for (int y = imax(RY0, yb - b - 1); y < H; y++) {
    const int dy = 2 * y + 1 - 2 * yb;
    const int ty = (dy * dy * 256) / B2;
    if (ty >= 256) continue;
    const int xe = imin(W - 1, xc + a + 1);
    for (int x = imax(0, xc - a - 1); x <= xe; x++) {
      const int dx = 2 * x + 1 - 2 * xc;
      const int e = ((dx * dx * 256) / A2) + ty;
      int c = (256 - e) * 4;
      if (c <= 0) continue;
      if (c > 255) c = 255;
      putReef(x, y, c, h);
    }
  }
}

// a rounded stroke between two points in half LED, its radius going from r0 to r1
static void capsule(int h, int ax, int ay, int bx, int by, int r0, int r1) {
  const int vx = bx - ax, vy = by - ay;
  int L2 = vx * vx + vy * vy;
  if (L2 == 0) L2 = 1;
  const int pad = imax(r0, r1) + 2;
  const int xa = clampi((imin(ax, bx) - pad) >> 1, 0, W - 1), xb = clampi((imax(ax, bx) + pad) >> 1, 0, W - 1);
  const int ya = clampi((imin(ay, by) - pad) >> 1, RY0, H - 1), yb = clampi((imax(ay, by) + pad) >> 1, RY0, H - 1);
  for (int y = ya; y <= yb; y++)
    for (int x = xa; x <= xb; x++) {
      const int qx = 2 * x + 1, qy = 2 * y + 1;
      int t = (((qx - ax) * vx + (qy - ay) * vy) * 256) / L2;
      t = t < 0 ? 0 : (t > 256 ? 256 : t);
      const int dx = qx - (ax + ((vx * t) >> 8)), dy = qy - (ay + ((vy * t) >> 8));
      const int R = r0 + (((r1 - r0) * t) >> 8);
      const int e = ((dx * dx + dy * dy) * 256) / (R * R);
      int c = (256 - e) * 3;
      if (c <= 0) continue;
      if (c > 255) c = 255;
      putReef(x, y, c, h);
    }
}

static void layReef(int n) {
  nh = n;
  burstHead %= n;
  relH %= n;
  nextHead %= n;
  for (int h = 0; h < n; h++)
    if (hg[h] < REST) hg[h] = REST;
  for (int i = 0; i < W * RH; i++) {
    reef[i] = 0;
    rid[i] = 255;
  }
  for (int x = 0; x < W; x++) {
    const int ft = 124 + ((SIN[(x * 19 + 77) & 1023] * 3) >> 15);
    for (int y = ft; y < H; y++) putReef(x, y, 255, 255);
  }
  const int sw = 64 / n;
  for (int h = 0; h < n; h++) {
    const uint32_t hh = mix((uint32_t)(h * 131 + n * 7919 + 12345));
    const int x0 = ((2 * h + 1) * 64) / (2 * n);
    const int jit = (int)((hh >> 8) % 7u) - 3;
    const bool fan = TYP[n - 3][h] == 1;
    int hwv = ((sw * 5) >> 3) + (int)(hh & 3u);
    hwv = hwv < 4 ? 4 : (hwv > 11 ? 11 : hwv);
    const int hgt = (fan ? 16 : 10) + (int)((hh >> 4) % 7u);
    const int xc = clampi(x0 + jit, hwv + 1, 62 - hwv);
    hx[h] = xc;
    hw[h] = hwv;
    hyt[h] = H - hgt;
    if (!fan) {
      ellipse(h, xc, H, hwv, hgt);
      if ((hh >> 12) & 1u) {
        const int s = ((hh >> 13) & 1u) ? 1 : -1;
        ellipse(h, clampi(xc + s * ((hwv * 4) >> 2), 2, 61), H, (hwv * 6) >> 3, (hgt * 2) / 3);
      }
    } else {
      ellipse(h, xc, H, (hwv * 3) >> 2, 5);
      for (int k = 0; k < 5; k++) {
        const int o = k - 2;
        const int ao = o < 0 ? -o : o;
        const int tx = 2 * xc + o * ((hwv * 6) / 5);
        const int th = hgt - ao * 2 + (int)((hh >> (3 * k)) & 1u);
        const int ty = 2 * (H - th);
        const int mx = (2 * xc + tx) >> 1, my = (2 * (H - 2) + ty) >> 1;
        const int wig = ((int)((hh >> (5 + 3 * k)) & 3u) - 1) * 2;
        capsule(h, 2 * xc, 2 * (H - 2), mx + wig + o, my, 4, 3);
        capsule(h, mx + wig + o, my, tx, ty, 3, 3);
      }
    }
  }
  // light from above: the top edges and the flanks of every head
  for (int y = RY0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int i = (y - RY0) * W + x;
      const int c = reef[i];
      if (!c) {
        rim[i] = 0;
        continue;
      }
      const int up = y - 2 >= RY0 ? reef[i - 2 * W] : 0;
      const int up1 = y - 1 >= RY0 ? reef[i - W] : 0;
      const int lf = x >= 2 ? reef[i - 2] : 0;
      const int rt = x < W - 2 ? reef[i + 2] : 0;
      int r = (c * (255 - (up > up1 ? up : up1))) >> 8;
      const int side = (c * (255 - (lf < rt ? lf : rt))) >> 9;
      r = r > side ? r : side;
      rim[i] = (uint8_t)r;
    }
}

// ---- the water ----

// where the current and the turbulence take each row, and how the moon lies this frame
static void tables() {
  const int tide = (SIN[cT >> 22] * 26) >> 14;
  int k3 = k3q + tide;
  k3 = k3 < -256 ? -256 : (k3 > 256 ? 256 : k3);
  const int ak = k3 < 0 ? -k3 : k3;
  const int rv = ak <= 128 ? 0 : (ak - 128) * 2;
  const int p1 = (int)(tA >> 22), p2 = (int)(tB >> 22), p3 = (int)(tC >> 22);
  for (int y = 0; y < H; y++) {
    const int prof = UPT[y] - ((((rv * LOT[y]) >> 8) * 205) >> 8);
    CU[y] = (k3 * prof * 7100) >> 16;
    const int s = SIN[(y * 5 + p1) & 1023] * 3 + SIN[(y * 11 + 300 - p2) & 1023] * 2;
    TB[y] = ((s * 2200) >> 16) + ((SIN[(y * 23 + p3) & 1023] * 700) >> 14);
  }
  const int m = mm;
  const int sq = (m * m) >> 8;
  for (int y = 0; y < H; y++) sheet[y] = (sq * DFS[y]) >> 10;
  // three slanted bands: a band comes in as the moon grows, and they widen
  const int slm = (SIN[bS >> 22] * 40) >> 14;
  const int base[3] = {(int)(bM0 >> 17), 32767 - (int)(bM1 >> 17), (int)(bM2 >> 17)};
  const int sl[3] = {100 + slm, -70 - slm, 46 + (slm >> 1)};
  const int amp[3] = {m, clampi((m - 60) * 2, 0, m), clampi((m - 130) * 2, 0, m)};
  const int hwl[3] = {3 + ((m * 9) >> 8), 4 + ((m * 9) >> 8), 3 + ((m * 8) >> 8)};
  for (int b = 0; b < 3; b++) {
    bpos0[b] = base[b];
    bsl[b] = sl[b];
    bamp[b] = amp[b];
    bhw[b] = hwl[b] * 256;
    binv[b] = (64 << 16) / (hwl[b] * 256);
  }
}

// how much moonlight reaches a point (x in Q8 LED), 0..255
static inline int lightAt(int xq, int y) {
  int L = sheet[y];
  for (int b = 0; b < 3; b++) {
    const int amp = bamp[b];
    if (amp == 0) continue;
    const int pw = ((bpos0[b] + bsl[b] * y + 8192) & 32767) - 8192;
    int d = xq - pw;
    d = d < 0 ? -d : d;
    const int idx = (d * binv[b]) >> 16;
    if (idx < 64) L += (PROFB[idx] * ((amp * DF[y]) >> 8)) >> 8;
  }
  return L > 255 ? 255 : L;
}

// ---- the particles ----

// a bundle leaves the head h: from the dome, in a pulse, or (seeded) already part way up
static void spawn(int h, bool seeded) {
  const uint32_t r1 = rnd32(), r2 = rnd32(), r3 = rnd32();
  const uint32_t ry = seeded ? rnd32() : 0u;
  const int i = allocSlot();
  if (i < 0) return;
  const int r8 = 380 + ((b256 * 300) >> 8) + (int)(((r2 & 255u) * 70u) >> 8);
  const int vt = 7500 + (int)((((r2 >> 8) & 255u) * 3600u) >> 8) + (r8 - 380) * 7;
  const int srow = SURFY + 7 + (((256 - b256) * 50) >> 8) + (int)(((r3 & 255u) * 10u) >> 8);
  pk[i] = 1;
  px[i] = (hx[h] << 16) + (((((int)(r1 & 0xffffu)) - 32768) * hw[h] * 45) >> 5);
  pc[i] = (uint8_t)((r1 >> 16) & 7u);
  pd[i] = (uint8_t)(100 + (int)(r1 >> 28) * 6);
  pr[i] = (uint16_t)r8;
  pvt[i] = vt;
  ps[i] = srow << 16;
  ph[i] = (uint16_t)((r3 >> 8) & 0xffffu);
  pwr[i] = (uint16_t)(350 + (int)((r3 >> 24) & 7u) * 50);
  pam[i] = (uint16_t)(110 + (int)(r3 >> 27) * 8);
  if (seeded) {
    int row = 20 + (int)(((ry & 0xffffu) * 84u) >> 16);
    if (row < srow + 2) row = srow + 2;
    py[i] = (row << 16) + ((int)((ry >> 16) & 255u) << 8);
    pvy[i] = -vt;
    pvx[i] = ((CU[row] + TB[row]) * (int)pd[i]) >> 7;
    pa[i] = 99;
  } else {
    py[i] = (hyt[h] + 2 + (int)((r2 >> 16) & 3u)) << 16;
    pvy[i] = -((vt * 5) >> 3);
    pvx[i] = ((int)((r1 >> 20) & 255u) - 128) * 8;
    pa[i] = 0;
  }
}

// a bundle comes apart into pale single cells
static void split(int i) {
  const uint32_t r = rnd32();
  const int nc = 1 + (((int)pr[i] - 380) * 3) / 370;
  const int x0 = px[i], y0 = py[i], vx0 = pvx[i], vy0 = pvy[i] >> 1;
  uint32_t hs = r;
  for (int c = 0; c < nc; c++) {
    hs = mix(hs + 0x9e3779b9u);
    const int j = c == 0 ? i : allocSlot();
    if (j < 0) break;
    pk[j] = 2;
    px[j] = x0 + ((int)(hs & 255u) - 128) * 600;
    py[j] = y0 + ((int)((hs >> 8) & 255u) - 128) * 500;
    pvx[j] = vx0 + ((int)((hs >> 16) & 255u) - 128) * 30;
    pvy[j] = vy0;
    pvt[j] = 4369 + (int)((hs >> 24) & 15u) * 140;
    pr[j] = (uint16_t)(330 + (int)((hs >> 28) & 7u) * 12);
    pam[j] = (uint16_t)(30 + (int)((hs >> 4) & 63u));
    pwr[j] = (uint16_t)(300 + (int)((hs >> 10) & 7u) * 60);
    ph[j] = (uint16_t)((hs >> 3) & 0xffffu);
    pc[j] = (uint8_t)((hs >> 20) & 3u);
    pd[j] = (uint8_t)(100 + (int)((hs >> 22) & 15u) * 6);
    pa[j] = 0;
    ps[j] = 0;
  }
}

static void startBurst() {
  const uint32_t r1 = rnd32(), r2 = rnd32();
  const int n = nh;
  const int base = 44 + (((256 - b256) * 38) >> 8);
  const int B = base + (int)((r1 & 0xffffu) % 9u) - 4;
  const int D = 150 + (int)((r1 >> 16) % 110u);
  burstHead = nextHead;
  relH = burstHead;
  burstLeft = B;
  gapMax = imax(2, (2 * D) / B);
  relT = 0;
  evT = ((80 + (int)(((r2 & 0xffffu) * 200u) >> 16)) * 9) / (n + 6);
  nextHead = n > 1 ? (burstHead + 1 + (int)((r2 >> 16) % (uint32_t)(n - 1))) % n : 0;
  hg[burstHead] = 255;
}

static void begin() {
  for (int i = 0; i < MAXP; i++) {
    pk[i] = 0;
    fr[i] = (int16_t)(MAXP - 1 - i);
  }
  nfree = MAXP;
  for (int h = 0; h < MAXH; h++) {
    hg[h] = 0;
    hge[h] = 0;
  }
  burstLeft = 0;
  burstHead = 0;
  relH = 0;
  relT = 0;
  gapMax = 2;
  nextHead = 0;
  tables();
  layReef(nh);
  for (int h = 0; h < nh; h++) hg[h] = REST;
  for (int i = 0; i < 40; i++) {
    const uint32_t r = rnd32();
    spawn((int)(((r & 0xffffu) * (uint32_t)nh) >> 16), true);
  }
  // a few cells already lying under the surface
  for (int i = 0; i < 14; i++) {
    const uint32_t r = rnd32(), r2 = rnd32();
    const int j = allocSlot();
    if (j < 0) break;
    pk[j] = 3;
    px[j] = (int)(r & 0xffffu) * 64;
    py[j] = (SURFY + 3 + (int)((r >> 16) & 7u)) << 16;
    pvx[j] = ((int)((r2 >> 8) & 255u) - 128) * 20;
    pvy[j] = 0;
    pvt[j] = 0;
    pr[j] = (uint16_t)(330 + (int)((r2 >> 4) & 7u) * 12);
    pam[j] = (uint16_t)(30 + (int)(r2 & 63u));
    pwr[j] = (uint16_t)(300 + (int)((r2 >> 20) & 7u) * 60);
    ph[j] = (uint16_t)((r2 >> 3) & 0xffffu);
    pc[j] = (uint8_t)((r2 >> 28) & 3u);
    pd[j] = 128;
    pa[j] = 0;
    ps[j] = 80 + (int)((r2 >> 12) & 127u);
  }
  const uint32_t r = rnd32();
  nextHead = (int)(((r & 0xffffu) * (uint32_t)nh) >> 16);
  evT = 6;
  strT = 60 + (int)((r >> 16) % 100u);
  ready = true;
}

static void step() {
  const int n = nh;
  // a burst lets go of its bundles one after another
  if (burstLeft > 0) {
    relT--;
    if (relT <= 0) {
      spawn(relH, false);
      burstLeft--;
      hg[relH] = imin(255, hg[relH] + 40);
      const uint32_t g = rnd32();
      relT = 1 + (int)(((g >> 16) * (uint32_t)gapMax) >> 16);
      relH = (g & 7u) < 3u ? (burstHead + 1) % n : burstHead;
    }
  } else {
    evT--;
    if (evT <= 0) {
      startBurst();
    } else if (evT < 120) {
      const int v = REST + (((120 - evT) * 5) >> 3);
      if (hg[nextHead] < v) hg[nextHead] = v;
    }
  }
  // now and then one bundle lets go alone
  strT--;
  if (strT <= 0) {
    const uint32_t g = rnd32();
    const int h = (int)(((g & 0xffffu) * (uint32_t)n) >> 16);
    spawn(h, false);
    hg[h] = imin(255, hg[h] + 80);
    strT = 100 + (int)(((g >> 16) * 180u) >> 16);
  }
  for (int h = 0; h < n; h++)
    if (hg[h] > REST) hg[h] -= 2;

  for (int i = 0; i < MAXP; i++) {
    const int k = pk[i];
    if (k == 0) continue;
    ph[i] = (uint16_t)((ph[i] + pwr[i]) & 0xffff);
    if (k == 1) {
      pvy[i] += (-pvt[i] - pvy[i]) >> 6;
      const int iy = clampi(py[i] >> 16, 0, H - 1);
      pvx[i] += ((((CU[iy] + TB[iy]) * (int)pd[i]) >> 7) - pvx[i]) >> 5;
      px[i] += pvx[i];
      py[i] += pvy[i];
      if (pa[i] < 30000) pa[i]++;
      if (px[i] < -(8 << 16) || px[i] > (72 << 16)) freeSlot(i);
      else if (py[i] <= ps[i]) split(i);
    } else if (k == 2) {
      pvy[i] += (-pvt[i] - pvy[i]) >> 5;
      const int iy = clampi(py[i] >> 16, 0, H - 1);
      pvx[i] += ((((CU[iy] + TB[iy]) * (int)pd[i]) >> 7) - pvx[i]) >> 6;
      px[i] += pvx[i];
      py[i] += pvy[i];
      if (px[i] < -(8 << 16) || px[i] > (72 << 16)) freeSlot(i);
      else if (py[i] <= ((SURFY + 3) << 16)) {
        pk[i] = 3;
        py[i] = (SURFY + 3 + ((ph[i] >> 4) & 7)) << 16;
        pvy[i] = 0;
        pvx[i] += (((ph[i] >> 2) & 255) - 128) * 24;
        ps[i] = 110 + ((ph[i] >> 3) & 127);
      }
    } else {
      const int iy = SURFY + 4;
      pvx[i] += (CU[iy] + TB[iy] - pvx[i]) >> 7;
      px[i] += pvx[i];
      ps[i]--;
      if (ps[i] <= 0 || px[i] < -(8 << 16) || px[i] > (72 << 16)) freeSlot(i);
    }
  }
}

void setup() {
  // a sine from an integer series: x - x^3/6 + ..., x in Q24 over a quarter turn
  for (int i = 0; i <= 256; i++) {
    const int64_t x = ((int64_t)i * 26353589) / 256;
    const int64_t x2 = (x * x) >> 24;
    int64_t t = 16777216;
    t = 16777216 - ((x2 * t) >> 24) / 110;
    t = 16777216 - ((x2 * t) >> 24) / 72;
    t = 16777216 - ((x2 * t) >> 24) / 42;
    t = 16777216 - ((x2 * t) >> 24) / 20;
    t = 16777216 - ((x2 * t) >> 24) / 6;
    const int v = (int)((((x * t) >> 24) + 512) >> 10);
    SIN[i] = (int16_t)v;
    SIN[512 - i] = (int16_t)v;
    SIN[512 + (i % 512)] = (int16_t)-v;
    SIN[(1024 - i) & 1023] = (int16_t)-v;
  }
  SIN[0] = 0;
  SIN[512] = 0;
  for (int i = 0; i < 64; i++) {
    const int u = i * 4;
    int t = u < 40 ? 0 : ((u - 40) * 256) / 216;
    t = t > 256 ? 256 : t;
    const int s = (t * t * (768 - 2 * t)) >> 16;
    PROF[i] = (uint8_t)(255 - ((s * 255) >> 8));
    const int tb = i * 4;
    PROFB[i] = (int16_t)(256 - ((tb * tb * (768 - 2 * tb)) >> 16));
  }
  PROF[63] = 0;
  PROF[64] = 0;
  PROFB[64] = 0;
  for (int i = 0; i < 16; i++) {
    const int t = i * 16;
    LINEP[i] = (int16_t)(256 - ((t * t * (768 - 2 * t)) >> 16));
  }
  for (int j = 0; j < 40; j++) GLO[j] = (int16_t)(((40 - j) * (40 - j) * 96) / 1600);
  // water colour by row: pale and blue-green at the top, abyssal at the floor
  static const int A[6][4] = {
    {0, 12, 38, 74}, {40, 9, 27, 56}, {80, 6, 17, 38}, {96, 5, 12, 27}, {112, 12, 30, 50}, {127, 6, 14, 26},
  };
  for (int y = 0; y < H; y++) {
    int k = 0;
    while (k < 4 && y >= A[k + 1][0]) k++;
    const int y0 = A[k][0], y1 = A[k + 1][0];
    for (int c = 0; c < 3; c++) {
      const int a = A[k][c + 1], b = A[k + 1][c + 1];
      WATER[y * 3 + c] = (uint8_t)(a + (((b - a) * (y - y0)) / (y1 - y0)));
    }
  }
  for (int y = 0; y < H; y++) {
    const int q = y <= 6 ? 256 : 256 - (((y - 6) * 256) / 121);
    DF[y] = (int16_t)(12 + ((q * q * 244) >> 16));
    DFS[y] = (int16_t)((DF[y] * DF[y]) >> 8);
    DK[y] = (int16_t)(170 + ((86 * (127 - y)) >> 7));
    const int h2 = ((127 - y) * 256) / 127;
    UPT[y] = (int16_t)((h2 * 102 + ((h2 * h2) >> 8) * 154) >> 8);
    LOT[y] = (int16_t)(((256 - h2) * (256 - h2)) >> 8);
  }
  // salmon pink to coral orange, eight shades
  static const int CA[3] = {255, 92, 134};
  static const int CB[3] = {255, 130, 50};
  for (int s = 0; s < 8; s++)
    for (int c = 0; c < 3; c++) BCOL[s * 3 + c] = (uint8_t)((CA[c] * (7 - s) + CB[c] * s) / 7);
  for (int i = 0; i < 1024; i++) FK[i] = (int16_t)(198 + ((SIN[(i * 3) & 1023] * 40) >> 14) + ((SIN[(i * 8 + 99) & 1023] * 18) >> 14));
  for (int i = 0; i < 65; i++) {
    int r = 0;
    while ((r + 1) * (r + 1) <= i * 1024) r++;
    MOON[i] = (int16_t)r;
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc((size_t)(W * H * 3));
  ready = false;
  acc = 0;
  tA = 0x1234abcdu; tB = 0x7a3c19e5u; tC = 0x2f6d0b71u; cT = 0x51ee8a03u;
  bM0 = 0x13579bdfu; bM1 = 0xc0ffee11u; bM2 = 0x6a09e667u; bS = 0x3c6ef372u;
  wA = 0x510e527fu; wB = 0x9b05688cu; gA = 0x1f83d9abu; fA = 0x5be0cd19u;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &heads, 3.0f, 8.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &bundle, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 2, &current, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &moon, 0.0f, 1.0f, 1.0f / 48.0f);
  int n = PFMath::ifloor(heads + 0.5f);
  n = n < 3 ? 3 : (n > 8 ? 8 : n);
  const float b = bundle < 0.0f ? 0.0f : (bundle > 1.0f ? 1.0f : bundle);
  b256 = PFMath::ifloor(b * 256.0f + 0.5f);
  const float c = current < -1.0f ? -1.0f : (current > 1.0f ? 1.0f : current);
  k3q = PFMath::ifloor(c * 256.0f + 0.5f);
  const float mn = moon < 0.0f ? 0.0f : (moon > 1.0f ? 1.0f : moon);
  mm = MOON[PFMath::ifloor(mn * 64.0f + 0.5f)];
  if (!ready) {
    nh = n;
    begin();
  } else if (n != nh) {
    layReef(n);
  }

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tA += us * 100u;
  tB += us * 70u;
  tC += us * 148u;
  cT += us * 52u;
  bM0 += us * 40u;
  bM1 += us * 29u;
  bM2 += us * 53u;
  bS += us * 116u;
  wA += us * 1385u;
  wB -= us * 810u;
  gA += us * 477u;
  fA += us * 1201u;
  tables();

  acc += (int)us;
  int steps = 0;
  while (acc >= STEP_US && steps < MAXSTEP) {
    acc -= STEP_US;
    step();
    steps++;
  }
  if (acc >= STEP_US) acc = 0;
}

// ---- the picture ----

// light added round a point, screened over what is there: a soft disc of radius r8 (Q8 LED), body colour col at strength K of 256, a hotter core at strength KC; sx stretches it sideways
static void blob(int cx8, int cy8, int r8, int col0, int col1, int col2, int K, int KC, int sx, bool soft) {
  const int r2 = r8 * r8;
  const int inv = (64 << 24) / r2;
  const int xr = r8 << sx;
  const int xa = clampi((cx8 - xr) >> 8, 0, W - 1), xb = clampi((cx8 + xr) >> 8, 0, W - 1);
  const int ya = clampi((cy8 - r8) >> 8, 0, H - 1), yb = clampi((cy8 + r8) >> 8, 0, H - 1);
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 256 + 128 - cy8;
    const int dy2 = dy * dy;
    for (int x = xa; x <= xb; x++) {
      const int dx = (x * 256 + 128 - cx8) >> sx;
      const int d2 = dx * dx + dy2;
      if (d2 >= r2) continue;
      const int idx = (d2 * inv) >> 24;
      int a = (PROF[idx] * K) >> 8;
      if (soft) a = ((((64 - idx) * (64 - idx) * (64 - idx)) >> 6) * K) >> 12;
      const int ci = idx * 3;
      const int c = ci < 64 ? (PROF[ci] * KC) >> 8 : 0;
      const int p = (y * W + x) * 3;
      int r = (col0 * a + CORE[0] * c) >> 8;
      int g = (col1 * a + CORE[1] * c) >> 8;
      int b = (col2 * a + CORE[2] * c) >> 8;
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      fb[p] = (uint8_t)(fb[p] + ((r * (255 - fb[p])) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] + ((g * (255 - fb[p + 1])) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] + ((b * (255 - fb[p + 2])) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }
  const int m = mm;

  // the surface, a wavering line
  const int pa2 = (int)(wA >> 22), pb2 = (int)(wB >> 22);
  for (int x = 0; x < W; x++)
    ws[x] = SURFY * 256 + 128 + ((SIN[(x * 14 + pa2) & 1023] * 300) >> 14) + ((SIN[(x * 31 + 1024 - pb2 + 200) & 1023] * 160) >> 14) + ((SIN[(x * 57 + pa2 * 3) & 1023] * 70) >> 14);

  // the water: a colour a row, lit where the moonlight bands and the sheet fall
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) lt[x] = 0;
    for (int b = 0; b < 3; b++) {
      const int amp = bamp[b];
      if (amp == 0) continue;
      const int a2 = (amp * DF[y]) >> 8;
      const int pw = ((bpos0[b] + bsl[b] * y + 8192) & 32767) - 8192;
      const int hwb = bhw[b];
      const int xa = imax(0, (pw - hwb) >> 8), xb = imin(W - 1, (pw + hwb) >> 8);
      const int iv = binv[b];
      for (int x = xa; x <= xb; x++) {
        int d = x * 256 + 128 - pw;
        d = d < 0 ? -d : d;
        const int idx = (d * iv) >> 16;
        if (idx < 64) lt[x] += (PROFB[idx] * a2) >> 8;
      }
    }
    const int wr = WATER[y * 3], wg = WATER[y * 3 + 1], wb = WATER[y * 3 + 2];
    const int sh = sheet[y];
    int p = y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      int L = lt[x] + sh;
      L = L > 255 ? 255 : L;
      fb[p] = (uint8_t)(wr + ((SHC[0] * L) >> 9));
      fb[p + 1] = (uint8_t)(wg + ((SHC[1] * L) >> 9));
      fb[p + 2] = (uint8_t)(wb + ((SHC[2] * L) >> 9));
    }
  }

  // the surface line and the glow under it, dark air above it
  const int lineI = 110 + ((m * 130) >> 8);
  const int glowI = 60 + ((m * 150) >> 8);
  for (int y = 0; y < 16; y++) {
    int p = y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      const int d = y * 256 + 128 - ws[x];
      int r = fb[p], g = fb[p + 1], b = fb[p + 2];
      if (d < 0) {
        const int sm = d < -384 ? 256 : (-d * 171) >> 8;
        r += ((0 - r) * sm) >> 8;
        g += ((0 - g) * sm) >> 8;
        b += ((0 - b) * sm) >> 8;
      }
      int ci = d - 128;
      ci = (ci < 0 ? -ci : ci) >> 5;
      int L = ci < 16 ? (LINEP[ci] * lineI) >> 8 : 0;
      if (d >= 0) {
        const int gj = d >> 6;
        if (gj < 40) L += (GLO[gj] * glowI) >> 8;
      }
      r += (LC[0] * L) >> 8;
      g += (LC[1] * L) >> 8;
      b += (LC[2] * L) >> 8;
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }

  // moon glints along the surface
  const int ng = 2 + ((m * 6) >> 8);
  for (int q = 0; q < ng; q++) {
    const int i = ORD[q];
    const uint32_t gph = gA * (uint32_t)(3 + i) + (uint32_t)i * 0x2468ace1u;
    const int xg = 4 + 8 * i + ((SIN[(gph >> 22) & 1023] * 6) >> 14);
    const uint32_t bp = gA * (uint32_t)(5 + 2 * i) + (uint32_t)i * 0x3b9aca07u;
    int bl = SIN[(bp >> 22) & 1023];
    bl = bl < 0 ? 0 : bl;
    const int K = (((bl * bl) >> 14) * (70 + ((m * 150) >> 8))) >> 14;
    if (K > 4) blob(xg * 256 + 128, ws[clampi(xg, 0, W - 1)] + 128, 560, 235, 245, 255, K, 0, 1, false);
  }

  // the reef: dark shapes on the floor, edged by the light of the heads that are letting go
  const int fl = (int)(fA >> 22);
  for (int h = 0; h < nh; h++) hge[h] = (hg[h] * FK[(fl + h * 173) & 1023]) >> 8;
  for (int h = 0; h < nh; h++) {
    const int K = (hge[h] * 90) >> 8;
    if (K > 3) blob(hx[h] * 256 + 128, hyt[h] * 256, 2560, RIMC[0], RIMC[1], RIMC[2], K, 0, 0, true);
  }
  for (int y = RY0; y < H; y++) {
    int p = (y * W) * 3;
    int ri = (y - RY0) * W;
    for (int x = 0; x < W; x++, p += 3, ri++) {
      const int c = reef[ri];
      if (c == 0) continue;
      int r = fb[p] + (((4 - fb[p]) * c) >> 8);
      int g = fb[p + 1] + (((3 - fb[p + 1]) * c) >> 8);
      int b = fb[p + 2] + (((8 - fb[p + 2]) * c) >> 8);
      const int id = rid[ri];
      if (id < MAXH) {
        const int e = (rim[ri] * hge[id]) >> 8;
        r += (RIMC[0] * e) >> 8;
        g += (RIMC[1] * e) >> 8;
        b += (RIMC[2] * e) >> 8;
      }
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }

  // the cells, then the bundles
  for (int i = 0; i < MAXP; i++) {
    const int k = pk[i];
    if (k < 2) continue;
    const int wob = (SIN[ph[i] >> 6] * (int)pam[i]) >> 14;
    const int cx8 = (px[i] >> 8) + wob;
    const int cy8 = py[i] >> 8;
    const int y = clampi(cy8 >> 8, 0, H - 1);
    int K = 170;
    if (k == 3) {
      const int t = ps[i];
      K = t < 90 ? (K * t * 728) >> 16 : K;
    } else if (pa[i] < 21) {
      K = (K * pa[i] * 12) >> 8;
    }
    const int L = lightAt(cx8, y);
    K = (K * (DK[y] + (L >> 1))) >> 8;
    const int rr = (int)pc[i] * 10;
    blob(cx8, cy8, (int)pr[i], CREAM[0], CREAM[1] - rr, CREAM[2] - rr, K, 0, 0, false);
  }
  for (int i = 0; i < MAXP; i++) {
    if (pk[i] != 1) continue;
    const int wob = (SIN[ph[i] >> 6] * (int)pam[i]) >> 14;
    const int cx8 = (px[i] >> 8) + wob;
    const int cy8 = py[i] >> 8;
    const int y = clampi(cy8 >> 8, 0, H - 1);
    const int L = lightAt(cx8, y);
    int K = (DK[y] * (210 + ((L * 110) >> 8))) >> 8;
    if (pa[i] < 21) K = (K * pa[i] * 12) >> 8;
    const int r8 = (int)pr[i];
    const int sd = pc[i];
    const int lobes = r8 > 620 ? 3 : (r8 > 500 ? 2 : 1);
    if (lobes == 1) {
      const int s = sd * 3;
      blob(cx8, cy8, r8, BCOL[s], BCOL[s + 1], BCOL[s + 2], K, (K * 70) >> 8, 0, false);
    } else {
      const int rl = (r8 * 9) >> 4;
      const int off = (r8 * 5) >> 4;
      const int ang = ph[i] >> 6;
      const int step3 = lobes == 2 ? 512 : 341;
      for (int k = 0; k < lobes; k++) {
        const int a = (ang + k * step3) & 1023;
        const int sk = clampi(sd + k - 1, 0, 7) * 3;
        blob(cx8 + ((SIN[(a + 256) & 1023] * off) >> 14), cy8 + ((SIN[a] * off) >> 14), rl, BCOL[sk], BCOL[sk + 1], BCOL[sk + 2], K, (K * 60) >> 8, 0, false);
      }
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    int p = y * W * 3;
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
  PFCanvas::present();
}
}  // namespace SpawningNight
