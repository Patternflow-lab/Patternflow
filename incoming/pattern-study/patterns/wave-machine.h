// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wave Machine
// Author:  patternflow-lab
// Lineage: the Shive wave machine (John N. Shive, Bell Telephone Laboratories, 1959, year from memory) and the sine-Gordon chain of pendulums; the hand, the sponge and the drawing original, pattern round 344
// Twin:    incoming/pattern-study/patterns/wave-machine.js (the JavaScript is the source of truth)
//
// The device's copy of Wave Machine, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The chain is 42 angles and speeds in single precision, stepped 120
// times a second as semi-implicit Euler: each step reads three neighbours, one
// interpolated read of a 1024-step sine and about ten float operations a rod,
// about 500 operations a step and two steps a frame at 60 fps. The first
// update runs 960 steps (8 s) once, so the waves are already out when the
// first frame is drawn. update() makes three sqrtf calls a frame (the pace of the
// hand's three tremble waves) and 42 float divisions (the inertia of each rod); nothing
// else calls libm after setup(). A frame is built in a 24 KB buffer from
// PFMem: the ground and the wire from a row table, then per rod two half bars
// (two rows, a colour run from a reciprocal table) and two bead sprites (9 by 8
// cells, four quarter-LED phases, near and far size) blended in integers,
// about 5,000 LED writes of bars and 2,500 of beads. setup() builds a sine, the
// sprites and the colour ramps; the statics come to about 10 KB. The clocks
// are 32-bit integers that wrap by themselves, and every random number is one
// 32-bit draw.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WaveMachine {
const char* NAME = "Wave Machine";
const char* const KNOB_LABELS[4] = {"Wring", "Weight", "Medium", "Reflect"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = 42;
constexpr int PITCH = 3;
constexpr int32_t STEP_US = 8333;
constexpr int PRE_STEPS = 960;
constexpr int SPONGE = 11;

constexpr float DT = 0.008333f;
constexpr float C2 = 90.0f;
constexpr float G0 = 0.14f;
constexpr float GS = 4.0f;
constexpr float HAND_W2 = 12.25f;
constexpr float HAND_2W = 7.0f;
constexpr float MED_GAIN = 9.0f;
constexpr float INV_TURN = 162.97466f;
constexpr float KWAVE1 = 0.314f;
constexpr float KWAVE2 = 0.5f;
constexpr float KWAVE3 = 0.12f;
constexpr float CK1SQ = C2 * (KWAVE1 * KWAVE1);
constexpr float CK2SQ = C2 * (KWAVE2 * KWAVE2);
constexpr float CK3SQ = C2 * (KWAVE3 * KWAVE3);
constexpr float PHASE_RATE = 5.696e6f;

constexpr int SPR_W = 9;
constexpr int SPR_H = 8;
constexpr int SPR_N = 4 * SPR_H * SPR_W;

// knobs, opening where the Lab opens them
float wring = 2.0f;
float weight = 2.0f;
float medium = 0.0f;
float reflect = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
float SINF[1025];      // the same as floats, one more step so a read can interpolate
float MEDP[N];         // where each rod stands in the medium, 0..1
float SPQ[N];          // where each rod stands in the sponge, 0..1
uint8_t CS[N * 3], CN[N * 3], CF[N * 3], CM[N * 3];  // silver, near, far and neutral colour of each rod
uint8_t BG[H * 3];
uint8_t SPR_A[2 * SPR_N], SPR_L[2 * SPR_N], SPR_S[2 * SPR_N];
int16_t RECIP[130];
uint8_t* fb = nullptr;  // the frame being built, 64 by 128 by 3, from PFMem

float th[N], om[N], c2[N], wv[N], gm[N];
float hA = 0.0f, hV = 0.0f, a1 = 0.0f, a2 = 0.0f, a3 = 0.0f, wr = 2.0f;
int sgn = 0;
int32_t rel = 0, ev = 400000, acc = 0;
uint32_t p1 = 0x2545f491u, p2 = 0x6c8e9cf5u, p3 = 0x3b9aca07u, inc1 = 0, inc2 = 0, inc3 = 0;
bool ready = false;
int hq[N], dd[N];
uint8_t nr[N];

static inline int lerp8(int a, int b, int t) { return a + (((b - a) * t) >> 8); }

static void ramp3(const int T[3][3], int t256, uint8_t* out) {
  const int a = t256 < 128 ? 0 : 1;
  const int u = a == 0 ? t256 * 2 : (t256 - 128) * 2;
  for (int c = 0; c < 3; c++) out[c] = (uint8_t)lerp8(T[a][c], T[a + 1][c], u);
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 1025; i++) SINF[i] = (float)SIN[i & 1023] * (1.0f / 16384.0f);
  for (int i = 0; i < N; i++) {
    int t = (i - 14) * 32;
    t = t < 0 ? 0 : t > 256 ? 256 : t;
    MEDP[i] = (float)((t * t * (768 - 2 * t)) >> 16) / 256.0f;
    int q = i - (N - SPONGE) + 1;
    q = q < 0 ? 0 : q;
    SPQ[i] = (float)(q * q) / (float)(SPONGE * SPONGE);
  }
  // control colours down the ribbon, top, middle, bottom
  static const int SILVER[3][3] = {{128, 158, 214}, {124, 170, 208}, {158, 148, 216}};
  static const int NEAR[3][3] = {{255, 100, 78}, {255, 168, 56}, {255, 206, 104}};
  static const int FAR[3][3] = {{96, 40, 196}, {62, 58, 206}, {138, 42, 176}};
  static const int MID[3][3] = {{170, 170, 214}, {176, 200, 200}, {200, 176, 214}};
  for (int i = 0; i < N; i++) {
    int t = (i * 256) / (N - 1);
    t = t > 255 ? 255 : t;
    ramp3(SILVER, t, CS + i * 3);
    ramp3(NEAR, t, CN + i * 3);
    ramp3(FAR, t, CF + i * 3);
    ramp3(MID, t, CM + i * 3);
  }
  for (int y = 0; y < H; y++) {
    const int d = 2 * y - 127;
    const int e = 128 - (d < 0 ? -d : d);
    BG[y * 3] = (uint8_t)(3 + ((e * 2) >> 7));
    BG[y * 3 + 1] = (uint8_t)(4 + ((e * 3) >> 7));
    BG[y * 3 + 2] = (uint8_t)(11 + ((e * 8) >> 7));
  }
  // the bead: a sphere lit from the upper left with a soft rim and a faint halo
  {
    float lx = -0.5f, ly = -0.6f, lz = 0.62f;
    const float ln = sqrtf(lx * lx + ly * ly + lz * lz);
    lx /= ln; ly /= ln; lz /= ln;
    float hx = lx, hy = ly, hz = lz + 1.0f;
    const float hn = sqrtf(hx * hx + hy * hy + hz * hz);
    hx /= hn; hy /= hn; hz /= hn;
    for (int kind = 0; kind < 2; kind++) {
      const float R = kind == 0 ? 1.85f : 2.25f;
      for (int ph = 0; ph < 4; ph++)
        for (int jy = 0; jy < SPR_H; jy++)
          for (int jx = 0; jx < SPR_W; jx++) {
            const float dx = (float)jx - 3.5f - (float)ph * 0.25f, dy = (float)jy - 3.5f;
            const float r = sqrtf(dx * dx + dy * dy);
            float body = (R + 0.5f - r) / 1.0f;
            body = body < 0.0f ? 0.0f : body > 1.0f ? 1.0f : body;
            float h0 = 1.0f - (r - (R - 0.5f)) / 2.0f;
            h0 = h0 < 0.0f ? 0.0f : h0;
            const float halo = 0.3f * h0 * h0;
            const float a = body > halo ? body : halo;
            float lum = 0.5f, sp = 0.0f;
            if (r < R + 0.3f) {
              float rr = r / R;
              rr = rr > 0.98f ? 0.98f : rr;
              const float nz = sqrtf(1.0f - rr * rr);
              const float nx = dx / R, ny = dy / R;
              float diff = nx * lx + ny * ly + nz * lz;
              diff = diff < 0.0f ? 0.0f : diff;
              lum = 0.4f + 0.75f * diff;
              float sd = nx * hx + ny * hy + nz * hz;
              sd = sd < 0.0f ? 0.0f : sd;
              sp = 0.85f * powf(sd, 18.0f);
            }
            const int o = kind * SPR_N + (ph * SPR_H + jy) * SPR_W + jx;
            int va = PFMath::ifloor(a * 255.0f + 0.5f), vl = PFMath::ifloor(lum * 255.0f + 0.5f), vs = PFMath::ifloor(sp * 255.0f + 0.5f);
            SPR_A[o] = (uint8_t)(va > 255 ? 255 : va);
            SPR_L[o] = (uint8_t)(vl > 255 ? 255 : vl);
            SPR_S[o] = (uint8_t)(vs > 255 ? 255 : vs);
          }
    }
  }
  for (int i = 1; i < 130; i++) RECIP[i] = (int16_t)((255 * 256) / i);
  RECIP[0] = 0;
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);

  for (int i = 0; i < N; i++) {
    th[i] = 0.0f; om[i] = 0.0f; c2[i] = 0.0f; wv[i] = 0.0f; gm[i] = 0.0f;
  }
  hA = 0.0f; hV = 0.0f; a1 = 0.0f; a2 = 0.0f; a3 = 0.0f; wr = 2.0f;
  sgn = 0; rel = 0; ev = 400000; acc = 0;
  p1 = 0x2545f491u; p2 = 0x6c8e9cf5u; p3 = 0x3b9aca07u; inc1 = 0; inc2 = 0; inc3 = 0;
  ready = false;
}

static inline float sinInterp(float a) {
  const int fl = PFMath::ifloor(a);
  const float fr = a - (float)fl;
  const int i0 = fl & 1023;
  const float s0 = SINF[i0], s1 = SINF[i0 + 1];
  return s0 + (s1 - s0) * fr;
}

// A step of the hand, drawn at random: when the next comes, how long it holds, and to which side.
static inline void event() {
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  ev = 1500000 + (int32_t)(((uint64_t)(r1 >> 16) * 6500000ull) >> 16);
  rel = 600000 + (int32_t)(((uint64_t)(r1 & 65535u) * 800000ull) >> 16);
  sgn = (r2 >> 31) ? 1 : -1;
}

static void substep() {
  p1 += inc1;
  p2 += inc2;
  p3 += inc3;
  ev -= STEP_US;
  if (ev <= 0) event();

  // the hand: a spring on the first rod, critically damped, steered to the step it is on, and the tremble added straight on
  const float tr = a1 * SINF[p1 >> 22] + a2 * SINF[p2 >> 22] + a3 * SINF[p3 >> 22];
  if (rel > 0) {
    rel -= STEP_US;
    if (rel <= 0) sgn = 0;
  }
  const float target = (float)sgn * wr;
  const float hacc = HAND_W2 * (target - hA) - HAND_2W * hV;
  hV = hV + DT * hacc;
  hA = hA + DT * hV;

  for (int i = 1; i < N; i++) {
    const float a = th[i - 1], b = th[i], c = i < N - 1 ? th[i + 1] : b;
    const float lap = (a + c) - 2.0f * b;
    const float sn = sinInterp(b * INV_TURN);
    float ac = c2[i] * lap;
    ac = ac - wv[i] * sn;
    ac = ac - gm[i] * om[i];
    om[i] = om[i] + DT * ac;
  }
  for (int i = 1; i < N; i++) th[i] = th[i] + DT * om[i];
  th[0] = hA + tr;
  om[0] = hV;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wring, 2.0f, 9.4f, 7.4f / 48.0f);
  PFParams::apply(input, 1, &weight, 0.0f, 12.0f, 12.0f / 48.0f);
  PFParams::apply(input, 2, &medium, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &reflect, 0.0f, 1.0f, 1.0f / 48.0f);

  wr = wring;
  a1 = 0.95f + 0.03f * wring;
  a2 = 0.6f * a1;
  a3 = 0.5f * a1;
  // the tremble runs at the pace that lets a wave of its length pass the weight
  inc1 = (uint32_t)(PHASE_RATE * sqrtf(weight + CK1SQ));
  inc2 = (uint32_t)(PHASE_RATE * sqrtf(weight + CK2SQ));
  inc3 = (uint32_t)(PHASE_RATE * sqrtf(weight + CK3SQ));

  const float soft = 1.0f - reflect;
  for (int i = 0; i < N; i++) {
    const float inv = 1.0f / (1.0f + (MED_GAIN * medium) * MEDP[i]);
    c2[i] = C2 * inv;
    wv[i] = (weight * inv) * (1.0f - soft * SPQ[i]);
    gm[i] = G0 + (GS * soft) * SPQ[i];
  }

  if (!ready) {
    ready = true;
    for (int s = 0; s < PRE_STEPS; s++) substep();
  }

  acc += (int32_t)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= STEP_US && steps < 8) {
    substep();
    acc -= STEP_US;
    steps++;
  }
  if (acc > STEP_US) acc = STEP_US;
}

static void bead(int i, int xq, int cr, int cg, int cb, int kind) {
  const int b = xq >> 2, ph = xq & 3;
  const int col[3] = {cr, cg, cb};
  for (int jy = 0; jy < SPR_H; jy++) {
    const int y = PITCH * i - 2 + jy;
    if (y < 0 || y >= H) continue;
    for (int jx = 0; jx < SPR_W; jx++) {
      const int x = b - 4 + jx;
      if (x < 0 || x >= W) continue;
      const int o = kind * SPR_N + (ph * SPR_H + jy) * SPR_W + jx;
      const int a = SPR_A[o];
      if (a == 0) continue;
      const int l = SPR_L[o], s = SPR_S[o];
      uint8_t* p = fb + (y * W + x) * 3;
      for (int c = 0; c < 3; c++) {
        int v = ((col[c] * l) >> 8) + s;
        v = v > 255 ? 255 : v;
        p[c] = (uint8_t)(p[c] + (((v - p[c]) * a) >> 8));
      }
    }
  }
}

// a bar is two rows, the upper lit and the lower in shade
static void half(int i, bool right, int h, const int* c0, const int* c1) {
  const int hcol = h >> 2;
  const int rc = RECIP[h < 1 ? 1 : h];
  const int yA = PITCH * i + 1;
  for (int n = 0; n <= hcol; n++) {
    const int x = right ? 32 + n : 31 - n;
    if (x < 0 || x >= W) continue;
    const int dq = 4 * n + 2;
    const int u = dq >= h ? 255 : (dq * rc) >> 8;
    const int r = lerp8(c0[0], c1[0], u), g = lerp8(c0[1], c1[1], u), bl = lerp8(c0[2], c1[2], u);
    uint8_t* p = fb + (yA * W + x) * 3;
    p[0] = (uint8_t)r; p[1] = (uint8_t)g; p[2] = (uint8_t)bl;
    p += W * 3;
    p[0] = (uint8_t)((r * 150) >> 8); p[1] = (uint8_t)((g * 150) >> 8); p[2] = (uint8_t)((bl * 150) >> 8);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }
  // the ground and the wire
  for (int y = 0; y < H; y++) {
    const int g0 = BG[y * 3], g1 = BG[y * 3 + 1], g2 = BG[y * 3 + 2];
    uint8_t* p = fb + y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      if (x == 31 || x == 32) {
        p[0] = 36; p[1] = 46; p[2] = 88;
      } else {
        p[0] = (uint8_t)g0; p[1] = (uint8_t)g1; p[2] = (uint8_t)g2;
      }
    }
  }
  // each rod: how long it shows, how far it leans to us, which side is near
  for (int i = 0; i < N; i++) {
    const float a = th[i] * INV_TURN;
    const int fl = PFMath::ifloor(a);
    const float fr = a - (float)fl;
    const int i0 = fl & 1023, i1 = (fl + 256) & 1023;
    const float sn = SINF[i0] + (SINF[i0 + 1] - SINF[i0]) * fr;
    const float cs = SINF[i1] + (SINF[i1 + 1] - SINF[i1]) * fr;
    const float ca = cs < 0.0f ? -cs : cs, sa = sn < 0.0f ? -sn : sn;
    hq[i] = PFMath::ifloor(ca * 116.0f + 0.5f);
    dd[i] = PFMath::ifloor(sa * 255.0f + 0.5f);
    nr[i] = ((sn >= 0.0f) == (cs >= 0.0f)) ? 1 : 0;
  }
  // far halves and far beads first, then the near ones over them
  for (int pass = 0; pass < 2; pass++) {
    const bool near = pass == 1;
    for (int i = 0; i < N; i++) {
      const bool right = near ? nr[i] == 1 : nr[i] == 0;
      const int d = dd[i], dn = d * 3 > 255 ? 255 : d * 3, de = (d * 5) >> 4;
      const uint8_t* cs = CS + i * 3;
      const uint8_t* cm = CM + i * 3;
      int end[3], bc[3], c0[3];
      if (near) {
        const uint8_t* cn = CN + i * 3;
        for (int c = 0; c < 3; c++) {
          end[c] = lerp8(cs[c], cn[c], de);
          bc[c] = lerp8(cm[c], cn[c], dn);
          c0[c] = cs[c];
        }
      } else {
        const uint8_t* cf = CF + i * 3;
        const int sc[3] = {(cs[0] * 160) >> 8, (cs[1] * 160) >> 8, (cs[2] * 170) >> 8};
        for (int c = 0; c < 3; c++) {
          end[c] = lerp8(sc[c], cf[c], de);
          bc[c] = lerp8(cm[c], cf[c], dn);
        }
        c0[0] = (cs[0] * 200) >> 8; c0[1] = (cs[1] * 200) >> 8; c0[2] = (cs[2] * 210) >> 8;
      }
      half(i, right, hq[i], c0, end);
      bead(i, 128 + (right ? hq[i] : -hq[i]), bc[0], bc[1], bc[2], pass);
    }
  }
  const uint8_t* p = fb;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}
}  // namespace WaveMachine
