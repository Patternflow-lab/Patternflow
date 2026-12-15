// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Spark Test
// Author:  patternflow-lab
// Lineage: the metalworker's spark test for identifying steel by the sparks it throws on a grinding wheel (carbon bursts, forks and straw-coloured carrier lines); incandescent cooling after the black-body colours of heated iron; the picture original, pattern round 361
// Twin:    incoming/pattern-study/patterns/spark-test.js (the JavaScript is the source of truth)
//
// The device's copy of Spark Test, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The sparks are moved in 1/60 s steps, a frame running as many steps as
// the time since the last one holds. A step cools the 8192-byte heat buffer
// (one read and one write a LED), then moves every live spark and draws the
// stretch it flew as a run of quarter-LED dabs, four writes a dab. About 600
// sparks fly at the opening and the pool holds 1800. A LED is then one read of
// the buffer and one read of a 256 entry heat palette. No libm call runs after
// setup(). Nothing is allocated after it. The spark pool and the heat buffer
// come from PFMem in setup(), 44 KB between them, and the statics are 2 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SparkTest {
const char* NAME = "Spark Test";
const char* const KNOB_LABELS[4] = {"Steel", "Press", "Throw", "Aim"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NP = 1800;  // sparks alive at once
constexpr int STEP_US = 16667;  // the sparks are moved sixty times a second whatever the frame rate is
constexpr int FLOORY = 118;  // the floor row
constexpr int FLOORQ = FLOORY * 256;
constexpr int XMIN = 5 * 256;
constexpr int XMAX = 14 * 256;
constexpr int KY = 14;  // the row of the first cut

// knobs, opening where the Lab opens them
float kSteel = 0.0f;
float kPress = 2.0f;
float kThrow = 0.0f;
float kAim = 0.06f;

// ---------------------------------------------------------------- tables
static int16_t SIN[4096];  // Q14, 4096 steps a turn (Bhaskara's rational formula)
static uint8_t PAL[256 * 3];
static uint8_t FLG[16];

static const int HK[10][4] = {
    {0, 0, 0, 0},      {22, 0, 0, 0},      {34, 90, 4, 0},     {60, 235, 35, 0},    {90, 255, 95, 0},
    {130, 255, 170, 20}, {170, 255, 215, 80}, {210, 255, 240, 160}, {245, 255, 250, 215}, {255, 255, 255, 240},
};

// ---------------------------------------------------------------- state
static bool inited = false;
static int acc = 0;
static uint32_t xs = 1;
static int np = 0;
static int32_t* PX = nullptr;
static int32_t* PY = nullptr;
static int16_t* VX = nullptr;
static int16_t* VY = nullptr;
static uint16_t* PH = nullptr;
static uint16_t* PC = nullptr;
static uint8_t* PD = nullptr;
static uint8_t* PL = nullptr;
static uint8_t* PT = nullptr;
static uint8_t* PB = nullptr;
static uint8_t* HB = nullptr;
static uint8_t KBL[3 * W];  // the glowing edge of the last three cuts
static uint8_t KR[3] = {KY, 255, 255};
static int kl = 0, cut = KY, cutT = 1800, sy0 = KY * 256, stp = 0;
static bool lifted = false;
static uint8_t FG[W];
static int sx = 10 * 256, svx = 0, svt = 56, dirT = 360;
static uint32_t ph0 = 0x10000000u, ph1 = 0x66000000u;
static uint32_t mp[6] = {0x00000000u, 0x40000000u, 0x80000000u, 0xc0000000u, 0x20000000u, 0x90000000u};
static int aOff = 0, vMul = 256, rMul = 256;
static int sy = KY * 256;
static int spawnAcc = 0;
static int evt = 3000, eve = -1;
static int sK = 128, pq = 128, wq = 128, aq = 135;
static int a0 = 0, vb = 0, rate = 0, pbk = 0, nf = 0, h0k = 0, lifek = 0, chunkP = 0, dk = 64;

static uint32_t rnd() {
  uint32_t x = xs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  xs = x;
  return x;
}

// one anti-aliased dab of heat, a quarter-LED accurate
static void dab(int X, int Y, int h) {
  const int ix = X >> 8, iy = Y >> 8;
  if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) return;
  const int fx = X & 255, fy = Y & 255;
  const int i = iy * W + ix;
  const int gx = 256 - fx, gy = 256 - fy;
  int v = (h * ((gx * gy) >> 8)) >> 8;
  if (v > HB[i]) HB[i] = (uint8_t)v;
  v = (h * ((fx * gy) >> 8)) >> 8;
  if (v > HB[i + 1]) HB[i + 1] = (uint8_t)v;
  v = (h * ((gx * fy) >> 8)) >> 8;
  if (v > HB[i + W]) HB[i + W] = (uint8_t)v;
  v = (h * ((fx * fy) >> 8)) >> 8;
  if (v > HB[i + W + 1]) HB[i + W + 1] = (uint8_t)v;
}

static void seg(int x0, int y0, int x1, int y1, int h) {
  const int dx = x1 - x0, dy = y1 - y0;
  const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  int n = (ax > ay ? ax : ay) >> 7;  // a dab every half LED
  if (n < 1) n = 1;
  if (n > 40) n = 40;
  const int stx = dx / n, sty = dy / n;
  int x = x0, y = y0;
  for (int k = 0; k <= n; k++) {
    dab(x, y, h);
    x += stx;
    y += sty;
  }
}

static void spawnSpark(int kind) {
  if (np >= NP) return;
  const int i = np++;
  const uint32_t r1 = rnd(), r2 = rnd(), r3 = rnd();
  const int tri = (int)(r1 & 0xffffu) + (int)(r1 >> 16) - 65535;
  const int spread = 260 + ((pq * 80) >> 8);
  const int a = a0 + aOff + ((tri * spread) >> 16);
  int sp = (((vb * vMul) >> 8) * (200 + (int)(r2 & 127u))) >> 8;
  if (kind == 1) sp = (sp * (130 + (int)((r2 >> 8) & 63u))) >> 8;
  if (eve >= 0) sp = (sp * 288) >> 8;
  VX[i] = (int16_t)(((sp * SIN[a & 4095]) >> 14) + svx);
  VY[i] = (int16_t)((sp * SIN[(a + 1024) & 4095]) >> 14);
  PX[i] = sx + ((int)((r2 >> 16) & 255u) - 128);
  PY[i] = sy + ((int)((r2 >> 24) & 255u) - 128);
  int life, h0;
  if (kind == 1) {
    life = 130 + (int)(r3 & 31u);
    h0 = 170 + (int)((r3 >> 5) & 31u);
    PD[i] = 5;
    PB[i] = 0;
  } else {
    life = lifek + (int)((r3 >> 5) & 15u);
    h0 = h0k - (int)((r3 >> 9) & 31u);
    PD[i] = (uint8_t)(12 + ((r3 >> 13) & 15u));
    PB[i] = (((r3 >> 17) & 255u) < (uint32_t)pbk) ? (uint8_t)(14 + (int)((r3 >> 25) % (uint32_t)(life - 30))) : 0;
  }
  PL[i] = (uint8_t)life;
  PH[i] = (uint16_t)(h0 << 4);
  PC[i] = (uint16_t)(((h0 - (kind == 1 ? 70 : 150)) << 4) / life);
  PT[i] = (uint8_t)kind;
}

static void burst(int i) {
  const int x = PX[i], y = PY[i], vx = VX[i] >> 1, vy = VY[i] >> 1;
  dab(x, y, 255);
  const int n = nf + (int)(rnd() & 3u);
  for (int k = 0; k < n; k++) {
    if (np >= NP) break;
    const int j = np++;
    const uint32_t r1 = rnd(), r2 = rnd();
    const int a = (int)(r1 & 4095u);
    const int sp = 250 + (int)((r1 >> 12) & 127u) + (int)((r1 >> 19) & 127u);
    VX[j] = (int16_t)(vx + ((sp * SIN[a]) >> 14));
    VY[j] = (int16_t)(vy + ((sp * SIN[(a + 1024) & 4095]) >> 14));
    PX[j] = x;
    PY[j] = y;
    const int life = 14 + (int)(r2 & 7u) + (int)((r2 >> 3) & 7u);
    PL[j] = (uint8_t)life;
    PH[j] = (uint16_t)(255 << 4);
    PC[j] = (uint16_t)((195 << 4) / life);
    PD[j] = 24;
    PT[j] = 2;
    PB[j] = 0;
  }
}

static void kill(int i) {
  const int l = --np;
  if (i != l) {
    PX[i] = PX[l]; PY[i] = PY[l]; VX[i] = VX[l]; VY[i] = VY[l];
    PH[i] = PH[l]; PC[i] = PC[l]; PD[i] = PD[l]; PL[i] = PL[l];
    PT[i] = PT[l]; PB[i] = PB[l];
  }
}

static void stepSim() {
  stp++;
  // every minute or so the wheel slides down the plate to a new line, and the edge it leaves glows
  cutT--;
  if (cutT <= 0) {
    cutT = 1500 + (int)(rnd() % 2400u);
    cut = 10 + ((cut - 10 + 8 + (int)(rnd() % 14u)) % 26);
    kl = (kl + 1) % 3;
    KR[kl] = (uint8_t)cut;
    memset(KBL + kl * W, 0, W);
  }
  const int ty = cut * 256;
  sy0 += (ty - sy0) >> 5;
  lifted = (ty - sy0 > 384) || (sy0 - ty > 384);
  // the wheel moves along the plate
  dirT--;
  if (dirT <= 0) {
    dirT = 360 + (int)(rnd() % 480u);
    svt = -svt;
  }
  if (sx < XMIN && svt < 0) svt = -svt;
  if (sx > XMAX && svt > 0) svt = -svt;
  svx += (svt - svx) >> 4;
  sx += svx;
  ph0 += 9000000u;
  ph1 += 21000000u;
  sy = sy0 + ((SIN[ph0 >> 20] * 300) >> 14) + ((SIN[ph1 >> 20] * 120) >> 14);
  // the hand: six slow motions that never line up, so the jet is never quite where it was
  mp[0] += 2309000u;
  mp[1] += 1352000u;
  mp[2] += 1747000u;
  mp[3] += 980000u;
  mp[4] += 2650000u;
  mp[5] += 1180000u;
  aOff = (SIN[mp[0] >> 20] * 40 + SIN[mp[1] >> 20] * 24) >> 14;
  vMul = 256 + ((SIN[mp[2] >> 20] * 40 + SIN[mp[3] >> 20] * 20) >> 14);
  rMul = 256 + ((SIN[mp[4] >> 20] * 28 + SIN[mp[5] >> 20] * 16) >> 14);

  // now and then the wheel bites and the jet thickens
  evt--;
  if (eve < 0 && evt <= 0) {
    eve = 72;
    evt = 2700 + (int)(rnd() % 4200u);
  }
  int surge = 256;
  if (eve >= 0) {
    surge = 640;
    if (--eve < 0) eve = -1;
  }

  // everything cools a little
  const int dkk = dk;
  for (int i = 0; i < W * H; i++) {
    const int v = HB[i];
    if (v) HB[i] = (uint8_t)(v - ((v * dkk) >> 8) - 1);
  }
  for (int x = 0; x < W; x++) {
    const int f = FG[x];
    if (f) FG[x] = (uint8_t)(f - (f >> 4) - 1);
  }
  if ((stp & 1) == 0) {
    for (int i = 0; i < 3 * W; i++) {
      const int k = KBL[i];
      if (k) KBL[i] = (uint8_t)(k - (k >> 6) - 1);
    }
  }
  // the cut itself
  if (!lifted) {
    const int cx = sx >> 8;
    for (int d = -1; d <= 1; d++) {
      const int x = cx + d;
      if (x >= 0 && x < W) KBL[kl * W + x] = (uint8_t)(130 - ((d < 0 ? -d : d) * 20));
    }
  }
  {
    const uint32_t fr = rnd();
    const int ch = 200 + (int)(fr & 55u);
    dab(sx, sy, ch);
    dab(sx + 128, sy, ch >> 1);
    dab(sx - 128, sy, ch >> 1);
    dab(sx, sy + 128, ch >> 1);
    dab(sx, sy - 128, ch >> 1);
  }

  // new sparks
  spawnAcc += (((rate * rMul) >> 8) * surge) >> 8;
  while (spawnAcc >= 256) {
    spawnAcc -= 256;
    const uint32_t r = rnd();
    spawnSpark((int)(r & 255u) < (chunkP * (surge > 256 ? 3 : 1)) ? 1 : 0);
  }

  // the sparks fly
  int i = 0;
  while (i < np) {
    const int x0 = PX[i], y0 = PY[i];
    int vx = VX[i], vy = VY[i];
    const int t = PT[i];
    int x1 = x0, y1 = y0;
    if (t != 3) {
      vy += 12;
      const int d = PD[i];
      vx -= (vx * d) >> 12;
      vy -= (vy * d) >> 12;
      VX[i] = (int16_t)vx;
      VY[i] = (int16_t)vy;
      x1 = x0 + vx;
      y1 = y0 + vy;
    }
    int hq = PH[i];
    const int dc = PC[i];
    hq = hq > dc ? hq - dc : 0;
    PH[i] = (uint16_t)hq;
    const int pl = PL[i] - 1;
    PL[i] = (uint8_t)pl;
    if (pl <= 0 || hq < (28 << 4) || x1 < 0 || x1 > W * 256 - 256 || y1 < 0) {
      kill(i);
      continue;
    }
    if (t == 0 && PB[i] > 0 && --PB[i] == 0) {
      PX[i] = x1; PY[i] = y1;
      burst(i);
      kill(i);
      continue;
    }
    if (y1 >= FLOORQ && t != 3) {
      // lands on the floor
      const int fx = x1 >> 8;
      const int fgv = FG[fx] + 80;
      FG[fx] = (uint8_t)(fgv > 255 ? 255 : fgv);
      const uint32_t r = rnd();
      if (t == 2 || (r & 3u) != 0 || -vy < 0) {
        dab(x1, FLOORQ, hq >> 4);
        kill(i);
        continue;
      }
      vy = -((vy * (50 + (int)((r >> 4) & 63u))) >> 8);
      vx = ((vx * 190) >> 8) + ((int)((r >> 12) & 127u) - 64);
      VX[i] = (int16_t)vx; VY[i] = (int16_t)vy;
      y1 = FLOORQ - 1;
      PH[i] = (uint16_t)((hq * 3) >> 2);
      if (-vy < 90) {
        PT[i] = 3;
        VX[i] = 0; VY[i] = 0;
        PL[i] = (uint8_t)(50 + (int)((r >> 20) & 127u));
        PC[i] = 6;
      }
    }
    PX[i] = x1; PY[i] = y1;
    if (t == 3) dab(x1, y1, hq >> 4);
    else seg(x0, y0, x1, y1, hq >> 4);
    i++;
  }
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int s = 0; s < 9; s++) {
    const int* a = HK[s];
    const int* b = HK[s + 1];
    for (int i = a[0]; i <= b[0]; i++) {
      const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
      PAL[i * 3] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
      PAL[i * 3 + 1] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
      PAL[i * 3 + 2] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
    }
  }
  for (int i = 0; i < 16; i++) FLG[i] = (uint8_t)(((16 - i) * (16 - i) * 255) >> 8);

  if (!PX) {
    PX = (int32_t*)PFMem::alloc(sizeof(int32_t) * NP);
    PY = (int32_t*)PFMem::alloc(sizeof(int32_t) * NP);
    VX = (int16_t*)PFMem::alloc(sizeof(int16_t) * NP);
    VY = (int16_t*)PFMem::alloc(sizeof(int16_t) * NP);
    PH = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * NP);
    PC = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * NP);
    PD = (uint8_t*)PFMem::alloc(NP);
    PL = (uint8_t*)PFMem::alloc(NP);
    PT = (uint8_t*)PFMem::alloc(NP);
    PB = (uint8_t*)PFMem::alloc(NP);
    HB = (uint8_t*)PFMem::alloc(W * H);
  }
  inited = false;
  acc = 0;
  np = 0;
  memset(KBL, 0, sizeof(KBL));
  KR[0] = KY; KR[1] = 255; KR[2] = 255;
  kl = 0; cut = KY; cutT = 1800; sy0 = KY * 256; stp = 0; lifted = false;
  memset(FG, 0, sizeof(FG));
  if (HB) memset(HB, 0, W * H);
  sx = 10 * 256; svx = 0; svt = 56; dirT = 360;
  ph0 = 0x10000000u; ph1 = 0x66000000u;
  mp[0] = 0x00000000u; mp[1] = 0x40000000u; mp[2] = 0x80000000u; mp[3] = 0xc0000000u; mp[4] = 0x20000000u; mp[5] = 0x90000000u;
  aOff = 0; vMul = 256; rMul = 256;
  sy = KY * 256;
  spawnAcc = 0;
  evt = 3000; eve = -1;
  sK = 128; pq = 128; wq = 128; aq = 135; dk = 64;
  xs = esp_random() | 1u;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kSteel, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kPress, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kThrow, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &kAim, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!HB) return;

  sK = PFMath::ifloor((kSteel + 1.0f) * 128.0f + 0.5f);  // steel, 0..256
  pq = PFMath::ifloor(kPress * 64.0f + 0.5f);  // press, 0..256
  wq = PFMath::ifloor((kThrow + 1.0f) * 128.0f + 0.5f);  // throw, 0..256
  aq = PFMath::ifloor((kAim + 1.0f) * 128.0f + 0.5f);  // aim, 0..256
  a0 = (aq * 800) >> 8;
  vb = 400 + ((wq * 300) >> 8);
  rate = ((260 + ((pq * 800) >> 8)) * (180 + ((sK * 100) >> 8))) >> 8;
  {
    const int pb = ((sK - 40) * 328) >> 8;
    pbk = sK <= 40 ? 0 : (pb < 230 ? pb : 230);
  }
  nf = 3 + ((sK * 5) >> 8);
  h0k = 238 + ((sK * 17) >> 8);
  lifek = 95 - ((sK * 40) >> 8);
  chunkP = 14 + ((256 - wq) >> 3);
  dk = 40 + (((sK < 128 ? sK : 128) * 24) >> 7);

  const int us = (int)(dt * 1000000.0f + 0.5f);
  acc += us;
  int steps = 0;
  if (!inited) {
    inited = true;
    steps = 150;  // the jet is already running when the panel wakes
    acc = 0;
  }
  while (acc >= STEP_US && steps < 6) {
    acc -= STEP_US;
    steps++;
  }
  if (acc > STEP_US * 4) acc = 0;
  for (int k = 0; k < steps; k++) stepSim();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !HB) {
    PFCanvas::present();
    return;
  }
  uint8_t GS[W];  // the floor glow spread sideways
  for (int x = 0; x < W; x++) {
    const int a = FG[x < 2 ? 0 : x - 2], b = FG[x < 1 ? 0 : x - 1], c = FG[x], d = FG[x > W - 2 ? W - 1 : x + 1], e = FG[x > W - 3 ? W - 1 : x + 2];
    GS[x] = (uint8_t)(((a + 2 * b + 3 * c + 2 * d + e) * 57) >> 9);
  }
  for (int y = 0; y < H; y++) {
    const int yo = y * W;
    const int fd = y - FLOORY;
    int kll = -1, kerf = 0;
    for (int l = 0; l < 3; l++) {
      if (y == KR[l]) { kll = l; kerf = 256; } else if (y == KR[l] + 1) { kll = l; kerf = 140; }
    }
    for (int x = 0; x < W; x++) {
      int h = HB[yo + x];
      if (kll >= 0) {
        const int kk = (KBL[kll * W + x] * kerf) >> 8;
        if (kk > h) h = kk;
      }
      int r = PAL[h * 3], g = PAL[h * 3 + 1], b = PAL[h * 3 + 2];
      if (fd >= 0 && fd < 10) {
        const int gl = (GS[x] * FLG[fd]) >> 8;
        r += (gl * 255) >> 8;
        g += (gl * 110) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace SparkTest
