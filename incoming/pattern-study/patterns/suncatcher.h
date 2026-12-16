// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Suncatcher
// Author:  patternflow-lab
// Lineage: original, pattern round 547; a prism's deviation, which falls to a minimum and rises again as the prism turns (Newton, Opticks, 1704), and total internal reflection at the exit face, which takes the short wavelengths first
// Twin:    incoming/pattern-study/patterns/suncatcher.js (the JavaScript is the source of truth)
//
// The device's copy of Suncatcher, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The thread runs 60 ticks a second: five
// crystals on a twisting chain, puffs of air, a swing. A frame copies the
// wall drawn at load, takes the sun off under the thread and the crystals'
// shadows, and draws each rainbow whose facet is in the sun. A rainbow costs
// a handful of table reads to place (tan, sec, sine) and then, for each LED
// in its box, two compares, two multiplies, three running-sum reads per end
// of the spectrum and three saturating adds. No libm call runs after setup(),
// nothing is allocated after it, and the frame, the wall and the sun map come
// from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Suncatcher {
const char* NAME = "Suncatcher";
const char* const KNOB_LABELS[4] = {"Cut", "Crystals", "Twist", "Throw"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int WARM = 3600;
constexpr int NC = 5, NS = 32;
static const int32_t SUN[3] = {74, 60, 40};

// knobs, opening where the Lab opens them
float cutK = 0.0f;
float crystalsK = 2.0f;
float twistK = 0.0f;
float throwK = 0.06f;

static int32_t SIN[1024];
static int32_t TANQ[258], SECQ[258];
static int32_t CR[257], CG[257], CB[257];
static int32_t DIST[513], STIFF[513];
static int32_t ROUND[257];
static bool tabled = false;

static uint8_t* BG = nullptr;
static uint8_t* LM = nullptr;
static uint8_t* FB = nullptr;

static int init = 0;
static int32_t acc = 0, tk = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t th[NC], om[NC], fd[NC];
static int32_t anchor = 0, anchorV = 0, sw = 0, sv = 0, puffT = 0, gustT = 0;
static uint16_t fTh[NC * NS];
static int16_t fPsi[NC * NS], fJit[NC * NS], fTau[NC * NS];
static uint8_t fSide[NC * NS], fD[NC * NS], fW[NC * NS], fL[NC * NS], fB[NC * NS];

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i < 258; i++) {
    int32_t c = i >= 256 ? 64 : cosq(i);
    if (c < 64) c = 64;
    const int32_t t = (sinq(i < 256 ? i : 256) * 256) / c;
    TANQ[i] = t < (1 << 20) ? t : (1 << 20);
    const int32_t sc = (16384 * 256) / c;
    SECQ[i] = sc < (1 << 20) ? sc : (1 << 20);
  }
  {
    static int32_t dr[256], dg[256], db[256];
    int32_t sr = 0, sg = 0, sb = 0;
    for (int l = 0; l < 256; l++) {
      int32_t r = l < 80 ? 255 : l < 120 ? ((120 - l) * 255) / 40 : l < 200 ? 0 : ((l - 200) * 90) / 56;
      int32_t g = l < 30 ? 0 : l < 90 ? ((l - 30) * 255) / 60 : l < 150 ? 255 : l < 190 ? ((190 - l) * 255) / 40 : 0;
      int32_t b = l < 130 ? 0 : l < 170 ? ((l - 130) * 255) / 40 : l < 230 ? 255 : 255 - ((l - 230) * 85) / 26;
      const int32_t e = l < 30 ? 128 + (l * 128) / 30 : l < 200 ? 256 : 256 - ((l - 200) * 140) / 56;
      r = (r * e) >> 8;
      g = (g * e) >> 8;
      b = (b * e) >> 8;
      dr[l] = r; dg[l] = g; db[l] = b;
      sr += r; sg += g; sb += b;
    }
    int32_t ar = 0, ag = 0, ab = 0;
    for (int l = 0; l <= 256; l++) {
      CR[l] = (int32_t)(((int64_t)ar * 4096) / sr);
      CG[l] = (int32_t)(((int64_t)ag * 3850) / sg);
      CB[l] = (int32_t)(((int64_t)ab * 3520) / sb);
      if (l < 256) { ar += dr[l]; ag += dg[l]; ab += db[l]; }
    }
  }
  {
    int32_t v = 4096 * 256;
    for (int i = 0; i <= 512; i++) {
      DIST[i] = v >> 8;
      v = (int32_t)(((int64_t)v * 65677) >> 16);
    }
  }
  {
    int32_t v = 34800 * 4096;
    for (int i = 0; i <= 512; i++) {
      STIFF[i] = v >> 12;
      v = (int32_t)(((int64_t)v * 64882) >> 16);
    }
  }
  for (int u = 0; u <= 256; u++) {
    const int32_t n = 65536 - u * u;
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= n) r++;
    ROUND[u] = r;
  }
  tabled = true;
}

static inline int32_t tanA(int32_t d) {
  const int32_t i = d >> 8, f = d & 255;
  return TANQ[i] + (((TANQ[i + 1] - TANQ[i]) * f) >> 8);
}
static inline int32_t secA(int32_t d) {
  const int32_t i = d >> 8, f = d & 255;
  return SECQ[i] + (((SECQ[i + 1] - SECQ[i]) * f) >> 8);
}
static inline int32_t stripe(int32_t y) { return 22 * 256 + y * 24; }

// the wall and the stripe of sun, drawn once; LM keeps how much sun falls on each LED
static void background() {
  for (int y = 0; y < H; y++) {
    const int32_t xc = stripe(y);
    for (int x = 0; x < W; x++) {
      const int q = y * W + x;
      const int32_t un = (sinq(x * 9 + y * 4) >> 12) + (sinq(y * 7 - x * 3 + 300) >> 12);
      const int32_t r = 30 + un - (y >> 5), g = 25 + un - (y >> 5), b = 20 + (un >> 1) - (y >> 6);
      const int32_t d = iabs(x * 256 + 128 - xc);
      const int32_t L = clampi(((12 * 256 - d) * 256) / (3 * 256), 0, 255);
      LM[q] = (uint8_t)L;
      BG[q * 3] = (uint8_t)clampi(r + ((SUN[0] * L) >> 8), 0, 255);
      BG[q * 3 + 1] = (uint8_t)clampi(g + ((SUN[1] * L) >> 8), 0, 255);
      BG[q * 3 + 2] = (uint8_t)clampi(b + ((SUN[2] * L) >> 8), 0, 255);
    }
  }
}

static void reset() {
  init = 0;
  acc = 0;
  tk = 0;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15;
  for (int c = 0; c < NC; c++) { th[c] = 0; om[c] = 0; fd[c] = 0; }
  anchor = anchorV = sw = sv = puffT = gustT = 0;
}

void setup() {
  if (!tabled) tables();
  if (!BG) BG = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!LM) LM = (uint8_t*)PFMem::alloc(NPX);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (BG && LM && FB) reset();
}

static bool ready() { return BG && LM && FB; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

// a puff of air turns every crystal the same way, the lower ones more
static void puff(int32_t m) {
  const int32_t dir = rndi(2) ? 1 : -1;
  for (int c = 0; c < NC; c++) om[c] += dir * ((m * (6 + c)) >> 3);
}

static void tick() {
  tk++;
  const int32_t u = k3 + 256;
  const int32_t kq = STIFF[u];
  if (tk >= puffT) {
    const int32_t P = 5000 + ((u * u) >> 3);
    puff(P + rndi(P));
    puffT = tk + 180 + rndi(360);
  }
  if (tk >= gustT) {
    const int32_t P = 15000 + ((u * u) >> 2);
    puff(P + rndi(P));
    const int32_t sd = rndi(2) ? 1 : -1;
    sv += sd * (2000 + rndi(4000));
    gustT = tk + 3600 + rndi(5400);
  }
  for (int c = 0; c < NC; c++) {
    fd[c] += rndi(13) - 6;
    fd[c] -= fd[c] >> 7;
  }
  anchorV += rndi(9) - 4;
  anchorV -= anchorV >> 8;
  anchor += anchorV;
  anchor -= anchor >> 14;
  for (int c = 0; c < NC; c++) {
    const int32_t up = c == 0 ? anchor : th[c - 1];
    int32_t d = clampi((th[c] - up) >> 8, -300000, 300000);
    int32_t f = -(((d >> 4) * kq) >> 12);
    if (c < NC - 1) {
      d = clampi((th[c] - th[c + 1]) >> 8, -300000, 300000);
      f -= ((d >> 4) * kq) >> 12;
    }
    om[c] += f + fd[c];
    om[c] -= om[c] >> 11;
  }
  for (int c = 1; c < NC; c++) {
    const int32_t r = (om[c] - om[c - 1]) >> 5;
    om[c] -= r;
    om[c - 1] += r;
  }
  for (int c = 0; c < NC; c++) th[c] += om[c];
  sv -= (sw * 65) >> 16;
  sv -= sv >> 9;
  sw += sv;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crystalsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &throwK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(cutK, -256, 256);
  k2 = knob256(crystalsK, 0, 1024);
  k3 = knob256(twistK, -256, 256);
  k4 = knob256(throwK, -256, 256);
  if (!init) {
    init = 1;
    background();
    for (int i = 0; i < NC * NS; i++) {
      fTh[i] = (uint16_t)rndi(65536);
      fPsi[i] = (int16_t)rndi(1024);
      fSide[i] = (uint8_t)rndi(2);
      fJit[i] = (int16_t)(rndi(256) - 128);
      fTau[i] = (int16_t)(rndi(256) - 128);
      fD[i] = (uint8_t)rndi(256);
      fW[i] = (uint8_t)rndi(256);
      fL[i] = (uint8_t)rndi(256);
      fB[i] = (uint8_t)rndi(256);
    }
    for (int c = 0; c < NC; c++) th[c] = (rndi(65536) - 32768) << 4;
    puffT = rndi(360);
    gustT = 1800 + rndi(3600);
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// one rainbow: a facet's patch of light, Lf long and Wf wide (Q8 LEDs), smeared over Ls along
// the direction (ux, uy) (Q14) from its red end at (px, py), I at full overlap, colours up to lmax
static void rainbow(int32_t px, int32_t py, int32_t ux, int32_t uy, int32_t Lf, int32_t Wf, int32_t Ls, int32_t I, int32_t lmax) {
  const int32_t hl = Lf >> 1, hw = Wf >> 1;
  const int32_t a0 = -hl - 256, a1 = Ls + hl + 256, b0 = hw + 256;
  int32_t xmin = 1 << 30, xmax = -(1 << 30), ymin = 1 << 30, ymax = -(1 << 30);
  for (int k = 0; k < 4; k++) {
    const int32_t a = (k & 1) ? a1 : a0, b = (k & 2) ? b0 : -b0;
    const int32_t cx = px + ((a * ux - b * uy) >> 14), cy = py + ((a * uy + b * ux) >> 14);
    if (cx < xmin) xmin = cx;
    if (cx > xmax) xmax = cx;
    if (cy < ymin) ymin = cy;
    if (cy > ymax) ymax = cy;
  }
  const int x0 = clampi(xmin >> 8, 0, W), x1 = clampi((xmax >> 8) + 1, 0, W);
  const int y0 = clampi(ymin >> 8, 0, H), y1 = clampi((ymax >> 8) + 1, 0, H);
  if (x0 >= x1 || y0 >= y1) return;
  const int32_t inv = (1 << 20) / (Ls + 256);
  const int32_t sa = ux << 8, sb = -(uy << 8);
  for (int y = y0; y < y1; y++) {
    const int32_t dy = (y << 8) + 128 - py;
    const int32_t dx0 = (x0 << 8) + 128 - px;
    int32_t a = dx0 * ux + dy * uy, b = -dx0 * uy + dy * ux;
    uint8_t* p = FB + (y * W + x0) * 3;
    for (int x = x0; x < x1; x++, a += sa, b += sb, p += 3) {
      const int32_t bb = b >> 14;
      const int32_t cb = hw + 128 - (bb < 0 ? -bb : bb);
      if (cb <= 0) continue;
      const int32_t aa = a >> 14;
      int32_t l0 = ((aa - hl) * inv) >> 12, l1 = ((aa + hl) * inv) >> 12;
      l0 = l0 < 0 ? 0 : l0 > lmax ? lmax : l0;
      l1 = l1 < 0 ? 0 : l1 > lmax ? lmax : l1;
      if (l1 <= l0) continue;
      const int32_t ie = (I * (cb > 256 ? 256 : cb)) >> 8;
      int32_t v = p[0] + ((ie * (CR[l1] - CR[l0])) >> 12);
      p[0] = (uint8_t)(v > 255 ? 255 : v);
      v = p[1] + ((ie * (CG[l1] - CG[l0])) >> 12);
      p[1] = (uint8_t)(v > 255 ? 255 : v);
      v = p[2] + ((ie * (CB[l1] - CB[l0])) >> 12);
      p[2] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

// take a share (Q8) of the sun off one LED: a shadow
static inline void shade(int x, int y, int32_t k) {
  if (x < 0 || x >= W || y < 0 || y >= H || k <= 0) return;
  const int q = y * W + x;
  const int32_t L = (LM[q] * k) >> 8;
  for (int i = 0; i < 3; i++) {
    const int32_t v = FB[q * 3 + i] - ((SUN[i] * L) >> 8);
    FB[q * 3 + i] = (uint8_t)(v < 0 ? 0 : v);
  }
}
static inline void add(int x, int y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* p = FB + (y * W + x) * 3;
  int32_t v = p[0] + r;
  p[0] = (uint8_t)(v > 255 ? 255 : v);
  v = p[1] + g;
  p[1] = (uint8_t)(v > 255 ? 255 : v);
  v = p[2] + b;
  p[2] = (uint8_t)(v > 255 ? 255 : v);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  {
    // a word at a time: both buffers come from PFMem, which hands out aligned blocks
    const uint32_t* src = (const uint32_t*)BG;
    uint32_t* dst = (uint32_t*)FB;
    for (int i = 0; i < NPX * 3 / 4; i++) dst[i] = src[i];
  }
  const int32_t n = 1 + ((k2 + 128) >> 8);
  const int32_t c8 = (k1 + 256) >> 1;
  const int32_t D = DIST[k4 + 256];
  const int32_t foot = 8 + (112 * n) / (n + 1);
  const int32_t swq = sw >> 8;
  for (int y = 0; y <= foot; y++) {
    const int32_t x = stripe(y) - 512 + (swq * (y + 8)) / (foot + 8) - 128;
    const int xi = x >> 8;
    const int32_t f = x & 255;
    shade(xi, y, (150 * (256 - f)) >> 8);
    shade(xi + 1, y, (150 * f) >> 8);
  }
  const int32_t hh = 896 + c8 * 4;
  const int32_t wmax = 896 - c8;
  const int32_t nact = 32 * 256 - 24 * c8;
  for (int c = 0; c < n; c++) {
    const int32_t cy = 8 + (112 * (c + 1)) / (n + 1);
    const int32_t cxq = stripe(cy) - 512 + (swq * (cy + 8)) / (foot + 8), cyq = cy * 256 + 128;
    const int32_t t16 = th[c] >> 8;
    const int32_t turn = (t16 >> 6) & 1023;
    const int32_t mod = 256 - ((((c8 * 100) >> 8) * (256 - iabs(cosq(turn * 3) >> 6))) >> 8) - (((256 - c8) * (iabs(sinq(turn * 8)) >> 6)) >> 11);
    const int32_t hwm = (wmax * mod) >> 8;
    for (int y = (cyq - hh) >> 8; y <= (cyq + hh) >> 8; y++) {
      const int32_t u = clampi((iabs((y << 8) + 128 - cyq) * 256) / hh, 0, 256);
      const int32_t hwr = (hwm * ROUND[u]) >> 8;
      if (hwr <= 0) continue;
      for (int x = (cxq - hwr - 256) >> 8; x <= (cxq + hwr + 256) >> 8; x++) {
        const int32_t d = iabs((x << 8) + 128 - cxq);
        const int32_t cv = clampi(hwr + 128 - d, 0, 256);
        shade(x, y, (cv * 190) >> 8);
      }
    }
    {
      const int32_t gx = cxq + ((hwm * sinq(turn * 2 + c * 200)) >> 15);
      const int32_t gy = cyq + ((hh * sinq(turn * 3 + 100)) >> 15);
      const int32_t gb = 120 + (iabs(cosq(turn * 5)) >> 7);
      const int xi = (gx - 128) >> 8, yi = (gy - 128) >> 8;
      add(xi, yi, gb, (gb * 236) >> 8, (gb * 200) >> 8);
      add(xi + 1, yi, (gb * 3) >> 2, (gb * 170) >> 8, (gb * 140) >> 8);
      add(xi, yi + 1, (gb * 3) >> 2, (gb * 170) >> 8, (gb * 140) >> 8);
      add(xi + 1, yi + 1, gb >> 1, (gb * 110) >> 8, (gb * 90) >> 8);
    }
    for (int k = 0; k < NS; k++) {
      const int32_t wk = clampi(nact - k * 256, 0, 256);
      if (wk <= 0) continue;
      const int i = c * NS + k;
      const int32_t wB = 6554 + fW[i] * 10, wP = 11796 + fW[i] * 15;
      const int32_t win = wB + (((wP - wB) * c8) >> 8);
      const int32_t ph = ((t16 - (int32_t)fTh[i] + 32768) & 65535) - 32768;
      if (ph <= -win || ph >= win) continue;
      const int32_t t = (ph * 256) / win;
      const int32_t side = fSide[i] ? 1 : -1;
      const int32_t dmin = 14563 + fD[i] * 28 + (((13107 + fD[i] * 6) * c8) >> 8);
      const int32_t rise = 14563 + ((7282 * c8) >> 8);
      const int32_t disp = 874 + fL[i] * 2 + (((2039 + fL[i] * 4) * c8) >> 8);
      const int32_t t2 = (t * t) >> 8;
      const int32_t dl = dmin + ((rise * t2) >> 8);
      const int32_t dd = (disp * (256 + t2)) >> 8;
      if (dl + dd >= 59000) continue;
      const int32_t psiB = fPsi[i];
      const int32_t psiP = (fSide[i] ? 512 : 0) + ((fJit[i] * 60) >> 7);
      const int32_t dpsi = ((psiP - psiB + 512) & 1023) - 512;
      const int32_t psi = (psiB + ((dpsi * c8) >> 8) + ((((fTau[i] * (256 - c8)) >> 8) * t) >> 9)) & 1023;
      const int32_t ux = cosq(psi), uy = sinq(psi);
      const int32_t rr = (D * tanA(dl)) >> 8;
      if (rr > 120 * 256) continue;
      const int32_t Ls = ((D * tanA(dl + dd)) >> 8) - rr;
      const int32_t sec = secA(dl);
      const int32_t Lf = ((563 + ((307 * c8) >> 8)) * sec) >> 8;
      const int32_t Wf = 614 + ((410 * c8) >> 8);
      int32_t I = ((230 + (fB[i] >> 2) + ((60 * c8) >> 8)) * 256) / sec;
      int32_t lmax = 256;
      if (t * side < 0) I = (I * (256 - t2)) >> 8;
      else lmax = clampi((256 - iabs(t)) * 5, 0, 256);
      I = (I * wk) >> 8;
      if (I <= 0 || lmax <= 0) continue;
      rainbow(cxq + ((rr * ux) >> 14), cyq + ((rr * uy) >> 14), ux, uy, Lf, Wf, Ls, I, lmax);
    }
  }
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const uint8_t* p = FB + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
    }
  PFCanvas::present();
}
}  // namespace Suncatcher
