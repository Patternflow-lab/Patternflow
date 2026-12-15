// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Gimbal
// Author:  patternflow-lab
// Lineage: gimbal lock of the three-ring Euler rig (the Apollo inertial platform, 1960s, year from memory); the drifting attitude, the rate-limited rings and the drawing original, pattern round 344
// Twin:    incoming/pattern-study/patterns/gimbal.js (the JavaScript is the source of truth)
//
// The device's copy of Gimbal, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything after setup() is integer arithmetic. setup() builds a
// 4096-step sine, an arctangent table, a 96-step circle, the perspective and
// depth-brightness tables, five soft profiles and a 45 by 45 lit ball, and
// takes a 24 KB frame from PFMem. A frame is one quaternion step per 16.7 ms
// of dt (about forty multiplies and a few integer arctangents), four matrix
// products, then about 250 long soft lines (each stepped along its longer axis, one profile lookup a LED across), a few short ones and a dozen beads, each touching
// a 5 by 5 block of LEDs with eight multiplies a LED, and one copy of the
// frame to the canvas. No libm call runs after setup(), nothing is allocated
// after it, and the statics come to about 22 KB. The first update runs 19 s of
// the rig ahead (about 1150 steps, a few tens of milliseconds, once) so the
// comet is already drawn at the opening.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Gimbal {
const char* NAME = "Gimbal";
const char* const KNOB_LABELS[4] = {"Rings", "Lock", "Trail", "Sway"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;

// knobs, opening where the Lab opens them
float rings = 0.0f;
float lockK = 2.0f;
float trail = 8.0f;
float sway = 0.06f;

int16_t SIN[4096];  // Q14, 4096 steps a turn
int16_t ATAN[1026]; // atan(i/1024) in 65536ths of a turn
int16_t SIN96[96], COS96[96], SIN40[40], COS40[40];
int32_t VRIG[9], VGLOBE[9];
int32_t PERSP[1024];
int32_t BRI[128];
uint8_t PWIDE[256], PTHIN[256], PBEAD[256], PNOSE[256], PHALO[256], P1WIDE[32], P1THIN[32], P1RIB[45];
uint8_t BALL[45 * 45];
uint8_t* fb = nullptr;  // 64 by 128 by 3, from PFMem

static const int32_t RATE[3][2] = {{671, 257}, {443, 184}, {877, 314}};
static const int32_t OM1[3] = {38604, 25471, 184878};
static const int32_t OM2[3] = {6657, 4772, 29756};
static const int RING_COL[4][3] = {{170, 215, 255}, {24, 120, 255}, {255, 168, 16}, {255, 60, 110}};
static const int RAD_R[3][4] = {{28, 28, 20, 20}, {28, 28, 21, 14}, {28, 23, 18, 13}};
static const int RAD_P[3][4] = {{0, 1, 1, 0}, {0, 1, 1, 1}, {1, 1, 1, 1}};
static const int RAD_ROTOR2[3] = {10 * 16, 7 * 16, 120};  // Q4

constexpr int32_t Q = 67108864;

// state
bool ready = false;
int nrings = 3, trailLen = 8, swayQ = 141, base16 = 0, b0 = 0;
int32_t q[4] = {Q, 0, 0, 0};
uint32_t ph[10] = {0x92eb28f5u, 0xd1bcbf10u, 0x87d06189u, 0x99d8b59fu, 0xa370d77au, 0x8156cf77u, 0xd1f823e7u, 0x6760266fu, 0x26c46520u, 0xfd865378u};
uint32_t spin = 0;
int aHold = 0;
uint32_t tgt[4] = {0, 0, 0, 0}, ang[4] = {0, 0, 0, 0};
int32_t vel[4] = {0, 0, 0, 0};
int32_t pres[4] = {0, 65536, 65536, 65536};
int32_t rad[4] = {28 * 16, 28 * 16, 21 * 16, 14 * 16};
int32_t rotor = 7 * 16;
int16_t trailBuf[128 * 3];
int head = 0;
int32_t acc = 0;

// floor division, as the JavaScript's Math.floor(a / b)
static inline int64_t fd(int64_t a, int32_t b) {
  int64_t d = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) d--;
  return d;
}
static inline int32_t q26(int64_t n) { return (int32_t)(n >> 26); }

static inline int cosq(uint32_t a) { return SIN[((a >> 20) + 1024) & 4095]; }
static inline int sinq(uint32_t a) { return SIN[(a >> 20) & 4095]; }

static int isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}
static inline int atanq(int t) {
  const int i = t >> 4, f = t & 15;
  return ATAN[i] + (((ATAN[i + 1] - ATAN[i]) * f) >> 4);
}
static int atan2t(int y, int x) {
  if (x == 0 && y == 0) return 0;
  const int ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  int a;
  if (ay <= ax) a = atanq((int)((((int64_t)ay) << 14) / ax));
  else a = 16384 - atanq((int)((((int64_t)ax) << 14) / ay));
  if (x < 0) a = 32768 - a;
  if (y < 0) a = (65536 - a) & 65535;
  return a;
}
static void rotZ(uint32_t a, int* m) {
  const int c = cosq(a), s = sinq(a);
  m[0] = c; m[1] = -s; m[2] = 0; m[3] = s; m[4] = c; m[5] = 0; m[6] = 0; m[7] = 0; m[8] = 16384;
}
static void rotY(uint32_t a, int* m) {
  const int c = cosq(a), s = sinq(a);
  m[0] = c; m[1] = 0; m[2] = s; m[3] = 0; m[4] = 16384; m[5] = 0; m[6] = -s; m[7] = 0; m[8] = c;
}
static void rotX(uint32_t a, int* m) {
  const int c = cosq(a), s = sinq(a);
  m[0] = 16384; m[1] = 0; m[2] = 0; m[3] = 0; m[4] = c; m[5] = -s; m[6] = 0; m[7] = s; m[8] = c;
}
static void mul(const int* A, const int* B, int* o) {
  int t[9];
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 3; j++) t[i * 3 + j] = (A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]) >> 14;
  for (int i = 0; i < 9; i++) o[i] = t[i];
}
static void qmul(const int32_t* a, const int32_t* b, int32_t* o) {
  const int32_t r0 = q26((int64_t)a[0] * b[0] - (int64_t)a[1] * b[1] - (int64_t)a[2] * b[2] - (int64_t)a[3] * b[3]);
  const int32_t r1 = q26((int64_t)a[0] * b[1] + (int64_t)a[1] * b[0] + (int64_t)a[2] * b[3] - (int64_t)a[3] * b[2]);
  const int32_t r2 = q26((int64_t)a[0] * b[2] - (int64_t)a[1] * b[3] + (int64_t)a[2] * b[0] + (int64_t)a[3] * b[1]);
  const int32_t r3 = q26((int64_t)a[0] * b[3] + (int64_t)a[1] * b[2] - (int64_t)a[2] * b[1] + (int64_t)a[3] * b[0]);
  o[0] = r0; o[1] = r1; o[2] = r2; o[3] = r3;
}
static void qmat(const int32_t* qq, int* m) {
  const int64_t w = qq[0], x = qq[1], y = qq[2], z = qq[3];
  m[0] = 16384 - (int)((y * y + z * z) >> 37);
  m[1] = (int)((x * y - w * z) >> 37);
  m[2] = (int)((x * z + w * y) >> 37);
  m[3] = (int)((x * y + w * z) >> 37);
  m[4] = 16384 - (int)((x * x + z * z) >> 37);
  m[5] = (int)((y * z - w * x) >> 37);
  m[6] = (int)((x * z - w * y) >> 37);
  m[7] = (int)((y * z + w * x) >> 37);
  m[8] = 16384 - (int)((x * x + y * y) >> 37);
}

static void profile(uint8_t* t, float r0, float r1, int shift) {
  for (int i = 0; i < 256; i++) {
    const float r = sqrtf((float)((i << shift) + (1 << (shift - 1))) / 256.0f);
    float u = (r1 - r) / (r1 - r0);
    u = u < 0.0f ? 0.0f : u > 1.0f ? 1.0f : u;
    t[i] = (uint8_t)PFMath::ifloor(255.0f * u * u * (3.0f - 2.0f * u) + 0.5f);
  }
}
static void profile1(uint8_t* t, float r0, float r1, int n) {
  for (int i = 0; i < n; i++) {
    float u = (r1 - ((float)i + 0.5f) / 16.0f) / (r1 - r0);
    u = u < 0.0f ? 0.0f : u > 1.0f ? 1.0f : u;
    t[i] = (uint8_t)PFMath::ifloor(255.0f * u * u * (3.0f - 2.0f * u) + 0.5f);
  }
}
void setup() {
  for (int i = 0; i < 4096; i++) SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 4096.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 1026; i++) ATAN[i] = (int16_t)PFMath::ifloor(atanf((float)i / 1024.0f) / TWO_PI * 65536.0f + 0.5f);
  for (int i = 0; i < 96; i++) {
    SIN96[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 96.0f)) * 16384.0f + 0.5f);
    COS96[i] = (int16_t)PFMath::ifloor(cosf((float)i * (TWO_PI / 96.0f)) * 16384.0f + 0.5f);
  }
  for (int i = 0; i < 40; i++) {
    SIN40[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 40.0f)) * 16384.0f + 0.5f);
    COS40[i] = (int16_t)PFMath::ifloor(cosf((float)i * (TWO_PI / 40.0f)) * 16384.0f + 0.5f);
  }
  for (int i = 0; i < 1024; i++) PERSP[i] = PFMath::ifloor(4096.0f * 240.0f / (240.0f + (float)(i - 512) / 16.0f) + 0.5f);
  for (int i = 0; i < 128; i++) BRI[i] = PFMath::ifloor(255.0f - 203.0f * powf((float)i / 127.0f, 0.85f) + 0.5f);
  profile(PWIDE, 0.8f, 1.75f, 3);
  profile(PTHIN, 0.4f, 1.4f, 3);
  profile1(P1WIDE, 0.8f, 1.75f, 32);
  profile1(P1THIN, 0.4f, 1.4f, 32);
  profile1(P1RIB, 1.2f, 2.8f, 45);
  profile(PBEAD, 1.3f, 2.4f, 4);
  profile(PNOSE, 1.7f, 2.9f, 4);
  profile(PHALO, 0.4f, 3.9f, 4);
  for (int j = 0; j < 45; j++)
    for (int i = 0; i < 45; i++) {
      BALL[j * 45 + i] = 0;
      const float x = (float)(i - 22) / 22.6f, y = (float)(22 - j) / 22.6f;
      const float r2 = x * x + y * y;
      if (r2 > 1.0f) continue;
      const float z = sqrtf(1.0f - r2);
      float l = x * -0.48f + y * 0.52f + z * 0.7f;
      l = l < 0.0f ? 0.0f : l;
      float v = 0.18f + 0.82f * powf(l, 1.3f);
      v *= 0.55f + 0.45f * z;
      float cover = (1.0f - sqrtf(r2)) * 22.6f;
      cover = cover > 1.0f ? 1.0f : cover;
      int b = PFMath::ifloor(255.0f * v * (0.35f + 0.65f * cover) + 0.5f);
      BALL[j * 45 + i] = (uint8_t)(b < 1 ? 1 : b);
    }
  fb = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
}

// ---------- the rig ----------
static void chain(int M[4][9]) {
  int t[9];
  rotY(ang[0], M[0]);
  rotZ(ang[1], t);
  mul(M[0], t, M[1]);
  rotY(ang[2], t);
  mul(M[1], t, M[2]);
  rotX(ang[3], t);
  mul(M[2], t, M[3]);
}
static inline uint32_t noseAng() { return (uint32_t)pres[3] << 14; }
static void noseVec(const int* M3, int* n) {
  const uint32_t t = noseAng();
  const int c = cosq(t), s = sinq(t);
  n[0] = (M3[0] * c + M3[2] * s) >> 14;
  n[1] = (M3[3] * c + M3[5] * s) >> 14;
  n[2] = (M3[6] * c + M3[8] * s) >> 14;
}

static void readKnobs() {
  nrings = rings < -0.33f ? 2 : rings > 0.33f ? 4 : 3;
  const float lk = lockK < 0.0f ? 0.0f : lockK > 4.0f ? 4.0f : lockK;
  const int lq = PFMath::ifloor(lk * 256.0f);
  const int degQ8 = 7680 + lq * 15;
  base16 = (int)fd((int64_t)degQ8 * 32, 45);
  const float tl = trail < 8.0f ? 8.0f : trail > 128.0f ? 128.0f : trail;
  trailLen = PFMath::ifloor(tl + 0.5f);
  const float sw = sway < 0.06f ? 0.06f : sway > 1.0f ? 1.0f : sway;
  const int sq = PFMath::ifloor(sw * 1024.0f);
  const int sw0 = 141 + (int)fd((int64_t)(sq - 61) * 679, 963);
  const int calm = 1024 - (int)fd((int64_t)(sw0 - 141) * 1024, 679);
  const int tight = lq > 512 ? (int)fd((int64_t)(lq - 512) * calm * 614, 512 * 1024) : 0;
  swayQ = (int)fd((int64_t)sw0 * (1024 - tight), 1024);
}

static void solve(const int* R) {
  const int k = nrings;
  int W2[9];
  for (int i = 0; i < 9; i++) W2[i] = R[i];
  uint32_t p = 0;
  if (k == 4) {
    const uint32_t ps = (uint32_t)atan2t(-R[6], R[0]) << 16;
    const uint32_t alt = ps + 2147483648u;
    int64_t d1 = (int64_t)(int32_t)(ps - ang[0]);
    int64_t d2 = (int64_t)(int32_t)(alt - ang[0]);
    d1 = d1 < 0 ? -d1 : d1;
    d2 = d2 < 0 ? -d2 : d2;
    p = d1 <= d2 ? ps : alt;
    const int c = cosq(p), s = sinq(p);
    W2[0] = (c * R[0] - s * R[6]) >> 14;
    W2[1] = (c * R[1] - s * R[7]) >> 14;
    W2[2] = (c * R[2] - s * R[8]) >> 14;
    W2[6] = (s * R[0] + c * R[6]) >> 14;
    W2[7] = (s * R[1] + c * R[7]) >> 14;
    W2[8] = (s * R[2] + c * R[8]) >> 14;
  }
  const int cb = isqrt(W2[0] * W2[0] + W2[3] * W2[3]);
  const int b = atan2t(-W2[6], cb);
  int a, c;
  if (cb > 40) {
    a = atan2t(W2[3], W2[0]);
    c = atan2t(W2[7], W2[8]);
    aHold = a;
  } else {
    a = aHold;
    if (W2[6] < 0) c = (a + atan2t(W2[1], W2[4])) & 65535;
    else c = (65536 - a + atan2t(-W2[1], W2[4])) & 65535;
  }
  tgt[0] = p;
  tgt[1] = (uint32_t)a << 16;
  tgt[2] = (uint32_t)b << 16;
  tgt[3] = k == 2 ? 0u : (uint32_t)c << 16;
}

static void step(int32_t us, bool first) {
  for (int i = 0; i < 3; i++) {
    ph[i] += (uint32_t)us * (uint32_t)RATE[i][0];
    ph[3 + i] += (uint32_t)us * (uint32_t)RATE[i][1];
  }
  ph[6] += (uint32_t)us * 52u;
  ph[7] += (uint32_t)us * 70u;
  ph[8] += (uint32_t)us * 100u;
  ph[9] += (uint32_t)us * 44u;
  spin += (uint32_t)us * 1718u;
  const int bd = base16 + ((sinq(ph[9]) * 2185) >> 14) - b0;
  b0 += (int)fd((int64_t)bd * us, 600000);
  const int e = q[0] < 0 ? -1 : 1;
  int64_t wd[3];
  const int sw = (int)fd((int64_t)swayQ * (208 + ((48 * cosq(ph[6])) >> 14)), 256);
  for (int i = 0; i < 3; i++) {
    const int64_t w1 = fd(fd((int64_t)OM1[i] * sw, 256) * cosq(ph[i]), 16384);
    const int64_t w2 = fd(fd((int64_t)OM2[i] * sw, 256) * cosq(ph[3 + i]), 16384);
    const int64_t w = w1 + w2 - fd((int64_t)e * q[1 + i] * 3277, Q);
    wd[i] = fd(w * us * 1024, 1000000);
  }
  const int64_t qw = q[0], qx = q[1], qy = q[2], qz = q[3];
  const int64_t dw = (-qx * wd[0] - qy * wd[1] - qz * wd[2]) >> 27;
  const int64_t dx = (qw * wd[0] + qy * wd[2] - qz * wd[1]) >> 27;
  const int64_t dy = (qw * wd[1] + qz * wd[0] - qx * wd[2]) >> 27;
  const int64_t dz = (qw * wd[2] + qx * wd[1] - qy * wd[0]) >> 27;
  int32_t nq[4] = {(int32_t)(qw + dw), (int32_t)(qx + dx), (int32_t)(qy + dy), (int32_t)(qz + dz)};
  const int32_t n2 = q26((int64_t)nq[0] * nq[0] + (int64_t)nq[1] * nq[1] + (int64_t)nq[2] * nq[2] + (int64_t)nq[3] * nq[3]);
  const int32_t f = (int32_t)fd((int64_t)3 * Q - n2, 2);
  for (int i = 0; i < 4; i++) q[i] = q26((int64_t)nq[i] * f);

  // targets and the rings that follow them
  int R[9];
  {
    const uint32_t half = (uint32_t)b0 << 15;
    const int32_t bq[4] = {SIN[((half >> 20) + 1024) & 4095] * 4096, 0, SIN[(half >> 20) & 4095] * 4096, 0};
    int32_t cq[4];
    qmul(q, bq, cq);
    qmat(cq, R);
  }
  solve(R);
  const int32_t amax = (int32_t)fd((int64_t)80530636 * us, 1000000);
  for (int j = 0; j < 4; j++) {
    if (first) {
      ang[j] = tgt[j];
      vel[j] = 0;
      continue;
    }
    const int32_t diff = (int32_t)(tgt[j] - ang[j]);
    int32_t vd = (diff >> 8) * 6;
    vd = vd > 9059696 ? 9059696 : vd < -9059696 ? -9059696 : vd;
    int32_t dv = vd - vel[j];
    dv = dv > amax ? amax : dv < -amax ? -amax : dv;
    vel[j] += dv;
    ang[j] += (uint32_t)(int32_t)fd((int64_t)vel[j] * us * 256, 1000000);
  }
  // rings coming and going
  const int ri = nrings - 2;
  const int32_t pstep = (int32_t)fd((int64_t)65536 * us, 700000);
  for (int j = 0; j < 4; j++) {
    const int32_t target = RAD_P[ri][j] ? 65536 : 0;
    if (pres[j] < target) pres[j] = pres[j] + pstep > target ? target : pres[j] + pstep;
    else if (pres[j] > target) pres[j] = pres[j] - pstep < target ? target : pres[j] - pstep;
    const int32_t rt = RAD_R[ri][j] * 16;
    rad[j] += (int32_t)fd((int64_t)(rt - rad[j]) * us, 400000);
  }
  rotor += (int32_t)fd((int64_t)(RAD_ROTOR2[ri] - rotor) * us, 400000);
  // the nose, kept every tenth of a second
  acc += us;
  if (acc >= 150000) {
    acc -= 150000;
    int M[4][9];
    int n[3];
    chain(M);
    noseVec(M[3], n);
    const int h = head & 127;
    trailBuf[h * 3] = (int16_t)n[0];
    trailBuf[h * 3 + 1] = (int16_t)n[1];
    trailBuf[h * 3 + 2] = (int16_t)n[2];
    head = (head + 1) & 127;
  }
}

static void advance(int32_t us, bool first) {
  bool f = first;
  while (us > 0) {
    const int32_t h = us > 16667 ? 16667 : us;
    step(h, f);
    f = false;
    us -= h;
  }
}

static void prime() {
  readKnobs();
  ready = true;
  b0 = base16;
  const int ri = nrings - 2;
  for (int j = 0; j < 4; j++) {
    pres[j] = RAD_P[ri][j] ? 65536 : 0;
    rad[j] = RAD_R[ri][j] * 16;
  }
  rotor = RAD_ROTOR2[ri];
  advance(16667, true);
  advance(19200000, false);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &rings, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lockK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &trail, 8.0f, 128.0f, 120.0f / 48.0f);
  PFParams::apply(input, 3, &sway, 0.06f, 1.0f, 0.94f / 48.0f);
  if (!fb) return;
  if (!ready) {
    prime();
  } else {
    readKnobs();
  }
  advance((int32_t)(dt * 1000000.0f + 0.5f), false);
}

// ---------- drawing ----------
static inline void maxPix(int x, int y, int r, int g, int b) {
  uint8_t* p = fb + (y * W + x) * 3;
  if (r > p[0]) p[0] = (uint8_t)r;
  if (g > p[1]) p[1] = (uint8_t)g;
  if (b > p[2]) p[2] = (uint8_t)b;
}

static void seg(int x0, int y0, int x1, int y1, int b0_, int b1_, int cr, int cg, int cb, const uint8_t* prof) {
  if (b0_ <= 0 && b1_ <= 0) return;
  const int ex = x1 - x0, ey = y1 - y0, len2 = ex * ex + ey * ey;
  const int inv = len2 > 3 ? 1048576 / len2 : 0;
  const int len = inv ? isqrt(len2) : 0;
  const int nxq = len ? (int)fd((int64_t)(-ey) * 256, len) : 0, nyq = len ? (int)fd((int64_t)ex * 256, len) : 0;
  int xa = ((x0 < x1 ? x0 : x1) - 28) >> 4, xb = ((x0 < x1 ? x1 : x0) + 28) >> 4;
  int ya = ((y0 < y1 ? y0 : y1) - 28) >> 4, yb = ((y0 < y1 ? y1 : y0) + 28) >> 4;
  xa = xa < 0 ? 0 : xa;
  xb = xb > W - 1 ? W - 1 : xb;
  ya = ya < 0 ? 0 : ya;
  yb = yb > H - 1 ? H - 1 : yb;
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 16 + 8 - y0;
    for (int x = xa; x <= xb; x++) {
      const int dx = x * 16 + 8 - x0;
      if (len) {
        const int perp = (dx * nxq + dy * nyq) >> 8;
        if (perp > 28 || perp < -28) continue;
      }
      int t = 0;
      if (inv) {
        t = ((dx * ex + dy * ey) * inv) >> 12;
        t = t < 0 ? 0 : t > 256 ? 256 : t;
      }
      const int ddx = dx - ((ex * t) >> 8), ddy = dy - ((ey * t) >> 8);
      const int i = (ddx * ddx + ddy * ddy) >> 3;
      if (i > 255) continue;
      const int w = prof[i];
      if (!w) continue;
      const int b = b0_ + (((b1_ - b0_) * t) >> 8);
      const int f = (w * b) >> 8;
      maxPix(x, y, (cr * f) >> 8, (cg * f) >> 8, (cb * f) >> 8);
    }
  }
}

// a long soft line, stepped along its longer axis: one profile lookup a LED across, the perpendicular distance from the line
static void lseg(int x0, int y0, int x1, int y1, int b0_, int b1_, int cr, int cg, int cb, const uint8_t* p1, int pad) {
  if (b0_ <= 0 && b1_ <= 0) return;
  const int ax = x1 < x0 ? x0 - x1 : x1 - x0, ay = y1 < y0 ? y0 - y1 : y1 - y0;
  if (ax == 0 && ay == 0) return;
  const bool major = ax >= ay;
  int a0 = major ? x0 : y0, c0 = major ? y0 : x0, a1 = major ? x1 : y1, c1 = major ? y1 : x1;
  if (a1 < a0) {
    int t = a0; a0 = a1; a1 = t;
    t = c0; c0 = c1; c1 = t;
    t = b0_; b0_ = b1_; b1_ = t;
  }
  const int da = a1 - a0, dc = c1 - c0;
  const int slope = (int)fd((int64_t)dc * 4096, da);
  const int len = isqrt(da * da + dc * dc);
  const int cs = (da * 256) / len;
  const int invd = 65536 / da;
  const int amax = major ? W - 1 : H - 1, cmax = major ? H - 1 : W - 1;
  int ia = (a0 - 8) >> 4, ib = (a1 + 8) >> 4;
  ia = ia < 0 ? 0 : ia;
  ib = ib > amax ? amax : ib;
  for (int i = ia; i <= ib; i++) {
    const int ac = i * 16 + 8;
    int t = ((ac - a0) * invd) >> 8;
    t = t < 0 ? 0 : t > 256 ? 256 : t;
    const int cl = c0 + ((slope * (ac - a0)) >> 12);
    const int b = b0_ + (((b1_ - b0_) * t) >> 8);
    if (b <= 0) continue;
    int ja = (cl - pad) >> 4, jb = (cl + pad) >> 4;
    ja = ja < 0 ? 0 : ja;
    jb = jb > cmax ? cmax : jb;
    for (int j = ja; j <= jb; j++) {
      const int dd = j * 16 + 8 - cl;
      const int dp = ((dd < 0 ? -dd : dd) * cs) >> 8;
      if (dp >= pad) continue;
      const int w = p1[dp];
      if (!w) continue;
      const int f = (w * b) >> 8;
      if (major) maxPix(i, j, (cr * f) >> 8, (cg * f) >> 8, (cb * f) >> 8);
      else maxPix(j, i, (cr * f) >> 8, (cg * f) >> 8, (cb * f) >> 8);
    }
  }
}

static void bead(int x0, int y0, int b, int cr, int cg, int cb, const uint8_t* prof) {
  if (b <= 0) return;
  const int xa = (x0 - 64) >> 4 < 0 ? 0 : (x0 - 64) >> 4, xb = (x0 + 64) >> 4 > W - 1 ? W - 1 : (x0 + 64) >> 4;
  const int ya = (y0 - 64) >> 4 < 0 ? 0 : (y0 - 64) >> 4, yb = (y0 + 64) >> 4 > H - 1 ? H - 1 : (y0 + 64) >> 4;
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 16 + 8 - y0;
    for (int x = xa; x <= xb; x++) {
      const int dx = x * 16 + 8 - x0;
      const int i = (dx * dx + dy * dy) >> 4;
      if (i > 255) continue;
      const int w = prof[i];
      if (!w) continue;
      const int f = (w * b) >> 8;
      maxPix(x, y, (cr * f) >> 8, (cg * f) >> 8, (cb * f) >> 8);
    }
  }
}

static void viewQ(int32_t* m, uint32_t yaw, int sp, int cp) {
  const int cy = cosq(yaw), sy = sinq(yaw);
  m[0] = -sy; m[1] = cy; m[2] = 0;
  m[3] = -((sp * cy) >> 14); m[4] = -((sp * sy) >> 14); m[5] = cp;
  m[6] = -((cp * cy) >> 14); m[7] = -((cp * sy) >> 14); m[8] = -sp;
}

static void vview(const int32_t* V, int a, int b, int c, int* o) {
  o[0] = (V[0] * a + V[1] * b + V[2] * c) >> 14;
  o[1] = (V[3] * a + V[4] * b + V[5] * c) >> 14;
  o[2] = (V[6] * a + V[7] * b + V[8] * c) >> 14;
}

static int PX = 0, PY = 0, PB = 0;
static void persp(int xs, int ys, int zf) {
  int zi = zf + 512;
  zi = zi < 0 ? 0 : zi > 1023 ? 1023 : zi;
  const int s = PERSP[zi];
  PX = 512 + ((xs * s) >> 12);
  PY = 592 - ((ys * s) >> 12);
  PB = BRI[zi >> 3];
}

static void stubs(int a0, int a1, int a2, int rIn, int rOut, int bright) {
  int v[3];
  vview(VRIG, a0, a1, a2, v);
  for (int sgn = -1; sgn <= 1; sgn += 2) {
    persp(sgn * ((rIn * v[0]) >> 14), sgn * ((rIn * v[1]) >> 14), sgn * ((rIn * v[2]) >> 14));
    const int xa = PX, ya = PY, ba = PB;
    persp(sgn * ((rOut * v[0]) >> 14), sgn * ((rOut * v[1]) >> 14), sgn * ((rOut * v[2]) >> 14));
    if (rOut != rIn) seg(xa, ya, PX, PY, (ba * bright) >> 8, (PB * bright) >> 8, 235, 240, 255, PWIDE);
    bead(PX, PY, (PB * bright) >> 8, 240, 244, 255, PBEAD);
  }
}

static void drawRig() {
  int M[4][9];
  chain(M);
  static const int colsOf[4][2] = {{1, 2}, {2, 1}, {1, 0}, {0, 2}};
  static int vx[41], vy[41], vb[41];
  for (int s = 0; s < 4; s++) {
    const int pr = pres[s];
    if (pr <= 0) continue;
    const int r = rad[s];
    const int* Mi = M[s];
    const int ca = colsOf[s][0], cb = colsOf[s][1];
    int A[3], B[3];
    vview(VRIG, Mi[ca], Mi[3 + ca], Mi[6 + ca], A);
    vview(VRIG, Mi[cb], Mi[3 + cb], Mi[6 + cb], B);
    const int A0 = (r * A[0]) >> 7, A1 = (r * A[1]) >> 7, A2 = (r * A[2]) >> 7;
    const int B0 = (r * B[0]) >> 7, B1 = (r * B[1]) >> 7, B2 = (r * B[2]) >> 7;
    for (int j = 0; j < 40; j++) {
      const int c = COS40[j], sn = SIN40[j];
      persp((A0 * c + B0 * sn) >> 21, (A1 * c + B1 * sn) >> 21, (A2 * c + B2 * sn) >> 21);
      vx[j] = PX;
      vy[j] = PY;
      vb[j] = (PB * (pr >> 8)) >> 8;
    }
    vx[40] = vx[0];
    vy[40] = vy[0];
    vb[40] = vb[0];
    for (int j = 0; j < 40; j++) lseg(vx[j], vy[j], vx[j + 1], vy[j + 1], vb[j], vb[j + 1], RING_COL[s][0], RING_COL[s][1], RING_COL[s][2], P1WIDE, 28);
  }
  const int p0 = pres[0] >> 8, p1 = pres[1] >> 8, p2 = pres[2] >> 8, p3 = pres[3] >> 8;
  stubs(0, 16384, 0, rad[0], rad[0], p0);
  stubs(M[0][2], M[0][5], M[0][8], rad[1], rad[0] > rad[1] ? rad[0] : rad[1], p1);
  stubs(M[1][1], M[1][4], M[1][7], rad[2], rad[1], p2);
  stubs(M[2][0], M[2][3], M[2][6], rad[3], rad[2], (p3 * p2) >> 8);
  // the rotor
  const uint32_t t = noseAng();
  const int c = cosq(t), s = sinq(t);
  const int* M3 = M[3];
  int n[3], e2[3], e1[3];
  n[0] = (M3[0] * c + M3[2] * s) >> 14;
  n[1] = (M3[3] * c + M3[5] * s) >> 14;
  n[2] = (M3[6] * c + M3[8] * s) >> 14;
  e2[0] = (M3[0] * s - M3[2] * c) >> 14;
  e2[1] = (M3[3] * s - M3[5] * c) >> 14;
  e2[2] = (M3[6] * s - M3[8] * c) >> 14;
  e1[0] = M3[1];
  e1[1] = M3[4];
  e1[2] = M3[7];
  int ve1[3], ve2[3], vn[3];
  vview(VRIG, e1[0], e1[1], e1[2], ve1);
  vview(VRIG, e2[0], e2[1], e2[2], ve2);
  vview(VRIG, n[0], n[1], n[2], vn);
  const int rho = rotor;
  const int E10 = (rho * ve1[0]) >> 7, E11 = (rho * ve1[1]) >> 7, E12 = (rho * ve1[2]) >> 7;
  const int E20 = (rho * ve2[0]) >> 7, E21 = (rho * ve2[1]) >> 7, E22 = (rho * ve2[2]) >> 7;
  int rimx[17], rimy[17], rimb[17];
  for (int j = 0; j < 16; j++) {
    const int cj = COS96[j * 6], sj = SIN96[j * 6];
    persp((E10 * cj + E20 * sj) >> 21, (E11 * cj + E21 * sj) >> 21, (E12 * cj + E22 * sj) >> 21);
    rimx[j] = PX;
    rimy[j] = PY;
    rimb[j] = PB;
  }
  rimx[16] = rimx[0];
  rimy[16] = rimy[0];
  rimb[16] = rimb[0];
  for (int j = 0; j < 16; j++) lseg(rimx[j], rimy[j], rimx[j + 1], rimy[j + 1], rimb[j], rimb[j + 1], 250, 226, 190, P1WIDE, 28);
  persp(0, 0, 0);
  const int hx = PX, hy = PY, hb = PB;
  for (int j = 0; j < 4; j++) {
    const uint32_t pj = spin + (uint32_t)j * 1073741824u;
    const int cj = cosq(pj), sj = sinq(pj);
    persp((E10 * cj + E20 * sj) >> 21, (E11 * cj + E21 * sj) >> 21, (E12 * cj + E22 * sj) >> 21);
    seg(hx, hy, PX, PY, hb, PB, 230, 200, 160, PTHIN);
  }
  {
    const int Ls = rad[3] - 24;
    int lx = 0, ly = 0, lb = 0;
    bool have = false;
    for (int a = 0; a < trailLen; a += 3) {
      const int idx = (head - 1 - a) & 127;
      int v[3];
      vview(VRIG, trailBuf[idx * 3], trailBuf[idx * 3 + 1], trailBuf[idx * 3 + 2], v);
      persp((Ls * v[0]) >> 14, (Ls * v[1]) >> 14, (Ls * v[2]) >> 14);
      const int ta = (int)fd((int64_t)a * 255, trailLen);
      const int bb = (PB * (60 + (((((255 - ta) * (255 - ta)) >> 8) * 120) >> 8))) >> 8;
      if (have) lseg(lx, ly, PX, PY, lb, bb, 200 - ((200 * ta) >> 8), 255 - ((65 * ta) >> 8), 40 + ((130 * ta) >> 8), P1THIN, 28);
      lx = PX;
      ly = PY;
      lb = bb;
      have = true;
    }
  }
  const int L = rad[3] - 24;
  persp(-((L * vn[0]) >> 14), -((L * vn[1]) >> 14), -((L * vn[2]) >> 14));
  const int bx = PX, by = PY, bb = PB;
  persp((L * vn[0]) >> 14, (L * vn[1]) >> 14, (L * vn[2]) >> 14);
  seg(bx, by, PX, PY, bb, PB, 240, 220, 190, PTHIN);
  bead(bx, by, bb, 240, 244, 255, PBEAD);
  bead(PX, PY, 255, 255, 190, 90, PHALO);
  bead(PX, PY, 255, 255, 255, 255, PNOSE);
}

static void gp(int a, int b, int c, int* o) {
  int v[3];
  vview(VGLOBE, a, b, c, v);
  const int G16 = 21 * 16;
  o[0] = 32 * 16 + 8 + ((G16 * v[0]) >> 14);
  o[1] = 101 * 16 + 8 - ((G16 * v[1]) >> 14);
  o[2] = (G16 * v[2]) >> 14;
}
static inline int df(int z) { return 102 + (int)fd((int64_t)(336 - z) * 153, 672); }

static void drawGlobe() {
  for (int j = 0; j < 45; j++)
    for (int i = 0; i < 45; i++) {
      const int v = BALL[j * 45 + i];
      if (!v) continue;
      const int x = 32 - 22 + i, y = 101 - 22 + j;
      uint8_t* o = fb + (y * W + x) * 3;
      o[0] = (uint8_t)(5 + ((v * 22) >> 8));
      o[1] = (uint8_t)(10 + ((v * 52) >> 8));
      o[2] = (uint8_t)(22 + ((v * 80) >> 8));
    }
  static int eq[97][3];
  for (int j = 0; j <= 96; j++) gp(COS96[j % 96], SIN96[j % 96], 0, eq[j]);
  for (int j = 0; j < 96; j++) {
    const int* a = eq[j];
    const int* b = eq[j + 1];
    lseg(a[0], a[1], b[0], b[1], (df(a[2]) * 190) >> 8, (df(b[2]) * 190) >> 8, 110, 150, 200, P1THIN, 28);
  }
  const int len = trailLen;
  int last[3];
  bool have = false;
  for (int a = 0; a < len; a += 2) {
    const int idx = (head - 1 - a) & 127;
    int p[3];
    gp(trailBuf[idx * 3], trailBuf[idx * 3 + 1], trailBuf[idx * 3 + 2], p);
    if (have) {
      const int ta = (int)fd((int64_t)(a - 2) * 255, len), tb = (int)fd((int64_t)a * 255, len);
      const int ba = 110 + (((((255 - ta) * (255 - ta)) >> 8) * 145) >> 8);
      const int bb = 110 + (((((255 - tb) * (255 - tb)) >> 8) * 145) >> 8);
      const int cr = 200 - ((200 * ta) >> 8), cg = 255 - ((65 * ta) >> 8), cbb = 40 + ((130 * ta) >> 8);
      lseg(last[0], last[1], p[0], p[1], (ba * df(last[2])) >> 8, (bb * df(p[2])) >> 8, cr, cg, cbb, P1RIB, 45);
    }
    last[0] = p[0];
    last[1] = p[1];
    last[2] = p[2];
    have = true;
  }
  const int hi = (head - 1) & 127;
  int h[3];
  gp(trailBuf[hi * 3], trailBuf[hi * 3 + 1], trailBuf[hi * 3 + 2], h);
  const int hb = df(h[2]);
  bead(h[0], h[1], hb, 200, 255, 60, PHALO);
  bead(h[0], h[1], hb, 255, 255, 235, PBEAD);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!fb) {
    PFCanvas::present();
    return;
  }
  if (!ready) prime();
  for (int i = 0; i < W * H; i++) {
    fb[i * 3] = 4;
    fb[i * 3 + 1] = 6;
    fb[i * 3 + 2] = 14;
  }
  const uint32_t yaw = 334053012u + (uint32_t)(sinq(ph[7]) * 21845 + sinq(ph[8]) * 5800);
  viewQ(VRIG, yaw, 4516, 15749);
  viewQ(VGLOBE, yaw, 7182, 14726);
  drawGlobe();
  drawRig();
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* p = fb + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
    }
  PFCanvas::present();
}
}  // namespace Gimbal
