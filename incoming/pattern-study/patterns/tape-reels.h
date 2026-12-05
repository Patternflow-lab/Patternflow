// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tape Reels
// Author:  patternflow-lab
// Lineage: the open-reel tape deck (NAB metal reels, 1940s on, no single author); the constant tape speed over a pack that swells and shrinks, and the drawing original, pattern round 352
// Twin:    incoming/pattern-study/patterns/tape-reels.js (the JavaScript is the source of truth)
//
// The device's copy of Tape Reels, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers: the tape's position in 1/256 LED, the reels'
// angles in 32 bits, the clocks in microseconds, and a pack's radius is an
// integer square root of a bit loop, so the reels' speeds, the fast winds and
// the splices come out the same on every board. A frame draws each reel from
// a 27 by 27 quadrant of radius and angle that setup() builds once, so a LED in
// a pack costs one table read for its place round the reel, one for the
// wobble, one read of the pack's palette along the radius, three for the
// lights that slide over the metal and the spoke test: adds, shifts and a few
// reads, no divide. The palette is rebuilt in
// floats only when a pack has grown by a sixteenth of a LED or a ring has moved,
// every thirty frames or so at normal speed. The tape is a soft line stepped
// along its long axis into a 64 by 92 mask, and the hardware between the reels,
// a thousand LEDs, is tested in floats against a dozen circles and boxes.
// No libm call runs after setup(), nothing is allocated, and the statics come
// to about 23 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TapeReels {
const char* NAME = "Tape Reels";
const char* const KNOB_LABELS[4] = {"Tape", "Slack", "Spokes", "Shuttle"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int HUB = 128;
constexpr int RIM_IN = 376;
constexpr int RIM_OUT = 416;
constexpr int H2Q8 = 16384;
constexpr int V0 = 36;
constexpr int64_t ANGK = 42722840;
constexpr int32_t NEVER = 2147483647;
constexpr int32_t TAPER = 10240;
constexpr int32_t TFLOOR = 2048;
constexpr int PL0 = 64;
constexpr int PN = 376;
constexpr int MY0 = 16;
constexpr int MY1 = 108;
constexpr int NSPL = 3;
constexpr float LEAD = 11.0f;
constexpr int CY[2] = {29, 99};
constexpr int GLK = 150;

// knobs, opening where the Lab opens them
float tapeK = 0.0f;
float slackK = 2.0f;
float spokesK = 3.0f;
float shuttleK = 0.06f;

int16_t SIN[1024];
uint16_t QR[27 * 27];
uint16_t QA[27 * 27];
uint8_t GLQ[1024];
uint8_t GL1[1024];
int8_t WT[128 * 32];
uint8_t STR[256];
uint8_t SHP[256];
uint16_t RCP[257];
uint8_t PROF[40];
uint8_t PROFD[50];
uint8_t TA[128], TR[128], TG[128], TB[128];
uint8_t RIMC[40 * 3];
uint8_t HUBC[128 * 3];
uint8_t GLW[100];
uint8_t MASK[64 * (MY1 - MY0)];
uint8_t PAL[2][PN * 3];
int palKey[2][8];
int palKeyN[2];
uint8_t HW[32], SK[32];
int hwN = 0;
float PX[24], PY[24], PD[24];
float TONEK[NSPL];

const int DECK[3] = {13, 14, 17};
const float POSTS[9] = {8.0f, 63.0f, 3.0f, 28.5f, 63.5f, 2.4f, 58.5f, 68.8f, 2.7f};

// the state
bool inited = false;
int32_t Lq = 0, u = 0, m = 256, dir = 1;
bool shut = false;
int shDir = 1;
int32_t mag = 1024, shLeft = 0, waitUs = NEVER;
uint32_t aT = 0, aB = 0;
int blurT = 0, blurB = 0, rT = 0, rB = 0;
int k2q = 512, nsp = 3, k4q = 15;
int32_t atot = 0, ip = 0;
int32_t spl[NSPL];
uint32_t c1 = 0, c2 = 0, c3 = 0, g1 = 0, g2 = 0, g3 = 0, l1 = 0, l2 = 0, l3 = 0, capA = 0;
int s1 = 0, s2 = 0, s3 = 0;
int wampQ = 20, sag = 0, ret = 0, glow = 0;

inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
inline float clampf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
inline float absf(float v) { return v < 0.0f ? -v : v; }
inline int roundi(float v) { return PFMath::ifloor(v + 0.5f); }

inline uint32_t isqrt(uint32_t n) {
  uint32_t r = 0, bit = 1u << 30;
  while (bit > n) bit >>= 2;
  while (bit) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}
inline float fsq(float x) { return x <= 0.0f ? 0.0f : (float)isqrt((uint32_t)(x * 256.0f)) * 0.0625f; }

// piecewise-linear colour ramps: x, r, g, b
inline void rampAt(const int (*ramp)[4], int n, int i, float* c) {
  int k = 0;
  while (k < n - 2 && i >= ramp[k + 1][0]) k++;
  const float t = (float)(i - ramp[k][0]) / (float)(ramp[k + 1][0] - ramp[k][0]);
  for (int j = 0; j < 3; j++) c[j] = (float)ramp[k][1 + j] + (float)(ramp[k + 1][1 + j] - ramp[k][1 + j]) * t;
}

void setup() {
  for (int i = 0; i < 1024; i++) SIN[i] = (int16_t)roundi(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f);
  for (int qy = 0; qy < 27; qy++)
    for (int qx = 0; qx < 27; qx++) {
      const float dx = (float)qx + 0.5f, dy = (float)qy + 0.5f;
      QR[qy * 27 + qx] = (uint16_t)roundi(sqrtf(dx * dx + dy * dy) * 16.0f);
      QA[qy * 27 + qx] = (uint16_t)roundi(atan2f(dy, dx) * 1024.0f / TWO_PI);
    }
  for (int i = 0; i < 1024; i++) {
    const float c = cosf((float)(i - 640) * (4.0f * PI / 1024.0f)) * 0.5f + 0.5f;
    GLQ[i] = (uint8_t)roundi(80.0f + 80.0f * c * c);
    const float d = cosf((float)(i - 640) * (2.0f * PI / 1024.0f)) * 0.5f + 0.5f;
    GL1[i] = (uint8_t)roundi(20.0f + 60.0f * d);
  }
  for (int a = 0; a < 128; a++)
    for (int r = 0; r < 32; r++) {
      const float t = (float)a * TWO_PI / 128.0f;
      const float v = sinf(t + 0.11f * (float)r) + 0.55f * sinf(2.0f * t + 1.3f + 0.17f * (float)r) + 0.35f * sinf(3.0f * t + 2.1f - 0.13f * (float)r);
      WT[a * 32 + r] = (int8_t)roundi(v / 1.9f * 127.0f);
    }
  for (int i = 0; i < 256; i++) {
    const int v = (i > 128 ? i - 128 : 128 - i) * 2;
    const int s = (v * v * (765 - 2 * v)) / 65025;
    STR[i] = (uint8_t)(s > 255 ? 255 : s);
    SHP[i] = (uint8_t)(146 - ((i * i) >> 10));
  }
  for (int i = 1; i < 257; i++) {
    const int v = 65536 / i;
    RCP[i] = (uint16_t)(v > 65535 ? 65535 : v);
  }
  RCP[0] = 0;
  for (int i = 0; i < 40; i++) {
    const float t = clampf(((float)i / 16.0f - 1.1f) / 1.2f, 0.0f, 1.0f);
    PROF[i] = (uint8_t)roundi(31.0f * (1.0f - t * t * (3.0f - 2.0f * t)));
  }
  for (int i = 0; i < 50; i++) {
    const int k = roundi(sqrtf((float)i / 8.0f) * 16.0f);
    PROFD[i] = PROF[k > 39 ? 39 : k];
  }
  // what a mask byte stands for: tone in bits 5 and 6, alpha in the low five
  static const int TONE[4][3] = {{126, 84, 62}, {238, 234, 222}, {186, 192, 204}, {126, 84, 62}};
  for (int mm = 0; mm < 128; mm++) {
    const int a5 = mm & 31, tone = (mm >> 5) & 3;
    const int a8 = (a5 << 3) | (a5 >> 2);
    const int sh = 150 + ((a8 * a8) >> 9);
    TA[mm] = (uint8_t)a8;
    const int v0 = (TONE[tone][0] * sh) >> 8, v1 = (TONE[tone][1] * sh) >> 8, v2 = (TONE[tone][2] * sh) >> 8;
    TR[mm] = (uint8_t)(v0 > 255 ? 255 : v0);
    TG[mm] = (uint8_t)(v1 > 255 ? 255 : v1);
    TB[mm] = (uint8_t)(v2 > 255 ? 255 : v2);
  }
  // the rim of a reel, 40 steps of 1/16 LED from the inner edge, the outer edge blended into the deck
  {
    static const int ramp[8][4] = {{0, 52, 54, 62}, {4, 96, 100, 110}, {10, 214, 218, 228}, {18, 244, 246, 252}, {27, 168, 172, 182}, {34, 120, 124, 134}, {38, 70, 72, 82}, {40, 40, 42, 48}};
    for (int i = 0; i < 40; i++) {
      float c[3];
      rampAt(ramp, 8, i, c);
      const float edge = clampf((float)(40 - i) / 5.0f, 0.0f, 1.0f);
      for (int j = 0; j < 3; j++) RIMC[i * 3 + j] = (uint8_t)roundi((float)DECK[j] + (c[j] - (float)DECK[j]) * edge);
    }
  }
  // the hub cap, by Q4 radius
  {
    static const int ramp[10][4] = {{0, 10, 10, 13}, {36, 14, 14, 18}, {44, 40, 42, 50}, {50, 236, 238, 246}, {58, 196, 200, 210}, {100, 168, 172, 184}, {110, 120, 124, 136}, {116, 62, 64, 74}, {121, 206, 210, 220}, {127, 176, 180, 190}};
    for (int i = 0; i < 128; i++) {
      float c[3];
      rampAt(ramp, 10, i, c);
      for (int j = 0; j < 3; j++) HUBC[i * 3 + j] = (uint8_t)roundi(c[j]);
    }
  }
  for (int i = 0; i < 100; i++) {
    const float d = sqrtf((float)i);
    const float t = clampf(1.0f - d / 9.5f, 0.0f, 1.0f);
    GLW[i] = (uint8_t)roundi(255.0f * t * t * (3.0f - 2.0f * t));
  }
  palKeyN[0] = palKeyN[1] = 0;
  hwN = 0;
  inited = false;
}

// ---------------------------------------------------------------- the model
// the mean gap between fast winds in microseconds, 4 s at Shuttle 1 to 144 s at 0
inline int32_t gapUs(int k) {
  const int q = 256 - k;
  return 4000000 + (int32_t)(((int64_t)q * q * 140000000) / 65536);
}

// Every random value is one 32-bit draw, drawn where the JavaScript draws Math.random().
void schedule() {
  if (k4q == 0) {
    waitUs = NEVER;
    return;
  }
  const int r = (int)(esp_random() >> 16);
  const int f = 64 + ((r * 384) >> 16);
  waitUs = (int32_t)(((int64_t)gapUs(k4q) * f) / 256);
}

void startShuttle() {
  shut = true;
  shDir = (esp_random() >> 31) ? 1 : -1;
  const int r1 = (int)(esp_random() >> 16);
  const int r2 = (int)(esp_random() >> 16);
  mag = 1024 + 6 * k4q + ((r1 * 512) >> 16);
  const int32_t base = 1800000 + k4q * 27344;
  shLeft = (int32_t)(((int64_t)base * (614 + ((r2 * 819) >> 16))) / 1024);
}

void hitEnd(int d) {
  dir = d;
  m = 0;
  if (shut) {
    shut = false;
    schedule();
  }
}

void packs() {
  const int32_t phi = (int32_t)(((int64_t)u * 65536) / Lq);
  const int32_t ab = (int32_t)(((int64_t)atot * phi) / 65536);
  rB = (int)isqrt((uint32_t)(H2Q8 + ab));
  rT = (int)isqrt((uint32_t)(H2Q8 + (atot - ab)));
}

void step(int32_t us) {
  if (!shut) {
    if (waitUs < NEVER) {
      waitUs -= us;
      if (waitUs <= 0) startShuttle();
    }
  } else {
    shLeft -= us;
    if (shLeft <= 0) {
      shut = false;
      schedule();
    }
  }
  const int32_t tgt = shut ? shDir * mag : dir * 256;
  const int32_t atgt = tgt < 0 ? -tgt : tgt, am = m < 0 ? -m : m;
  const int32_t tau = atgt > am ? 700000 : 1000000;
  int32_t d = (int32_t)(((int64_t)(tgt - m) * us) / tau);
  if (d == 0 && tgt != m) d = tgt > m ? 1 : -1;
  m += d;

  int32_t du = (int32_t)(((int64_t)m * V0 * us) / 1000000);
  const int32_t room = du > 0 ? Lq - u : u;
  if (du != 0 && room < TAPER) du = (int32_t)(((int64_t)du * (room > TFLOOR ? room : TFLOOR)) / TAPER);
  u += du;
  if (u >= Lq) {
    u = Lq;
    hitEnd(-1);
  } else if (u <= 0) {
    u = 0;
    hitEnd(1);
  }
  packs();
  blurT = 0;
  blurB = 0;
  if (du != 0) {
    const int s = du > 0 ? 1 : -1;
    const int64_t a = du > 0 ? du : -du;
    const int64_t dB = (a * ANGK) / rB;
    const int64_t dT = (a * ANGK) / rT;
    aB = (uint32_t)((int64_t)aB + s * dB);
    aT = (uint32_t)((int64_t)aT - s * dT);
    blurB = (int)((uint32_t)dB >> 22);
    blurT = (int)((uint32_t)dT >> 22);
  }
  const uint32_t uu = (uint32_t)us;
  c1 += uu * 1331u;
  c2 += uu * 2276u;
  c3 += uu * 3565u;
  g1 += uu * 13314u;
  g2 += uu * 5584u;
  g3 += uu * 1589u;
  l1 += uu * 40u;
  l2 -= uu * 64u;
  l3 += uu * 30u;
  if (dir > 0) capA += uu * 9449u;
  else capA -= uu * 9449u;
}

void applyKnobs() {
  const int k1q = roundi(clampf(tapeK, -1.0f, 1.0f) * 256.0f);
  atot = 32256 + (k1q + 256) * 143;
  ip = 65536 / (70 + ((k1q + 264) >> 4));
  k2q = roundi(clampf(slackK, 0.0f, 4.0f) * 256.0f);
  nsp = clampi(roundi(spokesK), 3, 8);
  k4q = roundi(clampf(shuttleK, 0.0f, 1.0f) * 256.0f);
  if (k4q == 0) {
    waitUs = NEVER;
  } else {
    const int32_t cap = (int32_t)(((int64_t)gapUs(k4q) * 448) / 256);
    if (waitUs > cap) waitUs = cap;
  }
}

void initState() {
  // the tape: 140 to 300 s at normal speed, a start 20 to 80 percent along, three splices spread along it
  const int T = 140 + (((int)(esp_random() >> 16) * 160) >> 16);
  Lq = T * V0 * 256;
  const int r0 = (int)(esp_random() >> 16);
  u = (int32_t)(((int64_t)Lq * (13107 + (int)(((int64_t)r0 * 39321) / 65536))) / 65536);
  for (int i = 0; i < NSPL; i++) {
    const int64_t r16 = (int64_t)(esp_random() >> 16);
    spl[i] = 4600 + (int32_t)((((int64_t)i * 65536 + r16) * 56400) / ((int64_t)NSPL * 65536));
  }
  dir = (esp_random() >> 31) ? 1 : -1;
  m = dir * 256;
  c1 = esp_random();
  c2 = esp_random();
  c3 = esp_random();
  g1 = esp_random();
  g2 = esp_random();
  g3 = esp_random();
  aT = esp_random();
  aB = esp_random();
  l1 = esp_random();
  l2 = esp_random();
  l3 = esp_random();
  applyKnobs();
  schedule();
  packs();
  for (int i = 0; i < 40; i++) step(500000);  // twenty seconds already gone, shuttles of this Shuttle included
  inited = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tapeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &slackK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &spokesK, 3.0f, 8.0f, 5.0f / 48.0f);
  PFParams::apply(input, 3, &shuttleK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!inited) initState();
  else applyKnobs();
  const int32_t us = (int32_t)roundi(dt * 1000000.0f);
  if (us > 0) step(us);
  // what the picture reads: slack pulled half taut in a fast wind, the pinch roller's retreat, the head's signal
  const int am = m < 0 ? -m : m;
  const int tn = (am > 300 ? am - 300 : 0) >> 2;
  const int tens = tn > 256 ? 256 : tn;
  const int sl = (k2q * (512 - tens)) / 512;
  sag = sl;
  wampQ = 6 + ((sl * 14) >> 8);
  const int dm = (am > 256 ? am - 256 : 256 - am) - 48;
  ret = dm < 0 ? 0 : dm > 256 ? 256 : dm;
  const int g = ((SIN[g1 >> 22] + 16384) >> 6) * 3 + ((SIN[g2 >> 22] + 16384) >> 6) * 2 + ((SIN[g3 >> 22] + 16384) >> 6);
  const int sig = 50 + ((g * 267) >> 12);
  glow = (clampi(sig, 0, 255) * (256 - ret)) >> 8;
  s1 = SIN[c1 >> 22];
  s2 = SIN[c2 >> 22];
  s3 = SIN[c3 >> 22];
}

// ---------------------------------------------------------------- the picture
inline int toneAt(float e) {
  for (int k = 0; k < NSPL; k++) {
    const float d = e - TONEK[k];
    if (d > -1.3f && d < 1.3f) return 2;
    if (d <= 0.0f && d > -LEAD) return 1;
  }
  return 0;
}

inline void put(int px, int py, int a, int tone, int front) {
  if (px < 0 || px > 63 || py < MY0 || py >= MY1) return;
  const int i = (py - MY0) * 64 + px;
  if ((MASK[i] & 31) < a) MASK[i] = (uint8_t)((front << 7) | (tone << 5) | a);
}

void dot(float cx, float cy, int tone, int front) {
  const int y1 = PFMath::ifloor(cy + 2.5f), x1 = PFMath::ifloor(cx + 2.5f);
  for (int py = PFMath::ifloor(cy - 2.5f); py <= y1; py++)
    for (int px = PFMath::ifloor(cx - 2.5f); px <= x1; px++) {
      const float dx = (float)px + 0.5f - cx, dy = (float)py + 0.5f - cy;
      const int k = PFMath::ifloor((dx * dx + dy * dy) * 8.0f);
      if (k < 50) put(px, py, PROFD[k], tone, front);
    }
}

void seg(float x0, float y0, float x1, float y1, float e0, float e1, int front) {
  const float dx = x1 - x0, dy = y1 - y0;
  const float len = fsq(dx * dx + dy * dy);
  if (len < 0.05f) return;
  if (absf(dx) >= absf(dy)) {
    const float cs = absf(dx) / len, sl = dy / dx, de = (e1 - e0) / dx;
    const float xa = x0 < x1 ? x0 : x1, xb = x0 < x1 ? x1 : x0;
    const int pe = PFMath::ifloor(xb);
    for (int px = PFMath::ifloor(xa); px <= pe; px++) {
      const float xc = (float)px + 0.5f;
      if (xc < xa || xc > xb) continue;
      const float yl = y0 + (xc - x0) * sl;
      const int tone = toneAt(e0 + (xc - x0) * de);
      const int ye = PFMath::ifloor(yl + 2.4f);
      for (int py = PFMath::ifloor(yl - 2.4f); py <= ye; py++) {
        const int k = PFMath::ifloor(absf((float)py + 0.5f - yl) * cs * 16.0f);
        if (k < 40) put(px, py, PROF[k], tone, front);
      }
    }
  } else {
    const float cs = absf(dy) / len, sl = dx / dy, de = (e1 - e0) / dy;
    const float ya = y0 < y1 ? y0 : y1, yb = y0 < y1 ? y1 : y0;
    const int pe = PFMath::ifloor(yb);
    for (int py = PFMath::ifloor(ya); py <= pe; py++) {
      const float yc = (float)py + 0.5f;
      if (yc < ya || yc > yb) continue;
      const float xl = x0 + (yc - y0) * sl;
      const int tone = toneAt(e0 + (yc - y0) * de);
      const int xe = PFMath::ifloor(xl + 2.4f);
      for (int px = PFMath::ifloor(xl - 2.4f); px <= xe; px++) {
        const int k = PFMath::ifloor(absf((float)px + 0.5f - xl) * cs * 16.0f);
        if (k < 40) put(px, py, PROF[k], tone, front);
      }
    }
  }
}

// the tangent from a point to a reel's pack
void tangent(float cx, float cy, float r, float px, float py, float* ox, float* oy) {
  const float dx = px - cx, dy = py - cy, d2 = dx * dx + dy * dy;
  const float t = fsq(d2 - r * r);
  const float k = r / d2;
  *ox = cx + k * (r * dx - t * dy);
  *oy = cy + k * (r * dy + t * dx);
}

// The tape's path as a polyline: the top reel's tangent, under the left guide, the sagging span, along the heads, over the right post and down to the lower reel
void buildTape() {
  memset(MASK, 0, sizeof(MASK));
  const float fT = (float)rT / 16.0f, fB = (float)rB / 16.0f;
  float t1x, t1y, t2x, t2y;
  tangent(32.0f, 29.0f, fT, 6.0f, 66.0f, &t1x, &t1y);
  tangent(32.0f, 99.0f, fB, 61.4f, 66.0f, &t2x, &t2y);
  int n = 0;
  const float bow = ((float)sag * 2.0f) / 256.0f;
  PX[n] = t1x; PY[n++] = t1y;
  PX[n] = (t1x + 6.0f) / 2.0f - bow * 1.0f * (1.0f + (float)s2 / 16384.0f * 0.3f); PY[n++] = (t1y + 66.0f) / 2.0f + bow * 0.3f;
  PX[n] = 6.0f; PY[n++] = 66.0f;
  const float depth = ((float)sag * 8.0f) / 256.0f;
  const float xp = 0.5f + (0.16f * (float)s1) / 16384.0f + (0.08f * (float)s2) / 16384.0f;
  const float dd = depth * (1.0f + (0.1f * (float)s3) / 16384.0f);
  const int NS = 12;
  for (int i = 1; i < NS; i++) {
    const float xi = (float)i / (float)NS;
    const float q = xi < xp ? 1.0f - xi / xp : 1.0f - (1.0f - xi) / (1.0f - xp);
    PX[n] = 6.0f + (28.5f - 6.0f) * xi;
    PY[n++] = 66.0f + dd * (1.0f - q * q);
  }
  PX[n] = 28.5f; PY[n++] = 66.0f;
  PX[n] = 61.4f; PY[n++] = 66.0f;
  PX[n] = (61.4f + t2x) / 2.0f + bow * 1.0f * (1.0f + (float)s1 / 16384.0f * 0.3f); PY[n++] = (66.0f + t2y) / 2.0f + bow * 0.3f;
  PX[n] = t2x; PY[n++] = t2y;
  PD[0] = 0.0f;
  for (int i = 1; i < n; i++) {
    const float ex = PX[i] - PX[i - 1], ey = PY[i] - PY[i - 1];
    PD[i] = PD[i - 1] + fsq(ex * ex + ey * ey);
  }
  const float P = PD[n - 1];
  for (int k = 0; k < NSPL; k++) TONEK[k] = (float)((int64_t)spl[k] * Lq - (int64_t)u * 65536) / 16777216.0f;
  for (int i = 1; i < n; i++) {
    const int front = (i >= 3 && i < n - 2) ? 1 : 0;
    seg(PX[i - 1], PY[i - 1], PX[i], PY[i], P - PD[i - 1], P - PD[i], front);
  }
  for (int i = 0; i < n; i++) dot(PX[i], PY[i], toneAt(P - PD[i]), (i >= 2 && i < n - 2) ? 1 : 0);
}

// the pack's colours along the radius for one reel, rebuilt only when the pack, the stripes or a ring has moved
int ringsOf(int reel, int* out) {
  const int32_t phi = (int32_t)(((int64_t)u * 65536) / Lq);
  int n = 0;
  for (int k = 0; k < NSPL; k++) {
    const int32_t s = spl[k];
    const bool onB = s < phi;
    if (onB != (reel == 1)) continue;
    const int32_t share = onB ? s : 65536 - s;
    out[n++] = (int)isqrt((uint32_t)(H2Q8 + (int32_t)(((int64_t)atot * share) / 65536)));
  }
  return n;
}

void buildPal(int reel) {
  int rings[NSPL];
  const int nr = ringsOf(reel, rings);
  const int pack = reel == 0 ? rT : rB;
  int key[8];
  key[0] = pack;
  key[1] = (int)ip;
  for (int k = 0; k < nr; k++) key[2 + k] = rings[k];
  const int kn = 2 + nr;
  bool same = palKeyN[reel] == kn;
  for (int k = 0; same && k < kn; k++) same = palKey[reel][k] == key[k];
  if (same) return;
  palKeyN[reel] = kn;
  for (int k = 0; k < kn; k++) palKey[reel][k] = key[k];
  uint8_t* pal = PAL[reel];
  for (int j = 0; j < PN; j++) {
    const int idx = PL0 + j;
    const int depth = pack - idx;
    // inside the flange: a dark plate, lighter toward the rim
    const float tt = clampf((float)(idx - HUB) / (float)(RIM_IN - HUB), 0.0f, 1.0f);
    float r = 22.0f + 20.0f * tt, g = 23.0f + 21.0f * tt, b = 27.0f + 24.0f * tt;
    if (depth > -8) {
      const float w = (float)clampi(depth + 8, 0, 16) / 16.0f;
      const int ph = ((idx * (int)ip) >> 8) & 255;
      const float s = (float)STR[ph] / 255.0f;
      float pr = 84.0f + 46.0f * s, pg = 52.0f + 30.0f * s, pb = 36.0f + 20.0f * s;
      const float sh = 0.62f + 0.38f * clampf((float)(idx - HUB) / 160.0f, 0.0f, 1.0f);
      pr *= sh; pg *= sh; pb *= sh;
      if (depth < 24) {
        const float gl = clampf((float)(24 - depth) / 24.0f, 0.0f, 1.0f) * 0.4f;  // the edge of the pack catches the light
        pr += (190.0f - pr) * gl; pg += (140.0f - pg) * gl; pb += (100.0f - pb) * gl;
      }
      for (int k = 0; k < nr; k++) {
        const int dr = idx > rings[k] ? idx - rings[k] : rings[k] - idx;
        if (dr < 18) {
          const float q = (float)(18 - dr) / 18.0f;
          const float wq = q * q * (3.0f - 2.0f * q) * 0.75f;
          pr += (236.0f - pr) * wq; pg += (232.0f - pg) * wq; pb += (218.0f - pb) * wq;
        }
      }
      r += (pr - r) * w; g += (pg - g) * w; b += (pb - b) * w;
    }
    pal[j * 3] = (uint8_t)roundi(r);
    pal[j * 3 + 1] = (uint8_t)roundi(g);
    pal[j * 3 + 2] = (uint8_t)roundi(b);
  }
}

// the spokes' half-width in phase units and the softness of their edges, by LED radius, for n spokes
void buildSpokes() {
  if (hwN == nsp) return;
  hwN = nsp;
  const int n = nsp;
  for (int b = 0; b < 32; b++) {
    const int r = b > 4 ? b : 4;
    const float t = clampf((float)(r - 8) / 16.0f, 0.0f, 1.0f);
    // broad wedges for few spokes, slim for many; they fuse into the hub
    const int hwIn = (72 * (20 + 3 * n) + 50) / 100, hwOut = (72 * (38 - n) + 50) / 100;
    HW[b] = (uint8_t)clampi(roundi((float)hwIn + (float)(hwOut - hwIn) * t), 0, 127);
    SK[b] = (uint8_t)clampi((52 * r + 5 * n) / (10 * n), 2, 90);
  }
}

inline void mix(int& r, int& g, int& b, int mk) {
  const int al = TA[mk & 127];
  r += ((TR[mk & 127] - r) * al) >> 8;
  g += ((TG[mk & 127] - g) * al) >> 8;
  b += ((TB[mk & 127] - b) * al) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited) initState();
  buildSpokes();
  buildPal(0);
  buildPal(1);
  buildTape();
  const int N = nsp;
  const int wamp = wampQ;
  const int aiT = (int)(aT >> 22), aiB = (int)(aB >> 22);
  const int o1 = (int)(l1 >> 22), o2 = (int)(l2 >> 22), o3 = (int)(l3 >> 22);  // where the three lights stand
  const int bhT = clampi(((blurT * N) >> 3) - 5, 0, 127), bhB = clampi(((blurB * N) >> 3) - 5, 0, 127);

  // the hardware between the reels, in floats: it is a thousand LEDs
  const float retract = ((float)ret * 4.0f) / 256.0f;
  const float capDx = ((float)SIN[((capA >> 22) + 256) & 1023] / 16384.0f) * 2.0f;
  const float capDy = ((float)SIN[(capA >> 22) & 1023] / 16384.0f) * 2.0f;

  for (int y = 0; y < H; y++) {
    const bool inMask = y >= MY0 && y < MY1;
    const uint8_t* mrow = MASK + (y - MY0) * 64;
    const int reel = (y >= 2 && y < 56) ? 0 : (y >= 72 && y < 126) ? 1 : -1;
    if (reel < 0 && y >= 56 && y < 72) {
      // the band between the reels
      for (int x = 0; x < W; x++) {
        int r = DECK[0], g = DECK[1], b = DECK[2];
        const float xc = (float)x + 0.5f, yc = (float)y + 0.5f;
        // the pinch roller and the capstan
        {
          const float dx = xc - 52.0f, dy = yc - (61.4f - retract), d2 = dx * dx + dy * dy;
          if (d2 < 14.5f) {
            const int cov = (int)clampf(128.0f + (10.9f - d2) * 38.0f, 0.0f, 255.0f);
            const int edge = d2 > 6.5f ? 90 : 42;
            r += ((edge - r) * cov) >> 8; g += ((edge - g) * cov) >> 8; b += ((edge + 6 - b) * cov) >> 8;
          }
        }
        {
          const float dx = xc - 52.0f, dy = yc - 70.7f, d2 = dx * dx + dy * dy;
          if (d2 < 16.0f) {
            const int cov = (int)clampf(128.0f + (11.6f - d2) * 36.0f, 0.0f, 255.0f);
            const int sh = (int)clampf(170.0f - (dx + dy) * 14.0f, 70.0f, 235.0f);
            int cr = sh, cg = sh + 3, cb = sh + 12;
            const float ex = xc - (52.0f + capDx), ey = yc - (70.7f + capDy);
            if (ex * ex + ey * ey < 1.2f) { cr = 40; cg = 40; cb = 46; }
            r += ((cr - r) * cov) >> 8; g += ((cg - g) * cov) >> 8; b += ((cb - b) * cov) >> 8;
          }
        }
        // guide posts
        for (int p = 0; p < 3; p++) {
          const float dx = xc - POSTS[p * 3], dy = yc - POSTS[p * 3 + 1], rr = POSTS[p * 3 + 2], d2 = dx * dx + dy * dy;
          if (d2 < (rr + 1.0f) * (rr + 1.0f)) {
            const int cov = (int)clampf(128.0f + (rr * rr - d2) * (128.0f / rr), 0.0f, 255.0f);
            const int sh = (int)clampf(150.0f - (dx + dy) * (40.0f / rr), 60.0f, 220.0f);
            int c0 = sh, c1v = sh + 3, c2v = sh + 10;
            if (d2 < 0.8f) { c0 = (c0 * 2) / 5; c1v = (c1v * 2) / 5; c2v = (c2v * 2) / 5; }
            r += ((c0 - r) * cov) >> 8; g += ((c1v - g) * cov) >> 8; b += ((c2v - b) * cov) >> 8;
          }
        }
        // the head block
        if (xc > 34.0f && xc < 46.0f && yc > 56.0f && yc < 64.0f) {
          const float t = (yc - 56.0f) / 8.0f;
          int cr = roundi(64.0f - 24.0f * t), cg = roundi(66.0f - 24.0f * t), cb = roundi(73.0f - 26.0f * t);
          if (xc < 35.2f || xc > 44.8f) { cr += 26; cg += 26; cb += 28; }
          for (int p = 0; p < 3; p++) {
            const float x0 = 35.4f + 3.9f * (float)p;
            if (xc > x0 && xc < x0 + 2.6f && yc > 59.5f) {
              cr = 116; cg = 118; cb = 126;
              if (yc > 62.4f) { cr = 255; cg = 168; cb = 26; }
            }
          }
          r = cr; g = cg; b = cb;
        }
        // the amber glow of the head reading the tape
        {
          const float dx = xc - 40.0f, dy = yc - 64.2f, d2 = dx * dx + dy * dy;
          if (d2 < 100.0f) {
            const int gl = (GLW[(int)d2] * glow) >> 8;
            const bool on = yc > 62.4f && yc < 64.0f && xc > 35.4f && xc < 44.5f;
            r = r + ((255 * gl) >> 9); if (r > 255) r = 255;
            g = g + ((150 * gl) >> 9); if (g > 255) g = 255;
            b = b + ((22 * gl) >> 9); if (b > 255) b = 255;
            if (on) { r = 255; g = 100 + ((glow * 68) >> 8); b = 14 + ((glow * 16) >> 8); }
          }
        }
        if (inMask) {
          const int mk = mrow[x];
          if (mk & 31) mix(r, g, b, mk);
        }
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
      }
      continue;
    }
    if (reel < 0) {
      for (int x = 0; x < W; x++) {
        int r = DECK[0], g = DECK[1], b = DECK[2];
        if (inMask) {
          const int mk = mrow[x];
          if (mk & 31) mix(r, g, b, mk);
        }
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
      continue;
    }
    // a reel's rows
    const int cy = CY[reel];
    const bool dyPos = y >= cy;
    const int qy = dyPos ? y - cy : cy - 1 - y;
    const int qrow = qy * 27;
    const int ai = reel == 0 ? aiT : aiB;
    const int bh = reel == 0 ? bhT : bhB;
    const uint8_t* pal = PAL[reel];
    for (int x = 0; x < W; x++) {
      int r = DECK[0], g = DECK[1], b = DECK[2];
      const int mk = inMask ? mrow[x] : 0;
      if (x < 5 || x > 58) {
        if (mk & 31) mix(r, g, b, mk);
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
        continue;
      }
      const bool left = x < 32;
      const int k = qrow + (left ? 31 - x : x - 32);
      const int rho = QR[k];
      const int a0 = QA[k];
      const int a = (left ? (dyPos ? 512 - a0 : 512 + a0) : (dyPos ? a0 : 1024 - a0)) & 1023;
      if (rho >= RIM_OUT) {
        if (mk & 31) mix(r, g, b, mk);
      } else if (rho >= RIM_IN) {
        const int i3 = (rho - RIM_IN) * 3, gl = GLQ[(a + o1) & 1023] + GLQ[(a + o2) & 1023] + GL1[(a + o3) & 1023] - GLK;
        r = (RIMC[i3] * gl) >> 7; g = (RIMC[i3 + 1] * gl) >> 7; b = (RIMC[i3 + 2] * gl) >> 7;
        if (mk & 0x80) mix(r, g, b, mk);
      } else if (rho < HUB) {
        const int i3 = rho * 3, gl = GLQ[(a + o1) & 1023] + GLQ[(a + o2) & 1023] + GL1[(a + o3) & 1023] - GLK;
        r = (HUBC[i3] * gl) >> 7; g = (HUBC[i3 + 1] * gl) >> 7; b = (HUBC[i3 + 2] * gl) >> 7;
        if (rho > 60 && rho < 104) {
          // three screws on the hub, turning with it
          const int ph = ((((a - ai) & 1023) * 3) & 1023) >> 2;
          const int d = ph < 128 ? ph : 256 - ph;
          const int q = ((d * 11) >> 4) + (rho > 84 ? rho - 84 : 84 - rho);
          if (q < 14) {
            const int s = (14 - q) * 18;
            r -= (r * s) >> 8; g -= (g * s) >> 8; b -= (b * s) >> 8;
          }
        }
        if (mk & 0x80) mix(r, g, b, mk);
      } else {
        const int ar = (a - ai) & 1023;
        int idx = rho + ((WT[((ar >> 3) << 5) + (rho >> 4)] * wamp) >> 7);
        idx = idx < PL0 ? PL0 : idx > PL0 + PN - 1 ? PL0 + PN - 1 : idx;
        const int j3 = (idx - PL0) * 3, gl = GLQ[(a + o1) & 1023] + GLQ[(a + o2) & 1023] + GL1[(a + o3) & 1023] - GLK;
        r = (pal[j3] * gl) >> 7; g = (pal[j3 + 1] * gl) >> 7; b = (pal[j3 + 2] * gl) >> 7;
        if ((mk & 31) && !(mk & 0x80)) mix(r, g, b, mk);
        // the spokes
        const int ph = ((ar * N) & 1023) >> 2;
        const int d = ph < 128 ? ph : 256 - ph;
        const int bin = rho >> 4;
        const int hw = HW[bin];
        const int he = hw + bh;
        const int t = (he - d) * SK[bin];
        if (t > -128) {
          int cov = t > 127 ? 255 : t + 128;
          const int hec = he > 128 ? 128 : he;
          if (bh) cov = (cov * ((hw * RCP[hec]) >> 8)) >> 8;
          const int uq = (d * RCP[hec]) >> 8;
          const int kk = (SHP[uq > 255 ? 255 : uq] * gl) >> 7;
          const int sr = (214 * kk) >> 7, sg = (218 * kk) >> 7, sb = (228 * kk) >> 7;
          r += ((sr - r) * cov) >> 8; g += ((sg - g) * cov) >> 8; b += ((sb - b) * cov) >> 8;
        }
        if (mk & 0x80) mix(r, g, b, mk);
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace TapeReels
