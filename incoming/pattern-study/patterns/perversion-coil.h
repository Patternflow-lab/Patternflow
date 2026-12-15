// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Perversion Coil
// Author:  patternflow-lab
// Lineage: perversions of a coiled tendril, where a helix changes hand along a rope (Charles Darwin, 1865, year from memory; Alain Goriely and Michael Tabor, 1998, year from memory); the sliding and the pairing of reversals, the drawing and the code original, pattern round 334
// Twin:    incoming/pattern-study/patterns/perversion-coil.js (the JavaScript is the source of truth)
//
// The device's copy of Perversion Coil, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The reversals are integers (positions in 1/65536 of a row, clocks in
// microseconds, one 32-bit esp_random() a draw), at most four of them, stepped
// every frame in a few dozen operations. A frame then works out the slope of
// the coil for 150 rows (a product of at most four clamps each), the turn and
// the length of the cord by running sums, and walks 120 to 480 points spread
// evenly along the cord: a point is a sphere of the tube's radius stamped into
// an 8-bit depth buffer, one chord of it a row (about 30 LEDs, each a handful
// of integer operations and, where it lands in front, about 25 more for the
// shade). Every LED is then written once: a lit one by a read of the 256-entry
// palette, the others from the ground rows and a glow table. setup()
// builds a 1024-step sine, a 256-entry cord-step table and its inverse, the
// sphere table, the palette, the ground rows and the glow. After setup() no
// libm call runs but a single powf a frame for the pitch, nothing is
// allocated, and the statics are 9 KB beside the 16 KB of buffers from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PerversionCoil {
const char* NAME = "Perversion Coil";
const char* const KNOB_LABELS[4] = {"Handed", "Pitch", "Strands", "Slack"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = FRAME_W * FRAME_H;
constexpr float K_TAU = 6.28318530718f;
constexpr int Y0 = -10;
constexpr int NR = 150;
constexpr int NMAX = 4;
constexpr float RAMP_ROWS = 9.0f;
constexpr int32_t GAPDIE = 3 * 65536;
constexpr int SAMPLES = 480;
constexpr int BIAS = 1434;
constexpr int SPREAD = 2300;
constexpr int STRIPE_HALF = 80;
constexpr float SLANT = 1.2f;

// knobs, opening where the Lab opens them
float handed = 0.0f;
float pitch = 2.0f;
float strands = 1.0f;
float slack = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
float ARC[256];        // length of a step of the cord by the slope in 1/32
float GINV[256];       // and its inverse
uint16_t NZ[257];      // height of a sphere over the plane, by the share of the radius squared, 1/256
uint8_t PAL[256 * 3];  // hand (1 bit), stripe (1 bit), diffuse (16), rim (4)
uint8_t BG[FRAME_H * 3];
uint8_t GLOW[64];
uint8_t* zb = nullptr;  // depth, 0 where nothing is drawn
uint8_t* cb = nullptr;  // palette index

bool ready = false;
int n = 0, s0 = 1, hq = 0;
int32_t wait = 0;
int32_t pos[12], vb[12], va[12], sp[12];
uint32_t ph[12], om[12];
int32_t segLo[12], segLen[12];
float rv[12];
uint32_t flow = 0x2545f491u, fRate = 0x1b873593u, str = 0, sw1 = 0x7f4a7c15u, sw2 = 0x3c6ef372u;
float R = 12.0f, rt = 2.0f, sag = 0.0f, kappa = 0.3f, nStr = 1.0f;
float hr[NR], phi[NR], arcl[NR];
int16_t axc[FRAME_H];

inline int rnd(float x) { return PFMath::ifloor(x + 0.5f); }

inline void removeAt(int j, int count) {
  for (int i = j; i + count < n; i++) {
    pos[i] = pos[i + count];
    vb[i] = vb[i + count];
    va[i] = va[i + count];
    sp[i] = sp[i + count];
    ph[i] = ph[i + count];
    om[i] = om[i + count];
  }
  n -= count;
}

inline void params1(int j, int32_t s) {
  vb[j] = (int32_t)(esp_random() % 1793u) - 896;
  va[j] = 1024 + (int32_t)(esp_random() % 1537u);
  om[j] = 137u + (esp_random() % 341u);
  ph[j] = esp_random();
  sp[j] = s;
}

// a pair of reversals opens in the middle of a long stretch, 8 rows apart
inline void birth() {
  if (n > NMAX - 2) {
    wait = 2000000;
    return;
  }
  int32_t total = 0;
  for (int i = 0; i <= n; i++) {
    const int32_t a = i == 0 ? 12 * 65536 : pos[i - 1] + 14 * 65536;
    const int32_t b = i == n ? 116 * 65536 : pos[i] - 14 * 65536;
    const int32_t lo = a < 12 * 65536 ? 12 * 65536 : a;
    const int32_t hi = b > 116 * 65536 ? 116 * 65536 : b;
    int32_t len = hi - lo;
    if (len < 6 * 65536) len = 0;
    segLo[i] = lo;
    segLen[i] = len;
    total += len;
  }
  if (total <= 0) {
    wait = 1500000;
    return;
  }
  int32_t target = (int32_t)(((uint64_t)(esp_random() >> 8) * (uint32_t)total) >> 24);
  int k = 0;
  while (k < n && target >= segLen[k]) {
    target -= segLen[k];
    k++;
  }
  const int32_t span = segLen[k];
  const int32_t c = segLo[k] + (span >> 3) + (int32_t)(((uint64_t)(esp_random() >> 8) * (uint32_t)(span - (span >> 2))) >> 24);
  for (int i = n - 1; i >= k; i--) {
    pos[i + 2] = pos[i];
    vb[i + 2] = vb[i];
    va[i + 2] = va[i];
    sp[i + 2] = sp[i];
    ph[i + 2] = ph[i];
    om[i + 2] = om[i];
  }
  n += 2;
  pos[k] = c - 4 * 65536;
  pos[k + 1] = c + 4 * 65536;
  params1(k, -SPREAD);
  params1(k + 1, SPREAD);
  wait = 4000000 + (int32_t)(esp_random() % 5000000u);
}

// the reversals for us microseconds, at most 0.1 s
inline void simStep(int32_t us) {
  const int bias = (BIAS * hq) >> 10;
  for (int j = 0; j < n; j++) {
    ph[j] += om[j] * (uint32_t)us;
    const int hand = ((n - j) & 1) ? -s0 : s0;
    const int32_t v = vb[j] + ((va[j] * (int32_t)SIN[ph[j] >> 22]) >> 14) + hand * bias + sp[j];
    pos[j] += (int32_t)(((int64_t)v * us) / 15625);
    sp[j] -= (int32_t)(((int64_t)sp[j] * us) / 4194304);
  }
  for (int j = 0; j + 1 < n;) {
    if (pos[j + 1] - pos[j] < GAPDIE) removeAt(j, 2);
    else j++;
  }
  if (n > 0 && pos[0] < -24 * 65536) removeAt(0, 1);
  if (n > 0 && pos[n - 1] > 152 * 65536) {
    n--;
    s0 = -s0;
  }
  wait -= us;
  int vis = 0;
  for (int j = 0; j < n; j++)
    if (pos[j] > 10 * 65536 && pos[j] < 118 * 65536) vis++;
  if (vis < 2 && wait > 600000) wait = 600000;
  if (wait <= 0) birth();
}

inline void sim(int32_t us) {
  while (us > 100000) {
    simStep(100000);
    us -= 100000;
  }
  if (us > 0) simStep(us);
}

void setup() {
  for (int i = 0; i < 1024; i++) SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (K_TAU / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 256; i++) {
    const float u = (float)i / 32.0f;
    ARC[i] = sqrtf(1.0f + u * u);
    GINV[i] = 1.0f / ARC[i];
  }
  for (int i = 0; i <= 256; i++) {
    const float v = 1.0f - (float)i / 256.0f;
    NZ[i] = (uint16_t)PFMath::ifloor((v > 0.0f ? sqrtf(v) : 0.0f) * 256.0f + 0.5f);
  }
  // a ramp from a deep shade through a mid tone to the lit colour and a highlight, shaded towards
  // teal-blue on the ivory and towards wine on the coral, with the teal rim added; the left-hand coil
  // is a shade cooler than the right
  static const int RAMP4[2][2][4][3] = {
      {
          {{52, 20, 42}, {164, 58, 64}, {244, 104, 78}, {255, 196, 168}},
          {{28, 66, 84}, {128, 158, 160}, {246, 232, 204}, {255, 255, 244}},
      },
      {
          {{50, 22, 48}, {160, 58, 74}, {232, 98, 100}, {255, 194, 186}},
          {{26, 70, 90}, {118, 164, 168}, {222, 238, 228}, {252, 255, 250}},
      },
  };
  static const int RIM[3] = {40, 200, 190};
  for (int hd = 0; hd < 2; hd++)
    for (int s = 0; s < 2; s++)
      for (int d = 0; d < 16; d++)
        for (int r = 0; r < 4; r++) {
          const float t = (float)d / 15.0f;
          int a, b;
          float f;
          if (t < 0.5f) { a = 0; b = 1; f = t / 0.5f; }
          else if (t < 0.85f) { a = 1; b = 2; f = (t - 0.5f) / 0.35f; }
          else { a = 2; b = 3; f = (t - 0.85f) / 0.15f; }
          for (int c = 0; c < 3; c++) {
            const float v = (float)RAMP4[hd][s][a][c] + (float)(RAMP4[hd][s][b][c] - RAMP4[hd][s][a][c]) * f + (float)RIM[c] * ((float)r / 3.0f) * 0.45f;
            const int iv = PFMath::ifloor(v + 0.5f);
            PAL[(((hd * 2 + s) * 16 + d) * 4 + r) * 3 + c] = (uint8_t)(iv > 255 ? 255 : iv);
          }
        }
  for (int y = 0; y < FRAME_H; y++) {
    const float b = powf(sinf(3.14159265f * ((float)y + 0.5f) / (float)FRAME_H), 0.6f);
    BG[y * 3] = (uint8_t)PFMath::ifloor(4.0f + 4.0f * b + 0.5f);
    BG[y * 3 + 1] = (uint8_t)PFMath::ifloor(24.0f + 22.0f * b + 0.5f);
    BG[y * 3 + 2] = (uint8_t)PFMath::ifloor(30.0f + 26.0f * b + 0.5f);
  }
  for (int i = 0; i < 64; i++) GLOW[i] = (uint8_t)PFMath::ifloor(255.0f * expf(-(float)(i * i) / 260.0f) + 0.5f);
  zb = (uint8_t*)PFMem::alloc(NPX);
  cb = (uint8_t*)PFMem::alloc(NPX);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &handed, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pitch, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &strands, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slack, -1.0f, 1.0f, 2.0f / 48.0f);
  hq = rnd(handed * 1024.0f);

  // this frame's cord: the coil's radius and tube, the turn of a row, the sway
  const float sl = (slack + 1.0f) * 0.5f;
  const float thin = 1.0f + 0.12f * (strands - 1.0f);
  nStr = strands;
  kappa = K_TAU / (14.0f * powf(3.0f, pitch * 0.25f) * (1.0f + 0.4f * (strands - 1.0f)));
  R = (8.0f + 9.0f * sl) * (1.0f - 0.1f * (strands - 1.0f));
  rt = (2.0f + 1.2f * sl) / thin;
  sag = 9.0f * sl * sl;

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (!ready) {
    ready = true;
    s0 = hq < 0 ? -1 : 1;
    wait = 1000000;
    for (int i = 0; i < 400; i++) simStep(100000);
  }
  const uint32_t u = (uint32_t)us;
  sw1 += u * 90u;
  sw2 += u * 52u;
  fRate += u * 29u;
  flow += u * (uint32_t)(300 + ((110 * (int32_t)SIN[fRate >> 22]) >> 14));
  str += u * 1374u;
  sim(us);
}

inline float axisX(float y, int swA, int swB) {
  return sag * (0.62f * (float)SIN[((int)(y * 11.38f + (float)swA)) & 1023] + 0.38f * (float)SIN[((int)(y * 7.1f + (float)swB + 400.0f)) & 1023]) * (1.0f / 16384.0f);
}
inline float axisDx(float y, int swA, int swB) {
  return sag * (0.62f * 0.0698f * (float)SIN[((int)(y * 11.38f + (float)swA + 256.0f)) & 1023] + 0.38f * 0.04357f * (float)SIN[((int)(y * 7.1f + (float)swB + 656.0f)) & 1023]) * (1.0f / 16384.0f);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !zb || !cb) {
    PFCanvas::present();
    return;
  }

  // the sway of the axis, from two sines along the cord
  const int swA = (int)(sw1 >> 22), swB = (int)(sw2 >> 22);

  // the coil's slope by row: the hand, from the reversals
  for (int j = 0; j < n; j++) rv[j] = (float)pos[j] * (1.0f / 65536.0f);
  const float invW = 1.0f / RAMP_ROWS;
  const float hk = 0.3f * (float)hq * (1.0f / 1024.0f);
  for (int i = 0; i < NR; i++) {
    const float y = (float)(Y0 + i);
    float hh = (float)s0;
    for (int j = 0; j < n; j++) {
      const float u = (y - rv[j]) * invW;
      float c = u * (u < 0.0f ? -u : u);
      c = c < -1.0f ? -1.0f : c > 1.0f ? 1.0f : c;
      hh *= c;
    }
    hr[i] = hh + hk * (hh < 0.0f ? -hh : hh);
  }
  // the turn and the length of the cord, row to row; right-handed turns the coil the other way as y grows
  const float Phi0 = (float)flow * (K_TAU / 4294967296.0f);
  constexpr int IA = 74;
  phi[IA] = Phi0;
  arcl[0] = 0.0f;
  const float Rk = R * kappa;
  for (int i = IA; i + 1 < NR; i++) phi[i + 1] = phi[i] - kappa * 0.5f * (hr[i] + hr[i + 1]);
  for (int i = IA - 1; i >= 0; i--) phi[i] = phi[i + 1] + kappa * 0.5f * (hr[i] + hr[i + 1]);
  for (int i = 0; i + 1 < NR; i++) {
    const float hm = 0.5f * (hr[i] + hr[i + 1]);
    float u = Rk * (hm < 0.0f ? -hm : hm) * 32.0f;
    u = u > 255.0f ? 255.0f : u;
    arcl[i + 1] = arcl[i] + ARC[(int)u];
  }

  // the strands: growing in as the knob passes each whole number
  float offs[3], rad[3];
  const float nEff = nStr < 1.0f ? 1.0f : nStr;
  const float thinR = rt < 1.5f ? rt : 1.5f;
  int nAct = 0;
  for (int k = 0; k < 3; k++) {
    float g = (nStr - (float)k) * (1.0f / 0.4f);
    g = g < 0.0f ? 0.0f : g > 1.0f ? 1.0f : g;
    g = g * g * (3.0f - 2.0f * g);
    offs[k] = (K_TAU * (float)k) / nEff;
    rad[k] = k == 0 ? rt : g > 0.0f ? thinR + (rt - thinR) * g : 0.0f;
    if (rad[k] > 0.9f) nAct = k + 1;
  }

  // samples evenly along the cord from row -4 to row 132
  const int iA = 6, iB = 142;
  const float span = arcl[iB] - arcl[iA];
  int ns = (int)(span * 0.5263f);
  if ((float)ns < span * 0.5263f) ns++;
  const int cap = SAMPLES / nAct;
  if (ns > cap) ns = cap;
  const float ds = span / (float)ns;

  int rQk[3] = {0, 0, 0}, r2k[3] = {0, 0, 0}, invk[3] = {0, 0, 0}, invrk[3] = {0, 0, 0};
  for (int k = 0; k < nAct; k++) {
    rQk[k] = rnd(rad[k] * 16.0f);
    r2k[k] = rQk[k] * rQk[k];
    invk[k] = 16777216 / r2k[k];
    invrk[k] = 65536 / rQk[k];
  }

  memset(zb, 0, NPX);
  const int stripeOff = (int)(((str >> 16) * (uint32_t)(STRIPE_HALF * 2)) >> 16);
  int i = iA;
  for (int m = 0; m < ns; m++) {
    const float target = arcl[iA] + ((float)m + 0.5f) * ds;
    while (i + 2 < NR && arcl[i + 1] < target) i++;
    const float t = (target - arcl[i]) / (arcl[i + 1] - arcl[i]);
    const float y = (float)(Y0 + i) + t;
    const float pf = phi[i] + t * (phi[i + 1] - phi[i]);
    const float hs = hr[i] + t * (hr[i + 1] - hr[i]);
    const float xa = 32.0f + axisX(y, swA, swB);
    const float slope = axisDx(y, swA, swB);
    const int arcQ4 = rnd((target - arcl[iA]) * 16.0f);
    const int slantQ8 = rnd(hs * SLANT * 256.0f);
    for (int k = 0; k < nAct; k++) {
      const float r = rad[k];
      if (r <= 0.9f) continue;
      const int idx = ((int)((pf + offs[k] + 402.1239f) * 162.97466f)) & 1023;
      const float sn = (float)SIN[idx] * (1.0f / 16384.0f), cs = (float)SIN[(idx + 256) & 1023] * (1.0f / 16384.0f);
      const float cx = xa + R * sn;
      const float zc = R * cs;
      const float mm = -Rk * hs * cs + slope;
      float gi = (mm < 0.0f ? -mm : mm) * 32.0f;
      gi = gi > 255.0f ? 255.0f : gi;
      const float g = GINV[(int)gi];
      const int nxs = rnd(256.0f * g), nys = rnd(-256.0f * mm * g);
      const int fog = rnd(160.0f + (95.0f * (zc / R + 1.0f)) * 0.5f);
      const int zc8 = 128 + rnd(zc * 4.0f);
      const int q0 = arcQ4 + k * 53 - stripeOff + (1 << 20);
      const int hand = hs < 0.0f ? 128 : 0;

      const int rQ4 = rQk[k], r2 = r2k[k], inv = invk[k], invr = invrk[k];
      const int cxQ = rnd(cx * 16.0f), cyQ = rnd(y * 16.0f);
      int py0 = (cyQ - rQ4) >> 4, py1 = (cyQ + rQ4) >> 4;
      if (py0 < 0) py0 = 0;
      if (py1 > FRAME_H - 1) py1 = FRAME_H - 1;
      for (int py = py0; py <= py1; py++) {
        const int dyQ = (py << 4) + 8 - cyQ;
        const int dy2 = dyQ * dyQ;
        if (dy2 > r2) continue;
        // the chord of the sphere on this row
        const int hw = (rQ4 * NZ[(dy2 * inv) >> 16]) >> 8;
        int px0 = (cxQ - hw + 7) >> 4;
        int px1 = (cxQ + hw - 8) >> 4;
        if (px0 < 0) px0 = 0;
        if (px1 > FRAME_W - 1) px1 = FRAME_W - 1;
        for (int px = px0; px <= px1; px++) {
          const int dxQ = (px << 4) + 8 - cxQ;
          const int d2 = dxQ * dxQ + dy2;
          const int t8 = (d2 * inv) >> 16;
          if (t8 > 256) continue;
          const int nz = NZ[t8];
          const int zq = zc8 + ((rQ4 * nz) >> 10);
          const int id = py * FRAME_W + px;
          if (zq <= zb[id]) continue;
          const int nx = (dxQ * invr) >> 8, ny = (dyQ * invr) >> 8;
          int D = (-128 * nx - 154 * ny + 159 * nz) >> 8;
          D = D < 0 ? 0 : D > 255 ? 255 : D;
          const int d = ((D >> 4) * (fog + 1)) >> 8;
          const int e = 255 - nz;
          int rd = (160 * nx + 120 * ny) >> 8;
          rd = rd < 0 ? 0 : rd;
          int rim = (((e * e) >> 8) * rd) >> 14;
          rim = rim > 3 ? 3 : rim;
          const int uQ = (dxQ * nxs + dyQ * nys) >> 8;
          const int q = q0 + ((slantQ8 * uQ) >> 8);
          const int stripe = (q / STRIPE_HALF) & 1;
          zb[id] = (uint8_t)zq;
          cb[id] = (uint8_t)(hand | (stripe << 6) | (d << 2) | rim);
        }
      }
    }
  }

  // the axis on each row, for the glow
  for (int y = 0; y < FRAME_H; y++) axc[y] = (int16_t)rnd(32.0f + axisX((float)y, swA, swB));
  const int gs = (int)(3072.0f / (R + 4.0f));

  for (int y = 0; y < FRAME_H; y++) {
    const int rb = BG[y * 3], gb = BG[y * 3 + 1], bb = BG[y * 3 + 2];
    const int a = axc[y];
    for (int x = 0; x < FRAME_W; x++) {
      const int id = y * FRAME_W + x;
      if (zb[id]) {
        const int p = cb[id] * 3;
        PFCanvas::setPixel(x, y, PAL[p], PAL[p + 1], PAL[p + 2]);
      } else {
        int dd = x - a;
        if (dd < 0) dd = -dd;
        dd = (dd * gs) >> 8;
        const int gl = GLOW[dd > 63 ? 63 : dd];
        PFCanvas::setPixel(x, y, (uint8_t)(rb + ((10 * gl) >> 8)), (uint8_t)(gb + ((46 * gl) >> 8)), (uint8_t)(bb + ((50 * gl) >> 8)));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace PerversionCoil
