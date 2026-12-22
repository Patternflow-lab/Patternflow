// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Oblique Rotator
// Author:  patternflow-lab
// Lineage: the Hubble images of Uranus's aurora in November 2011 that followed two solar wind shocks out from the Sun (Lamy and others, 2012), and the magnetic field Voyager 2 found in January 1986, tilted about 59 degrees from the spin axis and centred about 0.3 radii from the middle of the planet (Ness and others, 1986), both from memory and not checked; the ovals are the footprints of the dipole's field lines, where sin^2 of the magnetic colatitude over the distance from the dipole's centre equals one over the shell the aurora maps to, which is this pattern's simplification of a magnetosphere that is really torn open and closed again twice a day; the rings are the nine narrow rings and the epsilon ring at their real radii, their widths drawn several times too wide to show at all; the 17.2 hour day is sped up to 56 seconds; the visible colour of an aurora on a hydrogen planet is taken as the pink of the Balmer lines; the faint glow over the whole night disc stands for the H3+ that a hot upper atmosphere gives off in the infrared, from memory, drawn as a dim indigo; original, pattern round 412
// Twin:    incoming/pattern-study/patterns/oblique-rotator.js (the JavaScript is the source of truth)
//
// The device's copy of Oblique Rotator, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine,
// the arc tangent, the globe's height by radius, the light by the Sun's
// height and by the view angle, the albedo by latitude, the footprint of the
// field lines by the distance from the magnet, the oval's profile across it,
// a soft knee for the aurora's level, and the rings by radius squared.
// update() turns the spin axis, the Sun, the magnet and its centre into a few
// vectors, and writes 128 numbers for the beads along the two ovals. A frame
// first fills seven numbers for each of the 64 columns, its offset from the
// globe's centre and its products with those vectors, and each row works out
// its own share of the same products once. A LED then takes one add and a
// shift for where its line of sight meets the ring plane, and one table read
// if that falls in the rings. A LED on the globe takes one table read for its
// height and a multiply by that height for each of the Sun, the latitude, the
// magnetic axis and the magnet's centre; only in the bright core of an oval's
// band does it take two more dot products and an arc tangent by table for
// the bead. The night glow is one more read by that height, and a multiply
// only where the sunlit cloud is dim but not dark. Just past the limb the
// curtains take the same footprint at the limb point, and a row past the
// rings is skipped whole. No libm call runs after setup() and nothing is
// allocated. PFMem gives the 12.5 KB of the four largest tables.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ObliqueRotator {
const char* NAME = "Oblique Rotator";
const char* const KNOB_LABELS[4] = {"Dipole", "Aspect", "Storm", "Season"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int ONE = 16777216;  // 1 in Q24
constexpr int CUR = 4194304;   // the curtains are drawn out to 1.118 radii: 0.25 past one in Q24
constexpr int RQ0 = 41104179;  // the rings' table starts at radius squared 2.45 (radius 1.565) in Q24
constexpr int RTOP = RQ0 + 1024 * 32768;  // and ends at 4.45 (radius 2.11)
constexpr uint32_t KROT = 76695u;  // 2^32 / 56000: the interior's turn as a 32 bit phase

// knobs, opening where the Lab opens them
float dipoleK = 0.0f;
float aspectK = 2.0f;
float stormK = 0.0f;
float seasonK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ATN[513];
static int16_t HGT[1024];
static uint8_t SUNF[513];
static int16_t SUNH[513];
static int16_t LMB[257], RIM[257], SLT[257];
static uint32_t NGL[257];  // the H3+ glow over the whole disc, three channels in one word
static uint8_t HZ[256];
static int16_t ALB[513];
static int16_t BRF[160];
static int16_t AUB[512];
static uint8_t AUG[512];
static uint8_t TONE[1024];
static uint8_t RT[1024];
static int16_t SHD[206];
static uint32_t DCOL[256], ACOL[256];  // sunlit haze and the aurora: each ramp's three channels in one word
static int32_t* RCP = nullptr;   // the reciprocal of a whole number in Q20, 1024, from PFMem
static int16_t* ZT = nullptr;    // the globe's height by radius squared, 2048 steps
static int32_t* IR15 = nullptr;  // one over r^1.5 by r squared, 640 steps
static int16_t* IRH = nullptr;   // one over the radius just past the limb, 1024 steps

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

// the angle of (u, v) in steps of a 4096 turn; u and v are Q12, below 8192
static int atan2q(int v, int u) {
  int ax = u < 0 ? -u : u;
  int ay = v < 0 ? -v : v;
  const int m = ax > ay ? ax : ay;
  if (m == 0) return 0;
  if (m > 1023) {
    ax >>= 3;
    ay >>= 3;
  } else if (m < 128) {
    ax <<= 3;
    ay <<= 3;
  }
  int a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 11];
  else a = 1024 - ATN[(ax * RCP[ay]) >> 11];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}

// a raised cosine bump: 256 at the middle, 0 at the ends, by distance over half-width
static int bump(int d, int hw) {
  if (d < 0) d = -d;
  if (d >= hw) return 0;
  return (16384 + SIN[((d * 512) / hw + 256) & 1023]) >> 7;
}

static void ramp(uint32_t* out, const int* st, const int* cr, const int* cg, const int* cb, int n) {
  for (int s = 0; s + 1 < n; s++) {
    const int w = st[s + 1] - st[s];
    for (int i = 0; i < w; i++) {
      const uint32_t r = (uint32_t)(cr[s] + ((cr[s + 1] - cr[s]) * i) / w);
      const uint32_t g = (uint32_t)(cg[s] + ((cg[s + 1] - cg[s]) * i) / w);
      const uint32_t b = (uint32_t)(cb[s] + ((cb[s + 1] - cb[s]) * i) / w);
      out[st[s] + i] = r | (g << 8) | (b << 16);
    }
  }
  out[255] = (uint32_t)cr[n - 1] | ((uint32_t)cg[n - 1] << 8) | ((uint32_t)cb[n - 1] << 16);
}

static bool tabled = false;
static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  {
    // the angle of a ratio q/512, found by walking the sine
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
  RCP[0] = 0;
  for (int i = 1; i < 1024; i++) RCP[i] = 1048576 / i;
  for (int i = 0; i < 2048; i++) ZT[i] = (int16_t)isqrt((2048 - i) * 8192 - 4096);
  for (int i = 0; i < 1024; i++) {
    const int rq = isqrt(ONE + i * 4096 + 2048);
    IRH[i] = (int16_t)(16777216 / rq);
    // how high the curtains stand: brightest half an LED over the cloud tops, gone by 2.5 LEDs
    const int r = rq - 4096;
    HGT[i] = (int16_t)(r < 96 ? 120 + (r * 136) / 96 : r < 460 ? ((460 - r) * (460 - r) * 256) / 132496 : 0);
  }
  for (int i = 0; i <= 512; i++) {
    const int m = i - 256;
    // the sunlit cloud, the haze lifting it a little past the line
    int u = ((m + 22) * 4096) / 278;
    if ((m + 22) * 4096 < 0 && ((m + 22) * 4096) % 278 != 0) u -= 1;
    u = u < 0 ? 0 : u > 4096 ? 4096 : u;
    const int r1 = isqrt(u * 4096);
    const int r2 = isqrt(u * r1);
    const int f = (r2 * 255) >> 12;
    SUNF[i] = (uint8_t)(f > 255 ? 255 : f);
    // the high haze lit a long way round, and a faint floor all the way round the night limb
    int h = ((m + 90) * 256) / 190;
    if ((m + 90) * 256 < 0 && ((m + 90) * 256) % 190 != 0) h -= 1;
    h = h < 0 ? 0 : h > 256 ? 256 : h;
    int n = ((m + 250) * 256) / 200;
    if ((m + 250) * 256 < 0 && ((m + 250) * 256) % 200 != 0) n -= 1;
    n = n < 0 ? 0 : n > 256 ? 256 : n;
    SUNH[i] = (int16_t)(((((h * h) >> 8) * h * 255) >> 16) + ((n * 100) >> 8));
  }
  for (int i = 0; i <= 256; i++) {
    LMB[i] = (int16_t)(120 + ((136 * isqrt(i * 256)) >> 8));
    const int d = i < 64 ? 64 - i : 0;
    RIM[i] = (int16_t)((d * d * 150) / 4096);
    const int z = i < 64 ? 64 : i;
    SLT[i] = (int16_t)(256 + ((256 - z) * 384) / 192);
  }
  // the hot upper atmosphere glows in H3+ over the whole disc, night side too: a thin shell, brighter seen slant
  for (int i = 0; i <= 256; i++) {
    const uint32_t s = (uint32_t)SLT[i];
    NGL[i] = ((5u * s) >> 8) | (((6u * s) >> 8) << 8) | (((20u * s) >> 8) << 16);
  }
  for (int i = 0; i < 256; i++) HZ[i] = (uint8_t)(i < 40 ? ((40 - i) * (40 - i) * 120) / 1600 : 0);
  for (int i = 0; i <= 512; i++) {
    const int s = i - 256;
    int a = 236;
    a += (bump(s - 236, 50) * 40) >> 8;
    if (s > 236) a += 40;
    a -= (bump(s - 170, 40) * 18) >> 8;
    a += (bump(s + 190, 36) * 20) >> 8;
    a += (bump(s, 60) * 8) >> 8;
    ALB[i] = (int16_t)a;
  }
  for (int i = 0; i < 640; i++) {
    const int r2 = i * 16 + 8;
    const int sq = isqrt(r2 * 4096);
    const int p = (r2 * sq) >> 12;
    IR15[i] = p > 0 ? 16777216 / p : 0;  // the first few are never read
  }
  for (int i = 0; i < 160; i++) {
    const int v = (256 * 4096) / (i * 64 + 32);
    BRF[i] = (int16_t)(v > 560 ? 560 : v);
  }
  for (int k = 0; k < 512; k++) {
    const int j = k - 256;
    int v = 0;
    if (j >= -24 && j < 0) {
      const int s = ((j + 24) * 256) / 24;
      v = (((s * s) >> 8) * (768 - 2 * s)) >> 8;
    } else if (j >= 0 && j < 170) {
      const int s = 170 - j;
      v = (s * s * 256) / 28900;
    }
    AUB[k] = (int16_t)v;
    int gl = 0;
    if (j >= -200 && j < 0) {
      gl = ((j + 200) * 125) / 200;
      if (j > -12) gl = (gl * -j) / 12;
    }
    AUG[k] = (uint8_t)gl;
  }
  // the aurora's level to the palette: as it is up to 180, then a soft knee, so that a gust brightens
  // the oval without filling it
  for (int v = 0; v < 1024; v++) TONE[v] = (uint8_t)(v < 180 ? v : 180 + (75 * (v - 180)) / (v - 90));
  for (int i = 0; i < 1024; i++) {
    const int rq = isqrt(RQ0 + i * 32768 + 16384);
    int v = 0;
    v += (bump(rq - 8200, 250) * 255) >> 8;  // epsilon, at 2.00
    v += (bump(rq - 8020, 70) * 50) >> 8;    // lambda, 1.96
    v += (bump(rq - 7665, 240) * 120) >> 8;  // eta, gamma and delta, 1.83 to 1.90
    v += (bump(rq - 7255, 190) * 92) >> 8;   // alpha and beta, 1.75 and 1.79
    v += (bump(rq - 6770, 150) * 56) >> 8;   // 6, 5 and 4, 1.64 to 1.67
    if (rq > 6500 && rq < 7950) v += 14;     // a sheet of dust between
    RT[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < 206; i++) SHD[i] = (int16_t)((i * 256) / 205);
  {
    const int st[6] = {0, 30, 80, 140, 200, 255};
    const int cr[6] = {0, 6, 22, 70, 140, 200};
    const int cg[6] = {0, 30, 86, 162, 216, 242};
    const int cb[6] = {0, 36, 94, 168, 214, 236};
    ramp(DCOL, st, cr, cg, cb, 6);
  }
  {
    const int st[6] = {0, 30, 90, 160, 220, 255};
    const int cr[6] = {0, 30, 120, 225, 255, 255};
    const int cg[6] = {0, 4, 16, 56, 140, 210};
    const int cb[6] = {0, 52, 120, 150, 200, 240};
    ramp(ACOL, st, cr, cg, cb, 6);
  }
  tabled = true;
}

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
// the solar wind's pressure, which squeezes and feeds the ovals for half a minute at a time
static int swq = 0, tsw = 0, swn = 0;
static uint32_t nextSw = 0u;
// the gusts
static uint32_t gT = 0u, nextG = 0u, firstG = 0u;
static int gOn = 0, gAmp = 0, gn = 0;
// per frame, from update
static int ox = 0, oy = 0, oz = 0, sx = 0, sy = 0, sz = 0;
static int mx = 0, my = 0, mz = 0, m1x = 0, m1y = 0, m1z = 0, m2x = 0, m2y = 0, m2z = 0;
static int dxv = 0, dyv = 0, dzv = 0, dm = 0, dd = 0, dm1 = 0, dm2 = 0;
static int cx8 = 256, cy8 = 512;
constexpr int IR = 4854;  // 2^20 / 216: the globe is 27 LEDs in radius
static int kzx = 0, kzy = 0, iso = 0, rlit = 0;
static int pw = 256, pg = 256, uaq = 1200, bwq = 500;
constexpr int UASH = 50;
static int bd[128];
static int gl0 = 0, gl1 = 0;

static void pickWind() {
  const uint32_t h = hashv(swn, 91, seedv);
  tsw = (int)(h & 511u) - 256;
}

// a slow sine for the camera's drift, with a period in ms of 2^32 / k and a phase n, set so that
// 34 s into the clock, where a start lands, the rings open toward the camera (Q14)
static inline int drift(uint32_t t, uint32_t k, uint32_t n) { return SIN[((k * t + n) >> 22) & 1023u]; }

void setup() {
  if (!ZT) {
    uint8_t* mem = (uint8_t*)PFMem::alloc((size_t)1024 * sizeof(int32_t) + (size_t)640 * sizeof(int32_t) + (size_t)2048 * sizeof(int16_t) + (size_t)1024 * sizeof(int16_t));
    if (!mem) return;
    RCP = (int32_t*)mem;
    IR15 = RCP + 1024;
    ZT = (int16_t*)(IR15 + 640);
    IRH = ZT + 2048;
  }
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  firstG = 14000u + (rnd() % 24000u);
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  swq = tsw = swn = 0;
  nextSw = 0u;
  gT = nextG = 0u;
  gOn = gAmp = gn = 0;
  for (int i = 0; i < 128; i++) bd[i] = 0;
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &dipoleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &aspectK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &stormK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &seasonK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !ZT) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(dipoleK * 4096.0f);
  const int t2 = PFMath::ifloor(aspectK * 1024.0f);
  const int t3 = PFMath::ifloor(stormK * 4096.0f);
  const int t4 = PFMath::ifloor(seasonK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    nextG = t + firstG;
    pickWind();
    swq = tsw * 256;
    nextSw = t + 18000u + (hashv(swn, 92, seedv) % 22000u);
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    swq += ((tsw * 256 - swq) * ms) / 6000;
  }
  if ((int32_t)(t - nextSw) >= 0) {
    swn++;
    pickWind();
    nextSw = t + 18000u + (hashv(swn, 92, seedv) % 22000u);
  }
  // the spacecraft drifts, each sine on a period chosen so that one, two, three and four turns later
  // the view has moved away from where it was
  const int d1 = (drift(t, 62246u, 0x9c1ad920u) * 7680) >> 14;   // the view's latitude, about +-10 degrees, 69 s
  const int d2 = (drift(t, 29620u, 0xc3f92dc0u) * 9216) >> 14;   // the roll, about +-13, 145 s
  const int dl = (drift(t, 18921u, 0xd9a7ceb0u) * 14080) >> 14;  // the Sun's bearing, about +-19, 227 s
  // a gust of solar wind reaches the planet now and then, more often when it blows hard
  if ((int32_t)(t - nextG) >= 0) {
    gn++;
    const uint32_t h = hashv(gn, 83, seedv);
    gOn = 1;
    gT = t;
    gAmp = 170 + (int)(h & 127u);
    const int span = 50000 + (int)(h % 60000u);
    nextG = t + (uint32_t)(span - ((span * k3s * 3) >> 15));
  }
  int env = 0;
  if (gOn) {
    const int ga = (int)(t - gT);
    if (ga >= 20000) gOn = 0;
    else if (ga < 1600) env = (ga * 256) / 1600;
    else if (ga < 4000) env = 256;
    else {
      const int s = ((20000 - ga) * 256) / 16000;
      env = (s * s) >> 8;
    }
    env = (env * gAmp) >> 8;
  }

  // the view: the spin axis points to the upper left and a little toward the camera
  // the camera's latitude over the ring plane: 24 degrees at 2, 6 at 0 (the rings nearly edge on), 62 at 4
  const int eb = k2s < 2048 ? 4369 + ((k2s * 13107) >> 11) : 17476 + (((k2s - 2048) * 27671) >> 11);
  int eps = eb + ((d1 * (eb < 17476 ? eb : 17476)) >> 14);  // the wander narrows as the rings close
  if (eps < 3641) eps = 3641;  // 5 degrees, where the ring plane's slope still fits 32 bits
  const int rol = 7282 + d2;   // the axis's roll from the horizontal, 10 degrees
  const int se = sinA(eps);
  const int ce = cosA(eps);
  const int sr = sinA(rol);
  const int cr = cosA(rol);
  ox = -((ce * cr) >> 14);
  oy = (ce * sr) >> 14;
  oz = se;
  // e1 is the equator's direction nearest the camera, e2 the equator's direction up the frame
  const int e1x = (se * cr) >> 14;
  const int e1y = -((se * sr) >> 14);
  const int e1z = ce;
  const int e2x = sr;
  const int e2y = cr;
  // the Sun: its latitude over Uranus's equator by the season, from behind the planet
  const int bet = 16748 + ((k4s * 36409) >> 12);  // 23 degrees, 50 a unit of the knob
  const int lam = 139810 + dl;                     // 192 degrees round from the camera
  const int sb = sinA(bet);
  const int cb = cosA(bet);
  const int sl = sinA(lam);
  const int cl = cosA(lam);
  const int ux = (cl * e1x + sl * e2x) >> 14;
  const int uy = (cl * e1y + sl * e2y) >> 14;
  const int uz = (cl * e1z) >> 14;
  sx = (cb * ux + sb * ox) >> 14;
  sy = (cb * uy + sb * oy) >> 14;
  sz = (cb * uz + sb * oz) >> 14;
  // the interior turns once in 56 s, and with it the magnet
  const int psi = (int)((KROT * t) >> 14) + 84259;
  const int sp = sinA(psi);
  const int cp = cosA(psi);
  const int b1x = (cp * e1x + sp * e2x) >> 14;
  const int b1y = (cp * e1y + sp * e2y) >> 14;
  const int b1z = (cp * e1z) >> 14;
  const int b2x = (cp * e2x - sp * e1x) >> 14;
  const int b2y = (cp * e2y - sp * e1y) >> 14;
  const int b2z = -((sp * e1z) >> 14);
  // the magnetic axis: 59 degrees from the spin at 0, down to none at -1, up to 90 at 1
  const int tht = k1s < 0 ? 42962 + ((k1s * 42962) >> 12) : 42962 + ((k1s * 22574) >> 12);
  const int st1 = sinA(tht);
  const int ct1 = cosA(tht);
  mx = (st1 * b1x + ct1 * ox) >> 14;
  my = (st1 * b1y + ct1 * oy) >> 14;
  mz = (st1 * b1z + ct1 * oz) >> 14;
  m1x = (ct1 * b1x - st1 * ox) >> 14;
  m1y = (ct1 * b1y - st1 * oy) >> 14;
  m1z = (ct1 * b1z - st1 * oz) >> 14;
  m2x = b2x;
  m2y = b2y;
  m2z = b2z;
  // the magnet's centre, 0.31 radii from the middle and mostly up the spin axis toward the near pole (Q14)
  // at 0; none at -1, 0.55 at 1
  const int dq = k1s < 0 ? 5079 + ((k1s * 5079) >> 12) : 5079 + ((k1s * 3932) >> 12);
  dxv = (dq * ((4096 * b1x - 3277 * b2x + 15516 * ox) >> 14)) >> 14;
  dyv = (dq * ((4096 * b1y - 3277 * b2y + 15516 * oy) >> 14)) >> 14;
  dzv = (dq * ((4096 * b1z - 3277 * b2z + 15516 * oz) >> 14)) >> 14;
  dm = (dxv * mx + dyv * my + dzv * mz) >> 16;
  dm1 = (dxv * m1x + dyv * m1y + dzv * m1z) >> 16;
  dm2 = (dxv * m2x + dyv * m2y + dzv * m2z) >> 16;
  dd = (dxv * dxv + dyv * dyv + dzv * dzv) >> 16;
  // the frame: the globe 27 LEDs in radius, wandering a little
  cx8 = 256 + ((drift(t, 62246u, 0x81dad920u) * 40) >> 14);  // 69 s, a tenth of a turn behind the latitude
  cy8 = 512 + ((drift(t, 30461u, 0xc244de70u) * 56) >> 14);  // 141 s
  // the ring plane: how far in front of the picture plane it lies at each point (Q14), and how it is lit
  kzx = -((ox * 16384) / oz);
  kzy = -((oy * 16384) / oz);
  const int so = (sx * ox + sy * oy + sz * oz) >> 14;  // the Sun's height over the ring plane, Q14
  const int aso = so < 0 ? -so : so;
  int rl = 40 + ((isqrt(aso << 14) * 170) >> 14);
  if (so < 0) rl = (rl * 150) >> 8;  // lit from behind, the rings are seen by the light they pass
  rlit = rl;
  // the rings' shadow on the globe: the distance along the sunbeam to the ring plane is -sin(latitude) / so
  iso = aso < 984 ? 0 : 268435456 / so;
  // the solar wind: how bright the ovals are, how far from the magnetic pole they sit and how wide
  int p = k3s < 0 ? 256 + ((k3s * 200) >> 12) : 256 + ((k3s * 300) >> 12);
  const int wv = 256 + (SIN[((116080u * t) >> 22) & 1023u] >> 8) + (SIN[((181193u * t) >> 22) & 1023u] >> 9);
  p = (p * wv) >> 8;
  p = (p * (256 + ((env * 330) >> 8))) >> 8;
  const int sw = swq >> 8;
  p = (p * (256 + ((sw * 120) >> 8))) >> 8;
  pw = p;
  pg = 128 + (p >> 1);  // the cap's glow rises half as much
  int ua = k3s < 0 ? 1200 + ((k3s * 450) >> 12) : 1200 + ((k3s * 500) >> 12);
  ua = (ua * (256 + ((sw * 80) >> 8))) >> 8;
  uaq = ua + ((ua * env) >> 10);
  bwq = 500 - ((k3s * 160) >> 12) - ((env * 160) >> 8) - ((sw * 70) >> 8);
  // the beads along each oval: slow lumps that come and go, a fast shimmer, and bright patches that run round
  const uint32_t g1 = t / 1100u;
  const int f1 = (int)(((t - g1 * 1100u) * 256u) / 1100u);
  const int s1 = (((f1 * f1) >> 8) * (768 - 2 * f1)) >> 8;
  const uint32_t g2 = t / 230u;
  const int f2 = (int)(((t - g2 * 230u) * 256u) / 230u);
  const int run0 = (int)((380547u * t) >> 22);  // round in 11.3 s
  const int run1 = (int)((493662u * t) >> 22);  // round the other way in 8.7 s
  const int ramp2 = 90 + ((env * 200) >> 8);
  for (int o = 0; o < 2; o++) {
    int ctl[16];
    for (int c = 0; c < 16; c++) {
      const int a0 = (int)(hashv(o * 16 + c, (int)g1, seedv) & 255u);
      const int a1 = (int)(hashv(o * 16 + c, (int)g1 + 1, seedv) & 255u);
      ctl[c] = a0 + (((a1 - a0) * s1) >> 8);
    }
    for (int c = 0; c < 64; c++) {
      const int c0 = c >> 2;
      const int fc = (c & 3) << 6;
      const int v0 = ctl[c0];
      const int v1 = ctl[(c0 + 1) & 15];
      const int n1 = v0 + (((v1 - v0) * fc) >> 8);
      const int q0 = (int)(hashv(o * 64 + c, (int)g2, seedv) & 255u);
      const int q1 = (int)(hashv(o * 64 + c, (int)g2 + 1, seedv) & 255u);
      const int n2 = q0 + (((q1 - q0) * f2) >> 8);
      const int wph = o == 0 ? (c * 48 - run0) & 1023 : (c * 48 + run1) & 1023;
      int w = SIN[wph];
      w = w > 0 ? (w * w) >> 20 : 0;  // 0 to 256
      bd[o * 64 + c] = 64 + ((((n1 * n1) >> 8) * 210) >> 8) + (((n2 - 128) * 32) >> 8) + ((w * ramp2) >> 8);
    }
    // the polar cap's glow follows the oval's mean
    int sum = 0;
    for (int c = 0; c < 64; c++) sum += bd[o * 64 + c];
    if (o == 0) gl0 = sum >> 6;
    else gl1 = sum >> 6;
  }
}

// the aurora at a point of the cloud tops (Q12), with the cosine of the Sun's zenith angle there (Q12)
// pxy and dxy are X and Y's part of the products with the magnetic axis and the magnet's centre
static inline __attribute__((always_inline)) int aur(int X, int Y, int Z, int mu0, int pxy, int dxy) {
  const int pm = (pxy + Z * mz) >> 14;
  const int pd = (dxy + Z * dzv) >> 14;
  // the magnet is at most 0.55 of a radius out, so r2 stays between 0.2 and 2.4 and needs no clamp
  const int r2 = 4096 - 2 * pd + dd;
  const int c = pm - dm;
  int s2r = r2 - ((c * c) >> 12);
  if (s2r < 0) s2r = 0;
  const int u = (s2r * IR15[r2 >> 4]) >> 12;
  const int uo = uaq - ((((uaq * mu0) >> 12) * UASH) >> 8);  // nearer the magnetic pole on the day side
  const int k = 256 + (((u - uo) * bwq) >> 12);
  if (k < 0 || k > 511) return 0;
  int a = (((AUG[k] * (c >= 0 ? gl0 : gl1)) >> 8) * pg) >> 8;
  const int ab = AUB[k];
  if (ab >= 96) {
    // the band is beaded along the oval: which bead is the angle round the magnetic axis
    const int q1 = ((X * m1x + Y * m1y + Z * m1z) >> 14) - dm1;
    const int q2 = ((X * m2x + Y * m2y + Z * m2z) >> 14) - dm2;
    const int ph = atan2q(q2, q1);
    const int o = c >= 0 ? 0 : 64;
    const int ci = ph >> 6;
    const int cf = ph & 63;
    const int v0 = bd[o + ci];
    const int v1 = bd[o + ((ci + 1) & 63)];
    a += (((ab * (v0 + (((v1 - v0) * cf) >> 6))) >> 8) * pw) >> 8;
  } else if (ab > 0) {
    a += (((ab * (c >= 0 ? gl0 : gl1)) >> 8) * pw) >> 8;  // the faint tail takes the oval's mean
  }
  if (a == 0) return 0;
  return (a * BRF[r2 >> 6]) >> 8;
}

// each column's offset from the globe's centre (Q12) and its products with the frame's vectors,
// filled once a frame
static int XQ[64], XQ2[64], XK[64], XS[64], XO[64], XM[64], XD[64];

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !ZT) {
    PFCanvas::present();
    return;
  }
  for (int x = 0; x < W; x++) {
    const int Xq = ((x * 8 + 4 - cx8) * IR) >> 8;
    XQ[x] = Xq;
    XQ2[x] = Xq * Xq;
    XK[x] = Xq * kzx;
    XS[x] = Xq * sx;
    XO[x] = Xq * ox;
    XM[x] = Xq * mx;
    XD[x] = Xq * dxv;
  }
  for (int y = 0; y < H; y++) {
    const int Yq = ((cy8 - (y * 8 + 4)) * IR) >> 8;
    const int ay = Yq < 0 ? -Yq : Yq;
    if (ay > 8700) continue;  // past the rings and the globe a row is dark; setFrame() cleared it
    const int Y2 = Yq * Yq;
    const int yz = Yq * kzy;
    const int ys = Yq * sy;
    const int yo = Yq * oy;
    const int ym = Yq * my;
    const int yd = Yq * dyv;
    for (int x = 0; x < W; x++) {
      const int Xq = XQ[x];
      const int rho2 = XQ2[x] + Y2;
      // where the line of sight crosses the ring plane, and how far out
      const int zr = (XK[x] + yz) >> 14;
      int rr = 0;
      int ring = 0;
      if ((unsigned)(zr + 8699) < 17399u) {
        rr = rho2 + zr * zr;
        if ((unsigned)(rr - RQ0) < (unsigned)(RTOP - RQ0)) ring = RT[(rr - RQ0) >> 15];
      }
      int r = 0;
      int g = 0;
      int b = 0;
      int Z = -1;
      if (rho2 < ONE) {
        Z = ZT[rho2 >> 13];
        const int mu = (XS[x] + ys + Z * sz) >> 14;  // the Sun's height, Q12
        int mi = (mu >> 4) + 256;  // clamped to 0..512 only where it is read
        const int zi = Z >> 4;
        int dv = 0;
        if (mi > 210) {
          if (mi > 512) mi = 512;
          const int sl = (XO[x] + yo + Z * oz) >> 14;  // the sine of the latitude, Q12
          dv = (SUNF[mi] * LMB[zi]) >> 8;
          dv = (dv * ALB[(sl >> 4) + 256]) >> 8;
          if (iso != 0) {
            // the rings' shadow: follow the sunbeam up to the ring plane
            const int tq = -((sl * iso) >> 14);
            if (tq > 0 && tq < 12288) {
              const int q2 = ONE + 2 * tq * mu + tq * tq;
              if (q2 >= RQ0 && q2 < RTOP) dv = (dv * (256 - ((RT[(q2 - RQ0) >> 15] * 180) >> 8))) >> 8;
            }
          }
        }
        if (zi < 64) {
          mi = mi < 0 ? 0 : mi > 512 ? 512 : mi;
          dv += (RIM[zi] * SUNH[mi]) >> 8;
        }
        if (dv > 0) {
          dv = dv > 230 ? 230 : dv;
          const uint32_t d = DCOL[dv];
          r = (int)(d & 255u);
          g = (int)((d >> 8) & 255u);
          b = (int)(d >> 16);
          if (dv < 64) {
            // the glow shows only where the sunlit cloud is dim
            const uint32_t ng = NGL[zi];
            const int fw = 256 - (dv << 2);
            r += ((int)(ng & 255u) * fw) >> 8;
            g += ((int)((ng >> 8) & 255u) * fw) >> 8;
            b += ((int)(ng >> 16) * fw) >> 8;
          }
        } else {
          const uint32_t ng = NGL[zi];
          r = (int)(ng & 255u);
          g = (int)((ng >> 8) & 255u);
          b = (int)(ng >> 16);
        }
        int a = aur(Xq, Yq, Z, mu, XM[x] + ym, XD[x] + yd);
        if (a > 0) {
          a = (a * SLT[zi]) >> 8;
          const int t = TONE[a > 1023 ? 1023 : a];
          const uint32_t c = ACOL[t];
          if (dv > 0) {
            // over sunlit cloud the oval covers what is under it, so the two colours do not add up to white
            const int k = 256 - ((t * 3) >> 2);
            r = (r * k) >> 8;
            g = (g * k) >> 8;
            b = (b * k) >> 8;
          }
          r += (int)(c & 255u);
          g += (int)((c >> 8) & 255u);
          b += (int)(c >> 16);
        }
      } else if (rho2 < ONE + CUR) {
        // past the limb: the curtains standing over the cloud tops, and the lit haze
        const int hi = (rho2 - ONE) >> 12;
        const int iv = IRH[hi];
        const int Xl = (Xq * iv) >> 12;
        const int Yl = (Yq * iv) >> 12;
        const int mu = (Xl * sx + Yl * sy) >> 14;
        int a = aur(Xl, Yl, 0, mu, Xl * mx + Yl * my, Xl * dxv + Yl * dyv);
        if (a > 0) {
          a = (a * HGT[hi] * 3) >> 9;
          const uint32_t c = ACOL[TONE[a > 1023 ? 1023 : a]];
          r = (int)(c & 255u);
          g = (int)((c >> 8) & 255u);
          b = (int)(c >> 16);
        }
        int mi = mu >> 4;
        mi = mi < -256 ? -256 : mi > 256 ? 256 : mi;
        const int hv = (HZ[(rho2 - ONE) >> 14] * SUNH[mi + 256]) >> 8;
        if (hv > 0) {
          const uint32_t d = DCOL[hv];
          r += (int)(d & 255u);
          g += (int)((d >> 8) & 255u);
          b += (int)(d >> 16);
        }
      }
      if (ring > 0 && (Z < 0 || zr > Z)) {
        // the rings, where the globe does not hide them; the near side darkens the globe it crosses
        int lit = rlit;
        const int ps = (XS[x] + ys + zr * sz) >> 14;
        if (ps < 0) {
          const int pp = rr - ps * ps;
          if (pp < ONE) {
            const int si = (pp - 15099494) >> 13;
            lit = si < 0 ? 0 : (lit * SHD[si]) >> 8;
          }
        }
        if (Z >= 0) {
          const int k = 256 - ((ring * 200) >> 8);
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          b = (b * k) >> 8;
        }
        const int v = (ring * lit) >> 8;
        r += (v * 226) >> 8;
        g += (v * 220) >> 8;
        b += (v * 210) >> 8;
      }
      if (r > 0 || g > 0 || b > 0) PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  PFCanvas::present();
}
}  // namespace ObliqueRotator
