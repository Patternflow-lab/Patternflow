// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Four in One
// Author:  patternflow-lab
// Lineage: European 4-in-1 mail and its kin, 6-in-1, Japanese 12-in-2 and an open rolled braid (the weaves from memory); the ring textures, the drape field and the lamp original, pattern round 341
// Twin:    incoming/pattern-study/patterns/four-in-one.js (the JavaScript is the source of truth)
//
// The device's copy of Four in One, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() paints the four weaves once into 5 KB of textures (rings drawn
// as tubes, four by four samples a texel, so a ring is anti-aliased and carries
// its own shadow where another lies over it) and builds the 2048 colour palette
// and the sine, bump, glint and wave tables; that is the only place sinf, cosf,
// sqrtf, expf and powf run. A frame then does three things. update() works out a
// grid of 17 by 33 nodes four LED apart, each one reading twelve folds as table
// lookups, with what depends on the column or the row alone done once for it,
// and moves 512 ring glints on integer clocks that wrap by themselves. draw()
// reads each row's three packed fields from the node rows once and, per LED,
// blends them across, reads one texel, one glint and one palette entry. While no
// new weave is knitting in nothing asks which weave a LED belongs to. No libm
// call, nothing allocated after setup(). The statics are about 30 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FourInOne {
const char* NAME = "Four in One";
const char* const KNOB_LABELS[4] = {"Weave", "Pleats", "Heft", "Jangle"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int GW = 17;
constexpr int GH = 33;
constexpr int NWV = 4;
constexpr int NG = 5;
constexpr int NF = 12;

// knobs, opening where the Lab opens them
float weave = 0.0f;
float pleats = 2.0f;
float heft = 0.0f;
float jangle = 0.06f;

// ---- the weaves ------------------------------------------------------------
struct Ring {
  float cx, cy, ang, a, b, w;
  int ch, nf, z;
};
struct Weave {
  float pw, ph;
  int th, n;
  Ring r[4];
};
static const Weave WEAVE[NWV] = {
    {10.4f, 10.4f, 32, 2, {{2.6f, 2.6f, -45.0f, 4.3f, 2.7f, 1.0f, 1, 2, 0}, {7.8f, 7.8f, 45.0f, 4.3f, 2.7f, 1.0f, -1, 2, 1}}},
    {6.4f, 11.085f, 64, 2, {{1.6f, 2.5f, -30.0f, 3.45f, 2.9f, 0.9f, 1, 3, 0}, {4.8f, 8.04f, 30.0f, 3.45f, 2.9f, 0.9f, -1, 3, 1}}},
    {12.0f, 12.0f, 32, 4, {{3.0f, 3.0f, -45.0f, 5.2f, 3.7f, 1.1f, 1, 2, 0}, {9.0f, 9.0f, 45.0f, 5.2f, 3.7f, 1.1f, -1, 2, 1}, {9.0f, 3.0f, 0.0f, 1.8f, 1.8f, 0.8f, 1, 2, 2}, {3.0f, 9.0f, 0.0f, 1.8f, 1.8f, 0.8f, -1, 2, 3}}},
    {10.4f, 10.4f, 32, 2, {{2.6f, 2.6f, -50.0f, 4.7f, 2.3f, 0.95f, 1, 2, 0}, {7.8f, 7.8f, -50.0f, 4.7f, 2.3f, 0.95f, 1, 2, 1}}},
};
static const int TOFF[NWV] = {0, 1024, 3072, 4096};

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t TEX[5120];  // shade 0..31 in the low five bits, which ring of the repeat in the top three
int THM[NWV], CSH[NWV], SUW[NWV], SVW[NWV];
int16_t JROW[NWV * 64];
uint8_t PAL[2048 * 3];
uint8_t BUMP[256];
uint8_t GLT[1024];
int16_t PULSE[256], PULSV[256], ENV[256];
uint16_t GR[512];

struct Rep {
  float cx, cy, c, s, a, b, w, rad;
  int ch, nf, z, id;
};
static Rep reps[36];
static int cand[36];
static int ncand;
static int pkPr, pkId;
static float pkVal;
static float LT[6];

static void pick(float X, float Y) {
  pkPr = -1;
  pkVal = 0.0f;
  pkId = 0;
  for (int k = 0; k < ncand; k++) {
    const Rep& q = reps[cand[k]];
    const float dx = X - q.cx, dy = Y - q.cy;
    if (dx > q.rad || dx < -q.rad || dy > q.rad || dy < -q.rad) continue;
    const float px = dx * q.c + dy * q.s, py = -dx * q.s + dy * q.c;
    const float qx = px / q.a, qy = py / q.b;
    const float gx = (2.0f * qx) / q.a, gy = (2.0f * qy) / q.b;
    const float gl = sqrtf(gx * gx + gy * gy) + 1e-9f;
    const float d = (qx * qx + qy * qy - 1.0f) / gl;
    if (d > q.w || d < -q.w) continue;
    const float sec = q.nf == 2 ? qx * qy : qy * (3.0f * qx * qx - qy * qy);
    const int f = sec > 0.0f ? q.ch : sec < 0.0f ? -q.ch : 1;
    const int pr = (f > 0 ? 16 : 0) + q.z;
    if (pr <= pkPr) continue;
    pkPr = pr;
    pkId = q.id;
    const float t = d / q.w;
    const float nx0 = gx / gl, ny0 = gy / gl;
    const float nxs = (q.c * nx0 - q.s * ny0) * t, nys = (q.s * nx0 + q.c * ny0) * t;
    const float nzz = 1.0f - t * t;
    const float nz = sqrtf(nzz > 0.0f ? nzz : 0.0f);
    float ndl = nxs * LT[0] + nys * LT[1] + nz * LT[2];
    float ndh = nxs * LT[3] + nys * LT[4] + nz * LT[5];
    ndl = ndl > 0.0f ? ndl : 0.0f;
    ndh = ndh > 0.0f ? ndh : 0.0f;
    float v = 0.12f + 0.65f * ndl + 1.0f * powf(ndh, 14.0f);
    if (f < 0) v *= 0.72f;
    pkVal = v > 1.0f ? 1.0f : v;
  }
}

// ---- state -------------------------------------------------------------------
bool inited = false;
int wc = 0, wn = 0, n8 = 512, h8 = 0, j8 = 15;
uint32_t fp[NF] = {0x1234abcdu, 0x5bd1e995u, 0x7f4a7c15u, 0x3c6ef372u, 0x510e527fu, 0x2545f491u, 0x6c8e9cf5u, 0x1b873593u, 0x4f1bbcdcu, 0x7a3c5d19u, 0x0f1e2d3cu, 0x39b4a7e1u};
uint32_t lxc = 0x243f6a88u, lyc = 0x13198a2eu, lgc = 0x03707344u, rac = 0, rbc = 0x452821e6u, gwc = 0, swc = 0x6a09e667u;
int shockIn = 1100000, nw = 0;
int wy[4], wa[4], wv[4], wk[4];
int fy = -(1 << 30);
int jIn = 2000000;
int jr[2 * NF], jt[2 * NF];
uint32_t gph[512];
uint8_t G[512];
uint32_t DUV[GW * GH], RM[GW * GH];  // DU and DV, then R and M, each pair in one word so a blend does both
uint8_t PP[GW * GH];
int U0c[FRAME_W], U0n[FRAME_W], V0c[FRAME_H], V0n[FRAME_H];

static const int MUL[NF] = {256, 300, 140, 205, 110, 310, 230, 400, 270, 350, 200, 380};
static const int VK[NF] = {360, -270, 510, -390, 195, 450, -330, 250, -480, 300, -210, 420};
static const int GYK[NF] = {36, -52, 24, -32, 48, 90, -130, 70, -160, 110, -80, 150};
static const int EPSK[NG] = {70, 70, 70, 70, 70};
static const int SLK[NG] = {64, 64, 64, 64, 64};
static const int CRK[NF] = {70, 70, 70, 70, 70, 35, 35, 35, 35, 35, 35, 35};
static const int SWK[NF] = {150, -120, 190, 100, -170, 130, -90, 160, -140, 110, -180, 90};

inline int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);

  // the weaves
  {
    const float LX = -0.45f, LY = -0.6f, LZ = 0.66f;
    const float ll = sqrtf(LX * LX + LY * LY + LZ * LZ);
    const float lx = LX / ll, ly = LY / ll, lz = LZ / ll;
    const float hx0 = lx, hy0 = ly, hz0 = lz + 1.0f;
    const float hl = sqrtf(hx0 * hx0 + hy0 * hy0 + hz0 * hz0);
    LT[0] = lx;
    LT[1] = ly;
    LT[2] = lz;
    LT[3] = hx0 / hl;
    LT[4] = hy0 / hl;
    LT[5] = hz0 / hl;
    const int S = 4;
    for (int wi = 0; wi < NWV; wi++) {
      const Weave& wv2 = WEAVE[wi];
      const int th = wv2.th;
      const float su = 32.0f / wv2.pw, sv = (float)th / wv2.ph;
      THM[wi] = th - 1;
      CSH[wi] = th == 32 ? 11 : 12;
      SUW[wi] = PFMath::ifloor(su * 64.0f + 0.5f);
      SVW[wi] = PFMath::ifloor(sv * 64.0f + 0.5f);
      int nr = 0;
      for (int id = 0; id < wv2.n; id++) {
        const Ring& r = wv2.r[id];
        const float ang = (r.ang * 3.14159265f) / 180.0f;
        const float cc = cosf(ang), ss = sinf(ang);
        for (int i = -1; i <= 1; i++)
          for (int j = -1; j <= 1; j++) {
            Rep& q = reps[nr++];
            q.cx = r.cx + (float)i * wv2.pw;
            q.cy = r.cy + (float)j * wv2.ph;
            q.c = cc;
            q.s = ss;
            q.a = r.a;
            q.b = r.b;
            q.w = r.w;
            q.ch = r.ch;
            q.nf = r.nf;
            q.z = r.z;
            q.id = id;
            q.rad = r.a + r.w + 0.1f;
          }
      }
      for (int ty = 0; ty < th; ty++) {
        JROW[wi * 64 + ty] = (int16_t)PFMath::ifloor(cosf((((float)ty + 0.5f) / sv - wv2.r[0].cy) * ((2.0f * 3.14159265f) / wv2.ph)) * 256.0f + 0.5f);
        for (int tx = 0; tx < 32; tx++) {
          const float x0 = (float)tx / su, x1 = (float)(tx + 1) / su, y0 = (float)ty / sv, y1 = (float)(ty + 1) / sv;
          ncand = 0;
          for (int k = 0; k < nr; k++) {
            const Rep& q = reps[k];
            if (x1 > q.cx - q.rad && x0 < q.cx + q.rad && y1 > q.cy - q.rad && y0 < q.cy + q.rad) cand[ncand++] = k;
          }
          float sum = 0.0f;
          int bestId = 0, idPr = -1;
          for (int sj = 0; sj < S; sj++)
            for (int si = 0; si < S; si++) {
              const float X = ((float)tx + ((float)si + 0.5f) / (float)S) / su, Y = ((float)ty + ((float)sj + 0.5f) / (float)S) / sv;
              pick(X, Y);
              if (pkPr < 0) continue;
              float v = pkVal;
              const int pr0 = pkPr, id0 = pkId;
              pick(X + 0.55f, Y + 0.7f);
              if (pkPr > pr0) v *= 0.5f;
              pkId = id0;
              pkPr = pr0;
              sum += v;
              if (pkPr > idPr) {
                idPr = pkPr;
                bestId = pkId;
              }
            }
          TEX[TOFF[wi] + ty * 32 + tx] = (uint8_t)(PFMath::ifloor((sum / (float)(S * S)) * 31.0f + 0.5f) | (bestId << 5));
        }
      }
    }
  }

  // the palette: shade (5 bits) x pleat light (3 bits) x lamp (3 bits)
  {
    static const float stops[5][4] = {{0.0f, 10.0f, 14.0f, 24.0f}, {0.15f, 46.0f, 58.0f, 78.0f}, {0.4f, 118.0f, 138.0f, 164.0f}, {0.7f, 186.0f, 204.0f, 224.0f}, {1.0f, 246.0f, 250.0f, 255.0f}};
    static const float AMB[3] = {255.0f, 200.0f, 120.0f};
    for (int s = 0; s < 32; s++)
      for (int p3 = 0; p3 < 8; p3++)
        for (int m3 = 0; m3 < 8; m3++) {
          const float v = (float)s / 31.0f, p = 0.2f + 0.8f * ((float)p3 / 7.0f), m = (float)m3 / 7.0f;
          float rgb[3];
          if (s == 0) {
            rgb[0] = 5.0f + m * 18.0f;
            rgb[1] = 7.0f + m * 10.0f;
            rgb[2] = 16.0f + m * 3.0f;
          } else {
            float c[3] = {0.0f, 0.0f, 0.0f};
            for (int i = 1; i < 5; i++)
              if (v <= stops[i][0]) {
                const float f = (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
                for (int k = 0; k < 3; k++) c[k] = stops[i - 1][k + 1] + (stops[i][k + 1] - stops[i - 1][k + 1]) * f;
                break;
              }
            for (int k = 0; k < 3; k++) rgb[k] = c[k] * (0.62f + 0.08f * m) + AMB[k] * m * (0.3f + 0.6f * v) * 0.8f;
          }
          const int o = ((s << 6) | (p3 << 3) | m3) * 3;
          const float gain = s == 0 ? 0.6f + 0.4f * p : p;
          for (int k = 0; k < 3; k++) {
            int q = PFMath::ifloor(rgb[k] * gain + 0.5f);
            PAL[o + k] = (uint8_t)(q > 255 ? 255 : q);
          }
        }
  }

  for (int i = 0; i < 256; i++) {
    const float x = (float)i / 255.0f;
    BUMP[i] = (uint8_t)PFMath::ifloor((1.0f - x * x) * (1.0f - x * x) * 255.0f + 0.5f);
  }
  for (int i = 0; i < 1024; i++) {
    const float s = sinf((float)i * (TWO_PI / 1024.0f));
    GLT[i] = s > 0.0f ? (uint8_t)PFMath::ifloor(powf(s, 3.0f) * 255.0f + 0.5f) : 0;
  }
  for (int i = 0; i < 256; i++) {
    const float z = (float)(i - 128) / 4.0f;
    const float e = expf(-((z / 13.0f) * (z / 13.0f)));
    PULSE[i] = (int16_t)PFMath::ifloor(cosf((z * 2.0f * 3.14159265f) / 18.0f) * e * 256.0f + 0.5f);
    PULSV[i] = (int16_t)PFMath::ifloor(sinf((z * 2.0f * 3.14159265f) / 18.0f) * e * 256.0f + 0.5f);
    ENV[i] = (int16_t)PFMath::ifloor(e * 256.0f + 0.5f);
  }
  for (int i = 0; i < 512; i++) {
    const uint32_t h = (uint32_t)(i + 1) * 2654435761u;
    gph[i] = h;
    GR[i] = (uint16_t)(1700 + (((h >> 11) * 40503u) >> 16) % 1900u);
  }
  for (int k = 0; k < NF; k++) jr[NF + k] = jt[NF + k] = 170 << 4;
  inited = false;
}

static void densities(int w, int* U0, int* V0) {
  const int hf = 256 + ((46 * h8) >> 8);
  const int su = (SUW[w] * hf) >> 8;
  const int sv = (SVW[w] << 8) / hf;
  for (int x = 0; x < FRAME_W; x++) U0[x] = x * su;
  const int g = (h8 * 50) >> 8;
  int v = 0;
  for (int y = 0; y < FRAME_H; y++) {
    V0[y] = v >> 8;
    v += sv * (256 - ((g * (128 - y)) >> 7));
  }
}

static void step(int wT, uint32_t us) {
  if (!inited) {
    inited = true;
    wc = wT;
    wn = wT;
  }
  int FX[NF];
  for (int k = 0; k < NF; k++) FX[k] = k < NG ? (n8 * MUL[k]) >> 8 : (MUL[k] * (260 + (n8 >> 3))) >> 8;
  jIn -= (int)us;
  if (jIn <= 0) {
    jIn = 2000000 + (int)(((uint64_t)(esp_random() >> 8) * 2500000u) >> 24);
    for (int k = 0; k < NF; k++) {
      const uint32_t r = esp_random();
      jt[k] = ((((int)(r & 0xffffu) * 400) >> 16) - 200) << 4;
      jt[NF + k] = (90 + (((int)(r >> 16) * 166) >> 16)) << 4;
    }
  }
  for (int i = 0; i < 2 * NF; i++) jr[i] += ((jt[i] - jr[i]) * (int)us + (1 << 21)) >> 22;
  for (int k = 0; k < NF; k++) {
    const int rate = (((VK[k] * (512 + FX[k])) >> 7) * (256 + (jr[k] >> 4))) >> 8;
    fp[k] += us * (uint32_t)rate;
  }
  gwc += us * 3030u;
  swc += us * 130u;
  lxc += us * 420u;
  lyc += us * 270u;
  lgc += us * 149u;
  rac += us * 4470u;
  rbc += us * 2090u;

  if (wn == wc && wc != wT && fy < -(1 << 29)) {
    wn = wT;
    wy[3] = -20 * 256;
    wa[3] = 256;
    wv[3] = 150 * 256;
    fy = wy[3];
  }
  shockIn -= (int)us;
  if (shockIn <= 0) {
    const uint32_t a = esp_random(), b = esp_random();
    shockIn = 3000000 + (int)(((uint64_t)(a >> 8) * 5000000u) >> 24);
    if (nw < 3) {
      int slot = 0;
      while (slot < 3 && wk[slot]) slot++;
      wk[slot] = 1;
      wy[slot] = -30 * 256;
      wa[slot] = 150 + (int)((b >> 24) % 106u);
      wv[slot] = (40 + (int)((b >> 16) & 31u)) * 256;
      nw++;
    }
  }
  for (int i = 0; i < 4; i++) {
    if (i < 3 ? !wk[i] : fy < -(1 << 29)) continue;
    wy[i] += (int)(((int64_t)wv[i] * (int64_t)us) / 1000000);
    if (wy[i] > (FRAME_H + 48) * 256) {
      if (i < 3) {
        wk[i] = 0;
        nw--;
      } else {
        fy = -(1 << 30);
        wc = wn;
      }
    } else if (i == 3) {
      fy = wy[3];
    }
  }

  // drape and lamp on a grid of nodes four LED apart; what depends on the column alone or the row alone is worked out once
  const int eps = 66 + ((12 * n8) >> 8);
  int A[NG], A3[NG], SL[NG], CR[NF], CX[NF * GW], RY[NF];
  for (int k = 0; k < NF; k++) {
    const int am = jr[NF + k] >> 4;
    CR[k] = k < NG ? (CRK[k] * am) >> 8 : (((CRK[k] * am) >> 8) * (160 + ((n8 * 7) >> 4))) >> 8;
    if (k < NG) {
      A[k] = ((((eps * EPSK[k]) >> 8) * am >> 8) * 2611) / FX[k];
      A3[k] = (A[k] * 3) >> 3;
      SL[k] = (SLK[k] * am) >> 8;
    }
    const int p0 = (int)(fp[k] >> 22) + (k < NG ? 0 : 256);
    for (int gx = 0; gx < GW; gx++) CX[k * GW + gx] = ((gx * 4 * FX[k]) >> 4) + p0;
  }
  const int xl = 32 + ((SIN[lxc >> 22] * 44) >> 14);
  const int yl = 64 + ((SIN[lyc >> 22] * 80) >> 14);
  const int g0 = (SIN[lgc >> 22] * 6) >> 3;
  const int ia0 = (int)(rac >> 22), ib0 = (int)(rbc >> 22), gw0 = (int)(gwc >> 22), sw0 = (int)(swc >> 22);
  const int sg = 90 + ((166 * j8) >> 8);
  int CDX[GW], CIA[GW], CIB[GW], CGI[GW];
  for (int gx = 0; gx < GW; gx++) {
    const int x = gx * 4, dx = x - xl;
    CDX[gx] = dx * dx;
    CIA[gx] = (x * 13) >> 4;
    CIB[gx] = (x * 9) >> 4;
    CGI[gx] = (x * 11) >> 4;
  }
  int ACT[4], nact = 0;
  for (int w = 0; w < 4; w++)
    if (w < 3 ? wk[w] != 0 : fy >= -(1 << 29)) ACT[nact++] = w;
  for (int gy = 0; gy < GH; gy++) {
    const int y = gy * 4;
    const int swy = SIN[((y * 3) + sw0) & 1023];
    for (int k = 0; k < NF; k++) RY[k] = ((y * GYK[k]) >> 3) + ((swy * SWK[k]) >> 14);
    const int dy = y - yl, dy2 = dy * dy;
    const int rIA = ia0 + ((y * 683) >> 4), rIB = ib0 + ((y * 443) >> 4), rGI = gw0 + ((y * 17) >> 4);
    const int wamp = 256 - ((y * 3) >> 1);
    for (int gx = 0; gx < GW; gx++) {
      const int x = gx * 4;
      int du = 0, dv = 0, cs = 0, sl = 0;
      for (int k = 0; k < NG; k++) {
        const int idx = (CX[k * GW + gx] + RY[k]) & 1023;
        const int s = SIN[idx], c = SIN[(idx + 256) & 1023];
        du += A[k] * s;
        dv += A3[k] * c;
        cs += CR[k] * c;
        sl += SL[k] * s;
      }
      for (int k = NG; k < NF; k++) cs += CR[k] * SIN[(CX[k * GW + gx] + RY[k]) & 1023];
      du >>= 14;
      dv >>= 14;
      cs >>= 14;
      sl >>= 14;
      const int d2 = (CDX[gx] + dy2) >> 4;
      const int mSpot = BUMP[d2 > 255 ? 255 : d2];
      int z = (sl << 6) - g0;
      z = (z < 0 ? -z : z) >> 5;
      const int mBand = BUMP[z > 255 ? 255 : z];
      int m = 46 + ((mSpot * 130) >> 8) + ((mBand * (60 + ((mSpot * 100) >> 8))) >> 8);
      const int p = 128 - ((400 * cs) >> 8);
      const int gv = SIN[(rGI + CGI[gx]) & 1023];
      m += gv > 0 ? (gv * 45) >> 14 : 0;
      int r = ((SIN[(rIA + CIA[gx]) & 1023] + ((SIN[(rIB - CIB[gx]) & 1023] * 154) >> 8)) * j8) >> 14;
      for (int a = 0; a < nact; a++) {
        const int w = ACT[a];
        const int zi = (((y << 8) - wy[w] - (x - 32) * 40) >> 6) + 128;
        if (zi < 0 || zi > 255) continue;
        const int amp = w < 3 ? (((wa[w] * wamp) >> 8) * sg) >> 8 : 256;
        r += (((amp * PULSE[zi]) >> 8) * 448) >> 8;
        dv += (((amp * PULSV[zi]) >> 8) * 205) >> 8;
        m += (amp * ENV[zi]) >> 9;
      }
      const int o = gy * GW + gx;
      DUV[o] = ((uint32_t)(clampi(du, -1000, 1000) + 1024) << 16) | (uint32_t)(clampi(dv, -1000, 1000) + 1024);
      RM[o] = ((uint32_t)(clampi(r, -900, 900) + 1024) << 16) | (uint32_t)clampi(m, 0, 255);
      PP[o] = (uint8_t)clampi(p, 0, 255);
    }
  }
  for (int i = 0; i < 512; i++) {
    gph[i] += us * (uint32_t)GR[i];
    G[i] = (uint8_t)((GLT[gph[i] >> 22] * 330) >> 8);
  }
  densities(wc, U0c, V0c);
  densities(wn, U0n, V0n);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &weave, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &pleats, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &heft, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &jangle, 0.0f, 1.0f, 1.0f / 48.0f);
  const float wk0 = weave < 0.0f ? 0.0f : weave > 3.0f ? 3.0f : weave;
  const int wT = clampi(PFMath::ifloor(wk0 + 0.5f), 0, NWV - 1);
  n8 = PFMath::ifloor((pleats < 1.0f ? 1.0f : pleats > 4.0f ? 4.0f : pleats) * 256.0f);
  h8 = PFMath::ifloor((heft < -1.0f ? -1.0f : heft > 1.0f ? 1.0f : heft) * 256.0f);
  j8 = PFMath::ifloor((jangle < 0.0f ? 0.0f : jangle > 1.0f ? 1.0f : jangle) * 256.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  step(wT, us);
}

// One frame's rows. FRONT is true while a new weave is being knitted in from the top: then each LED
// asks which side of the front it is on. Otherwise the whole cloth is one weave and nothing is asked.
template <bool FRONT>
static void rows() {
  uint32_t ruv[GW], rrm[GW], rp[GW];
  const int fyv = fy;
  for (int y = 0; y < FRAME_H; y++) {
    const int gy = y >> 2, wy2 = y & 3, wy4 = 4 - wy2, b0 = gy * GW, b1 = b0 + GW;
    for (int g = 0; g < GW; g++) {
      ruv[g] = DUV[b0 + g] * (uint32_t)wy4 + DUV[b1 + g] * (uint32_t)wy2;
      rrm[g] = RM[b0 + g] * (uint32_t)wy4 + RM[b1 + g] * (uint32_t)wy2;
      rp[g] = PP[b0 + g] * (uint32_t)wy4 + PP[b1 + g] * (uint32_t)wy2;
    }
    const int yq = y << 8;
    const int* u0 = U0c;
    const int vc = V0c[y], vn = V0n[y];
    int w = wc;
    const uint8_t* tex = TEX + TOFF[w];
    const int16_t* jrow = JROW + w * 64;
    int thm = THM[w], csh = CSH[w];
    for (int x = 0; x < FRAME_W; x++) {
      const int wx = x & 3, g = x >> 2, wx4 = 4 - wx;
      const uint32_t uv = ruv[g] * (uint32_t)wx4 + ruv[g + 1] * (uint32_t)wx;
      const uint32_t rm = rrm[g] * (uint32_t)wx4 + rrm[g + 1] * (uint32_t)wx;
      const int dU = (int)(uv >> 20) - 1024, dV = (int)((uv & 0xffffu) >> 4) - 1024;
      const int R = (int)(rm >> 20) - 1024, M = (int)((rm & 0xffffu) >> 4);
      const int P = (int)((rp[g] * (uint32_t)wx4 + rp[g + 1] * (uint32_t)wx) >> 4);
      int vb, ub;
      if (FRONT) {
        const bool useN = yq - fyv < (x - 32) * 40;
        w = useN ? wn : wc;
        tex = TEX + TOFF[w];
        jrow = JROW + w * 64;
        thm = THM[w];
        csh = CSH[w];
        vb = useN ? vn : vc;
        ub = useN ? U0n[x] : u0[x];
      } else {
        vb = vc;
        ub = u0[x];
      }
      const int v = vb + dV;
      const int ty = (v >> 6) & thm;
      const int u = ub + dU + ((R * jrow[ty]) >> 8);
      const int tb = tex[(ty << 5) + ((u >> 6) & 31)];
      int m = M + G[(((u >> 11) & 7) << 3) | (((v >> csh) & 7) << 6) | (tb >> 5)];
      if (m > 255) m = 255;
      const int k = (((tb & 31) << 6) | ((P >> 5) << 3) | (m >> 5)) * 3;
      PFCanvas::setPixel(x, y, PAL[k], PAL[k + 1], PAL[k + 2]);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited) {
    const float wk0 = weave < 0.0f ? 0.0f : weave > 3.0f ? 3.0f : weave;
    step(clampi(PFMath::ifloor(wk0 + 0.5f), 0, NWV - 1), 0);
  }
  if (fy >= -(1 << 29))
    rows<true>();
  else
    rows<false>();
  PFCanvas::present();
}
}  // namespace FourInOne
