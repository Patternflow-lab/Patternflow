// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Burster
// Author:  patternflow-lab
// Lineage: original, pattern round 459; type I X-ray bursts on accreting neutron stars (Walter Lewin, Jan van Paradijs and Ronald Taam, 1993), a burning front spreading over a spinning star and held back by the Coriolis force toward the poles (Anatoly Spitkovsky, Yuri Levin and Greg Ushomirsky, 2002), crescent hot spots of magnetic accretion (Marina Romanova and others, 2004), and the far side brought round the limb after Andrei Beloborodov's approximation of light bending (2002), all from memory
// Twin:    incoming/pattern-study/patterns/burster.js (the JavaScript is the source of truth)
//
// The device's copy of Burster, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. Only the LEDs inside the star's outline are worked, about 2,640 of
// them. Each reads four tables by its distance from the middle (the slant of
// its ray, 1/r, the slantwise dimming) and one sine-root table, then bends its
// ray back to the point it left with one multiply, Beloborodov's
// 1 - cos(psi) = (1 - cos(alpha)) / (1 - u), and turns that point into the
// star's own spinning frame with eight multiplies. The two hot crescents cost
// six multiplies and a compare. A small fire costs three multiplies and two
// compares, and only the LEDs in its ring go on to an arc cosine and two
// table reads. A whole-star burst costs three multiplies, one arc cosine and
// four multiplies for its arrival time and a table read for its front; behind
// the front, the ash costs two hashes of the LED's cell, done once for the
// LED, and one more hash and three multiplies a burst. A lit LED divides
// light-times-warmth by light once, and takes the spin's Doppler push from a
// table built per column, since in this approximation the push depends only
// on how far left or right the ray passes. The LEDs off the star read the
// sparks' light plane. A step fades that plane (16,384 multiplies) and moves
// up to 192 sparks. setup() builds the sine, sine-root, arc cosine, e^-x,
// tone and ramp tables, the four tables by distance and the two planes
// (about 95 KB, allocated once). No libm call runs, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Burster {
const char* NAME = "Burster";
const char* const KNOB_LABELS[4] = {"Radius", "Spin", "Latitude", "Fuel"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t TICK = 33333;         // microseconds a step
constexpr int32_t RA2 = 58;             // the star's outline on the panel, in half-LEDs: 29 LEDs
constexpr int32_t QMAX = RA2 * RA2;
constexpr int32_t TURN = 1 << 20;       // a turn, in 2^20ths
constexpr int NB = 4;                   // bursts burning at once
constexpr int NS = 10;                  // small fires spreading at once
constexpr int NP = 192;                 // sparks of ash blown off the star
constexpr int32_t CAPHEAT = 150;        // the hot spots' warmth on the ramp
constexpr int32_t FLOOR = 24;           // light below this is taken off so the sky stays black
constexpr int32_t WD = 820;             // the hot spot crescent's half width, Q14 of a cosine
constexpr int32_t WDK = (4096 * 16384) / (WD * WD);
constexpr int NFR = 256;                // the front's table, 4 ms a step

float radiusK = 0.0f, spinK = 1.0f, latitudeK = 0.0f, fuelK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint16_t SQ1M[4097];
static int16_t FRONT[NFR];
static int16_t FHEAT[NFR];
static uint8_t RR[256];
static uint8_t RG[256];
static uint8_t RB[256];
static uint8_t TONE[4096];
static int32_t DOP3[W];
static int32_t DOPT[W];
static int32_t MV[8];
static int32_t RAMP[NS];
static int32_t RCA[NS];
static int32_t RCB[NS];
static int16_t* CA = nullptr;      // cos of the ray's slant off the surface, by q = dx^2 + dy^2, Q14
static uint16_t* INVR = nullptr;   // 1 / sqrt(q), Q16
static uint8_t* BEAM = nullptr;    // slantwise dimming, Q8
static int16_t* ACOS = nullptr;    // arc cosine, Q12 radians, by cosine in steps of 8 of Q14
static uint32_t* EXPT = nullptr;   // e^(-i/128), Q16
static int32_t* PL = nullptr;      // the sparks' light on the panel
static int32_t* PT = nullptr;      // and that light times its warmth

static uint32_t seed = 1;
static int32_t rot = 0, frac = 0;
static int32_t md = 4096, mdT = 4096, mdN = 0;
static int32_t wob = 0, wobT = 0, wobN = 0;
static int32_t az = 0, azT = 0, azN = 0;
static int32_t ob = 0, obT = 0, obN = 0;
static int32_t flk = 4096;
static int32_t waitMs = 0;
static uint8_t on[NB];
static int32_t age[NB];
static int32_t gx[NB];
static int32_t gy[NB];
static int32_t gz[NB];
static int32_t amp[NB];
static uint32_t salt[NB];
static uint8_t son[NS];
static int32_t sage[NS];
static int32_t slife[NS];
static int32_t sx[NS];
static int32_t sy[NS];
static int32_t sz[NS];
static int32_t samp[NS];
static int32_t spd[NS];
static int32_t swait = 0;
static uint8_t pon[NP];
static int16_t ppx[NP];
static int16_t ppy[NP];
static int16_t pvx[NP];
static int16_t pvy[NP];
static int16_t page[NP];
static int16_t plife[NP];
static int16_t pamp[NP];
static int16_t pht[NP];
static int pnext = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t COSI(int32_t i) { return SIN[(i + 1024) & 4095]; }
// division rounding down, as the JavaScript's Math.floor, for a positive divisor
static inline int32_t fdiv(int32_t a, int32_t b) {
  int32_t q = a / b;
  if ((a % b) != 0 && a < 0) q--;
  return q;
}

static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x *= 2;
  int64_t lo = x / 2;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= n)
      lo = m;
    else
      hi = m;
  }
  return lo;
}

static bool ready() { return CA && INVR && BEAM && ACOS && EXPT && PL && PT; }

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int32_t i = 0; i <= 4096; i++) SQ1M[i] = (uint16_t)(isqrt(16777216 - (int64_t)i * i) * 4);
  if (!CA) {
    CA = (int16_t*)PFMem::alloc((QMAX + 1) * sizeof(int16_t));
    INVR = (uint16_t*)PFMem::alloc((QMAX + 1) * sizeof(uint16_t));
    BEAM = (uint8_t*)PFMem::alloc(QMAX + 1);
    ACOS = (int16_t*)PFMem::alloc(4097 * sizeof(int16_t));
    EXPT = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
    PL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    PT = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
  }
  if (!ready()) return;
  for (int32_t q = 0; q <= QMAX; q++) {
    CA[q] = (int16_t)isqrt(((int64_t)(QMAX - q) * 268435456) / QMAX);
    // q is the sum of two odd squares, never 1, so 1 / sqrt(q) fits 16 bits
    INVR[q] = (uint16_t)(q > 1 ? 1048576 / isqrt((int64_t)q * 256) : 0);
    BEAM[q] = (uint8_t)(108 + ((148 * (int32_t)CA[q]) >> 14));
  }
  {
    // arc cosine read off the sine table, walking down it as the cosine rises
    int32_t k = 2048;
    for (int32_t i = 0; i <= 4096; i++) {
      const int32_t c = i * 8 - 16384;
      while (k > 0 && COSI(k - 1) <= c) k--;
      if (k == 0)
        ACOS[i] = 0;
      else {
        const int32_t a = COSI(k - 1);
        const int32_t b = COSI(k);
        const int64_t f = ((int64_t)(a - c) * 4096) / (a - b);
        ACOS[i] = (int16_t)(((((int64_t)(k - 1) * 4096 + f) * 25736) / 16777216));
      }
    }
  }
  EXPT[0] = 65536;
  for (int i = 1; i < 1024; i++) EXPT[i] = (uint32_t)(((int64_t)EXPT[i - 1] * 65026 + 32768) / 65536);
  {
    int32_t top = 1;
    for (int j = 0; j < NFR; j++) {
      const int32_t tau = j * 4;
      const int32_t rise = imin(4096, tau * 137);
      const int32_t di = (tau * 1456) >> 10;
      FRONT[j] = (int16_t)(di < 1024 ? ((((800 * rise) >> 12) * (int64_t)EXPT[di]) >> 16) : 0);
      top = imax(top, FRONT[j]);
    }
    for (int j = 0; j < NFR; j++) FHEAT[j] = (int16_t)(120 + (135 * (int32_t)FRONT[j]) / top);
  }
  {
    static const int16_t st[5][4] = {
        {0, 255, 24, 8}, {70, 255, 76, 16}, {140, 255, 156, 52}, {200, 255, 226, 178}, {255, 196, 216, 255},
    };
    for (int k = 0; k < 4; k++) {
      const int16_t* a = st[k];
      const int16_t* b = st[k + 1];
      for (int t = a[0]; t <= b[0]; t++) {
        const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
        RR[t] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
        RG[t] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
        RB[t] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
      }
    }
  }
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)(i ? 22 + (i * 226) / (i + 180) : 0);
  for (int i = 0; i < NPIX; i++) PL[i] = PT[i] = 0;
  rot = 0;
  frac = 0;
  md = mdT = 4096;
  mdN = 0;
  wob = wobT = wobN = 0;
  az = azT = azN = 0;
  ob = obT = obN = 0;
  flk = 4096;
  waitMs = 0;
  for (int k = 0; k < NB; k++) {
    on[k] = 0;
    age[k] = gx[k] = gy[k] = gz[k] = amp[k] = 0;
    salt[k] = 0;
  }
  for (int k = 0; k < NS; k++) {
    son[k] = 0;
    sage[k] = slife[k] = sx[k] = sy[k] = sz[k] = samp[k] = spd[k] = 0;
  }
  swait = 0;
  for (int k = 0; k < NP; k++) {
    pon[k] = 0;
    ppx[k] = ppy[k] = pvx[k] = pvy[k] = page[k] = plife[k] = pamp[k] = pht[k] = 0;
  }
  pnext = 0;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(0, imin(4096, PFMath::ifloor(radiusK * 4096.0f)));
  k2V = imax(0, imin(4096, PFMath::ifloor(spinK * 4096.0f)));
  k3V = imax(0, imin(4096, PFMath::ifloor(latitudeK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(fuelK * 4096.0f)));
}

// light a burst: anywhere within 64 degrees of the equator, as strong as a (Q8), already ms old
static void ignite(int32_t a, int32_t ms) {
  int b = 0;
  for (int k = 0; k < NB; k++)
    if (!on[k] || age[k] > age[b]) {
      b = k;
      if (!on[k]) break;
    }
  const uint32_t v = nextR();
  const int32_t z = (((int32_t)(v & 32767) * 29491) >> 15) - 14746;
  const int32_t r = SQ1M[iabs(z) >> 2];
  const int32_t ph = (int32_t)((v >> 16) & 4095);
  on[b] = 1;
  age[b] = ms;
  gx[b] = (r * COSI(ph)) >> 14;
  gy[b] = (r * SIN[ph]) >> 14;
  gz[b] = z;
  amp[b] = a;
  salt[b] = nextR();
}

// the fuel catches again once enough has gathered: five and a half seconds for helium, seventeen and a half for
// hydrogen, sooner as more gas falls, give or take 15%
static void schedule() {
  const int32_t base = 5500 + ((12000 * k4V) >> 12);
  const int32_t w = (base * 4096) / md;
  waitMs = (w * (3482 + (int32_t)(nextR() & 1023))) / 4096;
}

// a quantity that wanders: every so often it picks a new place in [lo, hi] and eases toward it
static void wander(int32_t& v, int32_t& T, int32_t& N, int32_t lo, int32_t hi, int32_t nmin, int32_t nspan, int ease) {
  if (N <= 0) {
    const uint32_t r = nextR();
    T = lo + (int32_t)(((int64_t)(hi - lo) * (r & 65535)) / 65536);
    N = nmin + (int32_t)((r >> 16) % (uint32_t)nspan);
  }
  N--;
  v += (T - v) >> ease;
}

// the screen's (right, up, toward you) to the star's own turning frame, rows m00 m01 m02, m10 m11 m12, 0 m21 m22:
// where you look from, latitude 10 to 85 degrees above the equator and the axis's wobble (i is from the line of sight
// to the spin axis), and how far it has turned
static void view(int32_t* M) {
  const int32_t lat = 29127 + ((218453 * k3V) >> 12) + wob;
  const int32_t ii = ((262144 - lat) >> 8) & 4095;
  const int32_t si = SIN[ii];
  const int32_t ci = COSI(ii);
  const int32_t ph = rot >> 8;
  const int32_t sp = SIN[ph];
  const int32_t cp = COSI(ph);
  M[0] = cp;
  M[1] = (sp * ci) >> 14;
  M[2] = -((sp * si) >> 14);
  M[3] = -sp;
  M[4] = (cp * ci) >> 14;
  M[5] = -((cp * si) >> 14);
  M[6] = si;
  M[7] = ci;
}

// a spark of ash leaves the point p of the star (its own frame, Q14) straight out from it; only what leaves near the
// edge is seen against the dark, so it starts at the outline and moves out across the screen as fast as it is seen to
static void blow(int32_t px, int32_t py, int32_t pz, int32_t a, int32_t heat) {
  const int32_t* M = MV;
  const int32_t nx = (M[0] * px + M[3] * py) >> 14;
  const int32_t ny = (M[1] * px + M[4] * py + M[6] * pz) >> 14;
  const int32_t nz = (M[2] * px + M[5] * py + M[7] * pz) >> 14;
  if (nz < -5000) return;
  const int32_t r = (int32_t)isqrt((int64_t)nx * nx + (int64_t)ny * ny);
  if (r < 4096) return;
  const uint32_t v = nextR();
  const int32_t dx = fdiv(nx * 16384, r);
  const int32_t dy = fdiv(ny * 16384, r);
  const int32_t sp = ((96 + (int32_t)(v & 255)) * r) >> 14;
  const int32_t side = (int32_t)((v >> 7) & 63) - 32;
  const int b = pnext;
  pnext = (b + 1) % NP;
  pon[b] = 1;
  ppx[b] = (int16_t)((dx * 7552) >> 14);
  ppy[b] = (int16_t)((dy * 7552) >> 14);
  pvx[b] = (int16_t)(((dx * sp) >> 14) - ((dy * side) >> 14));
  pvy[b] = (int16_t)(((dy * sp) >> 14) + ((dx * side) >> 14));
  page[b] = 0;
  plife[b] = (int16_t)(45 + (int32_t)((v >> 13) & 63));
  pamp[b] = (int16_t)a;
  pht[b] = (int16_t)heat;
}

static void step() {
  // the spin: once in 16.7 s to once in 2.4 s
  rot = (rot + 2097 + ((12583 * k2V) >> 12)) & (TURN - 1);
  const int32_t tot = frac + TICK;
  const int32_t dms = tot / 1000;
  frac = tot - dms * 1000;
  wander(md, mdT, mdN, 2662, 5734, 60, 120, 6);
  wander(wob, wobT, wobN, -20389, 20389, 90, 180, 7);
  wander(az, azT, azN, -72818, 72818, 120, 240, 7);
  wander(ob, obT, obN, -23302, 23302, 120, 240, 7);
  flk += (3686 + (int32_t)(nextR() & 1023) - flk) >> 2;
  // how long a burst takes to finish: the slowest arrival, at the poles, and three lives of its ash after it
  const int32_t mpr = 637 + ((382 * k4V) >> 12);
  const int32_t aMax = 4096 + 1229 + ((9011 * k2V) >> 12);
  const int32_t end = ((((12868 * aMax) >> 12) * mpr) >> 12) + 3 * (4000 + ((6000 * k4V) >> 12)) + 300;
  for (int k = 0; k < NB; k++) {
    if (!on[k]) continue;
    age[k] += dms;
    if (age[k] > end) on[k] = 0;
  }
  view(MV);
  // the sparks: each fades a little, slows a little and moves on
  for (int i = 0; i < NPIX; i++) {
    PL[i] = (PL[i] * 176) >> 8;
    PT[i] = (PT[i] * 176) >> 8;
  }
  for (int k = 0; k < NP; k++) {
    if (!pon[k]) continue;
    const int32_t a = ++page[k];
    const int32_t life = plife[k];
    if (a >= life) {
      pon[k] = 0;
      continue;
    }
    ppx[k] = (int16_t)(ppx[k] + pvx[k]);
    ppy[k] = (int16_t)(ppy[k] + pvy[k]);
    pvx[k] = (int16_t)(pvx[k] - (pvx[k] >> 5));
    pvy[k] = (int16_t)(pvy[k] - (pvy[k] >> 5));
    const int32_t x = ((int32_t)ppx[k] + 8064) >> 8;
    const int32_t y = (16256 - (int32_t)ppy[k]) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int32_t f = ((life - a) * 4096) / life;
    const int32_t l = (pamp[k] * f) >> 12;
    PL[y * W + x] += l;
    PT[y * W + x] += l * (40 + (((pht[k] - 40) * f) >> 12));
  }
  // where gas pushes through the field and strikes the star it sets the fuel off, and the fire spreads as a ring for
  // three or four seconds and dies before it can catch the whole star
  for (int k = 0; k < NS; k++) {
    if (!son[k]) continue;
    sage[k] += dms;
    if (sage[k] >= slife[k]) son[k] = 0;
  }
  swait -= dms;
  // how much of that light faces you: when it runs low, the next fire catches at once on the side you see. (vx, vy,
  // vz) is the way to you in the star's frame
  const int32_t vx = MV[2];
  const int32_t vy = MV[5];
  const int32_t vz = MV[7];
  int32_t lit = 0;
  int dim = -1;
  int32_t dimL = 1 << 30;
  for (int k = 0; k < NS; k++) {
    if (!son[k]) {
      dim = k;
      dimL = -1;
      continue;
    }
    const int32_t face = imax(0, imin(4096, (((vx * sx[k] + vy * sy[k] + vz * sz[k]) >> 14) + 5734) >> 2));
    const int32_t l = (((samp[k] * (((slife[k] - sage[k]) * 4096) / slife[k])) >> 12) * face) >> 12;
    lit += l;
    if (l < dimL) {
      dim = k;
      dimL = l;
    }
  }
  if (swait <= 0 || lit < 1000) {
    const uint32_t v = nextR();
    const int32_t z = (((int32_t)(v & 32767) * 30792) >> 15) - 15396;
    const int32_t r = SQ1M[iabs(z) >> 2];
    // 10 to 100 degrees round from the middle of the face on the side turning toward you, so it crosses the face
    const int32_t hr = imax(1, (int32_t)isqrt((int64_t)vx * vx + (int64_t)vy * vy));
    const int32_t hx = fdiv(vx * 16384, hr);
    const int32_t hy = fdiv(vy * 16384, hr);
    const int32_t an = (4096 - 114 - (int32_t)((v >> 16) & 1023)) & 4095;
    const int32_t x = (((hx * COSI(an) - hy * SIN[an]) >> 14) * r) >> 14;
    const int32_t y = (((hx * SIN[an] + hy * COSI(an)) >> 14) * r) >> 14;
    const uint32_t u = nextR();
    son[dim] = 1;
    sage[dim] = 0;
    slife[dim] = ((2600 + (int32_t)(u & 1023)) * (4096 + k4V)) >> 12;
    sx[dim] = x;
    sy[dim] = y;
    sz[dim] = z;
    samp[dim] = 320 + (int32_t)((u >> 9) & 127);
    spd[dim] = ((1400 + (int32_t)((u >> 16) & 1023)) * (4096 + k4V)) >> 12;
    swait = ((200 + (int32_t)(nextR() & 1023)) * 4096) / md;
    blow(x, y, z, 200, 170);
    blow(x, y, z, 200, 170);
  }
  // a burst's light drives a wind off the star while it burns, carrying the ash from wherever the fire has been
  for (int k = 0; k < NB; k++) {
    if (!on[k] || age[k] > 4000) continue;
    const int32_t reach = (age[k] * 4096) / mpr;
    const int32_t cr = COSI(imin(2047, (reach * 652) >> 12));
    for (int t = 0; t < 3; t++) {
      const uint32_t v = nextR();
      const int32_t z = (int32_t)(v & 32767) - 16384;
      const int32_t r = SQ1M[iabs(z) >> 2];
      const int32_t ph = (int32_t)((v >> 16) & 4095);
      const int32_t x = (r * COSI(ph)) >> 14;
      const int32_t y = (r * SIN[ph]) >> 14;
      if (((gx[k] * x + gy[k] * y + gz[k] * z) >> 14) < cr) continue;
      const int32_t fade = (int32_t)EXPT[imin(1023, age[k] >> 4)];
      blow(x, y, z, (((amp[k] * 450) >> 8) * fade) >> 16, 210);
    }
  }
  waitMs -= dms;
  if (waitMs <= 0) {
    const uint32_t v = nextR();
    // now and then the fuel left over from a burst catches again a few seconds later, weaker
    if ((v & 255) < 38) {
      ignite(150 + (int32_t)((v >> 8) & 63), 0);
      waitMs = 2600 + (int32_t)((v >> 16) & 1023);
    } else {
      ignite(224 + (int32_t)((v >> 8) & 63), 0);
      schedule();
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &radiusK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &spinK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 2, &latitudeK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &fuelK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    rot = (int32_t)(nextR() & (TURN - 1));
    az = (int32_t)((((int64_t)(nextR() & 65535)) * 145636) / 65536) - 72818;
    azT = az;
    mdT = 4096;
    // the panel opens a third of a second after a burst caught
    ignite(270, 350);
    schedule();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // compactness u = rs / R for 1.5 solar masses, R from 9.6 to 29.6 km; G = 1 / (1 - u), Q14
  const int32_t r12 = 39322 + 20 * k1V;
  const int32_t u14 = (72581 * 4096) / r12;
  const int32_t G = 268435456 / (16384 - u14);
  // the light climbing out of a larger star loses less: its warmth and its light go up with 1 - u over their values at
  // 9.6 km, from 1 to 1.58
  const int32_t RS = ((16384 - u14) * 16384) / 8824;
  view(MV);
  const int32_t m00 = MV[0];
  const int32_t m01 = MV[1];
  const int32_t m02 = MV[2];
  const int32_t m10 = MV[3];
  const int32_t m11 = MV[4];
  const int32_t m12 = MV[5];
  const int32_t m21 = MV[6];
  const int32_t m22 = MV[7];
  const int32_t si = m21;
  // the magnetic pole and the way from it down toward the equator
  const int32_t obi = ((110592 + ob) >> 8) & 4095;
  const int32_t sb = SIN[obi];
  const int32_t cb = COSI(obi);
  const int32_t al = (az >> 8) & 4095;
  const int32_t sa = SIN[al];
  const int32_t caz = COSI(al);
  const int32_t mx = (sb * caz) >> 14;
  const int32_t my = (sb * sa) >> 14;
  const int32_t mz = cb;
  const int32_t tx = (cb * caz) >> 14;
  const int32_t ty = (cb * sa) >> 14;
  const int32_t tz = -sb;
  // gas from the disk lands where the field lines from its inner edge meet the star: sin^2 of the ring's angle from
  // the pole is R over that edge, 0.11 to 0.24, wider as more gas falls and pushes the edge in
  const int32_t s2 = 1802 + ((md - 2662) * 2130) / 3072;
  const int32_t sth = (int32_t)isqrt((int64_t)s2 * 16384);
  const int32_t cf = SQ1M[sth >> 2];
  const int32_t invS = (2867 * 16384) / sth;
  const int32_t capL = (((180 * md) >> 12) * flk) >> 12;
  // the bursts: Coriolis holds the front back toward the poles, more as the star spins faster
  const int32_t a12 = 1229 + ((9011 * k2V) >> 12);
  const int32_t mpr = 637 + ((382 * k4V) >> 12);
  const int32_t td = 4000 + ((6000 * k4V) >> 12);
  const int32_t kw = 524288 / td;
  const int32_t wpk = 380 + ((200 * k4V) >> 12);
  const int32_t wh0 = 190 + ((40 * k4V) >> 12);
  int nbk[NB];
  int nb = 0;
  for (int k = 0; k < NB; k++)
    if (on[k]) nbk[nb++] = k;
  // hydrogen burns the small fires slower and wider, and cooler
  const int32_t kr = 4096 - ((2048 * k4V) >> 12);
  const int32_t rc = (50 * k4V) >> 12;
  int nsk[NS];
  int ns = 0;
  for (int k = 0; k < NS; k++) {
    if (!son[k]) continue;
    nsk[ns++] = k;
    const int32_t a = sage[k];
    RAMP[k] = (samp[k] * (((slife[k] - a) * 4096) / slife[k])) >> 12;
    // the ring is where it caught a moment ago: between 0 and 2 s behind its outer edge
    const int32_t outer = imin(2047, ((((a * 4096) / spd[k]) * 652) >> 12) + 3);
    const int32_t inner = a >= 2048 ? imax(0, (((((a - 2048) * 4096) / spd[k]) * 652) >> 12) - 3) : 0;
    RCA[k] = COSI(outer);
    RCB[k] = COSI(inner);
  }
  // the spin's push on each column
  const int32_t be = 164 + ((492 * k2V) >> 12);
  const int32_t bs = (be * si) >> 14;
  for (int x = 0; x < W; x++) {
    const int32_t dx2 = 2 * x - 63;
    const int32_t den = 4096 + (bs * dx2) / RA2;
    const int32_t d = 16777216 / den;
    DOPT[x] = d;
    DOP3[x] = (((d * d) >> 12) * d) >> 12;
  }
  for (int y = 0; y < H; y++) {
    const int32_t dy2 = 127 - 2 * y;
    const int32_t dd = dy2 * dy2;
    for (int x = 0; x < W; x++) {
      const int32_t dx2 = 2 * x - 63;
      const int32_t q = dx2 * dx2 + dd;
      if (q >= QMAX) {
        // off the star: only the sparks
        const int i = y * W + x;
        const int32_t sl = PL[i];
        if (sl <= FLOOR) continue;
        const int32_t t = imin(255, PT[i] / sl);
        const int32_t lum = TONE[imin(4095, sl - FLOOR)];
        PFCanvas::setPixel(x, y, (uint8_t)((RR[t] * lum) >> 8), (uint8_t)((RG[t] * lum) >> 8), (uint8_t)((RB[t] * lum) >> 8));
        continue;
      }
      // bend the ray back to the point on the star it left: 1 - cos(psi) = (1 - cos(alpha)) / (1 - u)
      int32_t cps = 16384 - (((16384 - (int32_t)CA[q]) * G) >> 14);
      if (cps < -16384) cps = -16384;
      const int32_t sps = SQ1M[iabs(cps) >> 2];
      const int32_t kk = (sps * (int32_t)INVR[q]) >> 16;
      const int32_t nx = dx2 * kk;
      const int32_t ny = dy2 * kk;
      const int32_t px = (m00 * nx + m01 * ny + m02 * cps) >> 14;
      const int32_t py = (m10 * nx + m11 * ny + m12 * cps) >> 14;
      const int32_t pz = (m21 * ny + m22 * cps) >> 14;
      int32_t L = 0;
      int32_t TM = 0;
      // the two hot crescents
      const int32_t pm = (mx * px + my * py + mz * pz) >> 14;
      const int32_t pt = (tx * px + ty * py + tz * pz) >> 14;
      for (int32_t sg = -1; sg <= 1; sg += 2) {
        const int32_t w = iabs(sg * pm - cf);
        if (w >= WD) continue;
        const int32_t prof = 4096 - ((w * w * WDK) >> 14);
        int32_t cr = 1229 + ((sg * pt * invS) >> 14);
        if (cr <= 0) continue;
        if (cr > 4096) cr = 4096;
        const int32_t e = (((capL * prof) >> 12) * ((cr * cr) >> 12)) >> 12;
        L += e;
        TM += e * CAPHEAT;
      }
      // the small fires
      for (int j = 0; j < ns; j++) {
        const int k = nsk[j];
        const int32_t pg = (sx[k] * px + sy[k] * py + sz[k] * pz) >> 14;
        if (pg < RCA[k] || pg > RCB[k]) continue;
        const int32_t tau = sage[k] - (((int32_t)ACOS[(imax(-16384, imin(16384, pg)) + 16384) >> 3] * spd[k]) >> 12);
        if (tau < 0 || tau >= 2048) continue;
        const int32_t fi = (tau * kr) >> 15;
        const int32_t f = ((int32_t)FRONT[fi] * RAMP[k]) >> 8;
        L += f;
        TM += f * ((int32_t)FHEAT[fi] - rc);
      }
      // the burning fronts
      int32_t WK = 0;
      int32_t WT = 0;
      uint32_t hs = 0;
      uint32_t hc = 0;
      int32_t E = -1;
      for (int j = 0; j < nb; j++) {
        const int k = nbk[j];
        const int32_t g3 = gz[k];
        int32_t pg = (gx[k] * px + gy[k] * py + g3 * pz) >> 14;
        if (pg > 16384) pg = 16384;
        if (pg < -16384) pg = -16384;
        const int32_t d12 = ACOS[(pg + 16384) >> 3];
        const int32_t mm = (((pz * pz) >> 14) + ((g3 * g3) >> 14)) >> 1;
        const int32_t an = 4096 + ((a12 * mm) >> 14);
        const int32_t arr = (((d12 * an) >> 12) * mpr) >> 12;
        const int32_t tau = age[k] - arr;
        if (tau < 0) continue;
        int32_t f = 0;
        if (tau < NFR * 4) f = ((int32_t)FRONT[tau >> 2] * amp[k]) >> 8;
        if (f > 0) {
          L += f;
          TM += f * FHEAT[tau >> 2];
        }
        const int32_t wi = (tau * kw) >> 12;
        if (wi < 1024) {
          const int32_t ex = (int32_t)EXPT[wi];
          const int32_t rise = imin(4096, tau * 34);
          // what the burning leaves: the layer churns in cells, and as it cools they go out one by one. One spark to
          // a cube of the star's own frame, somewhere inside it, lit where the surface passes near it; each burst
          // lights its own half of them, each as bright as its own fuel
          if (E < 0) {
            const int32_t ux = px + 16384;
            const int32_t uy = py + 16384;
            const int32_t uz = pz + 16384;
            hc = (uint32_t)(ux >> 13) * 73856093u ^ (uint32_t)(uy >> 13) * 19349663u ^ (uint32_t)(uz >> 13) * 83492791u;
            hs = (uint32_t)(ux >> 11) * 73856093u ^ (uint32_t)(uy >> 11) * 19349663u ^ (uint32_t)(uz >> 11) * 83492791u;
            hs ^= hs >> 13;
            hs *= 0x5bd1e995u;
            hs ^= hs >> 15;
            const int32_t qx = (ux & 2047) - 640 - (((int32_t)(hs & 1023) * 3) >> 2);
            const int32_t qy = (uy & 2047) - 640 - (((int32_t)((hs >> 10) & 1023) * 3) >> 2);
            const int32_t qz = (uz & 2047) - 640 - (((int32_t)((hs >> 20) & 1023) * 3) >> 2);
            const int32_t dd3 = qx * qx + qy * qy + qz * qz;
            E = dd3 < 409600 ? 4096 - dd3 / 100 : 0;
          }
          if (E > 0) {
            uint32_t hp = (hc ^ salt[k]) * 0x85ebca6bu;
            hp ^= hp >> 13;
            uint32_t hb = (hs ^ salt[k]) * 0x9e3779b1u;
            hb ^= hb >> 16;
            if ((hp & 7) < 3 && (hb & 3) != 0) {
              const int32_t wk = (((((((wpk * amp[k]) >> 8) * rise) >> 12) * ex) >> 16) * ((E * (2048 + (int32_t)((hb >> 2) & 4095))) >> 12)) >> 12;
              WK += wk;
              WT += wk * (20 + ((wh0 * ex) >> 16));
            }
          }
        }
      }
      if (WK > 0) {
        L += WK;
        TM += WT;
      }
      if (L <= 0) continue;
      int32_t t = TM / L;
      t = imin(255, (((t * DOPT[x]) >> 12) * RS) >> 14);
      const int32_t l = (((((L * (int32_t)BEAM[q]) >> 8) * DOP3[x]) >> 12) * RS) >> 14;
      if (l <= FLOOR) continue;
      const int32_t lum = TONE[imin(4095, l - FLOOR)];
      PFCanvas::setPixel(x, y, (uint8_t)((RR[t] * lum) >> 8), (uint8_t)((RG[t] * lum) >> 8), (uint8_t)((RB[t] * lum) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace Burster
