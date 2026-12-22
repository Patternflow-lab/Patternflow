// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Half Twist
// Author:  patternflow-lab
// Lineage: the one-sided band (August Moebius and Johann Listing, 1858, from memory) and the classic demonstration of cutting it along its length; the rendering is original: a depth buffer of ruled-surface triangles at twice the LED resolution with colours worked out at the corners
// Twin:    incoming/pattern-study/patterns/half-twist.js (the JavaScript is the source of truth)
//
// The device's copy of Half Twist, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame builds 97 rows of the ring, 97 sines and cosines read from a
// 1024-step table with one blend, then walks the pieces row by row keeping two
// rows of corners (position, depth, colour from the normal, one inverse square
// root by a bit trick and one division each). A triangle fills a 128 by 256
// depth buffer (16 bits) and three 8-bit colour planes: on each sample row it
// works out from the three corner weights where the run of covered samples
// starts and ends, then steps the run with adds. 8192 LEDs then take four
// samples each, and an LED with no sample under it reads the ground from a
// 24 KB table. The buffers come from PFMem in setup(), 184 KB; the statics are
// 11 KB. No libm call runs after setup(), nothing is allocated, and the clocks
// are phases in turns that wrap by themselves. The drift is sums of sines, not
// random numbers, so the JavaScript and this file walk the same path.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HalfTwist {
const char* NAME = "Half Twist";
const char* const KNOB_LABELS[4] = {"Half Turns", "Cuts", "Width", "Tumble"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int SS = 2;
constexpr int SW = FRAME_W * SS;
constexpr int SH = FRAME_H * SS;
constexpr int NS = 48;              // rows in one lap of the ring
constexpr int NR = 2 * NS + 1;      // two laps kept, for the bands that go round twice
constexpr int ND = 20;              // slow wanderers
constexpr float K_TAU = 6.28318530718f;

// knobs, opening where the Lab opens them
float turns = 1.0f;
float cuts = 2.0f;
float width = 0.3f;
float tumble = 0.06f;

struct Piece { float vc, w; int laps; };
struct Cfg { int key; bool odd; int n; Piece p[3]; };

float SINT[1026];               // sine in turns, 1024 steps and two to spare
float CT[NS], ST[NS];
float ph[ND][3], rate[ND][3], dof[ND];
float spin, r2, r3, r4, y2, y3, w1c, w2c, d1c, d2c, br, br2, hu, hv;
float kk, kFrom, tr, ease, sep, seamK;
int kt, ct;
bool opened = false;
Cfg cfgA, cfgB;
float rC[NR * 3], rE[NR * 3], rdC[NR * 3], rdE[NR * 3];
float va[42], vb[42];
uint16_t* zb = nullptr;
uint8_t* sr = nullptr;
uint8_t* sg = nullptr;
uint8_t* sb = nullptr;
uint8_t* bg = nullptr;           // the ground, three bytes an LED

// the frame's light and face colours
float KX, KY, KZ, HX, HY, HZ, EXPO;
float FA[3], FB[3];
constexpr float FL = 0.88903f;      // 1 / sqrt(0.7^2 + 0.3^2 + 0.45^2)
constexpr float FX = 0.7f * FL, FY = -0.3f * FL, FZ = 0.45f * FL;
constexpr float CORAL[3] = {1.0f, 0.52f, 0.22f}, GOLD[3] = {1.0f, 0.68f, 0.16f}, ROSE[3] = {1.0f, 0.38f, 0.32f};
constexpr float TEAL[3] = {0.05f, 0.66f, 0.74f}, AQUA[3] = {0.05f, 0.74f, 0.62f}, AZURE[3] = {0.1f, 0.46f, 0.86f};
constexpr float SEAMC[3] = {255.0f, 238.0f, 178.0f};

inline float rsq(float x) {
  union { float f; uint32_t i; } u;
  u.f = x;
  u.i = 0x5f3759dfu - (u.i >> 1);
  return u.f * (1.5f - 0.5f * x * u.f * u.f);
}
inline float sinC(float x) {
  x -= (float)PFMath::ifloor(x);
  const float f = x * 1024.0f;
  const int i = (int)f;
  const float t = f - (float)i;
  return SINT[i] + (SINT[i + 1] - SINT[i]) * t;
}
inline float cosC(float x) { return sinC(x + 0.25f); }
inline float clampf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
inline float fmx(float a, float b) { return a > b ? a : b; }
inline float fmn(float a, float b) { return a < b ? a : b; }
inline float wrap1(float v, float r) { v += r; return v >= 1.0f ? v - 1.0f : v < 0.0f ? v + 1.0f : v; }
inline void mix3(float* o, const float* a, const float* b, float t) {
  for (int i = 0; i < 3; i++) o[i] = a[i] + (b[i] - a[i]) * t;
}

void makeCfg(Cfg& c, int k, int cc) {
  c.odd = (k & 1) == 1;
  if (cc == 0) {
    c.key = 0; c.n = 1;
    c.p[0] = {0.0f, 1.0f, 1};
  } else if (cc == 1) {
    c.key = c.odd ? 1 : 2;
    if (c.odd) { c.n = 1; c.p[0] = {0.5f, 0.5f, 2}; }
    else { c.n = 2; c.p[0] = {0.5f, 0.5f, 1}; c.p[1] = {-0.5f, 0.5f, 1}; }
  } else {
    c.key = c.odd ? 3 : 4;
    if (c.odd) { c.n = 2; c.p[0] = {0.0f, 1.0f / 3.0f, 1}; c.p[1] = {2.0f / 3.0f, 1.0f / 3.0f, 2}; }
    else { c.n = 3; c.p[0] = {0.0f, 1.0f / 3.0f, 1}; c.p[1] = {2.0f / 3.0f, 1.0f / 3.0f, 1}; c.p[2] = {-2.0f / 3.0f, 1.0f / 3.0f, 1}; }
  }
}

void setup() {
  for (int i = 0; i < 1026; i++) SINT[i] = sinf((float)i * (K_TAU / 1024.0f));
  for (int i = 0; i < NS; i++) {
    CT[i] = cosf((float)i * (K_TAU / (float)NS));
    ST[i] = sinf((float)i * (K_TAU / (float)NS));
  }
  static const float DP[11] = {26.2f, 35.8f, 46.6f, 59.4f, 74.2f, 87.8f, 106.6f, 123.4f, 143.8f, 167.8f, 194.6f};
  for (int n = 0; n < ND; n++)
    for (int j = 0; j < 3; j++) {
      rate[n][j] = 1.0f / DP[(n * 5 + j * 3 + (n >> 2)) % 11];
      const float v = 0.381966f * (float)(n * 3 + j + 1);
      ph[n][j] = v - (float)PFMath::ifloor(v);
    }
  // the opening picture: tip and roll of the ring set, drift at rest
  ph[0][0] = 0.75f; ph[0][1] = 0.0f; ph[0][2] = 0.0f;
  ph[1][0] = 0.1f; ph[1][1] = 0.0f; ph[1][2] = 0.0f;
  for (int n = 2; n < 4; n++) ph[n][0] = ph[n][1] = ph[n][2] = 0.0f;
  spin = 0.37f; r2 = 0.1f; r3 = 0.6f; r4 = 0.3f; y2 = 0.8f; y3 = 0.2f; w1c = 0.45f; w2c = 0.9f;
  d1c = 0.15f; d2c = 0.7f; br = 0.0f; br2 = 0.25f; hu = 0.0f; hv = 0.0f;
  kk = kFrom = 1.0f; kt = 1; ct = 2; tr = 1.0f; ease = 1.0f; sep = 1.0f; seamK = 1.0f;
  makeCfg(cfgA, 1, 2);
  makeCfg(cfgB, 1, 2);
  zb = (uint16_t*)PFMem::alloc((size_t)SW * SH * sizeof(uint16_t));
  sr = (uint8_t*)PFMem::alloc((size_t)SW * SH);
  sg = (uint8_t*)PFMem::alloc((size_t)SW * SH);
  sb = (uint8_t*)PFMem::alloc((size_t)SW * SH);
  bg = (uint8_t*)PFMem::alloc((size_t)FRAME_W * FRAME_H * 3);
  if (bg) {
    // the ground: deep indigo, a little lighter toward the middle
    for (int y = 0; y < FRAME_H; y++) {
      const float dy = ((float)y + 0.5f - 64.0f) / 64.0f;
      for (int x = 0; x < FRAME_W; x++) {
        const float dx = ((float)x + 0.5f - 32.0f) / 32.0f;
        const float g = expf(-1.12f * (dx * dx + dy * dy));
        const int i = (y * FRAME_W + x) * 3;
        bg[i] = (uint8_t)(int)(7.0f + 14.0f * g + 0.5f);
        bg[i + 1] = (uint8_t)(int)(5.0f + 9.0f * g + 0.5f);
        bg[i + 2] = (uint8_t)(int)(24.0f + 34.0f * g + 0.5f);
      }
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &turns, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &cuts, 0.0f, 2.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &width, 0.3f, 0.8f, 0.5f / 48.0f);
  PFParams::apply(input, 3, &tumble, 0.0f, 1.0f, 1.0f / 48.0f);
  int k = PFMath::ifloor(turns + 0.5f);
  k = k < 1 ? 1 : k > 5 ? 5 : k;
  int c = PFMath::ifloor(cuts + 0.5f);
  c = c < 0 ? 0 : c > 2 ? 2 : c;
  if (!opened) {
    opened = true;
    kt = k; ct = c; kk = (float)k; kFrom = kk; tr = 1.0f;
    makeCfg(cfgA, k, c);
    makeCfg(cfgB, k, c);
    sep = c > 0 ? 1.0f : 0.0f;
    seamK = (k & 1) ? 1.0f : 0.0f;
    dt = 0.0f;
  }
  if (k != kt || c != ct) {
    if (tr >= 0.5f) cfgA = cfgB;
    kFrom = kk;
    kt = k; ct = c;
    makeCfg(cfgB, k, c);
    tr = 0.0f;
  }
  if (tr < 1.0f) tr = fmn(1.0f, tr + dt / 1.2f);
  ease = tr * tr * (3.0f - 2.0f * tr);
  kk = kFrom + ((float)kt - kFrom) * ease;
  sep += ((ct > 0 ? 1.0f : 0.0f) - sep) * (dt / (0.55f + dt));
  seamK += (((kt & 1) ? 1.0f : 0.0f) - seamK) * (dt / (0.35f + dt));

  for (int n = 0; n < ND; n++) {
    for (int j = 0; j < 3; j++) {
      const float v = ph[n][j] + rate[n][j] * dt;
      ph[n][j] = v >= 1.0f ? v - 1.0f : v;
    }
    dof[n] = 0.62f * sinC(ph[n][0]) + 0.55f * sinC(ph[n][1]) + 0.45f * sinC(ph[n][2]);
  }
  constexpr float IT = 1.0f / K_TAU;
  spin = wrap1(spin, (0.04f + 0.1f * tumble) * IT * dt);
  r2 = wrap1(r2, 0.11f * IT * dt); r3 = wrap1(r3, -0.07f * IT * dt); r4 = wrap1(r4, 0.13f * IT * dt);
  y2 = wrap1(y2, 0.09f * IT * dt); y3 = wrap1(y3, -0.05f * IT * dt);
  w1c = wrap1(w1c, 0.08f * IT * dt); w2c = wrap1(w2c, -0.12f * IT * dt);
  d1c = wrap1(d1c, 0.07f * IT * dt); d2c = wrap1(d2c, 0.1f * IT * dt);
  hu = wrap1(hu, 0.004f * dt); hv = wrap1(hv, 0.0098f * dt);
  br = wrap1(br, dt / 29.0f); br2 = wrap1(br2, 0.37f * dt / 29.0f);
}

// the ring's rows in camera space: centre line C(u) and strip vector E(u), hw already in it
void buildRows(float R, float hw) {
  const float ax = 0.6f + (0.2f + 1.9f * tumble) * dof[0];
  const float az = 1.42f + (0.28f + 1.6f * tumble) * dof[1];
  const float cx = cosC(ax * (1.0f / K_TAU)), sx = sinC(ax * (1.0f / K_TAU));
  const float cz = cosC(az * (1.0f / K_TAU)), sz = sinC(az * (1.0f / K_TAU));
  const float cy = cosC(spin), sy = sinC(spin);
  const float m00 = cz * cy - sz * sx * sy, m01 = -sz * cx, m02 = cz * sy + sz * sx * cy;
  const float m10 = sz * cy + cz * sx * sy, m11 = cz * cx, m12 = sz * sy - cz * sx * cy;
  const float m20 = -cx * sy, m21 = sx, m22 = cx * cy;
  const float a2 = 0.07f * dof[5], a3 = 0.05f * dof[6], a4 = 0.035f * dof[7];
  const float b2 = 0.08f * dof[8], b3 = 0.055f * dof[9];
  const float c1 = 0.4f * dof[10], c2 = 0.28f * dof[11];
  const float d1 = 0.1f * dof[12], d2 = 0.07f * dof[13];
  const float cr2 = cosC(r2), sr2 = sinC(r2), cr3 = cosC(r3), sr3 = sinC(r3), cr4 = cosC(r4), sr4 = sinC(r4);
  const float cy2 = cosC(y2), sy2 = sinC(y2), cy3 = cosC(y3), sy3 = sinC(y3);
  const float cw1 = cosC(w1c), sw1 = sinC(w1c), cw2 = cosC(w2c), sw2 = sinC(w2c);
  const float cd1 = cosC(d1c), sd1 = sinC(d1c), cd2 = cosC(d2c), sd2 = sinC(d2c);
  const float kRow = kk / (float)(2 * NS), iTau = 1.0f / K_TAU;
  for (int i = 0; i < NR; i++) {
    const int j = i % NS, j2 = (2 * i) % NS, j3 = (3 * i) % NS, j4 = (4 * i) % NS;
    const float cu = CT[j], su = ST[j];
    const float r = R * (1.0f + a2 * (CT[j2] * cr2 - ST[j2] * sr2) + a3 * (CT[j3] * cr3 - ST[j3] * sr3) + a4 * (CT[j4] * cr4 - ST[j4] * sr4));
    const float yc = R * (b2 * (CT[j2] * cy2 - ST[j2] * sy2) + b3 * (CT[j3] * cy3 - ST[j3] * sy3));
    const float thT = kRow * (float)i + (c1 * (ST[j] * cw1 + CT[j] * sw1) + c2 * (ST[j2] * cw2 + CT[j2] * sw2)) * iTau;
    const float h = hw * (1.0f + d1 * (CT[j] * cd1 - ST[j] * sd1) + d2 * (CT[j2] * cd2 - ST[j2] * sd2));
    const float ct2 = cosC(thT), st2 = sinC(thT);
    const float Cx = r * cu, Cy = yc, Cz = r * su;
    const float Ex = h * ct2 * cu, Ey = h * st2, Ez = h * ct2 * su;
    const int k3 = i * 3;
    rC[k3] = m00 * Cx + m01 * Cy + m02 * Cz;
    rC[k3 + 1] = m10 * Cx + m11 * Cy + m12 * Cz;
    rC[k3 + 2] = m20 * Cx + m21 * Cy + m22 * Cz;
    rE[k3] = m00 * Ex + m01 * Ey + m02 * Ez;
    rE[k3 + 1] = m10 * Ex + m11 * Ey + m12 * Ez;
    rE[k3 + 2] = m20 * Ex + m21 * Ey + m22 * Ez;
  }
  for (int i = 0; i < NR; i++) {
    const int a = (i > 0 ? i - 1 : 0) * 3, b = (i < NR - 1 ? i + 1 : NR - 1) * 3, k3 = i * 3;
    for (int q = 0; q < 3; q++) { rdC[k3 + q] = rC[b + q] - rC[a + q]; rdE[k3 + q] = rE[b + q] - rE[a + q]; }
  }
}

// one row of corners of one piece: position on the panel, depth in 16-bit steps, then colour from the normal
void cornerRow(float* out, int i, float vc, float w, int m, bool flip, float dz, float ox, float oy, float off) {
  const int k3 = i * 3;
  const float ex = rE[k3], ey = rE[k3 + 1], ez = rE[k3 + 2];
  for (int s = 0; s <= m; s++) {
    const float v = vc - w + 2.0f * w * (float)s / (float)m;
    float px = rC[k3] + v * ex, py = rC[k3 + 1] + v * ey, pz = rC[k3 + 2] + v * ez;
    const float ux = rdC[k3] + v * rdE[k3], uy = rdC[k3 + 1] + v * rdE[k3 + 1], uz = rdC[k3 + 2] + v * rdE[k3 + 2];
    float nx = uy * ez - uz * ey, ny = uz * ex - ux * ez, nz = ux * ey - uy * ex;
    const float l = rsq(nx * nx + ny * ny + nz * nz + 1e-9f);
    nx *= l; ny *= l; nz *= l;
    if (off != 0.0f) { px += nx * off; py += ny * off; pz += nz * off; }
    const float sc = dz / (dz - pz);
    float* o = out + s * 6;
    o[0] = (32.0f + ox + px * sc) * (float)SS;
    o[1] = (64.0f + oy - py * sc) * (float)SS;
    o[2] = clampf((pz + 64.0f) * 512.0f, 1.0f, 65535.0f);
    // two-sided: light the side that faces the viewer
    const float f = nz >= 0.0f ? 1.0f : -1.0f;
    nx *= f; ny *= f; nz *= f;
    const float dk = fmx(0.0f, nx * KX + ny * KY + nz * KZ);
    const float df = fmx(0.0f, nx * FX + ny * FY + nz * FZ);
    const float nh = nx * HX + ny * HY + nz * HZ;
    float sp = 0.0f;
    if (nh > 0.0f) { const float a = nh * nh, b = a * a, c = b * b; sp = c * c * c * b; }   // nh to the 28th: 16 + 8 + 4
    const float depth = 0.8f + 0.28f * clampf((pz + 30.0f) / 60.0f, 0.0f, 1.0f);
    const float fr = 1.0f - nz;
    const float lum = ((0.14f + 0.62f * dk + 0.26f * df) * depth + fr * fr * fr * 0.22f) * EXPO;
    const float* base = ((f > 0.0f) != flip) ? FA : FB;
    o[3] = clampf(255.0f * (base[0] * lum + 0.3f * sp + 0.012f), 0.0f, 255.0f);
    o[4] = clampf(255.0f * (base[1] * lum + 0.28f * sp + 0.012f), 0.0f, 255.0f);
    o[5] = clampf(255.0f * (base[2] * lum + 0.25f * sp + 0.05f), 0.0f, 255.0f);
  }
}

// one triangle into the depth buffer: corner colours across it, or one flat seam colour.
// Everything is worked from the first corner, so a thin sliver loses no digits.
void fillTri(const float* A, const float* B, const float* C, float seam) {
  const float x0 = A[0], y0 = A[1], z0 = A[2];
  const float dx1 = B[0] - x0, dy1 = B[1] - y0, dx2 = C[0] - x0, dy2 = C[1] - y0;
  const float area = dx1 * dy2 - dy1 * dx2;
  if (area > -1e-3f && area < 1e-3f) return;
  const float inv = 1.0f / area;
  const float w1x = dy2 * inv, w1y = -dx2 * inv, w2x = -dy1 * inv, w2y = dx1 * inv;
  const float w0x = -w1x - w2x;
  const float dz1 = B[2] - z0, dz2 = C[2] - z0;
  const float zx = dz1 * w1x + dz2 * w2x, zy = dz1 * w1y + dz2 * w2y;
  float r0, g0, b0, rx = 0.0f, ry = 0.0f, gxs = 0.0f, gys = 0.0f, bx = 0.0f, by = 0.0f;
  if (seam > 0.0f) {
    const float u = 1.0f - seam;
    r0 = ((A[3] + B[3] + C[3]) * (1.0f / 3.0f)) * u + SEAMC[0] * seam;
    g0 = ((A[4] + B[4] + C[4]) * (1.0f / 3.0f)) * u + SEAMC[1] * seam;
    b0 = ((A[5] + B[5] + C[5]) * (1.0f / 3.0f)) * u + SEAMC[2] * seam;
  } else {
    r0 = A[3]; g0 = A[4]; b0 = A[5];
    const float dr1 = B[3] - r0, dr2 = C[3] - r0, dg1 = B[4] - g0, dg2 = C[4] - g0, db1 = B[5] - b0, db2 = C[5] - b0;
    rx = dr1 * w1x + dr2 * w2x; ry = dr1 * w1y + dr2 * w2y;
    gxs = dg1 * w1x + dg2 * w2x; gys = dg1 * w1y + dg2 * w2y;
    bx = db1 * w1x + db2 * w2x; by = db1 * w1y + db2 * w2y;
  }
  const float xmin = fmn(x0, fmn(x0 + dx1, x0 + dx2)), xmax = fmx(x0, fmx(x0 + dx1, x0 + dx2));
  const float ymin = fmn(y0, fmn(y0 + dy1, y0 + dy2)), ymax = fmx(y0, fmx(y0 + dy1, y0 + dy2));
  int xa = PFMath::ifloor(xmin), xb = PFMath::ifloor(xmax), ya = PFMath::ifloor(ymin), yb = PFMath::ifloor(ymax);
  xa = xa < 0 ? 0 : xa; xb = xb > SW - 1 ? SW - 1 : xb;
  ya = ya < 0 ? 0 : ya; yb = yb > SH - 1 ? SH - 1 : yb;
  const float qx = (float)xa + 0.5f - x0;
  // each corner weight is linear along a row, so the inside of the triangle is one run of samples
  const float E = 3e-4f, nx = (float)(xb - xa);
  const float i0 = (w0x > 1e-9f || w0x < -1e-9f) ? 1.0f / w0x : 0.0f;
  const float i1 = (w1x > 1e-9f || w1x < -1e-9f) ? 1.0f / w1x : 0.0f;
  const float i2 = (w2x > 1e-9f || w2x < -1e-9f) ? 1.0f / w2x : 0.0f;
  for (int y = ya; y <= yb; y++) {
    const float qy = (float)y + 0.5f - y0;
    float a1 = w1x * qx + w1y * qy, a2 = w2x * qx + w2y * qy, a0 = 1.0f - a1 - a2;
    float lo = 0.0f, hi = nx, v;
    if (w0x > 1e-9f) { v = (-E - a0) * i0; if (v > lo) lo = v; } else if (w0x < -1e-9f) { v = (-E - a0) * i0; if (v < hi) hi = v; } else if (a0 < -E) continue;
    if (w1x > 1e-9f) { v = (-E - a1) * i1; if (v > lo) lo = v; } else if (w1x < -1e-9f) { v = (-E - a1) * i1; if (v < hi) hi = v; } else if (a1 < -E) continue;
    if (w2x > 1e-9f) { v = (-E - a2) * i2; if (v > lo) lo = v; } else if (w2x < -1e-9f) { v = (-E - a2) * i2; if (v < hi) hi = v; } else if (a2 < -E) continue;
    if (lo > hi) continue;
    int k0 = (int)lo;
    if ((float)k0 < lo) k0++;
    const int k1 = (int)hi;
    if (k0 > k1) continue;
    const float fk = (float)k0;
    a0 += w0x * fk; a1 += w1x * fk; a2 += w2x * fk;
    const float qk = qx + fk;
    float z = z0 + zx * qk + zy * qy, r = r0 + rx * qk + ry * qy, g = g0 + gxs * qk + gys * qy, b = b0 + bx * qk + by * qy;
    int idx = y * SW + xa + k0;
    for (int x = k0; x <= k1; x++, idx++) {
      if (a0 >= -1e-4f && a1 >= -1e-4f && a2 >= -1e-4f) {
        const int zi = (int)z;
        if (zi > (int)zb[idx]) {
          zb[idx] = (uint16_t)zi;
          sr[idx] = (uint8_t)(int)(r + 0.5f);
          sg[idx] = (uint8_t)(int)(g + 0.5f);
          sb[idx] = (uint8_t)(int)(b + 0.5f);
        }
      }
      a0 += w0x; a1 += w1x; a2 += w2x; z += zx; r += rx; g += gxs; b += bx;
    }
  }
}

void drawPiece(const Piece& pc, float ws, bool odd, float R, float hw, float dz, float ox, float oy) {
  const float w = pc.w * ws;
  if (w < 0.03f) return;
  const float sgn = pc.vc > 0.0f ? 1.0f : pc.vc < 0.0f ? -1.0f : 0.0f;
  const float vc = pc.vc + sgn * sep * 0.14f * R / hw;
  const float off = sgn * sep * 0.07f * R;
  const float mf = 2.0f * hw * w / 6.0f;
  int m = (int)mf;
  if ((float)m < mf) m++;
  m = m < 1 ? 1 : m > 6 ? 6 : m;
  const int rows = NS * pc.laps + 1;
  const float seamMix = odd ? clampf(seamK, 0.0f, 1.0f) : 0.0f;
  float* A = va;
  float* B = vb;
  cornerRow(A, 0, vc, w, m, false, dz, ox, oy, off);
  for (int i = 0; i < rows - 1; i++) {
    cornerRow(B, i + 1, vc, w, m, odd && i + 1 > NS, dz, ox, oy, off);
    const float seam = (seamMix > 0.02f && (i == 0 || i == NS)) ? seamMix : 0.0f;
    for (int s = 0; s < m; s++) {
      const int a = s * 6, c = a + 6;
      fillTri(A + a, B + a, A + c, seam);
      fillTri(B + a, B + c, A + c, seam);
    }
    float* t = A; A = B; B = t;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!opened || !zb || !bg) {
    PFCanvas::present();
    return;
  }
  const float breath = 1.0f + 0.03f * sinC(br) + 0.012f * sinC(br2);
  const float R = (27.5f / (1.0f + 0.9f * width)) * breath * (1.0f - 0.08f * tumble) * (1.0f + 0.06f * dof[4]);
  const float hw = width * R * (1.0f + 0.12f * dof[14]);
  const float dz = 4.6f * R;
  const float ox = 5.5f * dof[2], oy = 14.0f * dof[3];
  // key light, a little unsteady, and the half vector for a viewer straight on
  float kx = -0.45f + 0.22f * dof[15], ky = 0.6f + 0.18f * dof[16], kz = 0.66f;
  float l = rsq(kx * kx + ky * ky + kz * kz);
  KX = kx * l; KY = ky * l; KZ = kz * l;
  kx = KX; ky = KY; kz = KZ + 1.0f;
  l = rsq(kx * kx + ky * ky + kz * kz);
  HX = kx * l; HY = ky * l; HZ = kz * l;
  const float ta = clampf(0.55f * dof[17], -1.0f, 1.0f), tb = clampf(0.55f * dof[18], -1.0f, 1.0f);
  if (ta > 0.0f) mix3(FA, CORAL, GOLD, ta); else mix3(FA, CORAL, ROSE, -ta);
  if (tb > 0.0f) mix3(FB, TEAL, AQUA, tb); else mix3(FB, TEAL, AZURE, -tb);
  // both face colours turn slowly about the grey axis, never more than 45 degrees
  {
    const float th = 0.09f * sinC(hu) + 0.036f * sinC(hv);
    const float c = cosC(th), s = sinC(th), a = (1.0f - c) * (1.0f / 3.0f), b = 0.57735f * s;
    float* f2[2] = {FA, FB};
    for (int q = 0; q < 2; q++) {
      const float r = f2[q][0], g = f2[q][1], bl = f2[q][2];
      f2[q][0] = clampf(r * (c + a) + g * (a - b) + bl * (a + b), 0.0f, 1.0f);
      f2[q][1] = clampf(r * (a + b) + g * (c + a) + bl * (a - b), 0.0f, 1.0f);
      f2[q][2] = clampf(r * (a - b) + g * (a + b) + bl * (c + a), 0.0f, 1.0f);
    }
  }
  EXPO = 1.0f + 0.08f * dof[19];

  buildRows(R, hw);
  memset(zb, 0, (size_t)SW * SH * sizeof(uint16_t));
  if (tr >= 1.0f || cfgA.key == cfgB.key) {
    for (int i = 0; i < cfgB.n; i++) drawPiece(cfgB.p[i], 1.0f, cfgB.odd, R, hw, dz, ox, oy);
  } else {
    // the old pieces thin away, then the new ones grow in
    const float wa = clampf((0.62f - ease) / 0.62f, 0.0f, 1.0f), wb = clampf((ease - 0.38f) / 0.62f, 0.0f, 1.0f);
    for (int i = 0; i < cfgA.n; i++) drawPiece(cfgA.p[i], wa, cfgA.odd, R, hw, dz, ox, oy);
    for (int i = 0; i < cfgB.n; i++) drawPiece(cfgB.p[i], wb, cfgB.odd, R, hw, dz, ox, oy);
  }

  // four samples an LED, ground where no sample was written
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int bi = (y * FRAME_W + x) * 3;
      const int i0 = (y * SS) * SW + x * SS;
      const int i1 = i0 + SW;
      if (!(zb[i0] | zb[i0 + 1] | zb[i1] | zb[i1 + 1])) {
        PFCanvas::setPixel(x, y, bg[bi], bg[bi + 1], bg[bi + 2]);
        continue;
      }
      int r = 0, gg = 0, b = 0, n = 0;
      for (int dy = 0; dy < SS; dy++)
        for (int dx = 0; dx < SS; dx++) {
          const int i = i0 + dy * SW + dx;
          if (zb[i]) { r += sr[i]; gg += sg[i]; b += sb[i]; n++; }
        }
      const int miss = SS * SS - n;
      const float R8 = ((float)(r + miss * bg[bi])) * 0.25f;
      const float G8 = ((float)(gg + miss * bg[bi + 1])) * 0.25f;
      const float B8 = ((float)(b + miss * bg[bi + 2])) * 0.25f;
      PFCanvas::setPixel(x, y, R8 > 255.0f ? 255 : (uint8_t)(int)(R8 + 0.5f), G8 > 255.0f ? 255 : (uint8_t)(int)(G8 + 0.5f),
                         B8 > 255.0f ? 255 : (uint8_t)(int)(B8 + 0.5f));
    }
  }
  PFCanvas::present();
}
}  // namespace HalfTwist
