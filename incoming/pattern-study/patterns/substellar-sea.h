// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Substellar Sea
// Author:  patternflow-lab
// Lineage: the eyeball planet that climate modellers drew for worlds tidally locked to M dwarfs, open water under the star and ice everywhere else (Pierrehumbert, 2011, from memory), the lobster shape a moving ocean gives that open water, carried east along the equator and pushed out in two lobes to the west (Hu and Yang, 2014, from memory), the thick convective cloud that sits over the substellar point (Yang, Cowan and Abbot, 2013, from memory), and the flares of Proxima Centauri; the planet is invented, a little larger than Earth with an eccentricity near 0.04, so the star swings 4.5 degrees east and west in the sky once an orbit and the cloud follows six seconds behind; the orbit is pressed into 83 seconds; the star is near 3900 K, so white ice comes out peach and open water, which drinks red light, is a dark navy; the colours of a flare are the star getting briefly hotter; original, pattern round 415
// Twin:    incoming/pattern-study/patterns/substellar-sea.js (the JavaScript is the source of truth)
//
// The device's copy of Substellar Sea, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// globe's height by radius, the warmth the ocean carries by three dot
// products, the light in each channel by the star's height, the glint, the
// air at the limb, and maps of 64 by 64 laid over the lit hemisphere (the
// coast's wobble, the snow combed into streaks, each texel's angle and
// distance from the substellar point, and the low cloud's two textures). It
// then runs the cloud cells and the floes for ten seconds, so the first frame
// is the face. A frame moves 96 cells and 16 floes a step every 40 ms, remakes
// an eighth of the low cloud (512 texels, two texture reads each), lays the
// cells and floes on two maps as soft discs, turns the camera by a few
// multiplies and rebuilds the light tables for the flare's colour. The warmth
// map, 4096 texels, is remade only when Current moves it. A LED on the globe
// then takes one table read for its height, four dot products of three terms
// (a fifth over open water, for the glint), four reads of the warmth map, six
// of the cloud and floe maps, and three multiplies for the light; the slope
// that shades a cloud cell comes out of the same four reads as its thickness.
// A LED on the night side is one dot product and is not written, since
// setFrame() cleared it, and past the thin air a row is skipped whole. No libm
// call runs after setup() and nothing is allocated. PFMem gives one block of
// 64 KB: the 4 KB height table, four maps of 16-bit texels and seven of bytes.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SubstellarSea {
const char* NAME = "Substellar Sea";
const char* const KNOB_LABELS[4] = {"Thaw", "Phase", "Current", "Convection"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int ONE = 16777216;  // 1 in Q24
constexpr int MS = 64;         // the side of the maps laid over the lit hemisphere
constexpr int NC = 96;         // cloud cells
constexpr int NF = 16;         // floes
constexpr int TICK = 40;       // ms a step of the cells and the floes
constexpr int E = 160;         // half the width of the ice edge, in Q12 of the warmth
// how far each slow layer wanders. A frame 20 s from another should differ in many of them at once
constexpr int LIB = 3277;      // the libration, 4.5 degrees (in 1/262144 of a turn)
constexpr int CAM_A = 40;      // the probe's phase, about 7 degrees either way
constexpr int CAM_B = 44;      // north or south of the line to the star, about 8
constexpr int CAM_R = 44;      // the roll, about 8
constexpr int CAM_Z = 24;      // the globe's size, 4.7% either way
constexpr int CAM_X = 330;     // its place across, about 2.2 LEDs either way, so the limb stays on the panel
constexpr int CAM_Y = 102;     // and up and down, about 2
constexpr int ACT_LO = 1024;   // the convection at its weakest, a quarter of the cells (Q12)
constexpr int ACT_SPAN = 6144; // and up to 1.75 times them
constexpr int OFF = 110;       // how far the cloud cluster wanders off the substellar point, up to 0.2 of the radius

// knobs, opening where the Lab opens them
float thawK = 0.0f;
float phaseK = 2.0f;
float currK = 0.0f;
float convK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t FE[544], FR[544], FC[544];  // 544, so a dot product a little past one still reads the value at one
static uint8_t EXPT[1024];
static int16_t IR[544], IG[544], IB[544], SKY[544];
static int16_t CRV[256];
static int16_t GL[544];
static uint8_t AG[257], VEIL[257];
static int16_t VA[257];  // the two together, as draw reads them
static int16_t SNW[256]; // how much of the ice is snow by the streak texture
static int16_t THN[901]; // how thin new ice is by how far the warmth falls short of melting (index s + 900)
static uint8_t HZ[128];
static int16_t PROF[65], DOMEP[65], FLP[65];
static int16_t ATN[513];
static int16_t LR[544], LG[544], LB[544];
static int16_t* ZT = nullptr;   // the globe's height by radius squared, 2048 steps, from PFMem
static uint8_t* CN = nullptr;   // the coast's wobble, 64 by 64
static uint8_t* IT = nullptr;   // the snow's streaks, 64 by 64
static uint8_t* CMAP = nullptr; // the cloud, laid each frame
static uint8_t* FMAP = nullptr; // the floes, laid each frame
static uint8_t* SMAP = nullptr; // the low cloud, an eighth of it remade each frame
static int16_t* WA = nullptr;   // each map texel's height toward the star, 0 past the limb
static int16_t* WM = nullptr;   // the warmth at each texel, remade when Thaw or Current moves it
static int wsig[7];
static int16_t* PA = nullptr;   // each map texel's angle round the substellar point, turned with distance out
static int16_t* PR = nullptr;   // and its distance out
static uint8_t* CT1 = nullptr;  // the low cloud's two textures, 8 and 16 steps round, 64 by 64
static uint8_t* CT2 = nullptr;
static bool tabled = false;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static int isqrt(int n) {
  if (n <= 0) return 0;
  int x = 1;
  while (x * x <= n) x <<= 1;
  int lo = x >> 1;
  int hi = x;
  while (hi - lo > 1) {
    const int m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the sine of an angle in 1/262144 of a turn, interpolated
static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }

// a bump of 4096 at 0 falling to 0 at u = 4096 (Q12): (1 - u^2)^2
static int bump(int u) {
  if (u >= 4096) return 0;
  if (u < 0) u = -u;
  const int q = 4096 - ((u * u) >> 12);
  return (q * q) >> 12;
}

// the angle of (u, v) in steps of a 4096 turn, u and v Q12
static int atan2q(int v, int u) {
  const int ax = u < 0 ? -u : u;
  const int ay = v < 0 ? -v : v;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = ATN[(ay * 512) / ax];
  else a = 1024 - ATN[(ax * 512) / ay];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}

// a texture at (u, v) in 256ths of a step, both ways round
static int ctex(const uint8_t* tex, int u, int v) {
  const int iu = (u >> 8) & 63;
  const int iv = (v >> 8) & 63;
  const int fu = u & 255;
  const int fv = v & 255;
  const int iu1 = (iu + 1) & 63;
  const int iv1 = (iv + 1) & 63;
  const int t00 = tex[iv * 64 + iu];
  const int t10 = tex[iv * 64 + iu1];
  const int t01 = tex[iv1 * 64 + iu];
  const int t11 = tex[iv1 * 64 + iu1];
  const int a0 = t00 + (((t10 - t00) * fu) >> 8);
  const int a1 = t01 + (((t11 - t01) * fu) >> 8);
  return a0 + (((a1 - a0) * fv) >> 8);
}

static void bakeNoise(uint8_t* out, int seed, const int* scales, const int* weights, int n) {
  for (int y = 0; y < MS; y++) {
    for (int x = 0; x < MS; x++) {
      int v = 0;
      for (int o = 0; o < n; o++) {
        const int s = scales[o];
        const int gx = x / s;
        const int gy = y / s;
        const int fx = ((x - gx * s) * 256) / s;
        const int fy = ((y - gy * s) * 256) / s;
        const int sx = (fx * fx * (768 - 2 * fx)) >> 16;
        const int sy = (fy * fy * (768 - 2 * fy)) >> 16;
        const int h00 = (int)(hashv(gx, gy, seed + o) & 255u);
        const int h10 = (int)(hashv(gx + 1, gy, seed + o) & 255u);
        const int h01 = (int)(hashv(gx, gy + 1, seed + o) & 255u);
        const int h11 = (int)(hashv(gx + 1, gy + 1, seed + o) & 255u);
        const int a = h00 + (((h10 - h00) * sx) >> 8);
        const int b = h01 + (((h11 - h01) * sx) >> 8);
        v += (a + (((b - a) * sy) >> 8)) * weights[o];
      }
      out[y * MS + x] = (uint8_t)(v >> 8);
    }
  }
}

static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 0; i < 2048; i++) ZT[i] = (int16_t)isqrt((2048 - i) * 8192 - 4096);
  for (int i = 0; i < 544; i++) {
    const int d = (i < 512 ? i : 512) * 16 - 4096;
    FE[i] = (int16_t)(d > 2350 ? bump(((4096 - d) * 4096) / 1746) : 0);
    FR[i] = (int16_t)(d > 3547 ? bump(((4096 - d) * 4096) / 549) : 0);
    FC[i] = (int16_t)(i * 8 < 1534 ? bump((i * 8 * 4096) / 1534) : 0);
  }
  {
    int e = 32768;
    for (int i = 0; i < 1024; i++) {
      EXPT[i] = (uint8_t)((e * 255) >> 15);
      e = (e * 32260) >> 15;
    }
  }
  for (int i = 0; i < 544; i++) {
    const int m = (i < 512 ? i : 512) * 16 - 4096;
    int u = (m + 246) * 4096 / 4342;
    if ((m + 246) * 4096 < 0 && u * 4342 != (m + 246) * 4096) u--;  // floor, as the JavaScript does
    u = u < 0 ? 0 : u > 4096 ? 4096 : u;
    const int lam = isqrt(u * 4096);
    const int lit = (lam * 3 + u) >> 2;
    const int mu = m > 120 ? m : 120;
    int air = (4096 * 64) / mu - 64;
    air = air > 1023 ? 1023 : air;
    const int tr = EXPT[(air * 3) >> 6] + 1;
    const int tg = EXPT[(air * 22) >> 6] + 1;
    const int tb = EXPT[(air * 58) >> 6] + 1;
    IR[i] = (int16_t)((lit * tr) >> 12);
    IG[i] = (int16_t)((lit * tg) >> 12);
    IB[i] = (int16_t)((lit * tb) >> 12);
    int s = (m + 900) * 256 / 2200;
    if ((m + 900) < 0 && s * 2200 != (m + 900) * 256) s--;
    s = s < 0 ? 0 : s > 256 ? 256 : s;
    SKY[i] = (int16_t)((s * s) >> 8);
  }
  for (int i = 0; i < 256; i++) CRV[i] = (int16_t)((i * 300) / (i + 46));
  for (int i = 0; i < 544; i++) {
    const int d = (i < 512 ? i : 512) * 16 - 4096;
    int g = 0;
    if (d > 4050) g = (bump(((4096 - d) * 4096) / 46) * 360) >> 12;
    if (d > 3700) g += bump(((4096 - d) * 4096) / 396) >> 7;
    GL[i] = (int16_t)g;
  }
  for (int i = 0; i <= 256; i++) {
    AG[i] = (uint8_t)(i < 24 ? 120 : i < 64 ? ((64 - i) * (64 - i) * 120) / 1600 : 0);
    const int z = i < 8 ? 8 : i;
    const int v = 16384 / z + 40;
    VEIL[i] = (uint8_t)(v > 200 ? 200 : v);
  }
  for (int i = 0; i <= 256; i++) VA[i] = (int16_t)(VEIL[i] + AG[i]);
  for (int i = 0; i < 256; i++) SNW[i] = (int16_t)(i > 160 ? 256 : i < 80 ? 0 : ((i - 80) * 256) / 80);
  for (int i = 0; i <= 900; i++) THN[i] = (int16_t)((i * 256) / 900);
  for (int i = 0; i < 128; i++) HZ[i] = (uint8_t)(i < 72 ? ((72 - i) * (72 - i) * 160) / 5184 : 0);
  for (int k = 0; k <= 64; k++) {
    const int u = 64 - k;
    PROF[k] = (int16_t)((u * u * 256) / 4096);
    DOMEP[k] = (int16_t)(k < 24 ? 256 : ((64 - k) * (64 - k) * 256) / 1600);
    FLP[k] = (int16_t)(k < 36 ? 256 : ((64 - k) * 256) / 28);
  }
  {
    static const int sc[3] = {16, 8, 4};
    static const int wt[3] = {128, 80, 48};
    bakeNoise(CN, 101, sc, wt, 3);
  }
  {
    int j = 0;
    for (int q = 0; q <= 512; q++) {
      while (j < 512 && sinA((j + 1) * 64) * 512 <= q * cosA((j + 1) * 64)) j++;
      int k = j;
      if (j < 512) {
        const int e0 = q * cosA(j * 64) - sinA(j * 64) * 512;
        const int e1 = sinA((j + 1) * 64) * 512 - q * cosA((j + 1) * 64);
        if (e1 < e0) k = j + 1;
      }
      ATN[q] = (int16_t)k;
    }
  }
  // the snow combed into streaks round the substellar point
  {
    static const int per[2] = {44, 88};
    static const int rs2[2] = {900, 420};
    static const int wt[2] = {170, 86};
    for (int y = 0; y < MS; y++) {
      for (int x = 0; x < MS; x++) {
        const int b = x * 128 + 64 - 4096;
        const int c = 4096 - y * 128 - 64;
        const int r = isqrt(b * b + c * c);
        const int th = (atan2q(c, b) + ((r * 600) >> 12) + (c > 0 ? (r * 300) >> 12 : -((r * 300) >> 12))) & 4095;
        int v = 0;
        for (int o = 0; o < 2; o++) {
          const int ua = (th * per[o]) >> 4;
          const int ur = (r * 256) / rs2[o];
          const int ga = ua >> 8;
          const int gr = ur >> 8;
          const int fa = ua & 255;
          const int fr = ur & 255;
          const int sa = (fa * fa * (768 - 2 * fa)) >> 16;
          const int sr2 = (fr * fr * (768 - 2 * fr)) >> 16;
          const int n = per[o];
          const int h00 = (int)(hashv(ga % n, gr, 211 + o) & 255u);
          const int h10 = (int)(hashv((ga + 1) % n, gr, 211 + o) & 255u);
          const int h01 = (int)(hashv(ga % n, gr + 1, 211 + o) & 255u);
          const int h11 = (int)(hashv((ga + 1) % n, gr + 1, 211 + o) & 255u);
          const int a0 = h00 + (((h10 - h00) * sa) >> 8);
          const int a1 = h01 + (((h11 - h01) * sa) >> 8);
          v += (a0 + (((a1 - a0) * sr2) >> 8)) * wt[o];
        }
        IT[y * MS + x] = (uint8_t)(v >> 8);
      }
    }
  }
  // the low cloud's frame and textures, and the height toward the star at each texel
  for (int y = 0; y < MS; y++) {
    for (int x = 0; x < MS; x++) {
      const int b = x * 128 + 64 - 4096;
      const int c = 4096 - y * 128 - 64;
      const int r2 = b * b + c * c;
      WA[y * MS + x] = (int16_t)(r2 < ONE ? isqrt(ONE - r2) : 0);
      const int r = isqrt(r2);
      const int tw = (r * 400) >> 12;
      PA[y * MS + x] = (int16_t)((atan2q(c, b) + (c > 0 ? tw : -tw)) & 4095);
      PR[y * MS + x] = (int16_t)r;
    }
  }
  for (int j = 0; j < 64; j++) {
    for (int i = 0; i < 64; i++) {
      CT1[j * 64 + i] = (uint8_t)(hashv(i & 7, j, 301) & 255u);
      CT2[j * 64 + i] = (uint8_t)(hashv(i & 15, j, 302) & 255u);
    }
  }
  tabled = true;
}

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int acc = 0;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
// cloud cells: place (Q16 of the map), age and life in steps, radii (Q12), strength, rank
static int cx[NC], cy[NC], cg[NC], cl[NC], cr0[NC], cr1[NC], ca[NC], ck[NC];
// floes: place (Q16), size (Q12 of radius), age
static int fxs[NF], fys[NF], fsz[NF], fgs[NF];
// where the cloud is centred, the feeder bands, and the warmth's knobs
static int ccx = 0, ccy = 0, arm = 0;
// the weather: how hard the convection runs and where the cluster has wandered, with their targets
static uint32_t wNext = 0u;
static int wEp = 0;
static int act = 4096, tAct = 4096, cox = 0, coy = 0, tcox = 0, tcoy = 0, sth = 230 << 8, tsth = 230 << 8;
static int sl = -1;  // which eighth of the low cloud is remade next, -1 for all of it
static int thr = 2949, m0 = 4096, mK = 0, mR = 0;
static int kax = 3138, kbx = 2633, rax = 2963, rbx = -2075, rcz = 1923;
// the camera's wander
static uint32_t nextEp = 0u;
static int ep = 0;
static int da = 0, db = 0, dr = 0, dz = 0, dcx = 0, dcy = 0;
static int tda = 0, tdb = 0, tdr = 0, tdz = 0, tdcx = 0, tdcy = 0;
// flares
static uint32_t fT = 0u, nextFl = 0u, mT = 0u, nextMi = 0u;
static int fA = 0, mA = 0;
// per frame, from update
static int ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, qx = 0, qy = 0, qz = 0;
static int lx = 0, ly = 0, lz = 0, hx = 0, hy = 0, hz = 0;
static int ir = 4681, cx8 = 256, cy8 = 496;
static int hzr = 0, hzg = 0, hzb = 0, fwd = 0, dens = 110;
static int rgr = 0, rgg = 0, rgb = 0;  // the ring light makes through the limb from behind

// the warmth at a place on the lit hemisphere (b east, c north, Q12), as the floes feel it
static int warmth(int b, int c) {
  const int r2 = b * b + c * c;
  if (r2 >= ONE) return -4096;
  const int a = isqrt(ONE - r2);
  const int ix = (b + 4096) >> 7;
  const int iy = (4096 - c) >> 7;
  const int n = CN[(iy > 63 ? 63 : iy) * MS + (ix > 63 ? 63 : ix)];
  const int dk = (a * kax + b * kbx) >> 12;
  const int dA = (a * rax + b * rbx) >> 12;
  const int dC = (c * rcz) >> 12;
  const int ac = c < 0 ? -c : c;
  int t = (a * m0) >> 12;
  t += (((FC[ac >> 3] * FE[(dk + 4096) >> 4]) >> 12) * mK) >> 12;
  t += ((FR[(dA + dC + 4096) >> 4] + FR[(dA - dC + 4096) >> 4]) * mR) >> 12;
  t += ((n - 128) * 3) >> 1;
  return t;
}

// a cloud cell comes up over the substellar point: most near the middle, half of them along three feeder bands
static void spawnCell(int i) {
  const uint32_t h = rnd();
  const uint32_t h2 = rnd();
  int ang = (int)(h & 1023u);
  if (h2 & 1u) ang = (arm + (int)((h2 >> 1) % 3u) * 341 + ((int)((h >> 10) & 63u) - 32)) & 1023;
  int rr = (int)((h >> 16) & 1023u) + (int)((h2 >> 20) & 1023u) - 1024;
  rr = ((rr < 0 ? -rr : rr) * 3) >> 2;
  cx[i] = (ccx + ((rr * SIN[(ang + 256) & 1023]) >> 14)) * 16;
  cy[i] = (ccy + ((rr * SIN[ang]) >> 14)) * 16;
  cg[i] = 0;
  cl[i] = 120 + (int)((h2 >> 3) % 180u);
  cr0[i] = 100 + (int)((h2 >> 9) & 63u);
  cr1[i] = 260 + (int)((h2 >> 16) % 260u);
  ca[i] = 150 + (int)(h >> 26) * 3;
  ck[i] = (int)((h2 >> 24) & 255u);
}

// one step of a cell: out from the centre, turned by the planet's spin, carried east near the equator
static void stepCell(int i) {
  const int x = cx[i] >> 4;
  const int y = cy[i] >> 4;
  const int dx = x - ccx;
  const int dy = y - ccy;
  const int d = isqrt(dx * dx + dy * dy) + 1;
  int vo = d < 500 ? 30 + (d * 60) / 500 : 90 - ((d - 500) * 40) / 2500;
  vo = vo < 30 ? 30 : vo;
  int vx = (dx * vo) / d;
  int vy = (dy * vo) / d;
  const int tq = y;
  const int vx2 = vx + ((tq * vy) >> 12);
  const int vy2 = vy - ((tq * vx) >> 12);
  const int ayy = y < 0 ? -y : y;
  vx = vx2 + ((FC[ayy >> 3] * 64) >> 12);
  vy = vy2;
  cx[i] += vx;
  cy[i] += vy;
  cg[i]++;
  const int nx = cx[i] >> 4;
  const int ny = cy[i] >> 4;
  if (cg[i] >= cl[i] || nx * nx + ny * ny > 14000000) spawnCell(i);
}

// a floe breaks off the ice edge
static void spawnFloe(int i) {
  const uint32_t h = rnd();
  const int ang = (int)(h & 1023u);
  const int cs = SIN[(ang + 256) & 1023] >> 2;
  const int sn = SIN[ang] >> 2;
  int lo = 0;
  int hi = 4000;
  for (int k = 0; k < 8; k++) {
    const int mid = (lo + hi) >> 1;
    if (warmth((mid * cs) >> 12, (mid * sn) >> 12) > thr) lo = mid;
    else hi = mid;
  }
  const int r = lo - 160;
  fxs[i] = ((r * cs) >> 12) * 16;
  fys[i] = ((r * sn) >> 12) * 16;
  fsz[i] = 260 + (int)((h >> 10) % 200u);
  fgs[i] = 0;
}

// one step of a floe: the wind off the ice pushes it out over the open water, the current carries it east near the
// equator, and the warm water melts it
static void stepFloe(int i) {
  const int x = fxs[i] >> 4;
  const int y = fys[i] >> 4;
  const int ayy = y < 0 ? -y : y;
  const int band = FC[ayy >> 3];
  const int vx = ((band * 30) >> 12) - ((x * 40) >> 12) - ((y * 12) >> 12);
  const int vy = -((y * 40) >> 12) + ((x * 12) >> 12);
  fxs[i] += vx;
  fys[i] += vy;
  fgs[i]++;
  const int s = warmth(fxs[i] >> 4, fys[i] >> 4) - thr;
  const int melt = (fgs[i] & 1) + (s > 0 ? s >> 9 : 0);
  fsz[i] -= melt;
  if (fsz[i] < 60 || fgs[i] > 1500) spawnFloe(i);
}

static void stepAll() {
  for (int i = 0; i < NC; i++) stepCell(i);
  for (int i = 0; i < NF; i++) stepFloe(i);
}

static void pickEpoch() {
  const uint32_t h = hashv(ep, 77, seedv);
  tda = ((int)(h & 255u) - 128) * CAM_A;
  tdb = ((int)((h >> 8) & 255u) - 128) * CAM_B;
  tdr = ((int)((h >> 16) & 255u) - 128) * CAM_R;
  tdz = (((int)((h >> 24) & 255u) * CAM_Z) >> 8) - (CAM_Z >> 1);
  const uint32_t h2 = hashv(ep, 78, seedv);
  tdcx = (((int)(h2 & 255u) - 128) * CAM_X) >> 8;
  tdcy = (((int)((h2 >> 8) & 255u) - 128) * CAM_Y) >> 8;
}

// the weather moves on its own clock: the convection surges and fades, the cluster wanders off the substellar point,
// and the low cloud spreads and thins
static void pickWeather() {
  const uint32_t h = hashv(wEp, 81, seedv);
  tAct = ACT_LO + (((int)(h & 255u) * ACT_SPAN) >> 8);
  tcox = ((int)((h >> 8) & 255u) - 128) * OFF;
  tcoy = ((int)((h >> 16) & 255u) - 128) * OFF;
  tsth = (170 + (((int)(h >> 24) * 120) >> 8)) << 8;
}

// add a soft disc to a map: centre (Q12, b east and c north), radius (Q12), strength, profile
static void stamp(uint8_t* map, int px, int py, int rad, int amp, const int16_t* prof) {
  const int inv = 67108864 / ((rad * rad) >> 6);
  int x0 = (px - rad + 4096 - 64) >> 7;
  int x1 = (px + rad + 4096 + 64) >> 7;
  int y0 = (4096 - py - rad - 64) >> 7;
  int y1 = (4096 - py + rad + 64) >> 7;
  x0 = x0 < 0 ? 0 : x0;
  x1 = x1 > MS - 1 ? MS - 1 : x1;
  y0 = y0 < 0 ? 0 : y0;
  y1 = y1 > MS - 1 ? MS - 1 : y1;
  for (int y = y0; y <= y1; y++) {
    const int dy = 4096 - y * 128 - 64 - py;
    const int dy2 = dy * dy;
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 128 + 64 - 4096 - px;
      const int k = (((dx * dx + dy2) >> 6) * inv) >> 20;
      if (k >= 64) continue;
      const int o = y * MS + x;
      const int v = map[o] + ((prof[k] * amp) >> 8);
      map[o] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}
static void stampMax(uint8_t* map, int px, int py, int rad, const int16_t* prof) {
  const int inv = 67108864 / ((rad * rad) >> 6);
  int x0 = (px - rad + 4096 - 64) >> 7;
  int x1 = (px + rad + 4096 + 64) >> 7;
  int y0 = (4096 - py - rad - 64) >> 7;
  int y1 = (4096 - py + rad + 64) >> 7;
  x0 = x0 < 0 ? 0 : x0;
  x1 = x1 > MS - 1 ? MS - 1 : x1;
  y0 = y0 < 0 ? 0 : y0;
  y1 = y1 > MS - 1 ? MS - 1 : y1;
  for (int y = y0; y <= y1; y++) {
    const int dy = 4096 - y * 128 - 64 - py;
    const int dy2 = dy * dy;
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 128 + 64 - 4096 - px;
      const int k = (((dx * dx + dy2) >> 6) * inv) >> 20;
      if (k >= 64) continue;
      const int o = y * MS + x;
      const int v = prof[k] > 255 ? 255 : prof[k];
      if (v > map[o]) map[o] = (uint8_t)v;
    }
  }
}

void setup() {
  if (!ZT) {
    uint8_t* mem = (uint8_t*)PFMem::alloc((size_t)2048 * sizeof(int16_t) + (size_t)MS * MS * 4 * sizeof(int16_t) + (size_t)MS * MS * 5 + (size_t)64 * 64 * 2);
    if (!mem) return;
    ZT = (int16_t*)mem;
    PA = ZT + 2048;
    PR = PA + MS * MS;
    WA = PR + MS * MS;
    WM = WA + MS * MS;
    CN = (uint8_t*)(WM + MS * MS);
    IT = CN + MS * MS;
    CMAP = IT + MS * MS;
    FMAP = CMAP + MS * MS;
    SMAP = FMAP + MS * MS;
    CT1 = SMAP + MS * MS;
    CT2 = CT1 + 64 * 64;
  }
  buildTables();
  for (int i = 0; i < MS * MS; i++) {
    CMAP[i] = 0;
    FMAP[i] = 0;
    SMAP[i] = 0;
  }
  sl = -1;
  for (int i = 0; i < 7; i++) wsig[i] = -99999;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  first = true;
  tr = 0u;
  acc = 0;
  k1s = k2s = k3s = k4s = 0;
  nextEp = 0u;
  ep = 0;
  da = db = dr = dz = dcx = dcy = 0;
  tda = tdb = tdr = tdz = tdcx = tdcy = 0;
  fT = nextFl = mT = nextMi = 0u;
  fA = mA = 0;
  arm = 0;
  ccy = 0;
  wNext = 0u;
  wEp = 0;
  act = tAct = 4096;
  cox = coy = tcox = tcoy = 0;
  sth = tsth = 230 << 8;
  // the cells and the floes as they stand when the probe arrives, under the opening knobs
  ccx = 0;
  thr = 2949;
  m0 = 3359;
  mK = 1032;
  mR = 737;
  kax = 3138;
  kbx = 2633;
  rax = 2963;
  rbx = -2075;
  rcz = 1923;
  for (int i = 0; i < NC; i++) {
    spawnCell(i);
    cg[i] = (int)(rnd() % (uint32_t)cl[i]);
  }
  for (int i = 0; i < NF; i++) {
    spawnFloe(i);
    fgs[i] = (int)(rnd() % 300u);
  }
  for (int k = 0; k < 250; k++) stepAll();
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &thawK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &phaseK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &currK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &convK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !ZT) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(thawK * 4096.0f);
  const int t2 = PFMath::ifloor(phaseK * 1024.0f);
  const int t3 = PFMath::ifloor(currK * 4096.0f);
  const int t4 = PFMath::ifloor(convK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    nextEp = t + 4000u;
    pickEpoch();
    da = tda;
    db = tdb;
    dr = tdr;
    dz = tdz * 16;
    dcx = tdcx * 16;
    dcy = tdcy * 16;
    nextFl = t + 20000u + (hashv(1, 91, seedv) % 40000u);
    nextMi = t + 5000u + (hashv(1, 92, seedv) % 9000u);
    fT = t - 60000u;
    mT = t - 60000u;
    wNext = t + 6000u + (hashv(1, 82, seedv) % 8000u);
    pickWeather();
    act = tAct;
    cox = tcox;
    coy = tcoy;
    sth = tsth;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    da += ((tda - da) * ms) / 4000;
    db += ((tdb - db) * ms) / 4000;
    dr += ((tdr - dr) * ms) / 4000;
    dz += ((tdz * 16 - dz) * ms) / 4000;
    dcx += ((tdcx * 16 - dcx) * ms) / 4000;
    dcy += ((tdcy * 16 - dcy) * ms) / 4000;
    act += ((tAct - act) * ms) / 5000;
    cox += ((tcox - cox) * ms) / 6000;
    coy += ((tcoy - coy) * ms) / 6000;
    sth += ((tsth - sth) * ms) / 6000;
  }
  if ((int32_t)(t - wNext) >= 0) {
    wEp++;
    pickWeather();
    wNext = t + 9000u + (hashv(wEp, 82, seedv) % 11000u);
  }
  if ((int32_t)(t - nextEp) >= 0) {
    ep++;
    pickEpoch();
    nextEp = t + 7000u + (hashv(ep, 79, seedv) % 7000u);
  }
  // the big flares, and the small ones between them
  if ((int32_t)(t - nextFl) >= 0) {
    const uint32_t h = hashv(ep, 93, seedv + (int)(t & 0xffffu));
    fT = t;
    fA = 150 + (int)(h & 106u);
    nextFl = t + 45000u + ((h >> 8) % 85000u);
  }
  if ((int32_t)(t - nextMi) >= 0) {
    const uint32_t h = hashv(ep, 94, seedv + (int)(t & 0xffffu));
    mT = t;
    mA = 30 + (int)(h & 47u);
    nextMi = t + 8000u + ((h >> 8) % 17000u);
  }

  // the warmth's knobs: Thaw sets the freezing line, Current how much of the warmth the ocean moves
  const int k1q = k1s;
  thr = k1q > 0 ? 2949 - ((k1q * 1024) >> 12) : 2949 - ((k1q * 860) >> 12);
  const int m = ((k3s + 4096) * 2458) >> 12;
  m0 = 4096 - ((m * 1229) >> 12);
  mK = (m * 1720) >> 12;
  mR = (m * 1229) >> 12;
  // Convection: how many of the cells are in the sky, and the weather on top
  const int k4q = k4s;
  const int dn0 = k4q < 0 ? 110 + ((k4q * 140) >> 12) : 110 + ((k4q * 160) >> 12);
  dens = dn0 > 0 ? (dn0 * act) >> 12 : dn0;

  // the libration: the star swings 4.5 degrees east and west once in 83 s, with a slower 3 degree drift on top
  const int pl = (int)((t * 51747u) >> 14);
  const int pl2 = (int)((t * 13551u) >> 14);
  const int psi = ((sinA(pl) * LIB) >> 14) + ((sinA(pl2) * 2185) >> 14);
  // the cloud follows six seconds behind
  const uint32_t tc = t - 6000u;
  const int plc = (int)((tc * 51747u) >> 14);
  const int plc2 = (int)((tc * 13551u) >> 14);
  const int psic = ((sinA(plc) * LIB) >> 14) + ((sinA(plc2) * 2185) >> 14);
  ccx = (sinA(psic) >> 2) + (cox >> 4);
  ccy = coy >> 4;
  const int Lpa = cosA(psi);
  const int Lpb = sinA(psi);

  // the feeder bands turn once in 211 s
  arm = (int)((t * 20355u) >> 22);
  acc += ms;
  while (acc >= TICK) {
    acc -= TICK;
    stepAll();
  }

  // where the probe looks from: alpha round from the star toward the east, beta north of that, and a roll
  const int k2q = k2s;
  const int alpha = ((((k2q * k2q) >> 10) * 6372) >> 10) + da;
  const int beta = db;
  const int roll = dr;
  const int cA = cosA(alpha);
  const int sA = sinA(alpha);
  const int cB = cosA(beta);
  const int sB = sinA(beta);
  const int ny = -sB;
  const int nz = cB;
  const int oc = 16384 - cA;
  const int r00 = cA;
  const int r10 = (sA * nz) >> 14;
  const int r20 = (-sA * ny) >> 14;
  const int r01 = (-sA * nz) >> 14;
  const int r11 = cA + ((((oc * ny) >> 14) * ny) >> 14);
  const int r21 = (((oc * ny) >> 14) * nz) >> 14;
  const int r02 = (sA * ny) >> 14;
  const int r12 = r21;
  const int r22 = cA + ((((oc * nz) >> 14) * nz) >> 14);
  const int crr = cosA(roll);
  const int srr = sinA(roll);
  const int X0a = r01, X0b = r11, X0c = r21;
  const int Y0a = r02, Y0b = r12, Y0c = r22;
  const int Za = r00, Zb = r10, Zc = r20;
  const int Xa = (X0a * crr + Y0a * srr) >> 14;
  const int Xb = (X0b * crr + Y0b * srr) >> 14;
  const int Xc = (X0c * crr + Y0c * srr) >> 14;
  const int Ya = (Y0a * crr - X0a * srr) >> 14;
  const int Yb = (Y0b * crr - X0b * srr) >> 14;
  const int Yc = (Y0c * crr - X0c * srr) >> 14;
  ax = Xa; ay = Ya; az = Za;
  bx = Xb; by = Yb; bz = Zb;
  qx = Xc; qy = Yc; qz = Zc;
  lx = (Lpa * Xa + Lpb * Xb) >> 14;
  ly = (Lpa * Ya + Lpb * Yb) >> 14;
  lz = (Lpa * Za + Lpb * Zb) >> 14;
  {
    const int hx0 = lx >> 1;
    const int hy0 = ly >> 1;
    const int hz0 = (lz + 16384) >> 1;
    const int hn = isqrt(hx0 * hx0 + hy0 * hy0 + hz0 * hz0) + 1;
    hx = (hx0 * 16384) / hn;
    hy = (hy0 * 16384) / hn;
    hz = (hz0 * 16384) / hn;
  }
  // the tongue's middle goes from 30 to 50 degrees east, the claws from 30 to 40 degrees west
  const int k3e = k3s;
  const int lonK = 21845 + ((k3e * 7282) >> 12);
  kax = cosA(lonK) >> 2;
  kbx = sinA(lonK) >> 2;
  const int lonR = 25486 + ((k3e * 3641) >> 12);
  rax = (cosA(lonR) * 3617) >> 16;
  rbx = -((sinA(lonR) * 3617) >> 16);
  rcz = 1923;

  // how near, and where the globe sits
  int r8 = 224;  // 28 LEDs: with the wander at its widest the limb is still half a LED inside the panel
  r8 = (r8 * (4096 + dz)) >> 12;
  ir = 1048576 / r8;
  cx8 = 256 + ((dcx * 14) >> 11);
  cy8 = 496 + ((dcy * 40) >> 11);

  // the flare: up in 0.6 s, down over about 4 s
  int fl = 0;
  const int fa = (int)(t - fT);
  if (fa >= 0 && fa < 30000) {
    const int up = fa < 600 ? (fa * 256) / 600 : 256;
    int ei = ((fa - 600) * 64) / 4200;
    ei = ei > 1023 ? 1023 : ei;
    const int dn = fa < 600 ? 255 : EXPT[ei];
    fl = (fA * ((up * dn) >> 8)) >> 8;
  }
  const int mam = (int)(t - mT);
  if (mam >= 0 && mam < 12000) {
    const int up = mam < 300 ? (mam * 256) / 300 : 256;
    int ei = ((mam - 300) * 64) / 1800;
    ei = ei > 1023 ? 1023 : ei;
    const int dn = mam < 300 ? 255 : EXPT[ei];
    const int f2 = (mA * ((up * dn) >> 8)) >> 8;
    if (f2 > fl) fl = f2;
  }
  const int sr = 248 + ((fl * 16) >> 8);
  const int sg = 196 + ((fl * 60) >> 8);
  const int sbl = 146 + ((fl * 120) >> 8);
  for (int i = 0; i < 544; i++) {
    LR[i] = (int16_t)((IR[i] * sr) >> 8);
    LG[i] = (int16_t)((IG[i] * sg) >> 8);
    LB[i] = (int16_t)((IB[i] * sbl) >> 8);
  }
  hzr = (sr * 60) >> 8;
  hzg = (sg * 100) >> 8;
  hzb = (sbl * 230) >> 8;
  int fw = alpha - 40000;
  fw = fw < 0 ? 0 : fw > 62000 ? 256 : (fw * 256) / 62000;
  fwd = fw;
  // and the ring that light makes through the limb from behind: the star's light reddened by the long path, with the
  // haze's forward scatter in it
  rgr = (sr * 140) >> 8;
  rgg = (sg * 90) >> 8;
  rgb = (sbl * 130) >> 8;

  // the warmth at each texel: the star's share, the tongue the current drags east, the two claws, and the coast's wobble
  if (wsig[0] != m0 || wsig[1] != mK || wsig[2] != mR || wsig[3] != kax || wsig[4] != kbx || wsig[5] != rax || wsig[6] != rbx) {
    wsig[0] = m0;
    wsig[1] = mK;
    wsig[2] = mR;
    wsig[3] = kax;
    wsig[4] = kbx;
    wsig[5] = rax;
    wsig[6] = rbx;
    for (int y = 0; y < MS; y++) {
      const int c = 4096 - y * 128 - 64;
      const int ac = c < 0 ? -c : c;
      const int dC = (c * rcz) >> 12;
      const int fc = FC[ac >> 3];
      for (int x = 0; x < MS; x++) {
        const int o = y * MS + x;
        const int b = x * 128 + 64 - 4096;
        const int a = WA[o];
        const int dk = (a * kax + b * kbx) >> 12;
        const int dA = (a * rax + b * rbx) >> 12;
        int tw = (a * m0) >> 12;
        tw += (((fc * FE[(dk + 4096) >> 4]) >> 12) * mK) >> 12;
        tw += ((FR[(dA + dC + 4096) >> 4] + FR[(dA - dC + 4096) >> 4]) * mR) >> 12;
        tw += ((CN[o] - 128) * 3) >> 1;
        WM[o] = (int16_t)tw;
      }
    }
  }
  // the low cloud over the ice, carried in toward the sea by the surface wind and gone just past the coast, where the
  // cold air off the ice smokes over the water; an eighth of the map each frame
  {
    const int cut = thr + 120;  // seven eighths of the way across the broken pack, thinning from the ice side
    const int sthv = sth >> 8;  // how much of the textures is cloud, on the weather's clock
    const int o1 = (int)((t * 21u) >> 10);
    const int o2 = (int)((t * 13u) >> 10);
    const int sfac = 256 + (k4s >> 4);  // none in a clear sky, twice as much under the anvil
    const int q0 = sl < 0 ? 0 : sl * 512;
    const int q1 = sl < 0 ? MS * MS : q0 + 512;
    sl = sl < 0 ? 0 : (sl + 1) & 7;
    for (int o = q0; o < q1; o++) {
      SMAP[o] = 0;
      const int r = PR[o];
      if (r >= 4096) continue;
      const int e = cut - WM[o];
      if (e <= 0) continue;
      const int th = PA[o];
      const int n1 = ctex(CT1, th >> 1, ((r * 24) >> 8) + o1);
      const int n2 = ctex(CT2, th, ((r * 40) >> 8) + o2);
      int v = n1 + n2 - sthv;
      if (v <= 0) continue;
      if (e < 300) v = (v * e) / 300;
      v = (v * sfac) >> 8;
      SMAP[o] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
  // the clouds and floes laid on their maps, the cloud over the low cloud
  for (int i = 0; i < MS * MS; i++) CMAP[i] = 0;
  const int k4p = k4q > -1229 ? k4q + 1229 : 0;
  const int drad = (k4p * 1700) >> 12;
  if (drad > 120) {
    const int amp = 30 + ((k4p * 80) >> 12);
    stamp(CMAP, ccx, ccy, drad, amp, DOMEP);
  }
  const int csc = 192 + (((k4q + 4096) * 160) >> 13);
  for (int i = 0; i < NC; i++) {
    int vis = (dens - ck[i]) * 8;
    if (vis <= 0) continue;
    vis = vis > 256 ? 256 : vis;
    const int g = cg[i];
    const int l = cl[i];
    const int e1 = (g * 1024) / l;
    int env = e1 < 128 ? e1 * 2 : ((1024 - e1) * 256) / 896;
    env = env < 0 ? 0 : env;
    const int a = (((ca[i] * env) >> 8) * vis) >> 8;
    if (a < 4) continue;
    const int rad = ((cr0[i] + ((cr1[i] - cr0[i]) * g) / l) * csc) >> 8;
    stamp(CMAP, cx[i] >> 4, cy[i] >> 4, rad, a, PROF);
  }
  for (int i = 0; i < MS * MS; i++) FMAP[i] = 0;
  for (int i = 0; i < NF; i++) stampMax(FMAP, fxs[i] >> 4, fys[i] >> 4, fsz[i], FLP);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !ZT) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < H; y++) {
    const int Yq = ((cy8 - (y * 8 + 4)) * ir) >> 8;
    const int Y2 = Yq * Yq;
    if (Y2 >= ONE + 2400000) continue;  // setFrame() cleared the panel, so a LED nothing is written to stays dark
    for (int x = 0; x < W; x++) {
      const int Xq = ((x * 8 + 4 - cx8) * ir) >> 8;
      const int rho2 = Xq * Xq + Y2;
      if (rho2 >= ONE) {
        // the thin air past the limb, lit on the star's side and all round once the light comes from behind
        const int hi = (rho2 - ONE) >> 15;
        if (hi >= 72) continue;
        int cl0 = (Xq * lx + Yq * ly) >> 14;
        cl0 = cl0 < -4096 ? -4096 : cl0 > 4096 ? 4096 : cl0;
        const int v1 = (HZ[hi] * ((SKY[(cl0 + 4096) >> 4] * (256 + fwd)) >> 8)) >> 8;
        const int v2 = (HZ[hi] * fwd * 2) >> 8;
        if (v1 + v2 <= 0) continue;
        const int r = (hzr * v1 + rgr * v2) >> 8;
        const int g = (hzg * v1 + rgg * v2) >> 8;
        const int b = (hzb * v1 + rgb * v2) >> 8;
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
        continue;
      }
      const int Z = ZT[rho2 >> 13];
      const int ci = (Xq * lx + Yq * ly + Z * lz) >> 14;
      if (ci < -700) {
        // night: nothing to see, but the air seen edge on just inside the limb once the light comes from behind
        if (fwd > 0 && Z < 1024) {
          const int v = (AG[Z >> 4] * fwd) >> 8;
          PFCanvas::setPixel(x, y, (uint8_t)((rgr * v) >> 8), (uint8_t)((rgg * v) >> 8), (uint8_t)((rgb * v) >> 8));
        }
        continue;
      }
      const int li = (ci + 4096) >> 4;
      const int a = (Xq * ax + Yq * ay + Z * az) >> 14;
      const int b = (Xq * bx + Yq * by + Z * bz) >> 14;
      const int c = (Xq * qx + Yq * qy + Z * qz) >> 14;
      int fx = b + 4096 - 64;
      int fy = 4096 - c - 64;
      fx = fx < 0 ? 0 : fx > 8063 ? 8063 : fx;
      fy = fy < 0 ? 0 : fy > 8063 ? 8063 : fy;
      const int jx = fx >> 7;
      const int jy = fy >> 7;
      const int rx = fx & 127;
      const int ry = fy & 127;
      const int o = jy * MS + jx;
      const int it = IT[o];
      int ice = 256;
      int thin = 0;
      if (a > 0) {
        // the warmth, from its map
        const int w00 = WM[o];
        const int w10 = WM[o + 1];
        const int w0 = w00 + (((w10 - w00) * rx) >> 7);
        const int w01 = WM[o + MS];
        const int w11 = WM[o + MS + 1];
        const int w1 = w01 + (((w11 - w01) * rx) >> 7);
        const int s = w0 + (((w1 - w0) * ry) >> 7) - thr;
        if (s > E) ice = 0;
        else if (s > -E) {
          const int u = ((E - s) * 256) / (2 * E);
          const int p = (u - 128) * 3 + (it - 128) * 2 + 128;
          ice = p < 0 ? 0 : p > 256 ? 256 : p;
        }
        const int f = FMAP[o];
        if (f > ice) ice = f;
        if (s > -900) thin = s > 0 ? 256 : THN[s + 900];
      }
      int ir0 = 0;
      int ig0 = 0;
      int ib0 = 0;
      if (ice > 0) {
        const int snow = (SNW[it] * (256 - thin)) >> 8;
        const int lv = 188 + ((snow * 50) >> 8) - ((thin * 70) >> 8);
        ir0 = lv;
        ig0 = lv + ((thin * 6) >> 8);
        ib0 = lv + 4 + ((thin * 18) >> 8);
      }
      int wr = 14;
      int wg = 24;
      int wb = 46;
      if (ice < 256) {
        const int nh = (Xq * hx + Yq * hy + Z * hz) >> 14;
        const int g = GL[(nh + 4096) >> 4];
        wr += g;
        wg += g;
        wb += g;
      }
      int sr = wr + (((ir0 - wr) * ice) >> 8);
      int sg = wg + (((ig0 - wg) * ice) >> 8);
      int sb = wb + (((ib0 - wb) * ice) >> 8);
      if (a > 0) {
        const int v00 = CMAP[o];
        const int v10 = CMAP[o + 1];
        const int v01 = CMAP[o + MS];
        const int v11 = CMAP[o + MS + 1];
        const int s0 = SMAP[o];
        if ((v00 | v10 | v01 | v11) != 0) {
          // cells: shaded by their slope, the side toward the star brighter and the steep sides darker
          const int v0 = v00 + (((v10 - v00) * rx) >> 7);
          const int v1 = v01 + (((v11 - v01) * rx) >> 7);
          int tau = v0 + (((v1 - v0) * ry) >> 7) + s0;
          tau = tau > 255 ? 255 : tau;
          const int cr = CRV[tau];
          const int gx = v10 - v00 + ((((v11 - v01) - (v10 - v00)) * ry) >> 7);
          const int gy = v01 - v00 + ((((v11 - v10) - (v01 - v00)) * rx) >> 7);
          int sh = 256 + ((gx * b - gy * c) >> 11) - ((gx * gx + gy * gy) >> 8);
          sh = sh < 64 ? 64 : sh > 320 ? 320 : sh;
          sr += ((((310 * sh) >> 8) - sr) * cr) >> 8;
          sg += ((((306 * sh) >> 8) - sg) * cr) >> 8;
          sb += ((((300 * sh) >> 8) - sb) * cr) >> 8;
        } else if (s0 != 0) {
          // the low cloud alone is flat
          const int cr = CRV[s0];
          sr += ((310 - sr) * cr) >> 8;
          sg += ((306 - sg) * cr) >> 8;
          sb += ((300 - sb) * cr) >> 8;
        }
      }
      int r = (sr * LR[li]) >> 8;
      int g = (sg * LG[li]) >> 8;
      int bl = (sb * LB[li]) >> 8;
      const int zi = Z >> 4;
      const int hh = (VA[zi] * SKY[li]) >> 8;
      r += (hzr * hh) >> 8;
      g += (hzg * hh) >> 8;
      bl += (hzb * hh) >> 8;
      if (r > 232) {
        const int ex = r - 232;
        r = 232 + (ex >> 2);
        g += (ex * 130) >> 8;
        bl += (ex * 200) >> 8;
        if (g > r) g = r;
        if (bl > g) bl = g;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
    }
  }
  PFCanvas::present();
}
}  // namespace SubstellarSea
