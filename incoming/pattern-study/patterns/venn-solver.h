// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Venn Solver
// Author:  patternflow-lab
// Lineage: area-proportional Venn and Euler diagrams drawn with circles (Leland Wilkinson, "Exact and approximate area-proportional circular Venn and Euler diagrams", 2012, from memory); the lens area of two circles is the classical formula, inverted here once into a table and read by interpolation, and the discs are pulled to those distances by springs, in the manner of multidimensional scaling; the drifting data, the camps, the way a set joins or leaves and the light are original; simplified: three or more circles seldom allow every lens to be exact at once, so the pairwise lenses are only approached and the triple overlaps are whatever falls out
// Twin:    incoming/pattern-study/patterns/venn-solver.js (the JavaScript is the source of truth)
//
// The device's copy of Venn Solver, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. setup() builds five tables: a 1024-step sine for the clocks, the lens
// table (16 radius ratios by 129 shares, found by bisection on the two-circle
// area formula), the edge profile of a disc (rim, inner glow and halo, 16 steps
// a LED), a tone table and a 4096-step square root for the way out. After that
// no libm call is made in the pixel loop, and the frame makes about 30 in all:
// one expf for each disc's size and its ranking, a few for the fit, one atan2f,
// one sincos for the turn of the group. The pair solver reads the lens table
// with a bilinear blend, and the springs take their distances from a
// reciprocal square root of two Newton steps, so the 21 pairs cost no sqrtf.
// A LED reads the discs whose rows it is on, at most seven and usually two or
// three; inside a disc, deeper than 6 LED from its edge, that is a distance
// squared, one compare and a fill; near an edge it adds one reciprocal square
// root, one divide and one profile read. The three channels are added in light,
// compressed on the brightest through a table, and square-rooted through
// another. Clocks are 32-bit integers that wrap by themselves, 71 of them with
// three sines each, read from the sine table. Nothing is allocated after
// setup() and the statics come to about 20 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace VennSolver {
const char* NAME = "Venn Solver";
const char* const KNOB_LABELS[4] = {"Sets", "Overlap", "Unevenness", "Kinship"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NMAX = 7;
constexpr int NP = 21;
// first index of each bank of clocks: size score, swell, pair share, brightness, saturation, axis, hidden axis, light side
constexpr int CS = 0, CW = 7, CF = 14, CB = 35, CV = 42, CO = 49, CA = 50, CG = 57, NCLK = 71;
constexpr float SPRING = 14.0f, DAMP = 9.5f, SUB = 1.0f / 90.0f;
constexpr float RUNIT = 10.0f;   // layout radius of a disc of size 1
constexpr float MARGIN = 4.0f;   // LED between a disc and the panel edge
constexpr float RMIN = 3.5f;     // smallest drawn radius in LED
constexpr float LNR = 2.77f;     // ln 16: the area of the largest over the smallest at Unevenness 1
constexpr int NR = 16, NF = 129; // lens table: radius ratios 0.1 to 1, shares 0 to 1
constexpr float PLO = -4.0f;     // edge profile starts 4 LED inside the edge
constexpr int PN = 136;          // and runs to 4.5 outside it, 16 steps a LED
constexpr int TMN = 384;         // tone table: 64 steps a unit of light, to 6
constexpr int ENN = 4096;        // square-root table
constexpr float RAND_UNIT = 1.0f / 4294967296.0f;

// knobs, opening where the Lab opens them
float sets = 3.0f, overlap = 1.0f, unevenness = 0.0f, kinship = 0.06f;
float kS[4] = {3.0f, 1.0f, 0.0f, 0.06f};   // the same, smoothed

static const float HUES[NMAX] = {0.995f, 0.56f, 0.25f, 0.76f, 0.115f, 0.46f, 0.915f};
static const float SATS[NMAX] = {0.82f, 0.78f, 0.8f, 0.7f, 0.95f, 0.88f, 0.78f};
static const uint8_t PAIR_I[NP] = {0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 5};
static const uint8_t PAIR_J[NP] = {1, 2, 3, 4, 5, 6, 2, 3, 4, 5, 6, 3, 4, 5, 6, 4, 5, 6, 5, 6, 6};

uint32_t inc[NCLK * 3];
uint32_t ph[NCLK * 3];
float ck[NCLK];
float SINT[1024];
float LT[NR * NF];
float PROF[PN + 2];
float TM[TMN + 1];
uint8_t ENC[ENN + 1];

float hs[NMAX], hue[NMAX];
float px[NMAX], py[NMAX], vx[NMAX], vy[NMAX], pres[NMAX], sp[NMAX], rad[NMAX], fx[NMAX], fy[NMAX];
float D[NP];
uint8_t one[NP];
float S = 1.0f, cx = 0.0f, cy = 0.0f;
bool inited = false;

struct Disc {
  float cx, cy, R, R2, iR, Ro2, Ri2, outer;
  float fr, fg, fb, rr, rg, rb, sx, sy;
};
Disc act[NMAX];
float rowR[FRAME_W], rowG[FRAME_W], rowB[FRAME_W];

inline float unit(uint32_t r) { return (float)r * RAND_UNIT; }

inline float sstep(float a, float b, float v) {
  float t = (v - a) / (b - a);
  t = t < 0.0f ? 0.0f : t > 1.0f ? 1.0f : t;
  return t * t * (3.0f - 2.0f * t);
}

float lensArea(float d, float r1, float r2) {
  if (d >= r1 + r2) return 0.0f;
  const float rm = r1 < r2 ? r1 : r2;
  if (d <= fabsf(r1 - r2)) return PI * rm * rm;
  const float a = PFMath::clamp((d * d + r1 * r1 - r2 * r2) / (2.0f * d * r1), -1.0f, 1.0f);
  const float b = PFMath::clamp((d * d + r2 * r2 - r1 * r1) / (2.0f * d * r2), -1.0f, 1.0f);
  float k = (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2);
  k = k > 0.0f ? 0.5f * sqrtf(k) : 0.0f;
  return r1 * r1 * acosf(a) + r2 * r2 * acosf(b) - k;
}

// 1 / sqrt(x) from the bit trick and one Newton step, no libm call: 0.2 percent at worst
inline float rsqrtN(float x) {
  uint32_t i;
  memcpy(&i, &x, 4);
  i = 0x5f3759dfu - (i >> 1);
  float y;
  memcpy(&y, &i, 4);
  return y * (1.5f - 0.5f * x * y * y);
}

inline void hsvRgb(float h, float s, float* o) {
  h -= PFMath::floorF(h);
  const int i = PFMath::ifloor(h * 6.0f);
  const float f = h * 6.0f - (float)i;
  const float q = 1.0f - f * s, t = 1.0f - (1.0f - f) * s, p = 1.0f - s;
  switch (i % 6) {
    case 0: o[0] = 1.0f; o[1] = t; o[2] = p; break;
    case 1: o[0] = q; o[1] = 1.0f; o[2] = p; break;
    case 2: o[0] = p; o[1] = 1.0f; o[2] = t; break;
    case 3: o[0] = p; o[1] = q; o[2] = 1.0f; break;
    case 4: o[0] = t; o[1] = p; o[2] = 1.0f; break;
    default: o[0] = 1.0f; o[1] = p; o[2] = q; break;
  }
}

void setup() {
  // clocks: three sines each, a phase kept as a 32-bit integer that wraps by itself
  static const float LO[3] = {40.0f, 60.0f, 90.0f}, SPAN[3] = {30.0f, 40.0f, 60.0f};
  for (int c = 0; c < NCLK; c++)
    for (int q = 0; q < 3; q++) {
      const float P = LO[q] + SPAN[q] * unit(esp_random());
      inc[c * 3 + q] = (uint32_t)(4294.967296f / P + 0.5f);
      ph[c * 3 + q] = esp_random();
    }
  for (int i = 0; i < 1024; i++) SINT[i] = sinf((float)i * (TWO_PI / 1024.0f));
  for (int i = 0; i < NMAX; i++) {
    const float a = unit(esp_random()), b = unit(esp_random());
    hs[i] = (a < 0.5f ? -1.0f : 1.0f) * (0.006f + 0.010f * b);
    hue[i] = HUES[i];
  }
  for (int i = 0; i < NMAX; i++) {
    const float a = (float)i * 2.399f + unit(esp_random()) * 0.6f;
    px[i] = 6.0f * cosf(a);
    py[i] = 12.0f * sinf(a);
    vx[i] = vy[i] = 0.0f;
    pres[i] = sp[i] = rad[i] = 0.0f;
  }
  // the lens table: for radii R = 1 and r = rho, the centre distance past nesting, as a share of 2 r, that gives a share of the small disc
  for (int a = 0; a < NR; a++) {
    const float rho = 0.1f + 0.9f * (float)a / (float)(NR - 1);
    for (int b = 0; b < NF; b++) {
      const float share = (float)b / (float)(NF - 1);
      float dlt;
      if (b == 0) dlt = 1.0f;
      else if (b == NF - 1) dlt = 0.0f;
      else {
        const float target = share * PI * rho * rho;
        float l = 1.0f - rho, h = 1.0f + rho;
        for (int it = 0; it < 22; it++) {
          const float mid = 0.5f * (l + h);
          if (lensArea(mid, 1.0f, rho) > target) l = mid;
          else h = mid;
        }
        dlt = (0.5f * (l + h) - (1.0f - rho)) / (2.0f * rho);
      }
      LT[a * NF + b] = dlt;
    }
  }
  // the edge profile: rim, inner glow and halo against the signed distance to a disc's edge
  const float e4 = expf(-4.0f / 3.2f), h4 = expf(-4.2f / 1.8f);
  for (int k = 0; k <= PN + 1; k++) {
    const float sd = PLO + (float)k / 16.0f;
    const float rim = 1.0f - sstep(0.3f, 1.25f, fabsf(sd));
    float inner = 0.0f;
    if (sd < 0.0f) {
      inner = 0.3f * (expf(sd / 3.2f) - e4);
      if (inner < 0.0f) inner = 0.0f;
    }
    float halo = 0.0f;
    if (sd > 0.3f) {
      halo = expf(-(sd - 0.3f) / 1.8f) - h4;
      halo = halo > 0.0f ? 0.12f * halo : 0.0f;
    }
    PROF[k] = 0.95f * rim + inner + halo;
  }
  // light to display: compress the brightest channel, then take the square root
  for (int k = 0; k <= TMN; k++) {
    const float m = (k < 1 ? 0.5f : (float)k) / 64.0f;
    TM[k] = (1.0f - expf(-1.5f * m)) / m;
  }
  for (int k = 0; k <= ENN; k++) ENC[k] = (uint8_t)PFMath::ifloor(255.0f * sqrtf((float)k / (float)ENN) + 0.5f);
}

// every clock to its value, -1 to 1
inline void clocks(uint32_t us) {
  for (int i = 0; i < NCLK * 3; i++) ph[i] += inc[i] * us;
  for (int c = 0; c < NCLK; c++)
    ck[c] = 0.45f * SINT[ph[c * 3] >> 22] + 0.35f * SINT[ph[c * 3 + 1] >> 22] + 0.2f * SINT[ph[c * 3 + 2] >> 22];
}

// the centre distance two discs of radii r1 and r2 want, for a lens of the given share of the smaller
inline float distFor(float share, float r1, float r2) {
  const float rM = r1 > r2 ? r1 : r2, rm = r1 > r2 ? r2 : r1;
  float a = (rm / rM - 0.1f) * (15.0f / 0.9f);
  a = a < 0.0f ? 0.0f : a > 15.0f ? 15.0f : a;
  const float b = share * (float)(NF - 1);
  int ia = PFMath::ifloor(a), ib = PFMath::ifloor(b);
  if (ia > 14) ia = 14;
  if (ib > NF - 2) ib = NF - 2;
  const float fa = a - (float)ia, fb = b - (float)ib;
  const float* t = LT + ia * NF + ib;
  const float dlt = (t[0] * (1.0f - fb) + t[1] * fb) * (1.0f - fa) + (t[NF] * (1.0f - fb) + t[NF + 1] * fb) * fa;
  return (rM - rm) + dlt * 2.0f * rm;
}

// the data: sizes and pair overlaps for the knobs now; fills rad, D, one
void solveTargets(int nT) {
  const float ov = PFMath::clamp(kS[1], 0.0f, 1.0f), un = PFMath::clamp(kS[2], 0.0f, 1.0f), kin = PFMath::clamp(kS[3], 0.0f, 1.0f);
  float zmax = -9.0f;
  for (int i = 0; i < nT; i++) {
    const float z = 0.5f + 0.5f * ck[CS + i];
    if (z > zmax) zmax = z;
  }
  for (int i = 0; i < NMAX; i++) {
    const float z = 0.5f + 0.5f * ck[CS + i];
    float q = expf(7.0f * (z - zmax));
    if (q > 1.0f) q = 1.0f;
    rad[i] = RUNIT * expf(0.5f * (un * LNR * q + 0.24f * ck[CW + i])) * sp[i];
  }
  const float fmax = 0.52f - 0.03f * (float)(nT - 3) + 0.3f * un;
  const float fb = 0.03f + (fmax - 0.03f) * ov;
  const float gapFrac = 0.3f * kin;
  float camp = 0.45f + 0.45f * ov - fb;
  camp = (camp > 0.0f ? camp : 0.0f) * 0.9f * kin;
  for (int pi = 0; pi < NP; pi++) {
    const int i = PAIR_I[pi], j = PAIR_J[pi];
    const float g = ck[CF + pi];
    const float da = fabsf(ck[CA + i] - ck[CA + j]);
    float f = fb * (1.3f - 0.9f * da) * (1.0f + 0.25f * g) + 0.14f * (1.0f + g) * (1.0f - ov);
    const bool same = ((i ^ j) & 1) == 0;
    if (same) f += camp;
    else f *= (1.0f - kin) * (1.0f - kin * 0.4f);
    f = PFMath::clamp(f, 0.0f, 0.96f);
    const float r1 = rad[i], r2 = rad[j];
    if (r1 < 1e-3f || r2 < 1e-3f) {
      D[pi] = r1 + r2;
      one[pi] = 1;
      continue;
    }
    float d = distFor(f, r1, r2);
    one[pi] = f < 0.012f ? 1 : 0;
    if (!same) d += gapFrac * (r1 + r2) * (d >= r1 + r2 - 1e-3f ? 1.0f : 0.6f);
    D[pi] = d;
  }
}

void relax(int steps, float h, float c) {
  const float damp = expf(-c * h);
  for (int s = 0; s < steps; s++) {
    for (int i = 0; i < NMAX; i++) fx[i] = fy[i] = 0.0f;
    for (int pi = 0; pi < NP; pi++) {
      const int i = PAIR_I[pi], j = PAIR_J[pi];
      if (pres[i] < 0.002f || pres[j] < 0.002f) continue;
      const float dx = px[j] - px[i], dy = py[j] - py[i];
      const float d2 = dx * dx + dy * dy + 1e-6f;
      const float inv = rsqrtN(d2);
      const float e = d2 * inv - D[pi];
      if (one[pi] && e > 0.0f) continue;
      const float w = SPRING * e * inv * (sp[i] < sp[j] ? sp[i] : sp[j]);
      fx[i] += w * dx; fy[i] += w * dy;
      fx[j] -= w * dx; fy[j] -= w * dy;
    }
    for (int i = 0; i < NMAX; i++) {
      if (pres[i] < 0.002f) continue;
      vx[i] = (vx[i] + fx[i] * h) * damp;
      vy[i] = (vy[i] + fy[i] * h) * damp;
      px[i] += vx[i] * h;
      py[i] += vy[i] * h;
    }
  }
}

// turn the whole group, rigidly, toward an upright long axis; recentre it
void orient(float dt, bool snap) {
  float w = 0.0f, mx = 0.0f, my = 0.0f, rs = 0.0f;
  int cnt = 0;
  for (int i = 0; i < NMAX; i++) {
    if (pres[i] < 0.01f) continue;
    const float a = rad[i] * rad[i];
    w += a; mx += a * px[i]; my += a * py[i]; rs += rad[i]; cnt++;
  }
  if (w <= 0.0f) return;
  mx /= w; my /= w;
  float sxx = 0.0f, syy = 0.0f, sxy = 0.0f;
  for (int i = 0; i < NMAX; i++) {
    if (pres[i] < 0.01f) continue;
    const float a = rad[i] * rad[i];
    const float dx = px[i] - mx, dy = py[i] - my;
    sxx += a * dx * dx; syy += a * dy * dy; sxy += a * dx * dy;
  }
  sxx /= w; syy /= w; sxy /= w;
  const float rbar = rs / (float)cnt;
  const float diff = sqrtf((sxx - syy) * (sxx - syy) + 4.0f * sxy * sxy);
  const float aniso = diff / (sxx + syy + 0.09f * rbar * rbar);
  const float th = 0.5f * atan2f(2.0f * sxy, sxx - syy);
  const float want = PI / 2.0f + 0.7f * ck[CO];
  float dlt = want - th;
  dlt -= PI * PFMath::floorF(dlt / PI + 0.5f);
  const float ang = snap ? dlt : PFMath::clamp(dlt * aniso * 1.1f * dt, -0.05f, 0.05f);
  const float ca = cosf(ang), sa = sinf(ang);
  for (int i = 0; i < NMAX; i++) {
    const float dx = px[i] - mx, dy = py[i] - my;
    px[i] = ca * dx - sa * dy; py[i] = sa * dx + ca * dy;
    const float ux = vx[i], uy = vy[i];
    vx[i] = ca * ux - sa * uy; vy[i] = sa * ux + ca * uy;
  }
}

void fit(float dt, bool snap) {
  float x0 = 1e9f, x1 = -1e9f, y0 = 1e9f, y1 = -1e9f;
  for (int i = 0; i < NMAX; i++) {
    if (pres[i] < 0.01f) continue;
    const float r = rad[i];
    x0 = min(x0, px[i] - r); x1 = max(x1, px[i] + r);
    y0 = min(y0, py[i] - r); y1 = max(y1, py[i] + r);
  }
  if (x1 < x0) return;
  const float sx = ((float)FRAME_W - 2.0f * MARGIN) / (x1 - x0), sy = ((float)FRAME_H - 2.0f * MARGIN) / (y1 - y0);
  const float Sn = sx < sy ? sx : sy;
  const float cxn = 0.5f * (x0 + x1), cyn = 0.5f * (y0 + y1);
  if (snap) {
    S = Sn; cx = cxn; cy = cyn;
    return;
  }
  const float up = 1.0f - expf(-dt / 1.5f), dn = 1.0f - expf(-dt / 0.3f);
  S += (Sn - S) * (Sn < S ? dn : up);
  const float kc = 1.0f - expf(-dt / 0.5f);
  cx += (cxn - cx) * kc;
  cy += (cyn - cy) * kc;
}

// hues go round the wheel at their own speeds, and two discs never get nearer than 0.12 of the wheel (0.1 for seven)
void stepHues(float dt, int nT) {
  const float g0 = 0.7f / (float)nT;
  const float gap = g0 < 0.12f ? g0 : 0.12f;
  for (int i = 0; i < NMAX; i++) {
    hue[i] += hs[i] * dt;
    hue[i] -= PFMath::floorF(hue[i]);
  }
  for (int it = 0; it < 4; it++)
    for (int i = 0; i < nT; i++)
      for (int j = i + 1; j < nT; j++) {
        float d = hue[j] - hue[i];
        d -= PFMath::floorF(d + 0.5f);
        const float a = fabsf(d);
        if (a >= gap) continue;
        const float push = 0.5f * (gap - a) * (d >= 0.0f ? 1.0f : -1.0f);
        hue[j] += push;
        hue[i] -= push;
      }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sets, 3.0f, 7.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &overlap, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 2, &unevenness, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &kinship, 0.0f, 1.0f, 1.0f / 48.0f);
  dt = min(dt, 0.1f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  const bool first = !inited;
  clocks(us);
  const float ks = first ? 1.0f : 1.0f - expf(-dt / 0.12f);
  kS[0] += (sets - kS[0]) * ks;
  kS[1] += (overlap - kS[1]) * ks;
  kS[2] += (unevenness - kS[2]) * ks;
  kS[3] += (kinship - kS[3]) * ks;
  int nT = PFMath::ifloor(sets + 0.5f);
  nT = nT < 3 ? 3 : nT > 7 ? 7 : nT;
  // presence: a disc grows in over 0.8 s or shrinks away
  for (int i = 0; i < NMAX; i++) {
    const float target = i < nT ? 1.0f : 0.0f;
    if (first) {
      pres[i] = target;
      continue;
    }
    const float was = pres[i];
    if (target > was) {
      if (was <= 0.001f) {
        // a new disc starts inside the disc it is most related to
        int host = -1;
        float best = -1.0f;
        for (int j = 0; j < NMAX; j++) {
          if (j == i || pres[j] < 0.5f) continue;
          const float sc = (((i ^ j) & 1) == 0 ? 1.0f : 0.0f) + unit(esp_random());
          if (sc > best) {
            best = sc;
            host = j;
          }
        }
        if (host >= 0) {
          px[i] = px[host] + (unit(esp_random()) - 0.5f) * 4.0f;
          py[i] = py[host] + (unit(esp_random()) - 0.5f) * 4.0f;
          vx[i] = vy[i] = 0.0f;
        }
      }
      const float up = was + dt / 0.8f;
      pres[i] = up < target ? up : target;
    } else if (target < was) {
      const float dn = was - dt / 0.8f;
      pres[i] = dn > target ? dn : target;
    }
  }
  for (int i = 0; i < NMAX; i++) sp[i] = sstep(0.0f, 1.0f, pres[i]);
  stepHues(first ? 0.0f : dt, nT);
  solveTargets(nT);
  if (first) {
    inited = true;
    relax(260, SUB, 14.0f);
    orient(0.0f, true);
    for (int r = 0; r < 3; r++) {
      solveTargets(nT);
      relax(60, SUB, 14.0f);
      orient(0.0f, true);
    }
    fit(0.0f, true);
    return;
  }
  int steps = PFMath::ifloor(dt / SUB + 0.5f);
  if (steps < 1) steps = 1;
  relax(steps, dt / (float)steps, DAMP);
  orient(dt, false);
  fit(dt, false);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited) {
    PFCanvas::present();
    return;
  }
  int na = 0;
  for (int i = 0; i < NMAX; i++) {
    if (pres[i] < 0.01f) continue;
    Disc& d = act[na++];
    const float rr = rad[i] * S, rmin = RMIN * sstep(0.0f, 0.4f, pres[i]);
    const float R = rmin > rr ? rmin : rr;
    d.cx = (float)FRAME_W * 0.5f + (px[i] - cx) * S;
    d.cy = (float)FRAME_H * 0.5f + (py[i] - cy) * S;
    d.R = R; d.R2 = R * R; d.iR = 1.0f / R;
    d.Ro2 = (R + 4.5f) * (R + 4.5f);
    d.Ri2 = R > 4.0f ? (R - 4.0f) * (R - 4.0f) : -1.0f;
    d.outer = 9.0f * R + 20.25f;
    float c[3];
    hsvRgb(hue[i], PFMath::clamp(SATS[i] + 0.4f * ck[CV + i], 0.35f, 1.0f), c);
    // blue and violet are dim to the eye, yellow and green are bright: weigh each disc by its luma
    const float luma = 0.299f * c[0] + 0.587f * c[1] + 0.114f * c[2];
    const float b = PFMath::clamp(0.62f / luma, 0.8f, 1.7f) * (1.0f + 0.75f * ck[CB + i]);
    d.fr = c[0] * c[0] * 0.27f * b; d.fg = c[1] * c[1] * 0.27f * b; d.fb = c[2] * c[2] * 0.27f * b;
    const float pr = c[0] + (1.0f - c[0]) * 0.5f, pg = c[1] + (1.0f - c[1]) * 0.5f, pb = c[2] + (1.0f - c[2]) * 0.5f;
    d.rr = pr * pr * 0.9f * b; d.rg = pg * pg * 0.9f * b; d.rb = pb * pb * 0.9f * b;
    d.sx = 0.8f * ck[CG + 2 * i]; d.sy = 0.8f * ck[CG + 2 * i + 1];
  }
  for (int y = 0; y < FRAME_H; y++) {
    const float yy = (float)y + 0.5f;
    for (int x = 0; x < FRAME_W; x++) rowR[x] = rowG[x] = rowB[x] = 0.0f;
    for (int a = 0; a < na; a++) {
      const Disc& d = act[a];
      const float dy = yy - d.cy, dy2 = dy * dy;
      if (dy2 >= d.Ro2) continue;
      // the LEDs of this row within 4.5 of the disc's edge, and those deeper than 4 inside it
      const float vo = d.Ro2 - dy2;
      const float ho = vo * rsqrtN(vo);
      int xa = PFMath::ifloor(d.cx - ho - 0.5f) + 1, xb = PFMath::ifloor(d.cx + ho - 0.5f);
      xa = xa < 0 ? 0 : xa;
      xb = xb > FRAME_W - 1 ? FRAME_W - 1 : xb;
      if (xb < xa) continue;
      int x0 = xb + 1, x1 = xb;  // the deep inside: none unless the row cuts it
      if (d.Ri2 > dy2) {
        const float vi = d.Ri2 - dy2;
        const float hi = vi * rsqrtN(vi);
        x0 = PFMath::ifloor(d.cx - hi - 0.5f) + 1;
        x1 = PFMath::ifloor(d.cx + hi - 0.5f);
        x0 = x0 < xa ? xa : x0;
        x1 = x1 > xb ? xb : x1;
        if (x1 < x0) {
          x0 = xb + 1;
          x1 = xb;
        }
      }
      for (int side = 0; side < 2; side++) {
        const int e0 = side == 0 ? xa : x1 + 1, e1 = side == 0 ? x0 - 1 : xb;
        for (int x = e0; x <= e1; x++) {
          const float dx = (float)x + 0.5f - d.cx;
          const float d2 = dx * dx + dy2;
          const float dl = d2 - d.R2;
          if (dl > d.outer) continue;
          const float sd = d2 * rsqrtN(d2 + 1e-6f) - d.R;
          const float cov = sd < -0.5f ? 1.0f : sd > 0.5f ? 0.0f : 0.5f - sd;
          const int k = PFMath::ifloor((sd - PLO) * 16.0f);
          const float pv = PROF[k < 0 ? 0 : k > PN ? PN : k];
          float fill = 0.0f;
          if (cov > 0.0f) {
            fill = 1.0f + (d.sx * dx + d.sy * dy) * d.iR;
            if (fill < 0.3f) fill = 0.3f;
            fill *= cov;
          }
          rowR[x] += fill * d.fr + pv * d.rr;
          rowG[x] += fill * d.fg + pv * d.rg;
          rowB[x] += fill * d.fb + pv * d.rb;
        }
        if (side == 0 && x1 >= x0) {
          // deep inside: a fill that changes by the same step from one LED to the next
          const float step = d.sx * d.iR;
          float fill = 1.0f + (d.sx * ((float)x0 + 0.5f - d.cx) + d.sy * dy) * d.iR;
          for (int x = x0; x <= x1; x++) {
            const float f = fill < 0.3f ? 0.3f : fill;
            rowR[x] += f * d.fr;
            rowG[x] += f * d.fg;
            rowB[x] += f * d.fb;
            fill += step;
          }
        }
      }
    }
    for (int x = 0; x < FRAME_W; x++) {
      float r = rowR[x], g = rowG[x], b = rowB[x];
      const float m = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (m > 0.0005f) {
        // compress the brightest channel, keep the hue
        const float s = m < 6.0f ? TM[(int)(m * 64.0f)] : 1.0f / m;
        r *= s; g *= s; b *= s;
      }
      int ir = (int)(r * (float)ENN), ig = (int)(g * (float)ENN), ib = (int)(b * (float)ENN);
      if (ir > ENN) ir = ENN;
      if (ig > ENN) ig = ENN;
      if (ib > ENN) ib = ENN;
      PFCanvas::setPixel(x, y, ENC[ir], ENC[ig], ENC[ib]);
    }
  }
  PFCanvas::present();
}
}  // namespace VennSolver
