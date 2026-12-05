// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Swinging Spring
// Author:  patternflow-lab
// Lineage: the elastic pendulum, the swinging spring (Vitt and Gorelik 1933, Lynch 2002, years from memory); the energy pump, the taps, the coil and the drawing original, pattern round 353
// Twin:    incoming/pattern-study/patterns/swinging-spring.js (the JavaScript is the source of truth)
//
// The device's copy of Swinging Spring, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is a mass on a spring in a plane, single precision, 250
// steps a second at about 60 float operations, two divisions and no libm (the
// stretch is two Newton steps on the last one), written in the order the
// JavaScript rounds in, so the two stay frame for frame the same for as long
// as they run. The first update runs 30 s of it at once, 7500 steps, about
// 3 ms on a PC. The picture is built in a 24 KB frame from PFMem and copied
// out through setPixel: the ground is a table by row and a table by column,
// the ribbon is at most 400 samples joined by soft stamps read from a 64 step
// brush table (a 3 by 3 window each, about 400 at the opening), the coil is
// twenty strokes of a 5 by 5 stamp (about 220) and the bob is a 19 by 19
// window read from four tables by squared distance. No libm call runs after
// setup() except four sqrtf a frame, nothing is allocated after it, and the
// statics come to about 7 KB. The clocks are 32-bit integers that wrap by
// themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SwingingSpring {
const char* NAME = "Swinging Spring";
const char* const KNOB_LABELS[4] = {"Resonance", "Swing", "Stretch", "Drag"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP_US = 4000;  // 250 model steps a second
constexpr float HS = 0.004f;
constexpr int MAXUS = 100000;
constexpr int PRE_STEPS = 7500;  // 30 s run before the first frame
constexpr int SAMPLE = 4;        // a ribbon sample every 4 steps
constexpr int NRIB = 512;
constexpr int LIFEMAX = 400;
constexpr int LIFESPAN = 290;

constexpr float W0SQ = 5.76f;
constexpr float LP = 40.0f;  // hanging length
constexpr float G = 230.4f;
constexpr float VSC = 2.15f;  // drawn this much taller than wide
constexpr int PIVY = 4;
constexpr float ALPHA_S = 0.12f;
constexpr float ALPHA_F = 1.6f;
constexpr float XCAP = 26.0f;
constexpr float H5 = 0.5f;
constexpr float INV1000 = 0.001f;
constexpr int BOBN = 152;

// knobs, opening where the Lab opens them
float resonance = 0.0f;
float swing = 2.0f;
float stretch = 0.0f;
float drag = 0.06f;

float ECAP = 0.0f, INVCAP = 0.0f;
uint8_t BR_RIB[64], BR_COIL[64], BR_HI[64];
uint8_t RIBC[256 * 3];
uint8_t BGR[H * 3];
uint8_t PLUMB[W];
uint8_t DISC[BOBN], DISCC[BOBN * 3], HALO[BOBN], HLW[BOBN];
uint8_t* fb = nullptr;  // the frame being built, from PFMem

// the model
bool ready = false;
int acc = 0, stepN = 0;
float mx = 0.0f, my = 0.0f, mvx = 0.0f, mvy = 0.0f, mr = LP;
float kS = 23.0f, L0 = 30.7f, hk = 11.5f, cD = 0.02f, tapK = 1.0f, xs = 16.0f, bs = 12.0f;
float iEt = 0.001f, iEr = 0.001f, iEs = 0.001f, vtS = 40.0f, vrS = 40.0f, pEt = 0.0f, pEr = 0.0f;
float boost = 0.0f, af = 0.0f;
int life = LIFEMAX;
int tapUs = 0;
int32_t ring[NRIB * 2];
int head = 0, count = 0;

static inline float clampf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }

static void makeBrush(uint8_t* t, float rad, float core) {
  for (int i = 0; i < 64; i++) {
    const float d = sqrtf(((float)i + 0.5f) / 16.0f);
    float u = (rad - d) / (rad - core);
    u = u < 0.0f ? 0.0f : u > 1.0f ? 1.0f : u;
    t[i] = (uint8_t)PFMath::ifloor(u * u * (3.0f - 2.0f * u) * 255.0f + 0.5f);
  }
}

void setup() {
  makeBrush(BR_RIB, 1.55f, 0.5f);
  makeBrush(BR_COIL, 1.65f, 0.5f);
  makeBrush(BR_HI, 1.05f, 0.15f);
  {
    static const float KT[4] = {0.0f, 0.3f, 0.62f, 1.0f};
    static const float KC[4][3] = {{255.0f, 206.0f, 92.0f}, {248.0f, 108.0f, 100.0f}, {186.0f, 62.0f, 178.0f}, {92.0f, 48.0f, 200.0f}};
    for (int i = 0; i < 256; i++) {
      const float u = (float)i / 255.0f;
      int k = 0;
      while (k < 2 && u > KT[k + 1]) k++;
      const float f = (u - KT[k]) / (KT[k + 1] - KT[k]);
      const float m = powf(1.0f - u, 0.8f);
      for (int c = 0; c < 3; c++) RIBC[i * 3 + c] = (uint8_t)PFMath::ifloor((KC[k][c] + (KC[k + 1][c] - KC[k][c]) * f) * m + 0.5f);
    }
  }
  for (int y = 0; y < H; y++) {
    const float u = (float)y / (float)(H - 1);
    const float s = sinf(u * 3.14159265f);
    BGR[y * 3] = (uint8_t)PFMath::ifloor(15.0f - 4.0f * u + 3.0f * s + 0.5f);
    BGR[y * 3 + 1] = (uint8_t)PFMath::ifloor(11.0f - 2.0f * u + 2.0f * s + 0.5f);
    BGR[y * 3 + 2] = (uint8_t)PFMath::ifloor(44.0f - 6.0f * u + 8.0f * s + 0.5f);
  }
  for (int x = 0; x < W; x++) {
    const float d = ((float)x + 0.5f - 32.0f) / 2.8f;
    PLUMB[x] = (uint8_t)PFMath::ifloor(15.0f * expf(-d * d) + 0.5f);
  }
  for (int i = 0; i < BOBN; i++) {
    const float d = sqrtf(((float)i + 0.5f) / 2.0f);
    float u = (4.9f - d) / 0.9f;
    u = u < 0.0f ? 0.0f : u > 1.0f ? 1.0f : u;
    DISC[i] = (uint8_t)PFMath::ifloor(u * u * (3.0f - 2.0f * u) * 255.0f + 0.5f);
    const float t = d / 4.8f > 1.0f ? 1.0f : d / 4.8f;
    const float e = powf(t, 1.3f);
    DISCC[i * 3] = 255;
    DISCC[i * 3 + 1] = (uint8_t)PFMath::ifloor(246.0f - 72.0f * e + 0.5f);
    DISCC[i * 3 + 2] = (uint8_t)PFMath::ifloor(206.0f - 150.0f * e + 0.5f);
    float h = 1.0f - d / 8.4f;
    h = h < 0.0f ? 0.0f : h;
    HALO[i] = (uint8_t)PFMath::ifloor(h * h * 150.0f + 0.5f);
    HLW[i] = (uint8_t)PFMath::ifloor(255.0f * expf(-(d * d) / 1.3f) + 0.5f);
  }
  ECAP = G * (LP - sqrtf(LP * LP - XCAP * XCAP));
  INVCAP = 1.0f / ECAP;
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  ready = false;
}

// a knob in thousandths of its range, as the knob lane gives it
static inline int qk(float v, float lo, float hi) {
  const float u = (v - lo) / (hi - lo);
  const int n = PFMath::ifloor(u * 1000.0f + H5);
  return n < 0 ? 0 : n > 1000 ? 1000 : n;
}
static inline float kv3(int n, float lo, float hi) { return lo + (hi - lo) * ((float)n * INV1000); }

// read the knobs, and what follows from them for the model
static void prep(bool first) {
  const float det = kv3(qk(resonance, -0.6f, 0.8f), -0.6f, 0.8f);
  const float sw = kv3(qk(swing, 0.5f, 3.0f), 0.5f, 3.0f);
  const float st = kv3(qk(stretch, -1.0f, 1.0f), -1.0f, 1.0f);
  const float dg = kv3(qk(drag, 0.0f, 1.0f), 0.0f, 1.0f);
  const float rho = 2.0f + det;
  kS = rho * rho * W0SQ;
  hk = H5 * kS;
  L0 = LP - G / kS;
  cD = 0.02f + 0.7f * (dg * dg);
  life = LIFEMAX - PFMath::ifloor((float)LIFESPAN * dg);
  tapK = 1.0f - 0.7f * dg;
  xs = 8.0f * sw;
  xs = xs < 4.0f ? 4.0f : xs > XCAP ? XCAP : xs;
  bs = 12.0f + 6.0f * st;
  float et = G * (LP - sqrtf(LP * LP - xs * xs));
  float er = (H5 * kS) * (bs * bs);
  const float sum = et + er;
  if (sum > ECAP) {
    const float s = ECAP / sum;
    et = et * s;
    er = er * s;
  }
  iEt = 1.0f / et;
  iEr = 1.0f / er;
  iEs = 1.0f / (et + er);
  vtS = sqrtf(2.0f * et);
  vrS = sqrtf(2.0f * er);
  if (first) {
    pEt = et;
    pEr = er;
  } else {
    const float d0 = et - pEt, d1 = er - pEr;
    const float d = (d0 < 0.0f ? -d0 : d0) + (d1 < 0.0f ? -d1 : d1);
    const float add = (d * INVCAP) * 12.0f;
    const float b = boost + add;
    boost = b > 1.0f ? 1.0f : b;
    // a knob on the move wipes the older part of the ribbon, so the old shape goes while the new one forms
    const float keep = 1.0f - 0.6f * (add > 1.0f ? 1.0f : add);
    const int nc = PFMath::ifloor((float)count * keep);
    count = nc < 8 ? 8 : nc;
    pEt = et;
    pEr = er;
  }
}

// one model step
static void step() {
  const float x = mx, y = my;
  const float r2 = x * x + y * y;
  float r = mr;
  r = H5 * (r + r2 / r);
  r = H5 * (r + r2 / r);
  mr = r;
  const float ir = 1.0f / r;
  const float ux = x * ir, uy = y * ir;
  const float vx = mvx, vy = mvy;
  const float vr = vx * ux + vy * uy;
  const float vtx = vx - vr * ux, vty = vy - vr * uy;
  const float vt2 = vtx * vtx + vty * vty;
  const float eth = H5 * vt2 + G * (r - y);
  const float dr = r - LP;
  const float erd = (vr * vr) * H5 + (hk * dr) * dr;
  const float ut = 1.0f - eth * iEt;
  const float ur = 1.0f - erd * iEr;
  // the pump also stops once the two together are at their targets' sum
  const float ue = 1.0f - (eth + erd) * iEs;
  const float gate = ue < 0.0f ? 0.0f : ue > 1.0f ? 1.0f : ue;
  const float ag = ALPHA_S * gate;
  float at = ut > 0.0f ? ag * ut : 0.0f;
  float ar = ur > 0.0f ? ag * ur : 0.0f;
  if (af > 0.0f) {
    at = at + af * clampf(ut, -1.0f, 1.0f);
    ar = ar + af * clampf(ur, -1.0f, 1.0f);
  }
  const float f = -(kS * (r - L0));
  const float ax = (f * ux - cD * vx) + at * vtx + (ar * vr) * ux;
  const float ay = ((G + f * uy) - cD * vy) + at * vty + (ar * vr) * uy;
  mvx = vx + ax * HS;
  mvy = vy + ay * HS;
  mx = x + mvx * HS;
  my = y + mvy * HS;

  tapUs -= STEP_US;
  if (tapUs <= 0) {
    const uint32_t r1 = esp_random();
    const uint32_t r3 = esp_random();
    tapUs += PFMath::ifloor((float)(5000000 + (int)(r1 >> 16) * 107) * tapK);
    const float mt = 0.6f + 0.4f * ((float)(r1 & 0xffffu) * (1.0f / 65536.0f));
    const float mrr = 0.6f + 0.4f * ((float)(r3 & 0xffffu) * (1.0f / 65536.0f));
    const float gt = (((mt * vtS) * clampf(ut, 0.0f, 1.0f)) * gate) * ((r1 >> 31) ? -1.0f : 1.0f);
    const float gr = (((mrr * vrS) * clampf(ur, 0.0f, 1.0f)) * gate) * ((r3 >> 31) ? -1.0f : 1.0f);
    // sideways is the unit vector turned a quarter, up and down is along the spring
    mvx = mvx + (gt * (-uy) + gr * ux);
    mvy = mvy + (gt * ux + gr * uy);
  }

  if (++stepN >= SAMPLE) {
    stepN = 0;
    const int h = (head + 1) & (NRIB - 1);
    head = h;
    ring[h * 2] = PFMath::ifloor((32.0f + mx) * 256.0f);
    ring[h * 2 + 1] = PFMath::ifloor(((float)PIVY + VSC * my) * 256.0f);
    if (count < NRIB) count++;
  }
}

static void init() {
  prep(true);
  mx = H5 * xs;
  my = sqrtf(LP * LP - mx * mx) + H5 * bs;
  mvx = 0.0f;
  mvy = 0.0f;
  mr = sqrtf(mx * mx + my * my);
  head = 0;
  count = 0;
  stepN = 0;
  const uint32_t r0 = esp_random();
  tapUs = PRE_STEPS * STEP_US - 2500000 - (int)(r0 >> 16) * 15;
  for (int i = 0; i < PRE_STEPS; i++) {
    if ((i & 15) == 0) {
      const float b = i < 2000 ? 1.0f : i < 3500 ? (float)(3500 - i) / 1500.0f : 0.0f;
      boost = b;
      af = ALPHA_F * boost;
    }
    step();
  }
  boost = 0.0f;
  af = 0.0f;
  acc = 0;
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &resonance, -0.6f, 0.8f, 1.4f / 48.0f);
  PFParams::apply(input, 1, &swing, 0.5f, 3.0f, 2.5f / 48.0f);
  PFParams::apply(input, 2, &stretch, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &drag, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready) init();
  else prep(false);
  int us = (int)(dt * 1000000.0f + 0.5f);
  us = us > MAXUS ? MAXUS : us < 0 ? 0 : us;
  boost = boost - (float)us * 6.6667e-7f;
  if (boost < 0.0f) boost = 0.0f;
  af = ALPHA_F * boost;
  acc += us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

// a soft brush stamp at (px, py), Q8, keeping the brighter of the ground and the colour
static void stampMax(const uint8_t* tab, int px, int py, int cr, int cg, int cb) {
  const int ix = px >> 8, iy = py >> 8;
  for (int dy = -1; dy <= 1; dy++) {
    const int yy = iy + dy;
    if (yy < 0 || yy >= H) continue;
    const int ddy = (yy << 8) + 128 - py;
    const int dy2 = ddy * ddy;
    for (int dx = -1; dx <= 1; dx++) {
      const int xx = ix + dx;
      if (xx < 0 || xx >= W) continue;
      const int ddx = (xx << 8) + 128 - px;
      const int idx = (ddx * ddx + dy2) >> 12;
      if (idx >= 64) continue;
      const int w = tab[idx];
      if (w == 0) continue;
      uint8_t* o = fb + (yy * W + xx) * 3;
      const int a = (cr * w) >> 8, b = (cg * w) >> 8, c = (cb * w) >> 8;
      if (a > o[0]) o[0] = (uint8_t)a;
      if (b > o[1]) o[1] = (uint8_t)b;
      if (c > o[2]) o[2] = (uint8_t)c;
    }
  }
}

// the same stamp laid over the ground: the colour takes the weight's share
static void stampOver(const uint8_t* tab, int px, int py, int cr, int cg, int cb, int half) {
  const int ix = px >> 8, iy = py >> 8;
  for (int dy = -half; dy <= half; dy++) {
    const int yy = iy + dy;
    if (yy < 0 || yy >= H) continue;
    const int ddy = (yy << 8) + 128 - py;
    const int dy2 = ddy * ddy;
    for (int dx = -half; dx <= half; dx++) {
      const int xx = ix + dx;
      if (xx < 0 || xx >= W) continue;
      const int ddx = (xx << 8) + 128 - px;
      const int idx = (ddx * ddx + dy2) >> 12;
      if (idx >= 64) continue;
      const int w = tab[idx];
      if (w == 0) continue;
      uint8_t* o = fb + (yy * W + xx) * 3;
      o[0] = (uint8_t)(o[0] + (((cr - o[0]) * w) >> 8));
      o[1] = (uint8_t)(o[1] + (((cg - o[1]) * w) >> 8));
      o[2] = (uint8_t)(o[2] + (((cb - o[2]) * w) >> 8));
    }
  }
}

// a stroke from (x0, y0) to (x1, y1), Q8, as stamps about an LED apart
static void stroke(const uint8_t* tab, int x0, int y0, int x1, int y1, int cr, int cg, int cb, bool over, int half) {
  const int dx = x1 - x0, dy = y1 - y0;
  const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const int n = (((ax > ay ? ax : ay) * (over ? 4 : 3)) >> 10) + 1;
  for (int j = 0; j < n; j++) {
    const int px = x0 + (dx * j) / n, py = y0 + (dy * j) / n;
    if (over) stampOver(tab, px, py, cr, cg, cb, half);
    else stampMax(tab, px, py, cr, cg, cb);
  }
}

static inline int q8(float v) { return PFMath::ifloor(v * 256.0f); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) init();

  // ---- the ground
  {
    int o = 0;
    for (int y = 0; y < H; y++) {
      const int r = BGR[y * 3], g = BGR[y * 3 + 1], b = BGR[y * 3 + 2];
      for (int x = 0; x < W; x++, o += 3) {
        const int p = PLUMB[x];
        fb[o] = (uint8_t)(r + ((p * 5) >> 3));
        fb[o + 1] = (uint8_t)(g + ((p * 3) >> 3));
        fb[o + 2] = (uint8_t)(b + p);
      }
    }
  }

  // ---- the ribbon, oldest first
  {
    const int lf = life;
    const int inv = 65536 / lf;
    int n = lf - 1 < count - 1 ? lf - 1 : count - 1;
    for (; n >= 1; n--) {
      const int a = (head - n) & (NRIB - 1), b = (a + 1) & (NRIB - 1);
      const int t = (n * inv) >> 8;
      const int i3 = (t > 255 ? 255 : t) * 3;
      stroke(BR_RIB, ring[a * 2], ring[a * 2 + 1], ring[b * 2], ring[b * 2 + 1], RIBC[i3], RIBC[i3 + 1], RIBC[i3 + 2], false, 0);
    }
  }

  // ---- the spring: from the pivot to the bob
  const float bxf = 32.0f + mx, byf = (float)PIVY + VSC * my;
  const int bx = q8(bxf), by = q8(byf);
  {
    const float ax = bxf - 32.0f, ay = byf - (float)PIVY;
    const float ls = sqrtf(ax * ax + ay * ay);
    const float il = 1.0f / ls;
    const float tx = ax * il, ty = ay * il;  // along the spring
    const float s0 = 4.0f, s1 = ls - 5.4f;
    const float ds = (s1 - s0) * (1.0f / 20.0f);
    const float wv = 3.3f;
    int px[21], py[21];
    for (int j = 0; j <= 20; j++) {
      const float s = s0 + ds * (float)j;
      const float side = (j == 0 || j == 20) ? 0.0f : (j & 1) ? wv : -wv;
      px[j] = q8(32.0f + (tx * s + (-ty) * side));
      py[j] = q8((float)PIVY + (ty * s + tx * side));
    }
    // the far wire first, dim
    for (int j = 1; j < 20; j += 2) stroke(BR_COIL, px[j], py[j], px[j + 1], py[j + 1], 128, 88, 30, true, 2);
    // the leads and the near wire
    stroke(BR_COIL, 32 * 256, 3 * 256, px[0], py[0], 214, 160, 50, true, 2);
    stroke(BR_COIL, px[20], py[20], bx - (int)(tx * 1100.0f), by - (int)(ty * 1100.0f), 214, 160, 50, true, 2);
    for (int j = 0; j < 20; j += 2) {
      stroke(BR_COIL, px[j], py[j], px[j + 1], py[j + 1], 226, 170, 52, true, 2);
      stroke(BR_HI, px[j] - 150, py[j] - 150, px[j + 1] - 150, py[j + 1] - 150, 255, 232, 150, true, 1);
    }
    // the mount
    for (int x = 27; x <= 37; x++) stampOver(BR_COIL, x * 256, 1 * 256 + 128, 196, 146, 48, 2);
    stampOver(BR_HI, 32 * 256, 1 * 256 + 64, 255, 226, 140, 1);
  }

  // ---- the bob: halo, body, highlight
  {
    const int ix = bx >> 8, iy = by >> 8;
    const int hx = bx - 400, hy = by - 450;
    for (int yy = iy - 9; yy <= iy + 9; yy++) {
      if (yy < 0 || yy >= H) continue;
      const int ddy = (yy << 8) + 128 - by;
      const int hdy = (yy << 8) + 128 - hy;
      for (int xx = ix - 9; xx <= ix + 9; xx++) {
        if (xx < 0 || xx >= W) continue;
        const int ddx = (xx << 8) + 128 - bx;
        const int idx = (ddx * ddx + ddy * ddy) >> 15;
        if (idx >= BOBN) continue;
        uint8_t* o = fb + (yy * W + xx) * 3;
        const int hl = HALO[idx];
        int r = o[0] + ((hl * 255) >> 8), g = o[1] + ((hl * 150) >> 8), b = o[2] + ((hl * 44) >> 8);
        const int dc = DISC[idx];
        if (dc > 0) {
          r += ((DISCC[idx * 3] - r) * dc) >> 8;
          g += ((DISCC[idx * 3 + 1] - g) * dc) >> 8;
          b += ((DISCC[idx * 3 + 2] - b) * dc) >> 8;
          const int hddx = (xx << 8) + 128 - hx;
          const int hi = (hddx * hddx + hdy * hdy) >> 15;
          if (hi < BOBN) {
            const int w = (HLW[hi] * dc) >> 8;
            r += ((255 - r) * w) >> 8;
            g += ((255 - g) * w) >> 8;
            b += ((248 - b) * w) >> 8;
          }
        }
        o[0] = (uint8_t)(r > 255 ? 255 : r);
        o[1] = (uint8_t)(g > 255 ? 255 : g);
        o[2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }

  int p = 0;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  PFCanvas::present();
}
}  // namespace SwingingSpring
