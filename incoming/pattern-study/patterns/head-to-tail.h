// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Head to Tail
// Author:  patternflow-lab
// Lineage: the point dipole and its torque (the field of a small magnet as the far field of a current loop, Ampère 1820s); original, pattern round 513; each ball is a dipole free to slide and turn, two touching balls lie lowest head to tail, so loose balls string into chains and a long chain closes into a ring, an outside field stands them in rows or, tipped through the tray, sets them all apart
// Twin:    incoming/pattern-study/patterns/head-to-tail.js (the JavaScript is the source of truth)
//
// The device's copy of Head to Tail, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The balls are integer and move in steps of 4 ms: each step keeps
// them sorted down the tray and every pair closer than 6.5 LEDs reads 1/r,
// the pull and the turn from three tables by r squared, then a contact
// pushes the pair apart; the pairs out to ten LEDs are read every other step.
// A frame copies the tray, darkens each ball's shadow and lays each ball from
// 49 x 49 tables of how it looks at that offset, only inside its own 7 x 7
// box. No libm call runs after setup(); setup() takes 48 KB from PFMem (the
// tray and the frame) and 12 KB more for the ball and shadow tables.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HeadToTail {
const char* NAME = "Head to Tail";
const char* const KNOB_LABELS[4] = {"Field", "Balls", "Shake", "Felt"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NM = 128;
constexpr int RQ = 163840;
constexpr int DIA8 = 1280;
constexpr int DIA82 = DIA8 * DIA8;
constexpr int CUT8 = 2560;
constexpr int NQ = 1600;
constexpr int NEAR8 = 1664;
constexpr int NEARQ = 676;
constexpr uint32_t STEP = 4000u;
constexpr int SG = 49;
constexpr int SHN = 36;
constexpr int KG = 1512000;
constexpr int KT = 2049600;
constexpr int KH = 7690;

static const int NTAB[6] = {16, 36, 72, 84, 96, 96};
static const int KTAB[6] = {24000, 14000, 6000, 2800, 1000, 1000};
static const uint8_t FIN[12] = {205, 210, 222, 238, 192, 98, 214, 124, 84, 164, 136, 214};
static const uint8_t PICK[16] = {0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 0, 1};
static const int LAMP[3] = {255, 246, 226};
static const int RIMC[3] = {40, 92, 168};

// knobs, opening where the Lab opens them
float field = 0.0f;
float balls = 2.0f;
float shake = 0.0f;
float felt = 0.06f;

int16_t SIN[1024];
uint16_t RINV[NQ];
int16_t GF[NQ];
int16_t TF[NQ];
uint8_t SHAD[SHN];

uint8_t* BG = nullptr;  // the tray, 64 x 128 x 3, from PFMem
uint8_t* FB = nullptr;  // the frame
uint8_t* COV = nullptr; // the ball's look, 49 x 49 each
uint8_t* BODY = nullptr;
uint8_t* SPEC = nullptr;
uint8_t* RIM = nullptr;
uint8_t* SHT = nullptr; // the shadow, 49 x 49, none under its own ball

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
int t1 = 0, t2 = 0, t3 = 0, t4 = 0;
uint8_t on[NM], fin[NM];
int32_t fade[NM], px_[NM], py_[NM], vx_[NM], vy_[NM], th[NM], w_[NM];
int32_t fx[NM], fy[NM], tq[NM], cpx[NM], cpy[NM], dvx[NM], dvy[NM];
int16_t ord[NM];
int32_t mxa[NM], mya[NM];
int no = 0;
int par = 0;
int32_t knockT = 6000, slapT = 60000, dropT = 0;

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrtv(int n) {
  if (n <= 0) return 0;
  uint32_t x = (uint32_t)n;
  uint32_t y = (x + 1u) >> 1;
  while (y < x) {
    x = y;
    y = (x + (uint32_t)n / x) >> 1;
  }
  return (int)x;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < NQ; i++) {
    const int ii = i < 16 ? 16 : i;
    RINV[i] = (uint16_t)(16777216 / isqrtv((2 * ii + 1) << 15));
    const int q = i < 361 ? 361 : i;
    int g = (int)(((int64_t)KG * 256) / ((int64_t)q * q));
    int t = (int)(((int64_t)KT * 1024) / ((int64_t)q * isqrtv(q << 8)));
    if (i >= NEARQ) {
      g *= 2;
      t *= 2;
    }
    if (i > 1156) {
      g = (g * (NQ - i)) / 444;
      t = (t * (NQ - i)) / 444;
    }
    GF[i] = (int16_t)g;
    TF[i] = (int16_t)t;
  }
  for (int dy = -24; dy <= 24; dy++)
    for (int dx = -24; dx <= 24; dx++) {
      const int k = (dy + 24) * SG + dx + 24;
      const int d2 = dx * dx + dy * dy;
      const int rq = isqrtv(d2 << 8);
      int cov = (320 + 64 - rq) * 2;
      if (cov < 0) cov = 0;
      if (cov > 255) cov = 255;
      COV[k] = (uint8_t)cov;
      BODY[k] = 0;
      SPEC[k] = 0;
      RIM[k] = 0;
      if (cov == 0) continue;
      int nx, ny, nz;
      if (d2 < 400) {
        nx = (dx * 256) / 20;
        ny = (dy * 256) / 20;
        const int z2 = 65536 - nx * nx - ny * ny;
        nz = z2 > 0 ? isqrtv(z2) : 0;
      } else {
        nx = (dx * 4096) / rq;
        ny = (dy * 4096) / rq;
        nz = 0;
      }
      int nl = (nx * -115 + ny * -154 + nz * 169) >> 8;
      if (nl < 0) nl = 0;
      int s = (nx * -63 + ny * -84 + nz * 233) >> 8;
      if (s < 0) s = 0;
      for (int j = 0; j < 5; j++) s = (s * s) >> 8;
      SPEC[k] = (uint8_t)(s > 255 ? 255 : s);
      int e = (-ny * 179 + nz * 77) >> 8;
      if (e < 0) e = 0;
      const int env = 112 + ((128 * e) >> 8);
      const int b = (env >> 1) + ((nl * 120) >> 8);
      BODY[k] = (uint8_t)(b > 255 ? 255 : b);
      const int r = ny > 0 ? (((ny * (256 - nz)) >> 8) * 154) >> 8 : 0;
      RIM[k] = (uint8_t)(r > 255 ? 255 : r);
    }
  for (int i = 0; i < SHN; i++) {
    const int rq = isqrtv((i * 16 + 8) << 8);
    int f = ((376 - rq) * 154) / 128;
    if (f < 0) f = 0;
    if (f > 154) f = 154;
    SHAD[i] = (uint8_t)f;
  }
  for (int dy = -24; dy <= 24; dy++)
    for (int dx = -24; dx <= 24; dx++) {
      const int k = (dy + 24) * SG + dx + 24;
      SHT[k] = 0;
      const int j = (dx * dx + dy * dy) >> 4;
      if (j >= SHN) continue;
      const int bx = dx + 8;
      const int by = dy + 11;
      if (bx <= 24 && by <= 24 && COV[(by + 24) * SG + bx + 24] == 255) continue;
      SHT[k] = SHAD[j];
    }
}

void setup() {
  if (!BG) BG = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!COV) COV = (uint8_t*)PFMem::alloc((size_t)SG * SG * 5);
  if (!BG || !FB || !COV) return;
  BODY = COV + SG * SG;
  SPEC = BODY + SG * SG;
  RIM = SPEC + SG * SG;
  SHT = RIM + SG * SG;
  buildTables();
  for (int i = 0; i < NM; i++) {
    on[i] = 0;
    fin[i] = 0;
    fade[i] = px_[i] = py_[i] = vx_[i] = vy_[i] = th[i] = w_[i] = 0;
    fx[i] = fy[i] = tq[i] = cpx[i] = cpy[i] = dvx[i] = dvy[i] = 0;
    ord[i] = 0;
    mxa[i] = mya[i] = 0;
  }
  no = 0;
  par = 0;
  knockT = 6000;
  dropT = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int ax = 2 * x + 1 - 40;
      const int ay = 2 * y + 1 - 80;
      int v = 4096 - (ax * ax * 4096) / 10000 - (ay * ay * 4096) / 32400;
      if (v < 0) v = 0;
      uint32_t h = (uint32_t)x * 73856093u ^ (uint32_t)y * 19349663u;
      h = ((h ^ (h >> 13)) * 1274126177u) >> 28;
      const int g = (int)(h & 3u) - 1;
      const int p = (y * W + x) * 3;
      BG[p] = (uint8_t)(14 + ((20 * v) >> 12) + g);
      BG[p + 1] = (uint8_t)(18 + ((22 * v) >> 12) + g);
      BG[p + 2] = (uint8_t)(30 + ((30 * v) >> 12) + g);
    }
  slapT = 50000 + (int)(rnd() % 70000u);
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  t1 = t2 = t3 = t4 = 0;
  first = true;
  filled = false;
  built = true;
}

static int interp(const int* tab, int q, int segs) {
  int seg = q >> 12;
  if (seg > segs - 1) seg = segs - 1;
  const int f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

static void dropBall() {
  int i = -1;
  for (int k = 0; k < NM; k++)
    if (!on[k]) {
      i = k;
      break;
    }
  if (i < 0) return;
  int bx = 0, by = 0, bd = -1;
  for (int t = 0; t < 4; t++) {
    const int x = RQ + (int)(rnd() % (uint32_t)(W * 65536 - 2 * RQ));
    const int y = RQ + (int)(rnd() % (uint32_t)(H * 65536 - 2 * RQ));
    int d = 1 << 30;
    for (int j = 0; j < NM; j++) {
      if (on[j] != 1) continue;
      const int dx = (px_[j] - x) >> 8;
      const int dy = (py_[j] - y) >> 8;
      const int e = (dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4);
      if (e < d) d = e;
    }
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  on[i] = 1;
  fade[i] = 0;
  fin[i] = PICK[rnd() & 15u];
  px_[i] = bx;
  py_[i] = by;
  vx_[i] = (int)(rnd() % 20001u) - 10000;
  vy_[i] = (int)(rnd() % 20001u) - 10000;
  th[i] = (int)(rnd() & 65535u);
  w_[i] = 0;
  ord[no++] = (int16_t)i;
}

static void knockTray(int a, int s) {
  for (int i = 0; i < NM; i++) {
    if (on[i] != 1) continue;
    vx_[i] += (int)(rnd() % (uint32_t)(2 * a + 1)) - a;
    vy_[i] += (int)(rnd() % (uint32_t)(2 * a + 1)) - a;
    w_[i] += (int)(rnd() % (uint32_t)(2 * s + 1)) - s;
  }
}

static void step() {
  k1s += ((t1 - k1s) * 4) / 300;
  k2s += ((t2 - k2s) * 4) / 300;
  k3s += ((t3 - k3s) * 4) / 300;
  k4s += ((t4 - k4s) * 4) / 300;
  const int f1 = k1s;
  int s = 0, c = 16384, hx = 0;
  if (f1 < 0) {
    s = (-f1 * 15565) >> 12;
    c = isqrtv(268435456 - s * s);
  } else hx = (f1 * KH) >> 12;
  const int s2 = (s * s) >> 14;
  const int u4 = k4s + 4096;
  const int damp = 400 + ((((u4 * u4) >> 13) * 3000) >> 13);
  const int uf = k4s > 0 ? k4s : 0;
  const int fst = (uf * 1200) >> 12;
  const int vst = (uf * 12000) >> 12;
  const int u3 = k3s + 4096;
  const int hum = (((u3 * u3) >> 13) * 7000) >> 13;

  const int nk = interp(NTAB, k2s, 5);
  int n = 0;
  for (int i = 0; i < NM; i++) {
    if (on[i] == 2) {
      fade[i] -= 5;
      if (fade[i] <= 0) {
        fade[i] = 0;
        on[i] = 0;
      }
      continue;
    }
    if (!on[i]) continue;
    if (fade[i] < 256) fade[i] += 4;
    if (fade[i] > 256) fade[i] = 256;
    n++;
  }
  while (n > nk) {
    int o = -1;
    for (int i = NM - 1; i >= 0; i--)
      if (on[i] == 1) {
        o = i;
        break;
      }
    if (o < 0) break;
    on[o] = 2;
    for (int a = 0; a < no; a++)
      if (ord[a] == o) {
        for (int b = a; b < no - 1; b++) ord[b] = ord[b + 1];
        no--;
        break;
      }
    n--;
  }
  dropT -= 4;
  if (n < nk && dropT <= 0) {
    dropBall();
    dropT = 60;
  }

  knockT -= 4;
  if (knockT <= 0) {
    const int base = interp(KTAB, (k3s + 4096) * 2, 5);
    knockT = base + (int)(rnd() % (uint32_t)base);
    const int a = 40000 + ((u3 * 30000) >> 10);
    knockTray(a, 3000);
  }
  slapT -= 4;
  if (slapT <= 0) {
    slapT = 30000 + (int)(rnd() % 30000u);
    int sa = 100000 + ((u3 * 75000) >> 10);
    if (sa > 400000) sa = 400000;
    knockTray(sa, 9000);
  }

  for (int a = 1; a < no; a++) {
    const int i = ord[a];
    const int yi = py_[i];
    int k = a;
    while (k > 0 && py_[ord[k - 1]] > yi) {
      ord[k] = ord[k - 1];
      k--;
    }
    ord[k] = (int16_t)i;
  }
  for (int a = 0; a < no; a++) {
    const int i = ord[a];
    mxa[i] = (SIN[((th[i] >> 6) + 256) & 1023] * c) >> 14;
    mya[i] = (SIN[(th[i] >> 6) & 1023] * c) >> 14;
    fx[i] = fy[i] = tq[i] = cpx[i] = cpy[i] = dvx[i] = dvy[i] = 0;
  }

  par ^= 1;
  const int cut = par ? CUT8 : NEAR8;
  const int nq = par ? NQ : NEARQ;
  for (int a = 0; a < no; a++) {
    const int i = ord[a];
    const int mix = mxa[i];
    const int miy = mya[i];
    const int xi = px_[i];
    const int yi = py_[i];
    for (int b = a + 1; b < no; b++) {
      const int j = ord[b];
      const int dy = (py_[j] - yi) >> 8;
      if (dy >= cut) break;
      const int dx = (px_[j] - xi) >> 8;
      if (dx >= cut || dx <= -cut) continue;
      const int r2 = dx * dx + dy * dy;
      const int q = r2 >> 12;
      if (q >= nq) continue;
      const int ri = RINV[q];
      const int ux = (dx * ri) >> 8;
      const int uy = (dy * ri) >> 8;
      const int mjx = mxa[j];
      const int mjy = mya[j];
      const int mir = (mix * ux + miy * uy) >> 14;
      const int mjr = (mjx * ux + mjy * uy) >> 14;
      const int mm = ((mix * mjx + miy * mjy) >> 14) + s2;
      const int m5 = 5 * ((mir * mjr) >> 14);
      const int bxv = ((mir * mjx + mjr * mix) >> 14) + (((mm - m5) * ux) >> 14);
      const int byv = ((mir * mjy + mjr * miy) >> 14) + (((mm - m5) * uy) >> 14);
      const int g = GF[q];
      const int Fx = (bxv * g) >> 14;
      const int Fy = (byv * g) >> 14;
      fx[j] += Fx;
      fy[j] += Fy;
      fx[i] -= Fx;
      fy[i] -= Fy;
      const int t = TF[q];
      const int cj = (mjx * uy - mjy * ux) >> 14;
      const int ci = (mix * uy - miy * ux) >> 14;
      const int cm = (mjx * miy - mjy * mix) >> 14;
      tq[j] += ((((3 * mir * cj) >> 14) - cm) * t) >> 14;
      tq[i] += ((((3 * mjr * ci) >> 14) + cm) * t) >> 14;
      if (r2 < DIA82) {
        const int r = ((r2 >> 8) * ri) >> 14;
        const int o = ((DIA8 - r) * 102) >> 8;
        const int ox = (o * ux) >> 6;
        const int oy = (o * uy) >> 6;
        cpx[j] += ox;
        cpy[j] += oy;
        cpx[i] -= ox;
        cpy[i] -= oy;
        const int vn = (((vx_[j] - vx_[i]) >> 6) * ux + ((vy_[j] - vy_[i]) >> 6) * uy) >> 8;
        if (vn < 0) {
          const int hx2 = ((vn >> 6) * ux) >> 9;
          const int hy2 = ((vn >> 6) * uy) >> 9;
          dvx[j] -= hx2;
          dvy[j] -= hy2;
          dvx[i] += hx2;
          dvy[i] += hy2;
        }
      }
    }
  }

  const int XL = RQ;
  const int XH = W * 65536 - RQ;
  const int YL = RQ;
  const int YH = H * 65536 - RQ;
  for (int a = 0; a < no; a++) {
    const int i = ord[a];
    int vx = vx_[i] + fx[i] + dvx[i];
    int vy = vy_[i] + fy[i] + dvy[i];
    if (hum > 0) {
      const uint32_t h = rnd();
      vx += (int)(((h >> 16) * (uint32_t)(2 * hum + 1)) >> 16) - hum;
      vy += (int)(((h & 65535u) * (uint32_t)(2 * hum + 1)) >> 16) - hum;
    }
    vx -= ((vx >> 8) * damp) >> 8;
    vy -= ((vy >> 8) * damp) >> 8;
    if (vx > 400000) vx = 400000;
    if (vx < -400000) vx = -400000;
    if (vy > 400000) vy = 400000;
    if (vy < -400000) vy = -400000;
    const int fa = (fx[i] < 0 ? -fx[i] : fx[i]) + (fy[i] < 0 ? -fy[i] : fy[i]);
    const int va = (vx < 0 ? -vx : vx) + (vy < 0 ? -vy : vy);
    if (fa < fst && va < vst) {
      vx = 0;
      vy = 0;
    }
    int x = px_[i] + (vx >> 4) + cpx[i];
    int y = py_[i] + (vy >> 4) + cpy[i];
    if (x < XL) {
      x = XL;
      if (vx < 0) vx = -(vx >> 1);
    }
    if (x > XH) {
      x = XH;
      if (vx > 0) vx = -(vx >> 1);
    }
    if (y < YL) {
      y = YL;
      if (vy < 0) vy = -(vy >> 1);
    }
    if (y > YH) {
      y = YH;
      if (vy > 0) vy = -(vy >> 1);
    }
    px_[i] = x;
    py_[i] = y;
    vx_[i] = vx;
    vy_[i] = vy;
    int w = w_[i] + tq[i];
    if (hx != 0) w += (mxa[i] * hx) >> 14;
    w -= ((w >> 8) * 2097) >> 8;
    if (w > 600000) w = 600000;
    if (w < -600000) w = -600000;
    w_[i] = w;
    th[i] = (th[i] + (w >> 8)) & 65535;
  }
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = field < -1.0f ? -1.0f : field > 1.0f ? 1.0f : field;
  const float k2 = balls < 0.0f ? 0.0f : balls > 4.0f ? 4.0f : balls;
  const float k3 = shake < -1.0f ? -1.0f : shake > 1.0f ? 1.0f : shake;
  const float k4 = felt < -1.0f ? -1.0f : felt > 1.0f ? 1.0f : felt;
  t1 = PFMath::ifloor(k1 * 4096.0f);
  t2 = PFMath::ifloor(k2 * 4096.0f);
  t3 = PFMath::ifloor(k3 * 4096.0f);
  t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  }
  if (!filled) {
    for (int k = 0; k < 2500; k++) step();
    knockT = 3000 + (int)(rnd() % 3000u);
    filled = true;
  }
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  int k = 0;
  while (tr >= STEP && k < 25) {
    tr -= STEP;
    step();
    k++;
  }
  if (tr >= STEP) tr = 0u;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &field, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &balls, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shake, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &felt, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !BG || !FB || !COV) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  memcpy(FB, BG, (size_t)W * H * 3);
  for (int i = 0; i < NM; i++) {
    if (!on[i]) continue;
    const int sx = (px_[i] >> 13) + 8;
    const int sy = (py_[i] >> 13) + 11;
    const int fd = fade[i];
    int x0 = (sx - 24) >> 3, x1 = (sx + 24) >> 3, y0 = (sy - 24) >> 3, y1 = (sy + 24) >> 3;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (int y = y0; y <= y1; y++) {
      const int dy = y * 8 + 4 - sy;
      if (dy < -24 || dy > 24) continue;
      for (int x = x0; x <= x1; x++) {
        const int dx = x * 8 + 4 - sx;
        if (dx < -24 || dx > 24) continue;
        const int sh = SHT[(dy + 24) * SG + dx + 24];
        if (sh == 0) continue;
        const int m = 256 - ((sh * fd) >> 8);
        const int p = (y * W + x) * 3;
        int sb = (FB[p + 2] * m) >> 8;
        if (sb < 20) sb = 20;
        FB[p] = (uint8_t)((FB[p] * m) >> 8);
        FB[p + 1] = (uint8_t)((FB[p + 1] * m) >> 8);
        FB[p + 2] = (uint8_t)sb;
      }
    }
  }
  for (int i = 0; i < NM; i++) {
    if (!on[i]) continue;
    const int bx = px_[i] >> 13;
    const int by = py_[i] >> 13;
    const int fd = fade[i];
    const int f = fin[i] * 3;
    const int cr = FIN[f], cg = FIN[f + 1], cb = FIN[f + 2];
    int x0 = (bx - 24) >> 3, x1 = (bx + 24) >> 3, y0 = (by - 24) >> 3, y1 = (by + 24) >> 3;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (int y = y0; y <= y1; y++) {
      const int dy = y * 8 + 4 - by;
      if (dy < -24 || dy > 24) continue;
      for (int x = x0; x <= x1; x++) {
        const int dx = x * 8 + 4 - bx;
        if (dx < -24 || dx > 24) continue;
        const int k = (dy + 24) * SG + dx + 24;
        int cv = COV[k];
        if (cv == 0) continue;
        cv = ((cv + (cv >> 7)) * fd) >> 8;
        const int bd = BODY[k], sp = SPEC[k], rm = RIM[k];
        int r = ((cr * bd) >> 8) + ((LAMP[0] * sp) >> 8) + ((RIMC[0] * rm) >> 8);
        int g = ((cg * bd) >> 8) + ((LAMP[1] * sp) >> 8) + ((RIMC[1] * rm) >> 8);
        int b = ((cb * bd) >> 8) + ((LAMP[2] * sp) >> 8) + ((RIMC[2] * rm) >> 8);
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
        const int p = (y * W + x) * 3;
        FB[p] = (uint8_t)((FB[p] * (256 - cv) + r * cv) >> 8);
        FB[p + 1] = (uint8_t)((FB[p + 1] * (256 - cv) + g * cv) >> 8);
        FB[p + 2] = (uint8_t)((FB[p + 2] * (256 - cv) + b * cv) >> 8);
      }
    }
  }
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int p = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
  PFCanvas::present();
}
}  // namespace HeadToTail
