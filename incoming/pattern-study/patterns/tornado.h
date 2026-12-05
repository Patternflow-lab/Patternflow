// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tornado
// Author:  patternflow-lab
// Lineage: the supercell tornado and the swirl ratio of vortex chamber experiments (Ward 1972, Church et al. 1979, years from memory); the funnel as a rotating striped cylinder and the drawing original, pattern round 349
// Twin:    incoming/pattern-study/patterns/tornado.js (the JavaScript is the source of truth)
//
// The device's copy of Tornado, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm anywhere: setup() builds every table with integer arithmetic
// (a sine from Bhaskara's rational formula, an arcsine searched in it, a
// 64 by 64 hashed value noise, colour ramps by integer lerp), about 49 000
// hash calls once. A frame is built in a 24 KB buffer from PFMem and copied
// out through setPixel. Sky and plain cost one row colour and one noise read a
// LED; the cloud rows (68 of the 128) are worked out at every second LED, with
// four noise reads and a mix of two colours each, and averaged between. The
// funnel's 79 rows are worked out once a row (radius, centre, phases, from
// about twelve table reads), and a LED across the funnel costs one multiply
// for its place across the cylinder, four table reads for the stripes and the
// light, a noise read pair, two palette reads and one mix with what is behind.
// The dust skirt is drawn in pairs of LEDs. Debris and suction vortices touch
// only the LEDs inside their own sprites, and a flash adds one mix a LED over
// the whole frame for about a third of a second. The clocks are 32-bit
// integers counting microseconds that wrap by themselves. The statics come to
// 21.5 KB. On the board a frame costs about 7 ms at the opening and about 13
// ms at the dearest setting (five vortices, a wedge, full debris).

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Tornado {
const char* NAME = "Tornado";
const char* const KNOB_LABELS[4] = {"Vortices", "Funnel", "Debris", "Lean"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int YTOP = 34;
constexpr int YG = 112;
constexpr int HZ = 98;
constexpr int NR = YG - YTOP + 1;
constexpr int NP = 32;
constexpr int N1 = 7;
constexpr int BASE0 = 44;

// knobs, opening where the Lab opens them
float vortices = 1.0f;
float funnel = 2.0f;
float debris = 0.0f;
float lean = 0.06f;

// ---------------------------------------------------------------- tables
int16_t SIN[1024];       // Q14, 1024 steps a turn
int16_t AS[256];         // angle round the funnel by place across it
uint8_t ALPHA[256];      // thickness across the cylinder
uint8_t LIGHT[256];      // light across the cylinder
uint8_t STR1[256];       // stripes round the funnel
int16_t KERN[128];       // a suction vortex's cross-section
uint8_t SOFT[256];       // a soft ellipse
uint8_t SK[256];         // the dust skirt's cross-section
uint8_t SHP[32];         // the shaft's cross-section
uint8_t FLG[256];        // a flash's glow with distance
int PW0[NR], PW1[NR], PW2[NR], PW3[NR];
int EB[NR], RR[NR], SINPI[NR], TOPA[NR], DW[NR], VF[NR];
uint8_t LOWER[64];
uint8_t CB[H];
uint8_t TREEH[W];
uint8_t PALA[128 * 3];
uint8_t PALB[128 * 3];
uint8_t CR[64 * 3];
uint8_t ROWC[H * 3];
uint8_t DUSTR[64 * 3];
uint8_t TEX[64 * 64];

const int VRATE[4] = {1330, 1850, 990, 2360};
const int VTWK[4] = {5, -3, 8, -6};
const int VRHO[4] = {133, 102, 158, 118};
const int KIND[4][3] = {{34, 28, 30}, {76, 50, 36}, {144, 88, 50}, {28, 28, 38}};

// ---------------------------------------------------------------- state
bool inited = false;
int fq = 128, dq = 0, lq = 15;
int vs[4] = {0, 0, 0, 0};
uint32_t vph[4] = {0x00000000u, 0x55555555u, 0xaaaaaaaau, 0x3c3c3c3cu};
uint32_t cTop = 0x2a000000u, cG1 = 0x71c00000u, cG2 = 0x13000000u, cW1 = 0x5d000000u, cW2 = 0x0e000000u;
uint32_t cR1 = 0x39000000u, cSw = 0x48000000u, cPt = 0x21000000u, cSh = 0x66000000u, cRm = 0x7a000000u;
uint32_t rot1 = 0x30000000u, rot2 = 0x9c000000u, scA = 0x0d000000u, scB = 0xa0000000u, scD = 0x50000000u, scE = 0x31000000u;
int fwait = 2800000, fleft = 0, flash = 0, fx = 32, fy = 24;
int ds[NP];
uint32_t dth[NP];
int drho[NP], dom[NP], dvy[NP], dkind[NP];
uint8_t* fb = nullptr;  // the frame being built, from PFMem

int xcQ[NR], rq[NR], ivR[NR], ph1[NR], pu[NR], dmx[NR];
int vmod[W + 2];
int base[W + 1];
int cwk[33 * 3];
int ROWH[H * 3];
int sxQ[H], swQ[H], swI[H];

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int iabs(int a) { return a < 0 ? -a : a; }
static inline int smooth(int t) { return (t * t * (768 - 2 * t)) >> 16; }

static uint32_t isqrt64(uint64_t n) {
  uint64_t r = 0, bit = (uint64_t)1 << 62;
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
  return (uint32_t)r;
}

static void ramp(uint8_t* out, int n, const int (*keys)[4], int nk) {
  for (int i = 0; i < n; i++) {
    int k = 0;
    while (k < nk - 2 && i >= keys[k + 1][0]) k++;
    const int* a = keys[k];
    const int* b = keys[k + 1];
    const int t = ((i - a[0]) * 256) / (b[0] - a[0]);
    for (int c = 0; c < 3; c++) out[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8));
  }
}

static int hsh(int a, int b, int c) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)c * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

static int octave(int x, int y, int cw, int ch, int o) {
  const int nx = 64 / cw, ny = 64 / ch;
  const int ix = x / cw, iy = y / ch;
  const int fxx = ((x % cw) * 256) / cw, fyy = ((y % ch) * 256) / ch;
  const int sx = smooth(fxx), sy = smooth(fyy);
  const int v00 = hsh(ix, iy, o), v10 = hsh((ix + 1) % nx, iy, o), v01 = hsh(ix, (iy + 1) % ny, o), v11 = hsh((ix + 1) % nx, (iy + 1) % ny, o);
  const int top = v00 + (((v10 - v00) * sx) >> 8), bot = v01 + (((v11 - v01) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int q = i * (512 - i);
    const int v = (int)(((int64_t)262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  for (int i = 0; i < 256; i++) {
    const int t = 2 * i - 255;
    const int target = (t * 16384) / 255;
    int lo = -256, hi = 256;
    while (lo < hi) {
      const int m = (lo + hi) >> 1;
      if (SIN[m & 1023] >= target) hi = m;
      else lo = m + 1;
    }
    AS[i] = (int16_t)lo;
    const int isq = (int)isqrt64((uint64_t)(65025 - t * t));
    ALPHA[i] = (uint8_t)imin(255, (isq * 7) >> 2);
    const int dot = (t * 154 + isq * 205) >> 8;
    LIGHT[i] = (uint8_t)clampi(96 + ((dot * 160) >> 8), 64, 255);
  }
  for (int i = 0; i < 256; i++) {
    const int d1 = imin(i, 256 - i);
    const int d2 = iabs(i - 128);
    const int b1 = d1 < 44 ? smooth(((44 - d1) * 256) / 44) : 0;
    const int b2 = d2 < 20 ? smooth(((20 - d2) * 256) / 20) : 0;
    STR1[i] = (uint8_t)(255 - ((b1 * 150) >> 8) - ((b2 * 60) >> 8));
  }
  for (int i = 0; i < 128; i++) {
    int v = 0;
    if (i < 52) v -= (190 * smooth(((52 - i) * 256) / 52)) >> 8;
    const int dr = iabs(i - 64);
    if (dr < 16) v += (70 * smooth(((16 - dr) * 256) / 16)) >> 8;
    KERN[i] = (int16_t)v;
  }
  for (int i = 0; i < 256; i++) {
    const int o = 256 - i;
    SOFT[i] = (uint8_t)((o * o * 255) >> 16);
    SK[i] = (uint8_t)((smooth(imin(256, (o * 358) >> 8)) * 255) >> 8);
    FLG[i] = (uint8_t)((o * o * 255) >> 16);
  }
  for (int i = 0; i < 32; i++) {
    const int o = 32 - i;
    SHP[i] = (uint8_t)((o * o * 255) >> 10);
  }
  for (int r = 0; r < NR; r++) {
    const int om = 65536 - ((r * 65536) / (NR - 1));
    const int s = 65536 - om;
    PW1[r] = om;
    PW2[r] = ((om >> 1) * (om >> 1)) >> 14;
    PW3[r] = ((PW2[r] >> 1) * (om >> 1)) >> 14;
    PW0[r] = (int)isqrt64((uint64_t)om * 65536u);
    const int s2 = ((s >> 1) * (s >> 1)) >> 14;
    EB[r] = (2 * s2 + (((s2 >> 1) * (s >> 1)) >> 14)) / 3;
    RR[r] = (r * 256) / (NR - 1);
    const int q = r * (NR - 1 - r);
    SINPI[r] = (int)(((int64_t)262144 * q) / (5 * (NR - 1) * (NR - 1) - 4 * q));
    TOPA[r] = r < 16 ? smooth((r * 256) / 16) : 256;
    DW[r] = (smooth(clampi(((RR[r] + 60) * 256) / 230, 0, 256)) * 256) >> 8;
    VF[r] = smooth(clampi(((RR[r] - 26) * 256) / 84, 0, 256));
  }
  for (int k = 0; k < 64; k++) LOWER[k] = (uint8_t)(k < 24 ? ((24 - k) * (24 - k) * 10) / 576 : 0);
  for (int y = 0; y < H; y++) CB[y] = (uint8_t)(6 + imin(y, 14) + (y > 14 ? imin(y - 14, 10) >> 1 : 0));

  static const int KA[3][4] = {{0, 92, 102, 116}, {56, 160, 174, 180}, {127, 246, 249, 240}};
  static const int KB[3][4] = {{0, 30, 22, 20}, {56, 84, 60, 44}, {127, 150, 112, 82}};
  static const int KC[5][4] = {{0, 30, 32, 52}, {16, 54, 58, 74}, {30, 74, 88, 84}, {46, 104, 124, 102}, {63, 158, 176, 142}};
  static const int KR[7][4] = {{0, 48, 56, 70}, {26, 52, 62, 62}, {48, 60, 76, 68}, {70, 76, 92, 76}, {97, 128, 140, 104}, {98, 66, 66, 46}, {127, 34, 32, 26}};
  static const int KD[3][4] = {{0, 66, 50, 40}, {30, 112, 84, 62}, {63, 168, 136, 104}};
  ramp(PALA, 128, KA, 3);
  ramp(PALB, 128, KB, 3);
  ramp(CR, 64, KC, 5);
  ramp(ROWC, H, KR, 7);
  ramp(DUSTR, 64, KD, 3);
  for (int y = HZ; y < H; y++) {
    const int m = 256 + ((SIN[(9000 / (y - HZ + 8)) & 1023] * 22) >> 14);
    for (int c = 0; c < 3; c++) ROWC[y * 3 + c] = (uint8_t)((ROWC[y * 3 + c] * m) >> 8);
  }
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) {
      const int t = (octave(x, y, 16, 8, 1) * 128 + octave(x, y, 8, 4, 2) * 80 + octave(x, y, 4, 2, 3) * 48) >> 8;
      TEX[y * 64 + x] = (uint8_t)clampi(128 + (((t - 128) * 3) >> 1), 0, 255);
    }
  for (int x = 0; x < W; x++) TREEH[x] = (uint8_t)(2 + (hsh(x >> 1, 7, 9) % 3));
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &vortices, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &funnel, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &debris, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &lean, -1.0f, 1.0f, 2.0f / 48.0f);

  if (!inited) {
    // the debris, scattered once: four draws a piece
    for (int k = 0; k < NP; k++) {
      const uint32_t a = esp_random(), b = esp_random(), c = esp_random(), d = esp_random();
      const uint32_t u = a >> 16;
      ds[k] = (int)((u * u) >> 16);
      dth[k] = b;
      drho[k] = 270 + (int)(((c >> 16) * 180u) >> 16);
      dom[k] = 773 + (int)(((c & 0xffffu) * 1375u) >> 16);
      dvy[k] = 600 + (int)(((d >> 16) * 1800u) >> 16);
      dkind[k] = (int)(d & 3u);
    }
  }
  const int nv = PFMath::ifloor(vortices + 0.5f);
  fq = PFMath::ifloor(funnel * 64.0f + 0.5f);
  dq = PFMath::ifloor(debris * 256.0f + 0.5f);
  lq = PFMath::ifloor(lean * 256.0f + 0.5f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  cTop += us * 81u;
  cG1 += us * 116u;
  cG2 += us * 47u;
  cW1 += us * 588u;
  cW2 += us * 1048u;
  cR1 += us * 810u;
  cSw += us * 148u;
  cPt += us * 70u;
  cSh += us * 100u;
  cRm += us * 187u;
  rot1 += us * (uint32_t)(1100 + ((SIN[cRm >> 22] * 420) >> 14));
  rot2 += us * (uint32_t)(470 + ((SIN[((cRm >> 22) + 300u) & 1023u] * 180) >> 14));
  scA += us * 40u;
  scB -= us * 74u;
  scD += us * 160u;
  scE -= us * 55u;
  for (int k = 0; k < 4; k++) vph[k] += us * (uint32_t)VRATE[k];

  // suction vortices fade in and out over half a second
  const int step = (int)(us / 1953u);
  for (int k = 0; k < 4; k++) {
    const int target = k < nv - 1 ? 256 : 0;
    int v = vs[k];
    if (!inited) v = target;
    else if (v < target) v = imin(target, v + step);
    else if (v > target) v = imax(target, v - step);
    vs[k] = v;
  }
  inited = true;

  // lightning
  fwait -= (int)us;
  if (fwait <= 0) {
    if (fleft == 0) {
      const uint32_t a = esp_random(), b = esp_random();
      fx = 6 + (int)(((a >> 16) * 52u) >> 16);
      fy = 12 + (int)(((a & 0xffffu) * 22u) >> 16);
      fleft = 1 + (int)((b >> 20) % 3u);
      flash = 65535;
    } else {
      flash = 45000;
    }
    fleft--;
    fwait = fleft > 0 ? 70000 + (int)(esp_random() >> 26) * 800 : 2500000 + (int)(esp_random() >> 12) * 11;
  }
  flash -= (int)(((uint64_t)flash * (uint64_t)(us < 90000u ? us : 90000u)) / 90000u);

  // debris
  for (int k = 0; k < NP; k++) {
    dth[k] += us * (uint32_t)dom[k];
    const int s = ds[k];
    const int q = (int)(((int64_t)dvy[k] * (int64_t)us) / 1000000);
    const int dsx = (q * (26214 + s)) >> 16;
    if (s + dsx >= 65536) {
      const uint32_t a = esp_random(), b = esp_random();
      ds[k] = (int)(a >> 22);
      dth[k] = b;
      drho[k] = 270 + (int)((((a >> 10) & 255u) * 180u) >> 8);
    } else {
      ds[k] = s + dsx;
    }
  }
}

// ---------------------------------------------------------------- draw
static inline void mixPx(int p, int r, int g, int b, int a) {
  fb[p] = (uint8_t)(fb[p] + (((r - fb[p]) * a) >> 8));
  fb[p + 1] = (uint8_t)(fb[p + 1] + (((g - fb[p + 1]) * a) >> 8));
  fb[p + 2] = (uint8_t)(fb[p + 2] + (((b - fb[p + 2]) * a) >> 8));
}

static void blob(int cx, int cy, int hl, int hh, int alpha, int r, int g, int b) {
  const int ihl = 65536 / hl, ihh = 65536 / hh;
  const int x0 = imax(0, (cx - hl) >> 8), x1 = imin(W - 1, (cx + hl) >> 8);
  const int y0 = imax(0, (cy - hh) >> 8), y1 = imin(H - 1, (cy + hh) >> 8);
  for (int y = y0; y <= y1; y++) {
    const int dy = iabs(((y << 8) + 128 - cy) * ihh) >> 8;
    const int dy2 = (dy * dy) >> 8;
    if (dy2 >= 256) continue;
    for (int x = x0; x <= x1; x++) {
      const int dx = iabs(((x << 8) + 128 - cx) * ihl) >> 8;
      const int d2 = ((dx * dx) >> 8) + dy2;
      if (d2 >= 256) continue;
      mixPx((y * W + x) * 3, r, g, b, (SOFT[d2] * alpha) >> 8);
    }
  }
}

static void pieces(bool front, int np) {
  const int ss = 200 + ((dq * 150) >> 8);
  const int skx = 1536 + dq * 8;
  const int fl = flash >> 8;
  for (int k = 0; k < np; k++) {
    const int s = ds[k];
    const int th = (int)(dth[k] >> 22);
    const int sn = SIN[th], c = SIN[(th + 256) & 1023];
    if ((c > 0) != front) continue;
    const int yb = YG - 4 - ((s * 68) >> 16);
    const int r = clampi(yb - YTOP, 0, NR - 1);
    const int rad = ((rq[r] * drho[k]) >> 8) + ((((65536 - s) >> 4) * skx) >> 12);
    const int px = xcQ[r] + ((rad * sn) >> 14);
    const int py = (yb << 8) + 128 + ((((rad * c) >> 14) * 46) >> 8);
    const int hf = 256 - (((s >> 8) * (s >> 8)) >> 8);
    const int kind = dkind[k];
    int hh = ((360 + 70 * kind) * ss) >> 8;
    int al = front ? 250 : 120;
    if (!front) hh = (hh * 218) >> 8;
    al = (al * hf) >> 8;
    int cr = KIND[kind][0], cg = KIND[kind][1], cb = KIND[kind][2];
    if (fl) {
      const int f = (fl * 150) >> 8;
      cr += ((226 - cr) * f) >> 8;
      cg += ((238 - cg) * f) >> 8;
      cb += ((255 - cb) * f) >> 8;
    }
    blob(px, py, (hh * 300) >> 8, hh, al, cr, cg, cb);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !fb) {
    PFCanvas::present();
    return;
  }
  const int fl8 = flash >> 8;
  const int flF = (fl8 * 190) >> 8;

  // ---- the funnel, row by row: centre, radius, phases
  int vsum = 0;
  for (int k = 0; k < 4; k++) vsum += vs[k];
  const int xTop = 8192 + ((768 * SIN[cTop >> 22]) >> 14) - lq * 12;
  const int xG = 8192 + lq * 24 + ((1792 * SIN[cG1 >> 22]) >> 14) + ((1024 * SIN[cG2 >> 22]) >> 14);
  int w0, w1, w2, w3;
  {
    // weights of the four profiles, rope (0) to classic (128) to wedge (256)
    const bool a = fq >= 128;
    const int t = a ? (fq - 128) * 2 : fq * 2;
    static const int A0[4] = {0, 0, 56, 200}, B0[4] = {0, 40, 216, 0};
    static const int A1[4] = {0, 40, 216, 0}, B1[4] = {170, 86, 0, 0};
    const int* A = a ? A1 : A0;
    const int* B = a ? B1 : B0;
    w0 = A[0] + (((B[0] - A[0]) * t) >> 8);
    w1 = A[1] + (((B[1] - A[1]) * t) >> 8);
    w2 = A[2] + (((B[2] - A[2]) * t) >> 8);
    w3 = A[3] + (((B[3] - A[3]) * t) >> 8);
  }
  const int rTop = 2560 + 22 * fq, rBot = 410 + ((fq * fq * 2150) >> 16);
  const int widen = 256 + ((vsum * 256) >> 10);
  const int amp = 60 + ((vsum * 900) >> 10);
  const int aw1 = 563 - ((fq * 300) >> 8);
  const int aw2 = (aw1 * 154) >> 8;
  const int rotA = (int)(rot1 >> 22), rotB = (int)(rot2 >> 22);
  const int pitch = (SIN[cPt >> 22] * 90) >> 14;
  const int dust = 190 + ((dq * 66) >> 8);
  const int yoff = (int)(scE >> 26);
  const int cr1 = (int)(cR1 >> 22), cw1 = (int)(cW1 >> 22), cw2 = (int)(cW2 >> 22), csw = (int)(cSw >> 22);
  for (int r = 0; r < NR; r++) {
    const int P = (w0 * PW0[r] + w1 * PW1[r] + w2 * PW2[r] + w3 * PW3[r]) >> 8;
    int rad = rBot + (((rTop - rBot) * P) >> 16);
    rad = (rad * widen) >> 8;
    const int wob = (SIN[(cr1 + r * 13) & 1023] * amp + SIN[(cr1 * 2 + r * 29 + 300) & 1023] * ((amp * 90) >> 8)) >> 14;
    rad += (wob * (77 + ((RR[r] * 179) >> 8))) >> 8;
    if (rad < 410) rad = 410;
    if (rad > 8192) rad = 8192;
    rq[r] = rad;
    const int bow = (lq * 6 * SINPI[r]) >> 14;
    const int wig = (((SIN[(cw1 + r * 9) & 1023] * aw1 + SIN[(cw2 + r * 21) & 1023] * aw2) >> 14) * (51 + ((RR[r] * 205) >> 8))) >> 8;
    xcQ[r] = xTop + (((xG - xTop) * EB[r]) >> 16) + bow + wig;
    ivR[r] = (127 * 65536) / rad;
    const int sway = (SIN[(csw + r * 7) & 1023] * ((RR[r] * 60) >> 8)) >> 14;
    const int pit = (pitch * RR[r]) >> 8;
    ph1[r] = (-(rotA + sway + pit) * N1) & 1023;
    pu[r] = (-(rotB + (sway >> 1) + (pit >> 1))) & 1023;
    dmx[r] = (dq * DW[r]) >> 8;
  }

  // ---- sky, cloud, shaft, trees, plain
  const int oA = (int)(scA >> 26), fA = (int)((scA >> 18) & 255u);
  const int oB = (int)(scB >> 26), fB = (int)((scB >> 18) & 255u);
  const int xtl = xTop >> 8;
  const int lm = 8 + ((fq * 16) >> 8) + ((vsum * 20) >> 10);
  for (int x = 0; x <= W; x++) {
    const int k = x > xtl ? x - xtl : xtl - x;
    base[x] = BASE0 + ((LOWER[k > 63 ? 63 : k] * lm) >> 4) + ((TEX[58 * 64 + ((x + oB) & 63)] - 128) >> 4);
  }
  // dust in the air: the low sky and the plain mix toward a brown haze
  for (int y = 0; y < H; y++) {
    const int ha = y < 56 ? 0 : (dq * (y < HZ ? ((y - 56) * 150) / 42 : imax(150 - (y - HZ) * 3, 70))) >> 8;
    ROWH[y * 3] = ROWC[y * 3] + (((104 - ROWC[y * 3]) * ha) >> 8);
    ROWH[y * 3 + 1] = ROWC[y * 3 + 1] + (((78 - ROWC[y * 3 + 1]) * ha) >> 8);
    ROWH[y * 3 + 2] = ROWC[y * 3 + 2] + (((58 - ROWC[y * 3 + 2]) * ha) >> 8);
  }
  for (int y = 0; y < H; y++) {
    const int ra = (y & 63) * 64, rb = ((y + 29) & 63) * 64;
    if (y >= 68) {
      for (int x = 0, p = y * W * 3; x < W; x++, p += 3) {
        const int m = y < HZ ? (TEX[ra + ((x + oA) & 63)] - 128) >> 4 : (TEX[(((y - HZ) * 3) & 63) * 64 + ((x * 2 + 17) & 63)] - 128) >> 4;
        fb[p] = (uint8_t)(ROWH[y * 3] + m);
        fb[p + 1] = (uint8_t)(ROWH[y * 3 + 1] + m);
        fb[p + 2] = (uint8_t)(ROWH[y * 3 + 2] + m);
      }
      continue;
    }
    // the cloud, worked out at every second LED and averaged between
    for (int i = 0; i <= 32; i++) {
      const int x = i * 2;
      const int q = i * 3;
      const int a0 = TEX[ra + ((x + oA) & 63)];
      if (y >= 24 && base[x] - y < -7) {
        const int m = (a0 - 128) >> 4;
        cwk[q] = ROWH[y * 3] + m;
        cwk[q + 1] = ROWH[y * 3 + 1] + m;
        cwk[q + 2] = ROWH[y * 3 + 2] + m;
        continue;
      }
      const int a1 = TEX[ra + ((x + oA + 1) & 63)];
      const int b0 = TEX[rb + ((x + oB) & 63)], b1 = TEX[rb + ((x + oB + 1) & 63)];
      const int ta = a0 + (((a1 - a0) * fA) >> 8), tb = b0 + (((b1 - b0) * fB) >> 8);
      int t = (ta * 150 + tb * 106) >> 8;
      t = clampi(128 + (((t - 128) * 3) >> 1), 0, 255);
      const int d = base[x] - y + ((t - 128) >> 5);
      int ci = ((t * 30) >> 8) + CB[y];
      if (d < 12) ci -= (12 - d) * 2;
      ci = clampi(ci, 0, 63) * 3;
      int r = CR[ci], g = CR[ci + 1], b = CR[ci + 2];
      if (y >= 24) {
        const int a = clampi(128 + d * 40, 0, 255);
        const int m = (ta - 128) >> 4;
        const int sr = ROWH[y * 3] + m, sg = ROWH[y * 3 + 1] + m, sb = ROWH[y * 3 + 2] + m;
        r = sr + (((r - sr) * a) >> 8);
        g = sg + (((g - sg) * a) >> 8);
        b = sb + (((b - sb) * a) >> 8);
      }
      cwk[q] = r;
      cwk[q + 1] = g;
      cwk[q + 2] = b;
    }
    for (int x = 0, p = y * W * 3; x < W; x++, p += 3) {
      const int q = (x >> 1) * 3;
      if (x & 1) {
        fb[p] = (uint8_t)((cwk[q] + cwk[q + 3]) >> 1);
        fb[p + 1] = (uint8_t)((cwk[q + 1] + cwk[q + 4]) >> 1);
        fb[p + 2] = (uint8_t)((cwk[q + 2] + cwk[q + 5]) >> 1);
      } else {
        fb[p] = (uint8_t)cwk[q];
        fb[p + 1] = (uint8_t)cwk[q + 1];
        fb[p + 2] = (uint8_t)cwk[q + 2];
      }
    }
  }
  {
    // the shaft: a slanted pale beam at the right that lights the sky, the trees' backdrop and a patch of plain
    const int sw = (SIN[cSh >> 22] * 768) >> 14;
    for (int y = 44; y < H; y++) {
      sxQ[y] = 53 * 256 - (y - 44) * 46 + sw;
      swQ[y] = 768 + (y - 44) * 56;
      swI[y] = (32 * 65536) / swQ[y];
    }
    for (int y = 44; y < H; y++) {
      const int sv = y < 70 ? smooth(((y - 44) * 256) / 26) : (y < 114 ? 256 : 256 - ((y - 114) * 14));
      const int x0 = imax(0, (sxQ[y] - swQ[y]) >> 8), x1 = imin(W - 1, (sxQ[y] + swQ[y]) >> 8);
      for (int x = x0; x <= x1; x++) {
        const int dd = iabs((x << 8) + 128 - sxQ[y]);
        if (dd >= swQ[y]) continue;
        const int a = (SHP[(dd * swI[y]) >> 16] * sv) >> 8;
        const int p = (y * W + x) * 3;
        fb[p] = (uint8_t)imin(255, fb[p] + ((a * 70) >> 8));
        fb[p + 1] = (uint8_t)imin(255, fb[p + 1] + ((a * 68) >> 8));
        fb[p + 2] = (uint8_t)imin(255, fb[p + 2] + ((a * 48) >> 8));
      }
    }
    for (int x = 0; x < W; x++)
      for (int y = HZ - TREEH[x]; y < HZ; y++) {
        const int p = (y * W + x) * 3;
        fb[p] = 46;
        fb[p + 1] = 58;
        fb[p + 2] = 46;
      }
  }
  if (fl8) {
    // lightning in the cloud base, and a little of it on everything
    const int amb = fl8 >> 3;
    for (int y = 0; y < H; y++) {
      const int ay = (y > fy ? y - fy : fy - y) * 2;
      for (int x = 0; x < W; x++) {
        const int p = (y * W + x) * 3;
        int g = amb;
        if (y < 72) {
          const int ax = x > fx ? x - fx : fx - x;
          const int dd = (ax > ay ? ax : ay) + ((ax > ay ? ay : ax) >> 1);
          const int i = dd * 6 > 255 ? 255 : dd * 6;
          g += (((FLG[i] * fl8) >> 8) * (96 + fb[p + 1])) >> 8;
        }
        if (g > 255) g = 255;
        mixPx(p, 214, 230, 255, g);
      }
    }
  }

  // ---- debris behind, the funnel, the dust, debris in front
  const int np = 14 + ((dq * 18) >> 8);
  pieces(false, np);

  const bool nvis = vsum > 0;
  for (int r = 0; r < NR; r++) {
    const int y = YTOP + r;
    const int xcq = xcQ[r], rad = rq[r], iv = ivR[r], dm = dmx[r];
    const int x0 = imax(0, (xcq - rad) >> 8), x1 = imin(W - 1, (xcq + rad) >> 8);
    if (nvis) {
      for (int x = x0; x <= x1 + 1; x++) vmod[x] = 0;
      for (int k = 0; k < 4; k++) {
        const int v = vs[k];
        if (!v) continue;
        const int th = (int)(((vph[k] >> 22) + (uint32_t)(r * VTWK[k] + 4096)) & 1023u);
        const int sn = SIN[th], cs = SIN[(th + 256) & 1023];
        const int rho = VRHO[k] + ((SIN[((((int)(vph[(k + 2) & 3] >> 22)) * 3) + k * 200) & 1023] * 26) >> 14);
        const int cx = xcq + ((((rad * rho) >> 8) * sn) >> 14);
        const int wq = ((rad * 90) >> 8) + 300;
        const int am = ((((100 + ((156 * (cs > 0 ? cs : 0)) >> 14)) * v) >> 8) * VF[r]) >> 8;
        const int inw = (64 * 65536) / wq;
        const int a0 = imax(x0, (cx - ((5 * wq) >> 2)) >> 8) & ~1, a1 = imin(x1, (cx + ((5 * wq) >> 2)) >> 8);
        for (int x = a0; x <= a1; x += 2) {
          const int dd = iabs((x << 8) + 256 - cx);
          const int i = (dd * inw) >> 16;
          if (i < 128) {
            const int m = (KERN[i] * am) >> 8;
            vmod[x] += m;
            vmod[x + 1] += m;
          }
        }
      }
    }
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) + 128 - xcq;
      if (dx <= -rad || dx >= rad) continue;
      const int idx = ((dx * iv) >> 16) + 128;
      const int al = (ALPHA[idx] * TOPA[r]) >> 8;
      if (al == 0) continue;
      const int an = AS[idx];
      const int s1 = STR1[((an * N1 + ph1[r]) & 1023) >> 2];
      const int u = (an + pu[r]) & 1023;
      const int tr = ((u >> 4) << 6) + ((r + yoff) & 63);
      const int n0 = TEX[tr], n1 = TEX[(tr + 64) & 4095];
      const int nz = n0 + (((n1 - n0) * ((u & 15) << 4)) >> 8);
      const int str = (s1 * 5 + nz * 3) >> 3;
      int sh = (LIGHT[idx] * (16 + ((str * 240) >> 8))) >> 8;
      if (nvis) sh = clampi(sh + vmod[x], 0, 255);
      const int pi = (sh >> 1) * 3;
      int cr = PALA[pi], cg = PALA[pi + 1], cb = PALA[pi + 2];
      if (dm) {
        cr += ((PALB[pi] - cr) * dm) >> 8;
        cg += ((PALB[pi + 1] - cg) * dm) >> 8;
        cb += ((PALB[pi + 2] - cb) * dm) >> 8;
      }
      if (flF) {
        cr += ((226 - cr) * flF) >> 8;
        cg += ((238 - cg) * flF) >> 8;
        cb += ((255 - cb) * flF) >> 8;
      }
      const int p = (y * W + x) * 3;
      if (al >= 250) {
        fb[p] = (uint8_t)cr;
        fb[p + 1] = (uint8_t)cg;
        fb[p + 2] = (uint8_t)cb;
      } else {
        mixPx(p, cr, cg, cb, al);
      }
    }
  }

  {
    // the dust skirt, from 30 to 54 rows above the ground to 9 below it
    const int hw0 = imin(8192, 2304 + 20 * fq + 12 * dq + 8 * vsum);
    const int rise = 30 + ((dq * 12) >> 8);
    const int dsc = (int)(scD >> 26), dfr = (int)((scD >> 18) & 255u);
    for (int rr = 0; rr < rise + 10; rr++) {
      const int y = YG - rise + rr;
      const int r = clampi(y - YTOP, 0, NR - 1);
      int sh, av;
      if (rr <= rise) {
        const int t = (rr * 256) / rise;
        sh = 56 + ((smooth(t) * 200) >> 8);
        av = rr < 18 ? smooth((rr * 256) / 18) : 256;
      } else {
        const int t = ((rr - rise) * 256) / 9;
        sh = 256 - ((t * 110) >> 8);
        av = 256 - ((t * t) >> 8);
      }
      const int hw = imax((hw0 * sh) >> 8, (rq[r] * 300) >> 8);
      const int xcg = xcQ[r];
      const int inv = (255 * 65536) / hw;
      const int x0 = imax(0, (xcg - hw) >> 8) & ~1, x1 = imin(W - 1, (xcg + hw) >> 8);
      const int rl = (rr * 60) / rise;
      for (int x = x0; x <= x1; x += 2) {
        const int dd = iabs((x << 8) + 256 - xcg);
        if (dd >= hw) continue;
        const int a = SK[(dd * inv) >> 16];
        const bool left = x < (xcg >> 8);
        const int q = (dd >> 7) + dsc + (left ? 23 : 0);
        const int row = ((y * 2 + (left ? 17 : 0)) & 63) * 64;
        const int n0 = TEX[row + (q & 63)], n1 = TEX[row + ((q + 1) & 63)];
        const int n = n0 + (((n1 - n0) * dfr) >> 8);
        const int am = clampi((n - 50) * 2 + (a >> 1), 0, 255);
        int al = (((a * am) >> 8) * av) >> 8;
        al = (al * dust) >> 8;
        if (al == 0) continue;
        const int ci = clampi(((n * 3) >> 2) + rl - 20, 0, 63) * 3;
        int cr = DUSTR[ci], cg = DUSTR[ci + 1], cb = DUSTR[ci + 2];
        if (flF) {
          cr += ((226 - cr) * (flF >> 1)) >> 8;
          cg += ((238 - cg) * (flF >> 1)) >> 8;
          cb += ((255 - cb) * (flF >> 1)) >> 8;
        }
        mixPx((y * W + x) * 3, cr, cg, cb, al);
        mixPx((y * W + x + 1) * 3, cr, cg, cb, al);
      }
    }
  }
  pieces(true, np);

  for (int y = 0, p = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  PFCanvas::present();
}
}  // namespace Tornado
