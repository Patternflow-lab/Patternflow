// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bead Hoop
// Author:  patternflow-lab
// Lineage: the bead on a rotating hoop, the textbook pitchfork bifurcation (no named author, the equation of motion is standard); the stack of hoops, the shaft's inertia and tilt, the gusts and the drawing original, pattern round 350
// Twin:    incoming/pattern-study/patterns/bead-hoop.js (the JavaScript is the source of truth)
//
// The device's copy of Bead Hoop, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is six beads on hoops, single precision, 250 steps a second:
// a step is a few multiplies a bead and two table reads with a lerp for the
// sine and cosine of its angle (a 1024 step sine, linear between steps), so a
// 60 fps frame runs four steps, about 150 float operations a bead. The sine is
// built with integers (Bhaskara's rational formula) so no libm runs after
// setup(), and the float expressions are written in the order the JavaScript
// rounds them in. The picture is built in a 24 KB frame from PFMem and copied
// out through setPixel: the ground is a colour table worked out once a frame
// and read a LED, the ghost spheres are discs worked out by distance squared
// with a 64 step colour table for the fill and one for the rim, and every
// wire, ring and the shaft is a soft line walked one LED at a time along its
// long axis, two to four rows wide, the weights of the rows read from a table
// by slope and place in the row, with no distance test, no libm and a slope
// from a reciprocal table (a hoop under 18 LED is a 16-gon). A frame is about 0.064 ms on a PC at the
// opening and 0.08 at the dearest, which the study scales to about 8 and 10.5
// ms on the board. Nothing is allocated after setup(), and the statics come to
// about 11 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BeadHoop {
const char* NAME = "Bead Hoop";
const char* const KNOB_LABELS[4] = {"Spin", "Hoops", "Friction", "Cant"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NMAX = 6;
constexpr int STEP_US = 4000;  // 250 model steps a second
constexpr float HS = 0.004f;
constexpr int MAXUS = 100000;
constexpr int PRE_CHUNKS = 40;
constexpr int PRE_US = 250000;

constexpr float WC1 = 3.0f;  // critical speed of the biggest hoop, rad/s
constexpr float INVWC = 0.33333334f;
constexpr float TWOPI_F = 6.2831855f;
constexpr float PI_F = 3.1415927f;
constexpr float K_IDX = 162.97466f;  // table steps a radian
constexpr float INV14 = 1.0f / 16384.0f;
constexpr float INV16 = 1.0f / 65536.0f;
constexpr float FADEK = 42.6f;  // a hoop under 6 LED fades in as it grows
constexpr float LAGO = 0.0015384615f;  // 0.004 / 2.6: the shaft follows its target
constexpr float LAYK = 0.0066666668f;  // 0.004 / 0.6: the hoops slide to their places
constexpr float BANDK = 0.00000065f;  // a band edge relaxes toward the bead with a 1.5 s lag
constexpr float EKK = 0.0000005f;  // the swing's energy is averaged over 2 s
constexpr float RK = 0.0013333334f;  // 0.004 / 3: a hoop glides to its new size, height and tint over 3 s
constexpr float WMAX = 30.0f;
constexpr float KMIN = 0.25f;
constexpr float KSPAN = 0.95f;

constexpr int CPS = 15651;  // cos and sin of the 0.3 rad the panel is looked at from above, Q14
constexpr int SPS = 4842;

// knobs, opening where the Lab opens them
float spinK = 1.25f;
float hoopsK = 3.0f;
float fricK = 0.2f;
float cantK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
float YTAB[7 * NMAX];  // layout of n hoops from the top: hub, radius, g/R
float RTAB[7 * NMAX];
float GTAB[7 * NMAX];
uint16_t PROF[256];
uint8_t FILL[256];
uint8_t STW[4 * 4 * 16 * 8];  // the weights of a soft line across the rows it touches, by half width, slope and place of its centre in a row: the first row, how many rows, then their weights
const int SWD[4] = {14, 24, 28, 32};  // the half widths, Q4
const int SCF[4] = {247, 229, 210, 191};  // about 256 times the cosine of the slope, taken in the middle of each quarter of the way from flat to 45 degrees
int32_t RCP[256];  // 2^24 over a segment's length in Q4, so a slope is a multiply and not a division
uint8_t GRD[256 * 3];  // the ground's colour by distance from the glow, worked out once a frame
int DX2[W];
uint8_t RIMT[256];  // the ghost sphere's rim, by how far in from the edge: a hump near the edge
uint8_t GLOW[256];
uint8_t PAL[256 * 3];
const int TK[2] = {150, 88};  // how bright each earlier phase of the wire is
const int OFF[6] = {0, 391, 782, 149, 540, 931};  // each hoop's azimuth, apart by the golden angle

uint8_t* fb = nullptr;  // the frame being built, from PFMem

bool ready = false;
int acc = 0, nHoops = 3, gustUs = 0;
float spin = 1.25f, fric = 0.2f, cant = 0.06f, sE = 0.0f, cE = 1.0f;
float om = 0.0f, omT = 0.0f, ph = 0.0f;
uint32_t c1 = 0x2f1a9c35u, c2 = 0x7b3e0d12u, c3 = 0x41c8e6a7u, c4 = 0x13579bdfu, c5 = 0x9e3779b9u, c6 = 0x5bd1e995u;
float br[NMAX], rs[NMAX], rst[NMAX], ry[NMAX], ryt[NMAX], rn[NMAX], rnt[NMAX], rg[NMAX], rgt[NMAX], th[NMAX], wv[NMAX], Rl[NMAX], Yl[NMAX], gl[NMAX], lo[NMAX], hi[NMAX], ek[NMAX];
int tm[NMAX];  // microseconds until a hoop picks its next size, height and tint
int WOB[NMAX];  // each bead's swing, 0..256, as the hoop loop works it out for the bead loop

float gSn = 0.0f, gCs = 1.0f;
int EC = 16384, ES = 0, SCL = 16384;
int vX = 0, vY = 0;
constexpr int NV = 32;  // vertices round a hoop
int VX[NV + 1], VY[NV + 1], VS[NV + 1];

static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }

void setup() {
  for (int i = 0; i < 512; i++) {
    const int q = i * (512 - i);
    const int v = (int)(((int64_t)262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  static const float RBIG[7] = {0.0f, 0.0f, 0.0f, 25.0f, 22.0f, 20.0f, 18.0f};
  for (int n = 3; n <= 6; n++) {
    const float sp = 112.0f / (float)n;
    for (int i = 0; i < n; i++) {
      const float f = 1.0f - (0.42f * ((float)(n - 1 - i) / (float)(n - 1)));
      YTAB[n * NMAX + i] = 8.0f + (((float)i + 0.5f) * sp);
      RTAB[n * NMAX + i] = RBIG[n] * f;
      GTAB[n * NMAX + i] = (WC1 * WC1) / f;
    }
  }
  for (int i = 0; i < 256; i++) {
    const int u = 256 - i;
    PROF[i] = (uint16_t)((u * u * (768 - 2 * u)) >> 16);
    FILL[i] = (uint8_t)(22 + ((i * i * 150) >> 16) + ((i * 40) >> 8));
    RIMT[i] = (uint8_t)((i * (255 - i) * 4) >> 8);
    RCP[i] = i > 0 ? 16777216 / i : 0;
    int g = 256 - ((i * 5) >> 2);
    g = g < 0 ? 0 : g;
    const int v = (g * g * (768 - 2 * g)) >> 16;
    GLOW[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int hi = 0; hi < 4; hi++) {
    const int hw = SWD[hi];
    const int ihw = 65536 / hw;
    for (int ci = 0; ci < 4; ci++) {
      for (int f = 0; f < 16; f++) {
        const int t = ((hi * 4 + ci) * 16 + f) * 8;
        int first = -1, last = -1;
        int wv[8] = {0, 0, 0, 0, 0, 0, 0, 0};
        for (int j = -4; j < 4; j++) {
          int d = j * 16 + 8 - f;
          d = d < 0 ? -d : d;
          const int dp = (d * SCF[ci]) >> 8;
          int w = dp >= hw ? 0 : PROF[(dp * ihw) >> 8];
          w = w > 255 ? 255 : w < 30 ? 0 : w;
          wv[j + 4] = w;
          if (w > 0) {
            if (first < 0) first = j + 4;
            last = j + 4;
          }
        }
        STW[t] = (uint8_t)first;
        STW[t + 1] = (uint8_t)(last - first + 1);
        for (int k = 0; k < last - first + 1 && k < 6; k++) STW[t + 2 + k] = (uint8_t)wv[first + k];
      }
    }
  }
  static const int PA[3] = {176, 86, 255}, PB[3] = {24, 204, 255};
  for (int i = 0; i < 256; i++)
    for (int c = 0; c < 3; c++) PAL[i * 3 + c] = (uint8_t)(PA[c] + (((PB[c] - PA[c]) * i) / 255));
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  ready = false;
}

// sine and cosine of an angle in radians, from the table and linear between its steps
static inline void sinCos(float x) {
  const float f = x * K_IDX;
  const int i = PFMath::ifloor(f);
  const float fr = f - (float)i;
  const int s0 = SIN[i & 1023], s1 = SIN[(i + 1) & 1023];
  const int c0 = SIN[(i + 256) & 1023], c1v = SIN[(i + 257) & 1023];
  gSn = ((float)s0 + ((float)(s1 - s0) * fr)) * INV14;
  gCs = ((float)c0 + ((float)(c1v - c0) * fr)) * INV14;
}

// the shaft's target speed: the knob times three slow swells
static inline void target() {
  const int mi = 4096 + ((SIN[c1 >> 22] * 520) >> 14) + ((SIN[c2 >> 22] * 380) >> 14) + ((SIN[c3 >> 22] * 300) >> 14);
  const float m = (float)mi * (1.0f / 4096.0f);
  omT = (spin * WC1) * m;
}

// each hoop breathes about 8 percent in size, on a clock of its own: 23, 41, 67, 98, 53 and 31 s
static inline void breathe() {
  const uint32_t ck[NMAX] = {c1, c2, c3, c4, c5, c6};
  for (int i = 0; i < NMAX; i++) {
    const int mm = 16384 + ((SIN[(int)((ck[i] >> 22) + (uint32_t)OFF[i]) & 1023] * 1300) >> 14);
    br[i] = (float)mm * INV14;
  }
}

// every 9 to 26 s a hoop picks a new size, height, place on the colour ramp and ghost brightness at random, and glides there
static inline void pick(int i) {
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  const uint32_t r3 = esp_random();
  rst[i] = 0.8f + (0.24f * ((float)(r1 & 0xffffu) * INV16));
  ryt[i] = (((float)((r1 >> 16) & 0xffffu) * INV16) - 0.5f) * 6.0f;
  rnt[i] = (((float)(r2 & 0xffffu) * INV16) - 0.5f) * 220.0f;
  rgt[i] = 0.6f + (0.6f * ((float)(r3 & 0xffffu) * INV16));
  tm[i] = 9000000 + (int)(r2 >> 16) * 260;
}

// a gust: one bead gets a kick of random size and sign, and the next gust is drawn
static inline void kick() {
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  const uint32_t r3 = esp_random();
  const int i = (int)(r1 % (uint32_t)nHoops);
  const float u = (float)(r2 & 0xffffu) * INV16;
  const float mag = KMIN + (KSPAN * u);
  wv[i] = wv[i] + (((r2 >> 16) & 1u) ? -mag : mag);
  gustUs = 120000 + (int)(r3 % 400000u);
}

static inline void step() {
  gustUs -= STEP_US;
  if (gustUs <= 0) kick();
  const int n = nHoops;
  om = om + ((omT - om) * LAGO);
  const float o = om;
  const float om2 = o * o;
  ph = ph + (o * HS);
  if (ph >= TWOPI_F) ph = ph - TWOPI_F;
  const int pidx = PFMath::ifloor(ph * K_IDX);
  for (int i = 0; i < NMAX; i++) {
    tm[i] -= STEP_US;
    if (tm[i] <= 0) pick(i);
    rs[i] = rs[i] + ((rst[i] - rs[i]) * RK);
    ry[i] = ry[i] + ((ryt[i] - ry[i]) * RK);
    rn[i] = rn[i] + ((rnt[i] - rn[i]) * RK);
    rg[i] = rg[i] + ((rgt[i] - rg[i]) * RK);
    const float bf = br[i] * rs[i];
    float rt = 0.0f, yt = Yl[i], gt = gl[i];
    if (i < n) {
      rt = RTAB[n * NMAX + i] * bf;
      yt = YTAB[n * NMAX + i] + ry[i];
      gt = GTAB[n * NMAX + i] / bf;
      if (Rl[i] < 0.5f) {
        Yl[i] = yt;
        gl[i] = gt;
      }
    }
    Rl[i] = Rl[i] + ((rt - Rl[i]) * LAYK);
    Yl[i] = Yl[i] + ((yt - Yl[i]) * LAYK);
    gl[i] = gl[i] + ((gt - gl[i]) * LAYK);

    const float gr = gl[i];
    sinCos(th[i]);
    const float s = gSn, c = gCs;
    const float cphi = (float)SIN[(pidx + OFF[i] + 256) & 1023] * INV14;
    const float a1 = (c * om2) - (gr * cE);
    const float sa = s * a1;
    const float tl = ((gr * sE) * cphi) * c;
    const float ac = (sa + tl) - (fric * wv[i]);
    float w = wv[i] + (ac * HS);
    w = w > WMAX ? WMAX : w < -WMAX ? -WMAX : w;
    wv[i] = w;
    float t = th[i] + (w * HS);
    if (t > PI_F) t = t - TWOPI_F;
    else if (t < -PI_F) t = t + TWOPI_F;
    th[i] = t;
  }
}

// run the model for us microseconds: the slow clocks, the target, then fixed steps
static inline void advance(int us) {
  c1 += (uint32_t)us * 187u;
  c2 += (uint32_t)us * 105u;
  c3 += (uint32_t)us * 64u;
  c4 += (uint32_t)us * 44u;
  c5 += (uint32_t)us * 81u;
  c6 += (uint32_t)us * 137u;
  target();
  breathe();
  acc += us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

// the knobs, as floats in their ranges, and what follows from them for the model
static inline void prep() {
  const float k0 = spinK, k1 = hoopsK, k2 = fricK, k3 = cantK;
  spin = k0 < 1.25f ? 1.25f : k0 > 3.6f ? 3.6f : k0;
  nHoops = clampi(PFMath::ifloor(k1 + 0.5f), 3, 6);
  fric = k2 < 0.2f ? 0.2f : k2 > 6.0f ? 6.0f : k2;
  cant = k3 < 0.06f ? 0.06f : k3 > 0.4f ? 0.4f : k3;
  sinCos(cant);
  sE = gSn;
  cE = gCs;
}

// the edges of the band each bead has lately swept, and the energy of its swing
static inline void track(int us) {
  const float kb = (float)us * BANDK;
  const float ke = (float)us * EKK;
  for (int i = 0; i < NMAX; i++) {
    const float t = th[i];
    if (t < lo[i]) lo[i] = t;
    else lo[i] = lo[i] + ((t - lo[i]) * kb);
    if (t > hi[i]) hi[i] = t;
    else hi[i] = hi[i] - ((hi[i] - t) * kb);
    ek[i] = ek[i] + (((wv[i] * wv[i]) - ek[i]) * ke);
  }
}

static inline void init() {
  const int n = nHoops;
  for (int i = 0; i < NMAX; i++) {
    const uint32_t r = esp_random();
    const float u = (float)(r & 0xffffu) * INV16;
    const float a = 0.05f + (0.08f * u);
    th[i] = ((r >> 16) & 1u) ? -a : a;
    wv[i] = 0.0f;
    if (i < n) {
      Rl[i] = RTAB[n * NMAX + i];
      Yl[i] = YTAB[n * NMAX + i];
      gl[i] = GTAB[n * NMAX + i];
    } else {
      Rl[i] = 0.0f;
      Yl[i] = 64.0f;
      gl[i] = WC1 * WC1;
    }
  }
  ph = (float)(esp_random() >> 8) * (TWOPI_F / 16777216.0f);
  gustUs = 400000 + (int)(esp_random() % 900000u);
  for (int i = 0; i < NMAX; i++) {
    tm[i] = 300000 + (int)(esp_random() % 3000000u);
    rs[i] = 1.0f;
    rst[i] = 1.0f;
    ry[i] = 0.0f;
    ryt[i] = 0.0f;
    rn[i] = 0.0f;
    rnt[i] = 0.0f;
    rg[i] = 1.0f;
    rgt[i] = 1.0f;
  }
  target();
  om = omT;
  for (int i = 0; i < NMAX; i++) {
    lo[i] = th[i];
    hi[i] = th[i];
    ek[i] = 0.0f;
  }
  // ten seconds of it before the first frame, in forty steps
  for (int k = 0; k < PRE_CHUNKS; k++) {
    advance(PRE_US);
    track(PRE_US);
  }
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &spinK, 1.25f, 3.6f, 2.35f / 48.0f);
  PFParams::apply(input, 1, &hoopsK, 3.0f, 6.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &fricK, 0.2f, 6.0f, 5.8f / 48.0f);
  PFParams::apply(input, 3, &cantK, 0.06f, 0.4f, 0.34f / 48.0f);
  prep();
  if (!ready) init();
  int us = (int)(dt * 1000000.0f + 0.5f);
  us = us > MAXUS ? MAXUS : us < 0 ? 0 : us;
  advance(us);
  track(us);
}

// ---------------------------------------------------------------- drawing

// a point in Q4 LED from the middle of the panel, on the screen after the shaft's tilt
static inline void view(int xq, int yq) {
  const int u = (xq * EC - yq * ES) >> 14;
  const int v = (yq * EC + xq * ES) >> 14;
  vX = 512 + ((u * SCL) >> 14);
  vY = 1024 + ((v * SCL) >> 14);
}

// a soft round dot at (xq, yq) Q4 with radius rq Q4 in colour (cr, cg, cb) at strength k (0..256); mode 0 keeps the brighter, 1 adds, 2 keeps the brighter with a flat top
static void splat(int xq, int yq, int rq, int cr, int cg, int cb, int k, int mode) {
  const int r2 = rq * rq;
  const int ir = 16777216 / r2;
  int x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 4) + 8 - yq;
    const int dy2 = dy * dy;
    int p = (y * W + x0) * 3;
    for (int x = x0; x <= x1; x++, p += 3) {
      const int dx = (x << 4) + 8 - xq;
      const int d2 = dx * dx + dy2;
      if (d2 >= r2) continue;
      int w = PROF[(d2 * ir) >> 16];
      if (mode == 2) w = w > 127 ? 256 : w * 2;
      const int a = (w * k) >> 8;
      const int r = (cr * a) >> 8, g = (cg * a) >> 8, b = (cb * a) >> 8;
      if (mode != 1) {
        if (r > fb[p]) fb[p] = (uint8_t)r;
        if (g > fb[p + 1]) fb[p + 1] = (uint8_t)g;
        if (b > fb[p + 2]) fb[p + 2] = (uint8_t)b;
      } else {
        const int rr = fb[p] + r, gg = fb[p + 1] + g, bb = fb[p + 2] + b;
        fb[p] = (uint8_t)(rr > 255 ? 255 : rr);
        fb[p + 1] = (uint8_t)(gg > 255 ? 255 : gg);
        fb[p + 2] = (uint8_t)(bb > 255 ? 255 : bb);
      }
    }
  }
}

uint8_t DF[64 * 3];  // a disc's fill colour by how far out, in 64 steps
uint8_t DR[64 * 3];  // and its rim colour by how far in from the edge
int DXQ[W];
// a ghost sphere: a disc at (xq, yq) Q4 filled at strength k with a rim of strength kr in the outer 48 Q4, screened over what is there so overlaps do not clip to white
static void disc(int xq, int yq, int rq, int cr, int cg, int cb, int k, int kr) {
  const int r2 = rq * rq;
  const int ir = 16777216 / r2;
  const int ri = rq > 48 ? rq - 48 : 0;
  const int band = r2 - ri * ri;
  const int irb = 16777216 / band;
  int x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (int i = 0; i < 64; i++) {
    const int af = (FILL[i * 4 + 2] * k) >> 8;
    const int ar = (RIMT[i * 4 + 2] * kr) >> 8;
    DF[i * 3] = (uint8_t)((cr * af) >> 8);
    DF[i * 3 + 1] = (uint8_t)((cg * af) >> 8);
    DF[i * 3 + 2] = (uint8_t)((cb * af) >> 8);
    DR[i * 3] = (uint8_t)((cr * ar) >> 8);
    DR[i * 3 + 1] = (uint8_t)((cg * ar) >> 8);
    DR[i * 3 + 2] = (uint8_t)((cb * ar) >> 8);
  }
  for (int x = x0; x <= x1; x++) {
    const int dx = (x << 4) + 8 - xq;
    DXQ[x] = dx * dx;
  }
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 4) + 8 - yq;
    const int dy2 = dy * dy;
    int p = (y * W + x0) * 3;
    for (int x = x0; x <= x1; x++, p += 3) {
      const int d2 = DXQ[x] + dy2;
      if (d2 >= r2) continue;
      const int q = ((d2 * ir) >> 18) * 3;
      int r = DF[q], g = DF[q + 1], b = DF[q + 2];
      const int e2 = r2 - d2;
      if (e2 < band) {
        const int u = ((e2 * irb) >> 18) * 3;
        r += DR[u];
        g += DR[u + 1];
        b += DR[u + 2];
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
      }
      fb[p] = (uint8_t)(fb[p] + ((r * (255 - fb[p])) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] + ((g * (255 - fb[p + 1])) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] + ((b * (255 - fb[p + 2])) >> 8));
    }
  }
}

// a soft line of width index hi along the polyline VX, VY (count segments) with the depth shade of each in VS: one LED step along the long axis, the weights of its rows from the table, the brighter wins
static void stroke(int count, int cr, int cg, int cb, int k, int hi) {
  for (int s = 0; s < count; s++) {
    int x0 = VX[s], y0 = VY[s], x1 = VX[s + 1], y1 = VY[s + 1];
    const int kk = (k * VS[s]) >> 8;
    const int pr = (cr * kk) >> 8, pg = (cg * kk) >> 8, pb = (cb * kk) >> 8;
    if ((pr | pg | pb) == 0) continue;
    int dx = x1 - x0, dy = y1 - y0;
    const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
    if (ax == 0 && ay == 0) continue;
    if (ax >= ay) {
      if (dx < 0) {
        int t = x0; x0 = x1; x1 = t;
        t = y0; y0 = y1; y1 = t;
        dx = -dx;
        dy = -dy;
      }
      const int rc = ax < 256 ? RCP[ax] : 16777216 / ax;
      const int sl = (dy * rc) >> 12;
      const int tb0 = (hi * 4 + (ay >= ax ? 3 : ((ay * rc) >> 22))) * 128;
      int xa = (x0 + 7) >> 4, xb = (x1 - 8) >> 4;
      xa = xa < 0 ? 0 : xa;
      xb = xb > W - 1 ? W - 1 : xb;
      for (int x = xa; x <= xb; x++) {
        const int yc = y0 + ((sl * (((x << 4) + 8) - x0)) >> 12);
        const int tb = tb0 + (yc & 15) * 8;
        const int yb = (yc >> 4) + STW[tb] - 4;
        const int n = STW[tb + 1];
        for (int j = 0; j < n; j++) {
          const int y = yb + j;
          if (y < 0 || y >= H) continue;
          const int w = STW[tb + 2 + j];
          const int p = (y * W + x) * 3;
          const int r = (pr * w) >> 8, g = (pg * w) >> 8, b = (pb * w) >> 8;
          if (r > fb[p]) fb[p] = (uint8_t)r;
          if (g > fb[p + 1]) fb[p + 1] = (uint8_t)g;
          if (b > fb[p + 2]) fb[p + 2] = (uint8_t)b;
        }
      }
    } else {
      if (dy < 0) {
        int t = x0; x0 = x1; x1 = t;
        t = y0; y0 = y1; y1 = t;
        dx = -dx;
        dy = -dy;
      }
      const int rc = ay < 256 ? RCP[ay] : 16777216 / ay;
      const int sl = (dx * rc) >> 12;
      const int tb0 = (hi * 4 + ((ax * rc) >> 22)) * 128;
      int ya = (y0 + 7) >> 4, yb = (y1 - 8) >> 4;
      ya = ya < 0 ? 0 : ya;
      yb = yb > H - 1 ? H - 1 : yb;
      for (int y = ya; y <= yb; y++) {
        const int xc = x0 + ((sl * (((y << 4) + 8) - y0)) >> 12);
        const int tb = tb0 + (xc & 15) * 8;
        const int xs = (xc >> 4) + STW[tb] - 4;
        const int n = STW[tb + 1];
        for (int j = 0; j < n; j++) {
          const int x = xs + j;
          if (x < 0 || x >= W) continue;
          const int w = STW[tb + 2 + j];
          const int p = (y * W + x) * 3;
          const int r = (pr * w) >> 8, g = (pg * w) >> 8, b = (pb * w) >> 8;
          if (r > fb[p]) fb[p] = (uint8_t)r;
          if (g > fb[p + 1]) fb[p + 1] = (uint8_t)g;
          if (b > fb[p + 2]) fb[p + 2] = (uint8_t)b;
        }
      }
    }
  }
}

// the wire of a hoop of radius rq (Q4) at azimuth index p, nv vertices
static void wire(int hy, int rq, int p, int nv) {
  const int sp = SIN[p & 1023], cp = SIN[(p + 256) & 1023];
  const int zk = (80 << 12) / rq;
  const int sk = 1024 / nv;
  for (int k = 0; k < nv; k++) {
    const int a = k * sk;
    const int sa = SIN[a], ca = SIN[(a + 256) & 1023];
    const int t1 = (rq * sa) >> 14;
    const int xq = (t1 * cp) >> 14;
    const int zq = (t1 * sp) >> 14;
    const int yq = ((((rq * ca) >> 14) * CPS) >> 14) + ((zq * SPS) >> 14);
    view(xq, hy + yq);
    VX[k] = vX;
    VY[k] = vY;
    VS[k] = 176 + ((zq * zk) >> 12);
  }
  VX[nv] = VX[0];
  VY[nv] = VY[0];
}

// the circle a bead at latitude index a sweeps round the shaft, nv vertices
static int ring(int hy, int rq, int a, int nv) {
  const int t1 = (rq * SIN[a & 1023]) >> 14;
  const int r = t1 < 0 ? -t1 : t1;
  const int cy = (((rq * SIN[(a + 256) & 1023]) >> 14) * CPS) >> 14;
  const int zk = (80 << 12) / (r < 16 ? 16 : r);
  const int sk = 1024 / nv;
  for (int k = 0; k < nv; k++) {
    const int q = k * sk;
    const int xq = (r * SIN[(q + 256) & 1023]) >> 14;
    const int zq = (r * SIN[q]) >> 14;
    view(xq, hy + cy + ((zq * SPS) >> 14));
    VX[k] = vX;
    VY[k] = vY;
    VS[k] = 176 + ((zq * zk) >> 12);
  }
  VX[nv] = VX[0];
  VY[nv] = VY[0];
  return r;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }

  const int ea = PFMath::ifloor(cant * K_IDX);
  ES = SIN[ea & 1023];
  EC = SIN[(ea + 256) & 1023];
  SCL = 16384 - PFMath::ifloor(cant * 8192.0f);
  // how bright the ghosts are: grows with the shaft's speed
  int gs = PFMath::ifloor(64.0f + (((om * INVWC) - 1.0f) * 100.0f));
  gs = clampi(gs, 60, 256);
  const int pidx = PFMath::ifloor(ph * K_IDX);
  const int ts = clampi(PFMath::ifloor(om * 9.0f), 0, 100);

  // the ground and its glow, which wanders across the panel on two slow clocks and shifts in colour on three more
  const int cxi = 32 + ((SIN[c4 >> 22] * 14) >> 14);
  const int cyi = 64 + ((SIN[c5 >> 22] * 22) >> 14);
  const int gk = 110 + (gs >> 1);
  const int gr0 = 14 + ((SIN[c3 >> 22] * 12) >> 14), gg0 = 36 + ((SIN[c2 >> 22] * 18) >> 14), gb0 = 84 + ((SIN[c6 >> 22] * 30) >> 14);
  for (int i = 0; i < 256; i++) {
    const int gl2 = GLOW[i] * gk;
    GRD[i * 3] = (uint8_t)(2 + ((gl2 * gr0) >> 16));
    GRD[i * 3 + 1] = (uint8_t)(4 + ((gl2 * gg0) >> 16));
    GRD[i * 3 + 2] = (uint8_t)(12 + ((gl2 * gb0) >> 16));
  }
  for (int x = 0; x < W; x++) DX2[x] = (x - cxi) * (x - cxi);
  for (int y = 0; y < H; y++) {
    const int dy = y - cyi;
    const int dy2 = dy * dy;
    int p = y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      int gi = (DX2[x] + dy2) >> 5;
      gi = gi > 255 ? 255 : gi;
      const int q = gi * 3;
      fb[p] = GRD[q];
      fb[p + 1] = GRD[q + 1];
      fb[p + 2] = GRD[q + 2];
    }
  }

  // the shaft, with a bar of light that turns down it
  {
    view(0, -56 * 16);
    const int x0 = vX, y0 = vY;
    view(0, 56 * 16);
    const int dx = vX - x0, dy = vY - y0;
    for (int j = 0; j <= NV; j++) {
      VX[j] = x0 + ((dx * j) / NV);
      VY[j] = y0 + ((dy * j) / NV);
      VS[j] = 190 + ((SIN[(pidx + j * 150) & 1023] * 60) >> 14);
    }
    stroke(NV, 150, 168, 198, 256, 1);
    for (int j = 0; j <= NV; j++) {
      VX[j] -= 5;
      VS[j] = 120 + ((SIN[(pidx + j * 150 + 90) & 1023] * 70) >> 14);
    }
    stroke(NV, 214, 226, 244, 256, 0);
    splat(x0, y0, 40, 170, 186, 214, 230, 0);
    splat(x0 + dx, y0 + dy, 44, 170, 186, 214, 230, 0);
  }

  for (int i = 0; i < NMAX; i++) {
    const float R = Rl[i];
    if (R < 2.5f) continue;
    const int rq = PFMath::ifloor(R * 16.0f);
    const int hy = PFMath::ifloor(Yl[i] * 16.0f) - 1024;
    const int fade = R >= 6.0f ? 256 : PFMath::ifloor(R * FADEK);
    const int pt = clampi(PFMath::ifloor((Yl[i] - 8.0f) * (255.0f / 112.0f)) + PFMath::ifloor(rn[i]), 0, 255);
    const int cr = PAL[pt * 3], cg = PAL[pt * 3 + 1], cb = PAL[pt * 3 + 2];
    const int wr = cr + (((255 - cr) * 90) >> 8), wg = cg + (((255 - cg) * 90) >> 8), wb = cb + (((255 - cb) * 90) >> 8);
    const int p0 = (pidx + OFF[i]) & 1023;
    const int nv = rq < 288 ? 16 : 32;  // a hoop under 18 LED is a 16-gon
    const int gsi = (gs * PFMath::ifloor(rg[i] * 256.0f)) >> 8;
    const int gk2 = (gsi * fade) >> 8;

    // how much the bead has been swinging: the swing lights its ghost sphere
    const int a0 = PFMath::ifloor(th[i] * K_IDX);
    const int alo = PFMath::ifloor(lo[i] * K_IDX);
    const int ahi = PFMath::ifloor(hi[i] * K_IDX);
    const int spread = ahi - alo;
    const int wob = clampi(PFMath::ifloor(ek[i] * 512.0f), 0, 256);
    WOB[i] = wob;

    // the ghost sphere: a disc with a bright rim, the hoop seen face on
    view(0, hy);
    const int rs = (rq * SCL) >> 14;
    disc(vX, vY, rs, cr, cg, cb,
         (((((gsi + 120) * fade) >> 8) * 175 >> 8) * (8 + ((wob * 248) >> 8))) >> 8,
         (((gk2 * 200) >> 8) * (96 + ((wob * 160) >> 8))) >> 8);

    // where the bead has lately been: a belt of rings from its lowest to its highest latitude, the live ring brightest
    if (spread > 4) {
      const int bg = wob;
      const bool small = rq < 320;  // a hoop under 20 LED gets one ring, in the middle of the band
      for (int j = 0; j < (small ? 1 : 2); j++) {
        const int rj = ring(hy, rq, small ? alo + (spread >> 1) : alo + spread * j, nv);
        const int rkj = rj >= 96 ? 256 : (rj * 256 / 96);
        stroke(nv, 255, 140, 36, (((((((rkj * bg) >> 8) * (96 + (gsi >> 1))) >> 8) * fade) >> 8) * 190) >> 8, small ? 1 : 2);
      }
    }
    const int rr = ring(hy, rq, a0, nv);
    const int rk = rr >= 96 ? 256 : (rr * 256 / 96);
    stroke(nv, 255, 160, 48, (((gk2 * rk) >> 8) * 230) >> 8, 1);

    // the wire: earlier phases fading behind the live one
    for (int t = nHoops > 4 ? 1 : 2; t >= 1; t--) {
      wire(hy, rq, (p0 - t * ts) & 1023, nv);
      stroke(nv, cr, cg, cb, (((gk2 * TK[t - 1]) >> 8) * 240) >> 8, 1);
    }
    wire(hy, rq, p0, nv);
    stroke(nv, wr, wg, wb, (fade * 235) >> 8, rq < 256 ? 1 : 2);
  }

  // beads
  for (int i = 0; i < NMAX; i++) {
    const float R = Rl[i];
    if (R < 2.5f) continue;
    const int rq = PFMath::ifloor(R * 16.0f);
    const int hy = PFMath::ifloor(Yl[i] * 16.0f) - 1024;
    const int fade = R >= 6.0f ? 256 : PFMath::ifloor(R * FADEK);
    const int a = PFMath::ifloor(th[i] * K_IDX) & 1023;
    const int sa = SIN[a], ca = SIN[(a + 256) & 1023];
    for (int t = nHoops > 4 ? 1 : 2; t >= 0; t--) {
      const int p = (pidx + OFF[i] - t * ts) & 1023;
      const int sp = SIN[p], cp = SIN[(p + 256) & 1023];
      const int t1 = (rq * sa) >> 14;
      const int xq = (t1 * cp) >> 14;
      const int zq = (t1 * sp) >> 14;
      const int yq = ((((rq * ca) >> 14) * CPS) >> 14) + ((zq * SPS) >> 14);
      view(xq, hy + yq);
      const int zn = (sa * sp) >> 14;  // depth, -16384 behind to 16384 in front
      const int sz = 46 + ((zn * 8) >> 14);
      const int sh = 214 + ((zn * 42) >> 14);
      if (t == 0) {
        splat(vX, vY, 72 + ((WOB[i] * 24) >> 8), 255, 110, 20, (fade * (50 + ((WOB[i] * 90) >> 8)) * sh >> 8) >> 8, 1);
        splat(vX, vY, sz + 14, 255, 150, 40, (fade * sh) >> 8, 2);
        splat(vX, vY, sz, 255, 214, 120, (fade * sh) >> 8, 2);
        splat(vX, vY, sz - 20, 255, 250, 226, (fade * sh) >> 8, 2);
      } else {
        splat(vX, vY, sz, 255, 170, 70, (((fade * sh) >> 8) * (96 >> t)) >> 8, 0);
      }
    }
  }

  // the collars
  for (int i = 0; i < NMAX; i++) {
    const float R = Rl[i];
    if (R < 2.5f) continue;
    const int hy = PFMath::ifloor(Yl[i] * 16.0f) - 1024;
    const int fade = R >= 6.0f ? 256 : PFMath::ifloor(R * FADEK);
    for (int q = -1; q <= 1; q++) {
      view(q * 20, hy);
      splat(vX, vY, 27, 220, 230, 246, fade, 0);
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    int p = y * W * 3;
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
  PFCanvas::present();
}
}  // namespace BeadHoop
