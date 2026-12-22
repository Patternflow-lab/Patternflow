// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lawn Striping
// Author:  patternflow-lab
// Lineage: lawn striping as groundsmen cut it, the light and dark bands of turf bent toward and away from the eye by a mower's roller; original, pattern round 540
// Twin:    incoming/pattern-study/patterns/lawn-striping.js (the JavaScript is the source of truth)
//
// The device's copy of Lawn Striping, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. Each LED keeps its grass's lean as two
// 16-bit numbers and how lately it was cut as a byte, in three buffers from
// PFMem. A step lays only the LEDs the mower passed since the last one (a box
// a stripe wide and a few LEDs long), and four times a second lets every blade
// stand up a little, two multiplies an LED. A frame reads the lean, adds a
// tuft's own lean from a 64 x 64 table (two multiplies), the cat's paw and
// the squall where they are, takes the dot product with the light (two
// multiplies), dims it by the clouds on the rows a cloud reaches (three
// multiplies from per-column and per-row tables, once for each two LEDs), and
// reads the colour from a 16 x 128 palette packed one word a colour, adding
// the fresh-cut tint as one more word. Under a million instructions a frame on
// the PC. No libm call runs after setup(), nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LawnStriping {
const char* NAME = "Lawn Striping";
const char* const KNOB_LABELS[4] = {"Plan", "Stripes", "Roller", "Clip"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
static const int32_t SW[5] = {4096, 2731, 2048, 1489, 1024};

// knobs, opening where the Lab opens them
float planK = 0.0f;
float stripesK = 2.0f;
float rollerK = 0.0f;
float clipK = 0.06f;

static int16_t SIN[1024];
static int16_t BUMP[257];
static uint32_t PAL[16 * 128];  // r | g << 8 | b << 16
static int32_t PX[3 * W], PY[3 * H], GS[256];
static int16_t ROWT[256];
static int8_t JX[64 * 64], JY[64 * 64];
static bool tabled = false;

static int16_t* LX = nullptr;
static int16_t* LY = nullptr;
static uint8_t* FR = nullptr;
static uint32_t FT[64];  // the fresh-cut tint, packed like PAL; no channel carries

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }

// blades in tufts: a hash for each LED, summed over the 3 x 3 around it
static uint32_t tuft(int x, int y) {
  uint32_t h = (uint32_t)(x & 63) * 374761393u + (uint32_t)(y & 63) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int u = 0; u <= 256; u++) BUMP[u] = (int16_t)(((256 - u) * (256 - u)) >> 8);
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) {
      int32_t sx = 0, sy = 0;
      for (int v = -1; v <= 1; v++)
        for (int u = -1; u <= 1; u++) {
          const uint32_t h = tuft(x + u, y + v);
          sx += (int32_t)(h & 255) - 128;
          sy += (int32_t)((h >> 8) & 255) - 128;
        }
      sx = (sx * 5) >> 4;
      sy = (sy * 5) >> 4;
      JX[y * 64 + x] = (int8_t)(sx < -128 ? -128 : sx > 127 ? 127 : sx);
      JY[y * 64 + x] = (int8_t)(sy < -128 ? -128 : sy > 127 ? 127 : sy);
    }
  static const int32_t KI[5] = {0, 40, 64, 96, 127};
  static const int32_t K[5][3] = {
      {8, 30, 14}, {26, 70, 28}, {50, 102, 36}, {100, 148, 56}, {178, 206, 120},
  };
  for (int l = 0; l < 16; l++) {
    const int32_t sun = 140 + (l * 116) / 15;
    const int32_t cool = 15 - l;
    for (int i = 0; i < 128; i++) {
      int k = 0;
      while (k < 3 && i >= KI[k + 1]) k++;
      const int32_t f = ((i - KI[k]) * 256) / (KI[k + 1] - KI[k]);
      int32_t c[3];
      for (int j = 0; j < 3; j++) c[j] = ((K[k][j] + (((K[k + 1][j] - K[k][j]) * f) >> 8)) * sun) >> 8;
      c[2] += cool;
      c[0] -= cool >> 1;
      const int32_t yl = (77 * c[0] + 150 * c[1] + 29 * c[2]) >> 8;
      uint32_t p = 0;
      for (int j = 0; j < 3; j++) {
        const int32_t v = yl + (((c[j] - yl) * 170) >> 8);
        p |= (uint32_t)(v < 0 ? 0 : v > 255 ? 255 : v) << (8 * j);
      }
      PAL[l * 128 + i] = p;
    }
  }
  for (int c = 0; c < 256; c++) ROWT[c] = (int16_t)(((256 - c) >> 4 > 15 ? 15 : (256 - c) >> 4) * 128);
  tabled = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

// the state
static int init = 0;
static int32_t k1 = 0, li = 2, k3 = 0, k4 = 15;
static int32_t urem = 0, c1 = 0, c2 = 0, dacc = 0;
// the mower
static int32_t mow = 0, waitU = 0, th = 0, mdx = 0, mdy = 0, mnx = 0, mny = 0;
static int32_t u0 = 0, msw = 2048, nsw = 0, mk = 0, dir0 = 1, vlo = 0, vhi = 0, mh = 0, hrem = 0, turn = 0;
static int32_t amp = 0, wph = 0, plan0 = 0, li0 = 2;
// the wind, the gust and the squall
static int32_t wa = 0;
static int32_t gOn = 0, gNext = 2000, gx0 = 0, gy0 = 0, gdx = 0, gdy = 0, gsp = 0, gp = 0, grem = 0, gr = 10, glife = 0, gage = 0, gamp = 0, gcp = 0;
static int32_t sOn = 0, sNext = 60000, sdx = 0, sdy = 0, sp = 0, srem = 0, s0 = 0, s1 = 0;
// clouds
static int32_t cx[3], cy[3], cdx[3], cdy[3], cp[3], crem[3], crx[3], cry[3], cd[3], cx0[3], cy0[3], clen[3];

static void reset() {
  init = 0;
  k1 = 0; li = 2; k3 = 0; k4 = 15;
  urem = c1 = c2 = dacc = 0;
  mow = waitU = th = mdx = mdy = mnx = mny = 0;
  u0 = 0; msw = 2048; nsw = mk = 0; dir0 = 1; vlo = vhi = mh = hrem = turn = 0;
  amp = wph = plan0 = 0; li0 = 2;
  wa = 0;
  gOn = 0; gNext = 2000; gx0 = gy0 = gdx = gdy = gsp = gp = grem = 0; gr = 10; glife = gage = gamp = gcp = 0;
  sOn = 0; sNext = 60000; sdx = sdy = sp = srem = s0 = s1 = 0;
  for (int c = 0; c < 3; c++) {
    cx[c] = cy[c] = cdx[c] = cdy[c] = cp[c] = crem[c] = 0;
    crx[c] = 30; cry[c] = 40; cd[c] = cx0[c] = cy0[c] = clen[c] = 0;
  }
  if (LX) memset(LX, 0, N * sizeof(int16_t));
  if (LY) memset(LY, 0, N * sizeof(int16_t));
  if (FR) memset(FR, 0, N);
}

// the spread of the panel along a direction (Q14 unit vector), Q8 LED
static void spread(int32_t ax, int32_t ay, int32_t* lo, int32_t* hi) {
  static const int32_t cs[4][2] = {{0, 0}, {W * 256, 0}, {0, H * 256}, {W * 256, H * 256}};
  for (int i = 0; i < 4; i++) {
    const int32_t p = (cs[i][0] * ax + cs[i][1] * ay) >> 14;
    if (i == 0 || p < *lo) *lo = p;
    if (i == 0 || p > *hi) *hi = p;
  }
}

static void startMow(int first) {
  int32_t stp;
  if (first) stp = 0;
  else if (k1 <= 0) stp = 256 + ((-k1 * 256) >> 8);
  else stp = 256;
  th = (th + stp + rndi(11) - 5) & 1023;
  mdx = cosq(th);
  mdy = sinq(th);
  mnx = -mdy;
  mny = mdx;
  msw = SW[li];
  amp = k1 > 0 ? (k1 * ((msw * 115) >> 8)) >> 8 : 0;
  wph = rndi(1024);
  int32_t ulo = 0, uhi = 0, vl = 0, vh = 0;
  spread(mnx, mny, &ulo, &uhi);
  spread(mdx, mdy, &vl, &vh);
  u0 = ulo - amp - 640 - rndi(msw);
  nsw = (uhi + amp + 640 - u0) / msw + 1;
  vlo = vl - 640;
  vhi = vh + 640;
  mk = 0;
  mh = vlo;
  hrem = 0;
  turn = 0;
  dir0 = rndi(2) ? 1 : -1;
  mow = 1;
  plan0 = k1;
  li0 = li;
}

// lay the grass the mower passed over between local positions h0 and h1 of pass mk
static void lay(int32_t h0, int32_t h1) {
  const int32_t dir = (mk & 1) ? -dir0 : dir0;
  const int32_t vsum = vlo + vhi;
  const int32_t uk = u0 + mk * msw, sw = msw;
  const int32_t soft = 96 + (((k4 + 256) * 512) >> 9);
  const int32_t isoft = (4096 << 8) / soft;
  const int32_t a = k3 <= 0 ? 614 + (((k3 + 256) * 1106) >> 8) : 1720 + ((k3 * 2048) >> 8);
  const int32_t tx = (dir * mdx) >> 2, ty = (dir * mdy) >> 2;
  const int32_t vr0 = dir > 0 ? h0 : vsum - h1, vr1 = dir > 0 ? h1 : vsum - h0;
  const int32_t ua = uk - amp - soft, ub = uk + sw + amp + soft;
  int32_t xlo = 1 << 30, xhi = -(1 << 30), ylo = 1 << 30, yhi = -(1 << 30);
  const int32_t us[2] = {ua, ub}, vs[2] = {vr0, vr1};
  for (int i = 0; i < 2; i++)
    for (int j = 0; j < 2; j++) {
      const int32_t X = (us[i] * mnx + vs[j] * mdx) >> 14, Y = (us[i] * mny + vs[j] * mdy) >> 14;
      if (X < xlo) xlo = X;
      if (X > xhi) xhi = X;
      if (Y < ylo) ylo = Y;
      if (Y > yhi) yhi = Y;
    }
  int32_t x0 = (xlo >> 8) - 1, x1 = (xhi >> 8) + 1, y0 = (ylo >> 8) - 1, y1 = (yhi >> 8) + 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t Y = y * 256 + 128;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t X = x * 256 + 128;
      const int32_t v = (X * mdx + Y * mdy) >> 14;
      const int32_t vl = dir > 0 ? v : vsum - v;
      if (vl < h0 || vl >= h1) continue;
      int32_t u = (X * mnx + Y * mny) >> 14;
      if (amp) u -= (amp * sinq((v >> 4) + wph)) >> 14;
      const int32_t uu = u - uk;
      int32_t tap;
      if (uu < 0) {
        if (uu <= -soft) continue;
        tap = ((soft + uu) * isoft) >> 8;
      } else if (uu >= sw) {
        if (uu >= sw + soft) continue;
        tap = ((sw + soft - uu) * isoft) >> 8;
      } else
        tap = 4096;
      const int32_t w = (a * tap) >> 12;
      const int i = y * W + x;
      LX[i] = (int16_t)(LX[i] + (((tx - LX[i]) * w) >> 12));
      LY[i] = (int16_t)(LY[i] + (((ty - LY[i]) * w) >> 12));
      const int32_t f = (tap * 255) >> 12;
      if (f > FR[i]) FR[i] = (uint8_t)f;
    }
  }
}

static void standUp() {
  for (int i = 0; i < N; i++) {
    const int32_t f = FR[i];
    if (f) FR[i] = (uint8_t)((f * 255) >> 8);
    int32_t v = LX[i];
    if (v > 0) LX[i] = (int16_t)((v * 4093) >> 12);
    else if (v < 0) LX[i] = (int16_t)(-((-v * 4093) >> 12));
    v = LY[i];
    if (v > 0) LY[i] = (int16_t)((v * 4093) >> 12);
    else if (v < 0) LY[i] = (int16_t)(-((-v * 4093) >> 12));
  }
}

static void spawnGust() {
  const int32_t a = (wa + rndi(161) - 80) & 1023;
  gdx = cosq(a);
  gdy = sinq(a);
  gr = 9 + rndi(12);
  gsp = 26 + rndi(16);
  const int32_t tx = (8 + rndi(48)) * 256;
  const int32_t ty = (12 + rndi(104)) * 256;
  const int32_t back = 36 * 256;
  gx0 = tx - ((back * gdx) >> 14);
  gy0 = ty - ((back * gdy) >> 14);
  gp = 0;
  grem = 0;
  gcp = rndi(2048);
  glife = (72 * 1000) / gsp;
  gage = 0;
  gamp = 2400 + rndi(1200);
  gOn = 1;
}

static void spawnSquall() {
  wa = (wa + rndi(129) - 64) & 1023;
  sdx = cosq(wa);
  sdy = sinq(wa);
  int32_t lo = 0, hi = 0;
  spread(sdx, sdy, &lo, &hi);
  s0 = lo - 24 * 256;
  s1 = hi + 24 * 256;
  sp = s0;
  srem = 0;
  sOn = 1;
}

static void spawnCloud(int c, int anywhere) {
  const int32_t a = (wa + rndi(97) - 48) & 1023;
  cdx[c] = cosq(a);
  cdy[c] = sinq(a);
  crx[c] = 22 + rndi(26);
  cry[c] = 30 + rndi(40);
  cd[c] = 90 + rndi(110);
  int32_t lo = 0, hi = 0;
  spread(cdx[c], cdy[c], &lo, &hi);
  const int32_t rr = (crx[c] > cry[c] ? crx[c] : cry[c]) * 256;
  const int32_t q = rndi(W * 256);
  const int32_t r = rndi(H * 256);
  const int32_t back = ((q * cdx[c] + r * cdy[c]) >> 14) - lo + rr;
  cx0[c] = q - ((back * cdx[c]) >> 14);
  cy0[c] = r - ((back * cdy[c]) >> 14);
  clen[c] = hi - lo + 2 * rr;
  cp[c] = anywhere ? rndi(clen[c] >> 1) : 0;
  crem[c] = 0;
}

static void step(int32_t us) {
  urem += us;
  const int32_t ms = urem / 1000;
  urem -= ms * 1000;
  c1 = (c1 + ms) % 293000;
  c2 = (c2 + ms) % 431000;

  dacc += us;
  while (dacc >= 250000) {
    dacc -= 250000;
    standUp();
  }

  const bool changed = li != li0 || k1 - plan0 > 40 || plan0 - k1 > 40;
  if (mow) {
    if (turn > 0) {
      turn -= us;
      if (turn <= 0) {
        turn = 0;
        if (mk >= nsw || changed) {
          mow = 0;
          waitU = changed ? 400000 : 3000000 + rndi(6000) * 1000;
        }
      }
    } else {
      const int32_t acc = hrem + us * ((403 * 2048) / msw);
      const int32_t h0 = mh;
      mh += acc >> 16;
      hrem = acc & 65535;
      lay(h0, mh);
      if (mh >= vhi) {
        mk++;
        mh = vlo;
        hrem = 0;
        turn = 600000;
      }
    }
  } else {
    waitU -= us;
    if (waitU <= 0 || (changed && waitU > 400000)) startMow(0);
  }

  if (gOn) {
    const int32_t acc = grem + gsp * 256 * ms;
    const int32_t d = acc / 1000;
    grem = acc - d * 1000;
    gp += d;
    gcp += (d * 3) >> 1;
    gage += ms;
    if (gage >= glife) gOn = 0;
  } else {
    gNext -= ms;
    if (gNext <= 0) {
      spawnGust();
      gNext = 2500 + rndi(6500);
    }
  }

  if (sOn) {
    const int32_t acc = srem + 34 * 256 * ms;
    const int32_t d = acc / 1000;
    srem = acc - d * 1000;
    sp += d;
    if (sp > s1) sOn = 0;
  } else {
    sNext -= ms;
    if (sNext <= 0) {
      spawnSquall();
      sNext = 110000 + rndi(110000);
    }
  }

  for (int c = 0; c < 3; c++) {
    const int32_t acc = crem[c] + 3 * 256 * ms;
    const int32_t d = acc / 1000;
    crem[c] = acc - d * 1000;
    cp[c] += d;
    if (cp[c] > clen[c]) spawnCloud(c, 0);
    cx[c] = cx0[c] + ((cp[c] * cdx[c]) >> 14);
    cy[c] = cy0[c] + ((cp[c] * cdy[c]) >> 14);
  }
}

static void start() {
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      LX[i] = (int16_t)((sinq(x * 23 + y * 9) * 3 + sinq(y * 31 - x * 17 + 300) * 2) >> 6);
      LY[i] = (int16_t)((sinq(x * 13 - y * 21 + 500) * 3 + sinq(x * 41 + y * 7) * 2) >> 6);
    }
  wa = rndi(1024);
  th = rndi(4) * 256;
  gNext = 800 + rndi(2000);
  sNext = 50000 + rndi(90000);
  spawnCloud(0, 1);
  spawnCloud(1, 1);
  spawnCloud(2, 1);
  startMow(1);
  for (int i = 0; i < 1000; i++) step(100000);
}

void setup() {
  if (!tabled) tables();
  if (!LX) LX = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!LY) LY = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!FR) FR = (uint8_t*)PFMem::alloc(N);
  reset();
}

static bool ready() { return LX && LY && FR; }

static int32_t knob256(float v) { return v < -1.0f ? -256 : v > 1.0f ? 256 : PFMath::ifloor(v * 256.0f); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &planK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stripesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rollerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &clipK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(planK);
  k3 = knob256(rollerK);
  k4 = knob256(clipK);
  int32_t l = PFMath::ifloor(stripesK + 0.5f);
  li = l < 0 ? 0 : l > 4 ? 4 : l;
  if (!init) {
    init = 1;
    li0 = li;
    plan0 = k1;
    start();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  const int32_t phi = 832 + ((sinq((c1 * 1024) / 293000) * 96 + sinq((c2 * 1024) / 431000 + 300) * 64) >> 14);
  const int32_t Lx = cosq(phi), Ly = sinq(phi);
  const int32_t gclip = 330 + (((k4 + 256) * 270) >> 9);
  const int32_t jit = 1 + (((k4 + 256) * 6) >> 9);
  const int32_t gk = 128 + ((k4 + 256) >> 1);
  const int32_t ts = 96 + (((256 - k4) * 160) >> 9);
  for (int32_t k = 0; k < 64; k++) FT[k] = (uint32_t)((k * 40 * ts) >> 14) | (uint32_t)((k * 42 * ts) >> 14) << 8 | (uint32_t)((k * 10 * ts) >> 14) << 16;

  for (int c = 0; c < 256; c++) GS[c] = (gclip * (96 + (((256 - c) * 160) >> 8))) >> 8;
  const int32_t gs0 = GS[0];
  for (int c = 0; c < 3; c++) {
    const int32_t irx = 65536 / (crx[c] * crx[c]), iry = 65536 / (cry[c] * cry[c]);
    const int32_t rx16 = crx[c] * 16, ry16 = cry[c] * 16;
    for (int32_t x = 0; x < W; x++) {
      int32_t d = (x * 256 + 128 - cx[c]) >> 4;
      if (d < 0) d = -d;
      const int32_t u = d < rx16 ? (d * d * irx) >> 16 : 256;
      PX[c * W + x] = u < 256 ? (BUMP[u] * cd[c]) >> 8 : 0;
    }
    for (int32_t y = 0; y < H; y++) {
      int32_t d = (y * 256 + 128 - cy[c]) >> 4;
      if (d < 0) d = -d;
      const int32_t u = d < ry16 ? (d * d * iry) >> 16 : 256;
      PY[c * H + y] = u < 256 ? BUMP[u] : 0;
    }
  }

  int32_t gx = 0, gy = 0, gr16 = 0, igr = 0, genv = 0, gxa = W, gxb = -1, gya = H, gyb = -1, ga = 0;
  if (gOn) {
    gx = gx0 + ((gp * gdx) >> 14);
    gy = gy0 + ((gp * gdy) >> 14);
    gr16 = gr * 16;
    igr = 65536 / (gr * gr);
    const int32_t q = (gage * 256) / glife;
    genv = q < 64 ? q * 4 : q > 160 ? ((256 - q) * 8) / 3 : 256;
    if (genv < 0) genv = 0;
    ga = (((gamp * gk) >> 8) * genv) >> 8;
    gxa = (gx >> 8) - gr - 1;
    gxb = (gx >> 8) + gr + 1;
    gya = (gy >> 8) - gr - 1;
    gyb = (gy >> 8) + gr + 1;
  }
  const int32_t gspan = gxb >= gxa ? gxb - gxa : 0;
  int32_t sa = 0, spp = 0, sx = 0, sy = 0;
  if (sOn) {
    sa = (2600 * gk) >> 8;
    spp = sp;
    sx = sdx;
    sy = sdy;
  }

  for (int32_t y = 0; y < H; y++) {
    const int32_t Y = y * 256 + 128;
    const int32_t py0 = PY[y], py1 = PY[H + y], py2 = PY[2 * H + y];
    const bool cloudy = (py0 | py1 | py2) != 0;
    const int32_t ga0 = y >= gya && y <= gyb ? gxa : 1 << 20;
    const int jr = (y & 63) * 64;
    int32_t g = gs0, row = 15 * 128;
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      int32_t lx = LX[i] + JX[jr + x] * jit, ly = LY[i] + JY[jr + x] * jit;
      if ((uint32_t)(x - ga0) <= (uint32_t)gspan) {
        const int32_t ddx = (x * 256 + 128 - gx) >> 4, ddy = (Y - gy) >> 4;
        const int32_t d2 = ddx * ddx + ddy * ddy;
        if (d2 < gr16 * gr16) {
          const int32_t u = (d2 * igr) >> 16;
          if (u < 256) {
            const int32_t pr = (((x * 256 + 128) * gdx + Y * gdy) >> 14) - gcp;
            const int32_t cr = (sinq(pr >> 1) + 16384) >> 7;
            const int32_t add = (((ga * BUMP[u]) >> 8) * ((cr * cr) >> 8)) >> 8;
            lx += (add * gdx) >> 14;
            ly += (add * gdy) >> 14;
          }
        }
      }
      if (sa) {
        const int32_t rel = ((((x * 256 + 128) * sx + Y * sy) >> 14) - spp) >> 4;
        if (rel > -480 && rel < 96) {
          const int32_t e = rel < 0 ? BUMP[(rel * rel * 73) >> 16] : BUMP[(rel * rel * 7282) >> 18];
          const int32_t cr = (sinq(rel * 6) + 16384) >> 7;
          const int32_t add = (((sa * e) >> 8) * (96 + ((cr * 160) >> 8))) >> 8;
          lx += (add * sx) >> 14;
          ly += (add * sy) >> 14;
        }
      }
      int32_t sh = (lx * Lx + ly * Ly) >> 14;
      if (cloudy && (x & 1) == 0) {
        int32_t cl = (PX[x] * py0 + PX[W + x] * py1 + PX[2 * W + x] * py2) >> 8;
        if (cl > 255) cl = 255;
        g = GS[cl];
        row = ROWT[cl];
      }
      sh = (sh * g) >> 8;
      int32_t si = (sh + 4096) >> 6;
      si = si < 0 ? 0 : si > 127 ? 127 : si;
      const uint32_t c = PAL[row + si] + FT[FR[i] >> 2];
      PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace LawnStriping
