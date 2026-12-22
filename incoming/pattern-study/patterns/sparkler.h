// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sparkler
// Author:  patternflow-lab
// Lineage: original, pattern round 346; the iron-filing sparkler and the way its sparks burst into branches, from memory
// Twin:    incoming/pattern-study/patterns/sparkler.js (the JavaScript is the source of truth)
//
// The device's copy of Sparkler, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic on tables setup() builds:
// a 1024-step sine, a spark's colour by temperature and its temperature over a
// life, the weight of one soft dab by distance, and the glow round the tip with
// its colour. A tick (1/60 s, two a frame at the Lab's 30 fps) moves each live
// spark with two multiplies and two divisions by 65536 and spends two random
// draws on each spark the tip sends and five or seven on each split. A frame
// draws every live spark as a streak of at most 16 dabs, each a 4 by 4 patch of
// weights read from the table (the corners are nearly all zero and skipped) and
// screened into a 24 KB frame from PFMem, about 500 dabs at the opening and
// 900 to 1100 at the heaviest settings (never over 1700), then the 21 by 21 LED glow of the tip
// with one division an LED, then copies the frame out. A LED costs no libm call:
// sinf runs 1024 times in setup() and never again, nothing is allocated after
// setup(), and the statics come to about 15 KB. The first three updates run the
// sparks 150 ticks ahead, 50 at a time. The clocks are 32-bit integers that wrap
// by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Sparkler {
const char* NAME = "Sparkler";
const char* const KNOB_LABELS[4] = {"Forks", "Fling", "Wave", "Fuel"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int NP = 256;  // the pool: the most sparks alive at once
constexpr int TICK_US = 16666;  // 60 ticks a second
constexpr int PRE_TICKS = 150, PRE_CHUNK = 50;
constexpr int DRAG = 2230;  // of the speed a tick, Q16
constexpr int GRAV = 4;     // Q8 LED a tick squared
constexpr int TLK = 12;     // a tail is this many ticks of travel long
constexpr int SOFT = 232;   // no new spark leaves the tip while this many are alive
constexpr int XMIN = -40 * 256, XMAX = (W + 40) * 256, YMIN = -80 * 256, YMAX = (H + 12) * 256;
constexpr int NG = 704;

// knobs, opening where the Lab opens them
float forks = 1.0f;
float fling = 2.0f;
float wave = 0.0f;
float fuel = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t TC[256 * 3];
uint8_t TCURVE[256];
uint16_t KT[448];
uint8_t GL[NG];
uint8_t GLC[256 * 3];
uint8_t* fb = nullptr;  // the frame being built, from PFMem

bool ready = false;
int pre = 0, acc = 0;
int32_t px[NP], py[NP];
int16_t vx[NP], vy[NP];
uint16_t ph[NP], stp[NP], fk[NP];
uint8_t fl[NP], gn[NP], lf[NP], av[NP];
int head = 0, live = 0, eacc = 0;
// forks waiting in a tick: where, how fast, which generation and how long the parent lives
int32_t qx[NP], qy[NP];
int16_t qvx[NP], qvy[NP];
uint8_t qg[NP], ql[NP];
uint32_t cx1 = 0x2545f491u, cx2 = 0x4f1bbcdcu, cy1 = 0x1b873593u, cy2 = 0x6a09e667u, cwx = 0x3c6ef372u, cwy = 0x510e527fu;
uint32_t clob = 0x1f83d9abu, cf1 = 0x9b05688cu, cf2 = 0x5be0cd19u;
int ax = 0, ay = 0, axT = 0, ayT = 0, tx = 0, ty = 0, nx = 0, ny = 0, hvx = 0, hvy = 0;
int pf[5];
int v0 = 245, em = 400, rs2 = 300;

// ---- helpers -------------------------------------------------------------------

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }

static int isqrt(int n) {
  int v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// piecewise-linear colour ramps: {position, r, g, b}
static void ramp(uint8_t* out, const int (*stops)[4], int ns) {
  for (int i = 0; i < 256; i++) {
    int s = 0;
    while (s < ns - 2 && i > stops[s + 1][0]) s++;
    const int* a = stops[s];
    const int* b = stops[s + 1];
    const int span = b[0] - a[0];
    const int d = clampi(i - a[0], 0, span);
    for (int c = 0; c < 3; c++) out[i * 3 + c] = (uint8_t)(a[c + 1] + ((b[c + 1] - a[c + 1]) * d) / span);
  }
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  {
    // a spark's colour by its temperature, 255 white-hot down to a red ember
    static const int TS[8][4] = {{0, 0, 0, 0}, {10, 70, 6, 0}, {40, 190, 30, 2}, {90, 255, 84, 6}, {140, 255, 138, 22}, {190, 255, 196, 70}, {230, 255, 236, 160}, {255, 255, 252, 236}};
    ramp(TC, TS, 8);
    static const int GS[7][4] = {{0, 0, 0, 0}, {18, 120, 24, 2}, {40, 190, 50, 6}, {90, 240, 100, 16}, {150, 255, 160, 50}, {210, 255, 225, 150}, {255, 255, 252, 232}};
    ramp(GLC, GS, 7);
  }
  // temperature over a life, 256 steps: fast out of white, a long orange, a short red
  for (int p = 0; p < 256; p++) {
    const int q = 255 - p;
    TCURVE[p] = (uint8_t)(10 + (245 * ((q * 2 + isqrt(q * 255)) / 3)) / 255);
  }
  // one soft dab of a line, 1.75 LED across at the half level: weight by the distance from the LED's centre, Q8
  for (int d = 0; d < 448; d++) {
    const int t = ((448 - d) * 256) / 448;
    KT[d] = (uint16_t)((t * t * (768 - 2 * t)) >> 16);
  }
  // the glow round the burning tip by squared distance in eighths of a LED squared: a white core and an orange halo
  for (int i = 0; i < NG; i++) {
    const int rq = isqrt(i * 32);  // 16 times the distance in LED
    const int c = clampi(((51 - rq) * 256) / 30, 0, 256);
    const int core = (((c * c * (768 - 2 * c)) >> 16) * 255) >> 8;
    const int u = (2304 * 256) / (2304 + rq * rq);
    const int halo = (((u * u) >> 8) * 150) >> 8;
    const int v = core + halo;
    GL[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  ready = false;
  pre = 0;
  acc = 0;
  head = 0;
  live = 0;
  eacc = 0;
  for (int i = 0; i < NP; i++) av[i] = 0;
}

// ---- the tip and its sparks ------------------------------------------------------

// where the tip is: a slow wander of the hand, and the swing Wave asks for on two pairs of clocks
static void handPos() {
  const int sx = (SIN[cx1 >> 22] * 10 + SIN[cx2 >> 22] * 6) >> 4;
  const int sy = (SIN[cy1 >> 22] * 10 + SIN[cy2 >> 22] * 6) >> 4;
  nx = 8192 + ((sx * ax) >> 14) + ((SIN[cwx >> 22] * 1280) >> 14);
  ny = 13800 + ((sy * ay) >> 14) + ((SIN[cwy >> 22] * 1792) >> 14);
}

// a spark into the next free slot after the last one used; with none free it takes the slot the walk began at, which holds
// the oldest spark still alive
static void spawn(int x, int y, int vxn, int vyn, int life, int g, uint32_t r2) {
  int s = head, n = 0;
  while (av[s] && n < NP) {
    s = (s + 1) & (NP - 1);
    n++;
  }
  if (n == NP) {
    s = head;
    live--;
  }
  head = (s + 1) & (NP - 1);
  av[s] = 1;
  live++;
  px[s] = x;
  py[s] = y;
  vx[s] = (int16_t)vxn;
  vy[s] = (int16_t)vyn;
  ph[s] = 0;
  stp[s] = (uint16_t)(65536 / life);
  fl[s] = g ? 255 : 0;
  gn[s] = (uint8_t)g;
  lf[s] = (uint8_t)life;
  // whether it will split, and how far through its life
  fk[s] = (int)(r2 & 255u) < pf[g] ? (uint16_t)(11800 + (int)((r2 >> 8) & 255u) * 134) : 0;
}

static void emit() {
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  const int ang = (int)(r1 & 1023u);
  const int a = (ang + ((SIN[((ang << 1) + (int)(clob >> 22)) & 1023] * 90) >> 14)) & 1023;
  const int spd = (v0 * (90 + (int)((r1 >> 10) & 255u))) >> 8;
  const int evx = ((SIN[(a + 256) & 1023] * spd) >> 14) + hvx;
  const int evy = ((SIN[a] * spd) >> 14) + hvy;
  const int life = 34 + (int)((r1 >> 18) & 63u);
  const int x = tx + ((int)((r1 >> 24) & 15u) - 7) * 24;
  const int y = ty + ((int)((r1 >> 28) & 15u) - 7) * 24;
  spawn(x, y, evx, evy, life, 0, r2);
}

static void burst(int q) {
  const int g = qg[q], pvx = qvx[q], pvy = qvy[q], x = qx[q], y = qy[q];
  const int n = 2 + (int)(esp_random() >> 31);
  for (int c = 0; c < n; c++) {
    const uint32_t r1 = esp_random();
    const uint32_t r2 = esp_random();
    const int sgn = c == 0 ? 1 : c == 1 ? -1 : ((r1 & 1u) ? 1 : -1);
    const int a = (sgn * (50 + (int)((r1 >> 1) % 90u))) & 1023;
    const int cs = SIN[(a + 256) & 1023], sn = SIN[a];
    int cvx = (pvx * cs - pvy * sn) >> 14;
    int cvy = (pvx * sn + pvy * cs) >> 14;
    const int aax = cvx < 0 ? -cvx : cvx, aay = cvy < 0 ? -cvy : cvy;
    const int mag = aax > aay ? aax + ((aay * 3) >> 3) : aay + ((aax * 3) >> 3);
    // thrown on from the parent's speed, with a kick of its own
    const int want = ((mag * (150 + (int)((r1 >> 8) & 127u))) >> 8) + ((v0 * (120 + (int)((r1 >> 22) & 63u))) >> 8);
    if (mag < 16) {
      cvx = 0;
      cvy = want;
    } else {
      cvx = (cvx * want) / mag;
      cvy = (cvy * want) / mag;
    }
    const int life = clampi((ql[q] * (110 + (int)((r1 >> 15) & 63u))) >> 8, 14, 90);
    spawn(x, y, cvx, cvy, life, g + 1, r2);
  }
}

static void tick() {
  cx1 += (uint32_t)TICK_US * 1117u;
  cx2 += (uint32_t)TICK_US * 1759u;
  cy1 += (uint32_t)TICK_US * 1291u;
  cy2 += (uint32_t)TICK_US * 2143u;
  cwx += (uint32_t)TICK_US * 197u;
  cwy += (uint32_t)TICK_US * 263u;
  clob += (uint32_t)TICK_US * 359u;
  cf1 += (uint32_t)TICK_US * 31357u;
  cf2 += (uint32_t)TICK_US * 51107u;
  ax += (axT - ax) >> 4;
  ay += (ayT - ay) >> 4;
  handPos();
  hvx = clampi(nx - tx, -768, 768);
  hvy = clampi(ny - ty, -768, 768);
  tx = nx;
  ty = ny;

  int nf = 0;
  for (int i = 0; i < NP; i++) {
    if (!av[i]) continue;
    int cvx = vx[i], cvy = vy[i];
    cvx -= (cvx * DRAG) / 65536;
    cvy += GRAV - ((cvy * DRAG) / 65536);
    const int x = px[i] + cvx, y = py[i] + cvy;
    const int p = (int)ph[i] + (int)stp[i];
    if (p >= 65536 || y > YMAX || y < YMIN || x < XMIN || x > XMAX) {
      av[i] = 0;
      live--;
      continue;
    }
    vx[i] = (int16_t)cvx;
    vy[i] = (int16_t)cvy;
    px[i] = x;
    py[i] = y;
    ph[i] = (uint16_t)p;
    if (fl[i]) fl[i] = (uint8_t)((fl[i] * 176) >> 8);
    if (fk[i] && p >= fk[i]) {
      fk[i] = 0;
      fl[i] = 255;
      qx[nf] = x;
      qy[nf] = y;
      qvx[nf] = (int16_t)cvx;
      qvy[nf] = (int16_t)cvy;
      qg[nf] = gn[i];
      ql[nf] = lf[i];
      nf++;
    }
  }
  for (int q = 0; q < nf; q++) burst(q);

  eacc += em;
  while (eacc >= 256) {
    eacc -= 256;
    if (live < SOFT) emit();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &forks, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &fling, 0.5f, 4.0f, 3.5f / 48.0f);
  PFParams::apply(input, 2, &wave, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &fuel, -1.0f, 1.0f, 2.0f / 48.0f);
  const int fq = clampi(PFMath::ifloor(forks * 256.0f + 0.5f), 256, 1024);
  const int flq = clampi(PFMath::ifloor(fling * 256.0f + 0.5f), 128, 1024);
  const int wq = clampi(PFMath::ifloor(wave * 256.0f + 0.5f), 0, 256);
  const int uq = clampi(PFMath::ifloor((fuel + 1.0f) * 128.0f + 0.5f), 0, 256);
  const int base = 150 + (((fq - 256) * 70) / 768);
  static const int DEC[4] = {256, 150, 110, 90};
  // sparks a spark of each generation is expected to leave behind, counted in spark lifetimes, so the tip can send fewer
  // when each spark brings a tree
  int mass = 256, cum = 256;
  for (int g = 0; g < 4; g++) {
    pf[g] = (((clampi(fq - g * 256, 0, 256) * base) >> 8) * DEC[g]) >> 8;
    cum = (((cum * ((pf[g] * 640) >> 8)) >> 8) * 141) >> 8;
    mass += cum;
  }
  pf[4] = 0;
  v0 = 120 + (((flq - 128) * 107) >> 8);
  em = ((70 + ((uq * 566) >> 8) + ((uq * uq * 104) >> 16)) * 256) / mass;
  const int rs = 230 + ((uq * 130) >> 8);
  rs2 = (rs * rs) >> 8;
  axT = 150 + 20 * wq;
  ayT = 200 + 28 * wq;

  if (!ready) {
    if (pre == 0) {
      ax = axT;
      ay = ayT;
      handPos();
      tx = nx;
      ty = ny;
    }
    for (int n = 0; n < PRE_CHUNK && pre < PRE_TICKS; n++, pre++) tick();
    if (pre >= PRE_TICKS) ready = true;
    return;
  }
  acc += (int)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= TICK_US && steps < 8) {
    acc -= TICK_US;
    tick();
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

// ---- the frame -------------------------------------------------------------------

// screen one colour over three bytes of the frame
static inline void put(uint8_t* f, int p, int r, int g, int b) {
  const int dr = f[p], dg = f[p + 1], db = f[p + 2];
  f[p] = (uint8_t)(dr + r - ((dr * r + 255) >> 8));
  f[p + 1] = (uint8_t)(dg + g - ((dg * g + 255) >> 8));
  f[p + 2] = (uint8_t)(db + b - ((db * b + 255) >> 8));
}

// one soft dab at (X, Y), Q8 LED: the four by four LEDs it can reach, weighted by the distance from their centres
static void stamp(uint8_t* f, int X, int Y, int r, int g, int b) {
  const int ix = X >> 8, iy = Y >> 8, fx = X & 255, fy = Y & 255;
  const int d0 = 128 - fx, d1 = d0 - 256;
  const int wx[4] = {KT[d1 < 0 ? -d1 : d1], KT[d0 < 0 ? -d0 : d0], KT[d0 + 256], d0 + 512 < 448 ? KT[d0 + 512] : 0};
  const int e0 = 128 - fy, e1 = e0 - 256;
  const int wy[4] = {KT[e1 < 0 ? -e1 : e1], KT[e0 < 0 ? -e0 : e0], KT[e0 + 256], e0 + 512 < 448 ? KT[e0 + 512] : 0};
  for (int j = 0; j < 4; j++) {
    const int y = iy - 1 + j;
    if (y < 0 || y >= H || wy[j] == 0) continue;
    const int w = wy[j];
    int p = (y * W + ix - 1) * 3;
    for (int k = 0; k < 4; k++, p += 3) {
      const int x = ix - 1 + k;
      if (x < 0 || x >= W) continue;
      const int ww = (wx[k] * w) >> 8;
      if (ww == 0) continue;
      put(f, p, (r * ww) >> 8, (g * ww) >> 8, (b * ww) >> 8);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }
  memset(fb, 0, W * H * 3);

  for (int i = 0; i < NP; i++) {
    if (!av[i]) continue;
    const int X = px[i], Y = py[i];
    if (X < -512 || X > (W + 2) * 256 || Y < -512 || Y > (H + 2) * 256) continue;
    int T = TCURVE[ph[i] >> 8];
    const int f = fl[i];
    if (f) T += ((255 - T) * f) >> 8;
    int dx = -vx[i] * TLK, dy = -vy[i] * TLK;
    int mj = (dx < 0 ? -dx : dx) > (dy < 0 ? -dy : dy) ? (dx < 0 ? -dx : dx) : (dy < 0 ? -dy : dy);
    if (mj < 384) {
      // a slow spark still leaves a short streak, up the way it is falling
      if (mj < 8) {
        dx = 0;
        dy = -384;
      } else {
        dx = (dx * 384) / mj;
        dy = (dy * 384) / mj;
      }
      mj = 384;
    }
    int ns = mj / 384 + 1;
    if (ns > 16) ns = 16;
    for (int s = 0; s < ns; s++) {
      const int tap = ((ns - s) * 256) / ns;
      const int wg = (((tap + ((tap * tap) >> 8)) >> 1) * 220) >> 8;
      // the streak is cooler toward its tail
      const int Ts = (T * (256 - (s * 120) / ns)) >> 8;
      stamp(fb, X + (dx * s) / ns, Y + (dy * s) / ns, (TC[Ts * 3] * wg) >> 8, (TC[Ts * 3 + 1] * wg) >> 8, (TC[Ts * 3 + 2] * wg) >> 8);
    }
  }

  // the burning tip
  const int flick = 216 + ((SIN[cf1 >> 22] * 24 + SIN[cf2 >> 22] * 16) >> 14);
  const int cxp = tx >> 8, cyp = ty >> 8;
  for (int j = -10; j <= 10; j++) {
    const int y = cyp + j;
    if (y < 0 || y >= H) continue;
    const int gy = (y << 8) + 128 - ty, gy2 = gy * gy;
    for (int k = -10; k <= 10; k++) {
      const int x = cxp + k;
      if (x < 0 || x >= W) continue;
      const int gx = (x << 8) + 128 - tx;
      const int idx = ((((gx * gx + gy2) >> 8) * 8) / rs2);
      if (idx >= NG) continue;
      const int I = (GL[idx] * flick) >> 8;
      if (I < 2) continue;
      put(fb, (y * W + x) * 3, GLC[I * 3], GLC[I * 3 + 1], GLC[I * 3 + 2]);
    }
  }

  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
  PFCanvas::present();
}
}  // namespace Sparkler
